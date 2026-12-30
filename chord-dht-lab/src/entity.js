const { createServer } = require('./rpc');
const { hashId } = require('./hashing');
const { dhtPut } = require('./dhtClient');

/**
 * Một Entity đại diện cho "danh tính" logic (vd: "alice"). Theo đúng
 * "Taxonomy of Entity Location" trong slide:
 *   Name (con người dùng, vd "alice") --hash--> ID (cố định, không đổi)
 *   ID --tra cứu DHT--> Address (IP:port hiện tại, CÓ THỂ ĐỔI)
 * Khi entity "di chuyển" (đổi IP/port), ID không đổi — chỉ có bản ghi
 * Address trong DHT được cập nhật lại.
 */
class Entity {
  constructor(name, port) {
    this.name = name;
    this.id = hashId(name);
    this.host = '127.0.0.1';
    this.port = port;
    this.server = null;
    this.messages = [];
  }

  start() {
    this.server = createServer(this.port, (msg) => {
      if (msg.type === 'MESSAGE') {
        const entry = { from: msg.from || 'ẩn danh', text: msg.text, at: new Date().toISOString() };
        this.messages.push(entry);
        return { ok: true, reply: `${this.name} đã nhận: "${msg.text}"` };
      }
      if (msg.type === 'PING') return { ok: true };
      return { ok: false, error: 'UNKNOWN_TYPE' };
    });
  }

  stop() {
    if (this.server) this.server.close();
  }

  currentValue() {
    return { host: this.host, port: this.port, name: this.name };
  }

  // Đăng ký (hoặc cập nhật) bản ghi (ID -> Address hiện tại) vào DHT.
  async register(candidateAddrs) {
    return dhtPut(candidateAddrs, this.id, this.currentValue());
  }

  // Mô phỏng đổi IP/port: đóng socket cũ, mở socket mới, đăng ký lại CÙNG ID.
  async moveTo(newPort, candidateAddrs) {
    this.stop();
    this.port = newPort;
    this.start();
    return this.register(candidateAddrs);
  }
}

module.exports = { Entity };
