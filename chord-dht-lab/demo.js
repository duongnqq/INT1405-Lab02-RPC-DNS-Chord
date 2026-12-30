const { ChordNode } = require('./src/chordNode');
const { Entity } = require('./src/entity');
const { hashId } = require('./src/hashing');
const { dhtGet } = require('./src/dhtClient');
const { request } = require('./src/rpc');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runDemo() {
  console.log('================================================================');
  console.log(' BÀI LAB 02: MINI-DHT REGISTRY & MESSAGING CLIENT (CHORD)');
  console.log(' Demo tự động kiểm thử toàn bộ yêu cầu đề bài');
  console.log('================================================================\n');

  const nodes = new Map();
  function aliveAddrs() {
    return [...nodes.values()].filter((n) => n.alive).map((n) => n.self.addr);
  }

  // BƯỚC 1: KHỞI TẠO VÒNG CHORD DHT (SOCKET TCP)
  console.log('> [BƯỚC 1 - Sockets]: Khởi động 5 node hạ tầng giao tiếp qua TCP Socket...');
  for (const port of [9001, 9002, 9003, 9004, 9005]) {
    const id = hashId(`infra-${port}`);
    const n = new ChordNode(id, port, `infra-${port}`);
    n.start();
    if (aliveAddrs().length > 0) {
      await n.join(aliveAddrs());
    }
    nodes.set(port, n);
    console.log(`  + Node infra-${port} (ID=${id}) lắng nghe tại 127.0.0.1:${port}`);
  }

  console.log('\n  Đang chờ vòng Chord ổn định và hội tụ đủ 16 mục Finger Table (~8 giây)...');
  await sleep(8000);

  console.log('\n> [BƯỚC 2 - Finger Table O(log N)]: Kiểm tra Finger Table của Node 9001:');
  const node9001 = nodes.get(9001);
  node9001.fingers.forEach((f, i) => {
    console.log(`  [Mục ${String(i).padStart(2)}] start=${String(f.start).padStart(5)} -> trỏ tới Node ID=${f.node.id} @ port ${f.node.addr.port}`);
  });
  console.log(`  Successor list dự phòng: [${node9001.successorList.map((s) => `${s.id}@${s.addr.port}`).join(', ')}]`);

  // BƯỚC 3: ĐĂNG KÝ THỰC THỂ (REGISTRY)
  console.log('\n> [BƯỚC 3 - Registry]: Tạo entity "alice" tại port 9101 và đăng ký vào DHT:');
  const alice = new Entity('alice', 9101);
  alice.start();
  const reg1 = await alice.register(aliveAddrs());
  console.log(`  [OK] "alice" (ID=${alice.id}) đã đăng ký thành công sau ${reg1.hops} bước nhảy.`);
  console.log(`  [OK] Node chịu trách nhiệm lưu trữ: Node ID=${reg1.owner.id} (port ${reg1.owner.addr.port})`);

  // BƯỚC 4: MESSAGING CLIENT (TRA CỨU & GỬI TIN NHẮN)
  console.log('\n> [BƯỚC 4 - Messaging Client]: Client tra cứu "alice" qua DHT và gửi tin nhắn:');
  const lookup1 = await dhtGet(aliveAddrs(), hashId('alice'));
  if (!lookup1.value || lookup1.value.port !== 9101) throw new Error('Sai port tra cứu bước 4');
  console.log(`  [OK] DHT phân giải tên "alice" -> Địa chỉ: ${lookup1.value.host}:${lookup1.value.port} (${lookup1.hops} bước nhảy)`);
  const resp1 = await request('127.0.0.1', lookup1.value.port, {
    type: 'MESSAGE',
    from: 'Bob',
    text: 'Xin chao Alice!',
  });
  if (!resp1.ok) throw new Error('Gửi tin bước 4 thất bại');
  console.log(`  [OK] Phản hồi từ Alice qua Socket: "${resp1.reply}"`);

  // BƯỚC 5: ĐỔI ĐỊA CHỈ IP/PORT (RELOCATION TRANSPARENCY)
  console.log('\n> [BƯỚC 5 - Relocation Transparency]: Alice đổi địa chỉ từ port 9101 sang 9201:');
  const moveRes = await alice.moveTo(9201, aliveAddrs());
  console.log(`  [OK] Alice đã chuyển sang port 9201 (ID=${alice.id} giữ nguyên không đổi).`);
  console.log(`  [OK] Đã cập nhật địa chỉ mới lên DHT sau ${moveRes.hops} bước nhảy.`);

  console.log('  Client gửi tin nhắn mới cho Alice (không cần biết trước port mới):');
  const lookup2 = await dhtGet(aliveAddrs(), hashId('alice'));
  if (!lookup2.value || lookup2.value.port !== 9201) throw new Error('Sai port tra cứu bước 5');
  console.log(`  [OK] DHT tra cứu "alice" -> Địa chỉ mới phát hiện: ${lookup2.value.host}:${lookup2.value.port} (${lookup2.hops} bước nhảy)`);
  const resp2 = await request('127.0.0.1', lookup2.value.port, {
    type: 'MESSAGE',
    from: 'Bob',
    text: 'Ban da chuyen nha thanh cong chua?',
  });
  if (!resp2.ok) throw new Error('Gửi tin bước 5 thất bại');
  console.log(`  [OK] Phản hồi từ Alice: "${resp2.reply}"`);

  // BƯỚC 6: CHỊU LỖI KHI CHÍNH NODE OWNER SẬP (FAULT TOLERANCE)
  console.log('\n> [BƯỚC 6 - Fault Tolerance]: Đánh sập CHÍNH node đang giữ bản ghi "alice":');
  const killPort = reg1.owner.addr.port;
  const deadNode = nodes.get(killPort);
  deadNode.stop();
  console.log(`  [X] Đã tắt node infra-${killPort} (ID=${deadNode.id})!`);
  console.log('  Client tra cứu NGAY LẬP TỨC (không chờ thủ công) — dhtGet tự retry + re-resolve sang successor dự phòng:');
  const lookup3 = await dhtGet(aliveAddrs(), hashId('alice'));
  if (!lookup3.value || lookup3.value.port !== 9201) throw new Error('Mất dữ liệu khi owner sập!');
  console.log(`  [OK] DHT vẫn tra cứu thành công "alice" -> port ${lookup3.value.port} tại node dự phòng ${lookup3.owner.id}@${lookup3.owner.addr.port} (${lookup3.hops} bước nhảy)`);
  const resp3 = await request('127.0.0.1', lookup3.value.port, {
    type: 'MESSAGE',
    from: 'Bob',
    text: `He thong van chay tot sau khi node owner ${killPort} chet!`,
  });
  if (!resp3.ok) throw new Error('Gửi tin bước 6 thất bại');
  console.log(`  [OK] Phản hồi từ Alice: "${resp3.reply}"`);

  // DỌN DẸP
  alice.stop();
  for (const n of nodes.values()) {
    if (n.alive) n.stop();
  }

  console.log('\n================================================================');
  console.log(' KẾT LUẬN: HỆ THỐNG ĐÃ VƯỢT QUA TOÀN BỘ YÊU CẦU ĐỀ BÀI:');
  console.log(' 1. [Sockets]: Giao tiếp TCP Socket thật giữa các node.');
  console.log(' 2. [Finger Table]: Bảng định tuyến O(log N) phân giải tên phẳng.');
  console.log(' 3. [Messaging Client]: Tra cứu và gửi nhận tin nhắn thành công.');
  console.log(' 4. [Relocation Transparency]: Nhắn tin tới đích dù IP/port thay đổi.');
  console.log(' 5. [Fault Tolerance]: Tự phục hồi và giữ dữ liệu khi node bị sập.');
  console.log('================================================================\n');
  process.exit(0);
}

runDemo().catch((err) => {
  console.error('Lỗi khi chạy demo:', err);
  process.exit(1);
});
