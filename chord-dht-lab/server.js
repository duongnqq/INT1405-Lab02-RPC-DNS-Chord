const express = require('express');
const path = require('path');
const { ChordNode } = require('./src/chordNode');
const { Entity } = require('./src/entity');
const { hashId } = require('./src/hashing');
const { dhtGet } = require('./src/dhtClient');
const { request } = require('./src/rpc');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Toàn bộ "trạng thái" của bài lab: danh sách node hạ tầng DHT và các
// entity (người dùng) đã đăng ký. Lưu trong bộ nhớ, mất khi tắt server —
// đúng mức cần thiết cho một bài nộp nhỏ, không cần lưu vào database.
const nodes = new Map(); // port -> ChordNode
const entities = new Map(); // name -> Entity

function aliveNodes() {
  return [...nodes.values()].filter((n) => n.alive);
}
function aliveAddrs() {
  return aliveNodes().map((n) => n.self.addr);
}

async function addNode(port, label) {
  const id = hashId(label || `infra-${port}`);
  const n = new ChordNode(id, port, label);
  const bootstrapAddrs = aliveAddrs();
  n.start();
  if (bootstrapAddrs.length > 0) await n.join(bootstrapAddrs);
  nodes.set(port, n);
  return n;
}

function ringSnapshot() {
  return aliveNodes()
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((n) => ({
      id: n.id,
      port: n.port,
      label: n.label,
      successor: `${n.successor.id} @ ${n.successor.addr.port}`,
      predecessor: n.predecessor ? `${n.predecessor.id} @ ${n.predecessor.addr.port}` : null,
    }));
}

function fullStatus() {
  return {
    ring: ringSnapshot(),
    deadNodes: [...nodes.values()]
      .filter((n) => !n.alive)
      .map((n) => ({ port: n.port, label: n.label, id: n.id })),
    entities: [...entities.values()].map((e) => ({ name: e.name, id: e.id, port: e.port })),
  };
}

// ---------------------------------------------------------------------
// API — mỗi nút bấm trên giao diện web gọi đúng 1 endpoint bên dưới.
// ---------------------------------------------------------------------

app.get('/api/status', (req, res) => res.json(fullStatus()));

app.get('/api/fingers/:port', (req, res) => {
  const n = nodes.get(Number(req.params.port));
  if (!n || !n.alive) return res.status(404).json({ error: 'Không tìm thấy node còn sống ở port này.' });
  res.json({
    label: n.label,
    id: n.id,
    fingers: n.fingers.map((f, i) => ({ i, start: f.start, nodeId: f.node.id, nodePort: f.node.addr.port })),
    successorList: n.successorList.map((s) => `${s.id} @ ${s.addr.port}`),
  });
});

app.post('/api/add-node', async (req, res) => {
  try {
    const port = Number(req.body.port);
    if (!port || nodes.has(port)) {
      return res.status(400).json({ error: 'Port không hợp lệ hoặc đã được dùng.' });
    }
    const n = await addNode(port, `infra-${port}`);
    // Đợi một nhịp ngắn để vòng mạng bắt đầu nhận diện máy chủ mới trước
    // khi trả kết quả về cho người dùng — tránh thao tác tiếp theo quá sớm.
    await new Promise((r) => setTimeout(r, 700));
    res.json({ message: `Đã thêm máy chủ hạ tầng mới "${n.label}" (mã số ${n.id}) vào vòng mạng.` });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/kill', (req, res) => {
  const port = Number(req.body.port);
  const n = nodes.get(port);
  if (!n || !n.alive) return res.status(400).json({ error: 'Không tìm thấy máy chủ còn sống ở port này.' });
  n.stop();
  res.json({ message: `Đã mô phỏng máy chủ "${n.label}" (port ${port}) bị sập.` });
});

app.post('/api/spawn-entity', async (req, res) => {
  try {
    const { name, port } = req.body;
    if (!name || !port) return res.status(400).json({ error: 'Thiếu tên hoặc port.' });
    if (entities.has(name)) return res.status(400).json({ error: 'Tên này đã được dùng, hãy chọn tên khác.' });
    if (aliveAddrs().length === 0) return res.status(400).json({ error: 'Chưa có máy chủ hạ tầng nào đang sống.' });
    const e = new Entity(name, Number(port));
    e.start();
    const { owner, hops } = await e.register(aliveAddrs());
    entities.set(name, e);
    res.json({
      message: `Đã tạo "${name}" tại port ${port} và đăng ký vào hệ thống xong sau ${hops} bước tra cứu (lưu tại máy chủ ${owner.id} @ ${owner.addr.port}).`,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/move-entity', async (req, res) => {
  try {
    const { name, newPort } = req.body;
    const e = entities.get(name);
    if (!e) return res.status(400).json({ error: 'Không tìm thấy tên này.' });
    const { owner, hops } = await e.moveTo(Number(newPort), aliveAddrs());
    res.json({
      message: `"${name}" đã chuyển sang port ${newPort} (mã số định danh KHÔNG đổi). Cập nhật xong sau ${hops} bước, lưu tại máy chủ ${owner.id} @ ${owner.addr.port}.`,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/message', async (req, res) => {
  try {
    const { name, text } = req.body;
    if (!name) return res.status(400).json({ error: 'Thiếu tên người nhận.' });
    if (aliveAddrs().length === 0) return res.status(400).json({ error: 'Chưa có máy chủ hạ tầng nào đang sống.' });
    const id = hashId(name);
    const { value, owner, hops } = await dhtGet(aliveAddrs(), id);
    if (!value) return res.status(404).json({ error: `Không tìm thấy "${name}" nào đã đăng ký.` });
    const resp = await request('127.0.0.1', value.port, { type: 'MESSAGE', from: 'client', text: text || '(trống)' });
    res.json({
      message: `Tìm thấy "${name}" sau ${hops} bước tra cứu (bản ghi tại máy chủ ${owner.id} @ ${owner.addr.port}). Địa chỉ hiện tại: port ${value.port}.`,
      reply: resp.reply,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function bootstrap() {
  // Khởi tạo sẵn 4 máy chủ hạ tầng — đủ để thấy rõ cơ chế mà không rối.
  for (const port of [9001, 9002, 9003, 9004]) {
    await addNode(port, `infra-${port}`);
    await new Promise((r) => setTimeout(r, 150));
  }
  // Đợi vòng mạng "hội tụ" (các máy chủ tự khám phá lẫn nhau và nhân bản
  // dữ liệu dự phòng) trước khi cho phép thao tác — tránh trường hợp bấm
  // quá nhanh ngay lúc mới mở trang khi vòng mạng chưa ổn định hoàn toàn.
  await new Promise((r) => setTimeout(r, 3000));
}

const PORT = process.env.PORT || 3000;
bootstrap().then(() => {
  app.listen(PORT, () => {
    console.log(`Mini-DHT web app đang chạy tại http://localhost:${PORT}`);
  });
});
