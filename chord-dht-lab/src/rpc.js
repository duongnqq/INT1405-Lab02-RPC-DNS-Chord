const net = require('net');
const readline = require('readline');

/**
 * Gửi 1 request qua TCP Socket thật tới host:port, chờ đúng 1 dòng JSON trả về.
 * Đây chính là cơ chế giao tiếp giữa các node được yêu cầu ở Step 1 (Sockets).
 */
function request(host, port, msg, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error(`TIMEOUT gọi ${host}:${port}`));
      }
    }, timeoutMs);

    socket.on('connect', () => {
      socket.write(JSON.stringify(msg) + '\n');
    });

    socket.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    const rl = readline.createInterface({ input: socket });
    // readline tự phát lại sự kiện 'error' của socket bên dưới lên chính nó;
    // nếu không ai lắng nghe, Node sẽ crash toàn bộ tiến trình ("Unhandled
    // 'error' event"). Ta đã tự xử lý lỗi ở socket.on('error') phía trên rồi
    // nên ở đây chỉ cần "nuốt" lại, không xử lý gì thêm.
    rl.on('error', () => {});
    rl.on('line', (line) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(line));
      } catch (e) {
        reject(e);
      } finally {
        socket.end();
      }
    });
  });
}

/**
 * Mở 1 TCP server thật, lắng nghe từng dòng JSON, gọi handler(msg) và trả JSON về.
 */
function createServer(port, handler) {
  const server = net.createServer((socket) => {
    const rl = readline.createInterface({ input: socket });
    rl.on('line', async (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (e) {
        return;
      }
      let resp;
      try {
        resp = await handler(msg);
      } catch (e) {
        resp = { ok: false, error: String((e && e.message) || e) };
      }
      try {
        socket.write(JSON.stringify(resp || { ok: true }) + '\n');
      } catch (e) {
        /* socket đã đóng, bỏ qua */
      }
    });
    socket.on('error', () => {});
  });
  server.listen(port, '127.0.0.1');
  return server;
}

module.exports = { request, createServer };
