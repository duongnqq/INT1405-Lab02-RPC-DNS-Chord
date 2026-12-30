const { M, RING_SIZE, inRangeOpenClosed, inRangeOpen } = require('./hashing');
const { request, createServer } = require('./rpc');
const { iterativeFindSuccessor, iterativeFindSuccessorMulti } = require('./dhtClient');

// Số bản sao (node chính + (SUCC_LIST_SIZE - 1) successor kế tiếp) giữ mỗi
// mục dữ liệu -> đây là cơ chế chịu lỗi (fault tolerance) chính của hệ thống.
const SUCC_LIST_SIZE = 3;

class ChordNode {
  constructor(id, port, label) {
    this.id = id;
    this.host = '127.0.0.1';
    this.port = port;
    this.label = label || `node-${port}`;
    this.self = { id: this.id, addr: { host: this.host, port: this.port } };

    this.successor = this.self;
    this.predecessor = null;
    this.successorList = [this.self];

    // Bảng finger: đúng M mục -> O(log N) bước nhảy khi tra cứu.
    this.fingers = new Array(M).fill(null).map((_, i) => ({
      start: (this.id + (1 << i)) % RING_SIZE,
      node: this.self,
    }));

    this.store = new Map(); // key -> value, dữ liệu registry mà node này đang giữ
    this.alive = false;
    this.server = null;
    this.timers = [];
    this._fixIdx = -1;
  }

  start() {
    this.alive = true;
    this.server = createServer(this.port, (msg) => this.handle(msg));
    // Chu kỳ ngắn (vài trăm mili-giây) để vòng mạng hội tụ nhanh — phù hợp
    // demo trên 1 máy; hệ thống thật thường dùng chu kỳ vài giây vì có
    // hàng trăm/ngàn node nên không cần cập nhật gấp như vậy.
    this.timers.push(setInterval(() => this.stabilize().catch(() => {}), 300));
    this.timers.push(setInterval(() => this.fixFingers().catch(() => {}), 350));
    this.timers.push(setInterval(() => this.checkPredecessor().catch(() => {}), 500));
  }

  // Mô phỏng node "sập" thật: đóng server (port không còn ai trả lời) và dừng
  // mọi tác vụ định kỳ — các node khác sẽ phát hiện qua lỗi Socket thật.
  stop() {
    this.alive = false;
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (this.server) this.server.close();
  }

  async call(addr, msg) {
    return request(addr.host, addr.port, msg);
  }

  async handle(msg) {
    switch (msg.type) {
      case 'PING':
        return { ok: true, id: this.id };

      case 'FIND_SUCCESSOR_LOCAL': {
        const id = msg.id;
        if (inRangeOpenClosed(id, this.id, this.successor.id)) {
          return { done: true, successor: this.successor };
        }
        const next = this.closestPrecedingNode(id);
        return { done: false, next: next.addr };
      }

      case 'GET_PREDECESSOR':
        return { ok: true, predecessor: this.predecessor };

      case 'NOTIFY':
        this.notify(msg.node);
        return { ok: true };

      case 'GET_SUCCESSOR_LIST':
        return { ok: true, list: this.successorList };

      case 'STORE':
        this.store.set(msg.key, msg.value);
        this.replicate(msg.key, msg.value);
        return { ok: true };

      case 'REPLICATE':
        this.store.set(msg.key, msg.value);
        return { ok: true };

      case 'GET':
        return { ok: true, value: this.store.has(msg.key) ? this.store.get(msg.key) : null };

      default:
        return { ok: false, error: 'UNKNOWN_TYPE' };
    }
  }

  // Tìm trong bảng finger node "gần nhất về phía trước" của id -> đây là bước
  // giúp mỗi lần nhảy đi được xa nhất có thể trên vòng (log N thay vì tuyến tính).
  closestPrecedingNode(id) {
    for (let i = M - 1; i >= 0; i--) {
      const f = this.fingers[i].node;
      if (f && inRangeOpen(f.id, this.id, id)) return f;
    }
    return this.self;
  }

  // bootstrapAddrs: MẢNG các địa chỉ ứng viên (không chỉ 1 địa chỉ duy nhất).
  // Dùng bản "multi + retry" để chịu được trường hợp một láng giềng vừa mới
  // chết nhưng các node khác chưa kịp stabilize để cập nhật finger table.
  async join(bootstrapAddrs) {
    if (!bootstrapAddrs || bootstrapAddrs.length === 0) {
      this.successor = this.self;
      this.predecessor = null;
      return;
    }
    const { node } = await iterativeFindSuccessorMulti(bootstrapAddrs, this.id);
    this.successor = node;
    this.predecessor = null;
  }

  notify(nprime) {
    if (!nprime) return;
    if (!this.predecessor || inRangeOpen(nprime.id, this.predecessor.id, this.id)) {
      this.predecessor = nprime;
    }
  }

  // Vòng lặp ổn định định kỳ của Chord: giữ cho successor luôn đúng và
  // phát hiện successor chết để chuyển sang bản dự phòng (fault tolerance).
  async stabilize() {
    if (!this.alive) return;
    try {
      const resp = await this.call(this.successor.addr, { type: 'GET_PREDECESSOR' });
      const x = resp.predecessor;
      if (x && inRangeOpen(x.id, this.id, this.successor.id)) {
        this.successor = x;
      }
      await this.call(this.successor.addr, { type: 'NOTIFY', node: this.self });

      const listResp = await this.call(this.successor.addr, { type: 'GET_SUCCESSOR_LIST' });
      this.successorList = [this.successor, ...(listResp.list || [])].slice(0, SUCC_LIST_SIZE);
    } catch (err) {
      // successor không phản hồi (đã "chết") -> tự chữa lành bằng danh sách dự phòng
      this.promoteNextSuccessor();
    }
  }

  promoteNextSuccessor() {
    const rest = this.successorList.filter((n) => n.id !== this.successor.id);
    if (rest.length > 0) {
      this.successor = rest[0];
      this.successorList = rest;
    } else {
      this.successor = this.self;
      this.successorList = [this.self];
    }
  }

  // Mỗi chu kỳ chỉ sửa một mục trong bảng finger (đúng thuật toán fix_fingers
  // gốc của Chord) để không dồn tải mạng.
  async fixFingers() {
    if (!this.alive) return;
    this._fixIdx = (this._fixIdx + 1) % M;
    const i = this._fixIdx;
    const start = (this.id + (1 << i)) % RING_SIZE;
    try {
      const { node } = await iterativeFindSuccessor(this.self.addr, start);
      this.fingers[i] = { start, node };
    } catch (e) {
      /* thử lại ở chu kỳ sau */
    }
  }

  async checkPredecessor() {
    if (!this.alive || !this.predecessor) return;
    try {
      await this.call(this.predecessor.addr, { type: 'PING' });
    } catch (e) {
      this.predecessor = null;
    }
  }

  // Đẩy bản sao dữ liệu sang các successor -> đây là lý do khi node chủ sở
  // hữu chết, successor kế nhiệm (đã có sẵn bản sao) trả lời đúng ngay lập tức.
  replicate(key, value) {
    for (const n of this.successorList) {
      if (n.id === this.id) continue;
      this.call(n.addr, { type: 'REPLICATE', key, value }).catch(() => {});
    }
  }
}

module.exports = { ChordNode, M, RING_SIZE };
