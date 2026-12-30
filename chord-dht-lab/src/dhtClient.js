const { request } = require('./rpc');
const { M } = require('./hashing');

/**
 * Tra cứu ID theo kiểu ITERATIVE (không đệ quy): mỗi vòng lặp là ĐÚNG MỘT
 * bước nhảy mạng thật (một request/response Socket thật). Nhờ finger table,
 * số bước nhảy này là O(log N) thay vì O(N) nếu phải dò tuần tự từng node.
 */
async function iterativeFindSuccessor(startAddr, id, maxHops = M + 10) {
  let addr = startAddr;
  let hops = 0;
  while (hops < maxHops) {
    const resp = await request(addr.host, addr.port, { type: 'FIND_SUCCESSOR_LOCAL', id });
    hops += 1;
    if (resp.done) return { node: resp.successor, hops };
    addr = resp.next;
  }
  throw new Error('Vượt quá số bước nhảy tối đa khi tra cứu (ring có thể chưa ổn định)');
}

async function withRetry(fn, attempts = 4, delayMs = 400) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

/**
 * Tra cứu với NHIỀU địa chỉ node hạ tầng ứng viên (để chịu lỗi): nếu một
 * ứng viên (hoặc một chặng giữa đường) chết, thử ứng viên khác; nếu tất cả
 * đều thất bại, đợi một nhịp ổn định (stabilize) rồi thử lại.
 */
async function iterativeFindSuccessorMulti(candidateAddrs, id, attempts = 4, delayMs = 400) {
  return withRetry(async () => {
    let lastErr;
    for (const addr of candidateAddrs) {
      try {
        return await iterativeFindSuccessor(addr, id);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Không có node hạ tầng nào phản hồi');
  }, attempts, delayMs);
}

async function dhtPut(candidateAddrs, key, value) {
  return withRetry(async () => {
    const { node, hops } = await iterativeFindSuccessorMulti(candidateAddrs, key, 1, 0);
    await request(node.addr.host, node.addr.port, { type: 'STORE', key, value });
    return { owner: node, hops };
  }, 6, 400);
}

async function dhtGet(candidateAddrs, key) {
  return withRetry(async () => {
    const { node, hops } = await iterativeFindSuccessorMulti(candidateAddrs, key, 1, 0);
    const resp = await request(node.addr.host, node.addr.port, { type: 'GET', key });
    return { value: resp.value, owner: node, hops };
  }, 6, 400);
}

module.exports = { iterativeFindSuccessor, iterativeFindSuccessorMulti, dhtPut, dhtGet, withRetry };
