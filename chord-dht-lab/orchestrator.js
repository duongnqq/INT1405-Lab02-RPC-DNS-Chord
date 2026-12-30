const readline = require('readline');
const { ChordNode } = require('./src/chordNode');
const { Entity } = require('./src/entity');
const { hashId } = require('./src/hashing');
const { dhtGet } = require('./src/dhtClient');
const { request } = require('./src/rpc');

const nodes = new Map(); // port -> ChordNode (node hạ tầng DHT)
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
  if (bootstrapAddrs.length > 0) {
    await n.join(bootstrapAddrs);
  }
  nodes.set(port, n);
  console.log(`+ Node hạ tầng "${n.label}" (id=${n.id}) tham gia ring tại port ${port}.`);
}

function printRing() {
  const alive = aliveNodes().slice().sort((a, b) => a.id - b.id);
  if (alive.length === 0) {
    console.log('Ring rỗng.');
    return;
  }
  console.log('Ring hiện tại (sắp theo ID, chiều kim đồng hồ 0 -> 65535):');
  alive.forEach((n) => {
    console.log(
      `  id=${String(n.id).padStart(5)}  port=${n.port}  ${n.label}` +
        `   successor=${n.successor.id}@${n.successor.addr.port}` +
        `   predecessor=${n.predecessor ? n.predecessor.id + '@' + n.predecessor.addr.port : '(chưa có)'}`
    );
  });
}

function printFingers(port) {
  const n = nodes.get(port);
  if (!n || !n.alive) {
    console.log('Không có node sống ở port này.');
    return;
  }
  console.log(`Finger table của ${n.label} (id=${n.id}) — có ${n.fingers.length} mục (O(log N)):`);
  n.fingers.forEach((f, i) => {
    console.log(`  [${String(i).padStart(2)}] start=${String(f.start).padStart(5)}  -> node id=${f.node.id} @ port ${f.node.addr.port}`);
  });
  console.log(`  successor list (dự phòng chịu lỗi): [${n.successorList.map((s) => s.id + '@' + s.addr.port).join(', ')}]`);
}

function printStatus() {
  console.log('Node hạ tầng DHT:');
  for (const n of nodes.values()) {
    console.log(`  ${n.alive ? '[SỐNG]' : '[CHẾT]'} ${n.label}  id=${n.id}  port=${n.port}`);
  }
  console.log('Entity đã đăng ký:');
  if (entities.size === 0) console.log('  (chưa có)');
  for (const e of entities.values()) {
    console.log(`  "${e.name}"  id=${e.id}  đang lắng nghe tại 127.0.0.1:${e.port}`);
  }
}

function printHelp() {
  console.log(`
Lệnh khả dụng:
  ring                            hiện vòng ring hiện tại (mỗi node + successor/predecessor)
  fingers <port>                  hiện finger table O(log N) của 1 node hạ tầng
  add-node <port>                 thêm 1 node hạ tầng DHT mới, tự join vào ring
  kill <port>                     mô phỏng node hạ tầng ở port đó bị sập đột ngột
  status                          liệt kê node sống/chết & các entity đã đăng ký
  spawn-entity <name> <port>      tạo 1 "người dùng"/thực thể, đăng ký (tên -> địa chỉ) vào DHT
  move-entity <name> <newport>    mô phỏng entity đổi IP/port, tự đăng ký lại (ID không đổi)
  message <name> <nội dung...>    tra cứu DHT theo tên rồi gửi tin nhắn trực tiếp tới entity đó
  help                            hiện lại danh sách lệnh này
  exit                            thoát chương trình
`);
}

async function main() {
  console.log('=== Mini-DHT Registry & Messaging Client (Chord) — INT1405 Lab 02 ===\n');

  for (const port of [9001, 9002, 9003, 9004, 9005]) {
    await addNode(port, `infra-${port}`);
    await new Promise((r) => setTimeout(r, 150));
  }
  console.log('\nĐang chờ vòng ring ổn định (stabilize)...');
  await new Promise((r) => setTimeout(r, 2500));
  printRing();
  printHelp();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'dht> ' });
  rl.prompt();

  // Dùng "for await" thay vì rl.on('line', async ...) để đảm bảo xử lý TỪNG
  // lệnh một cách tuần tự — nếu dùng sự kiện 'line' thông thường, khi stdin
  // không phải TTY (vd đọc từ file/pipe), readline sẽ bắn hết các dòng gần
  // như đồng thời và các lệnh async sẽ chạy chồng lên nhau, sai kết quả.
  for await (const line of rl) {
    const [cmd, ...args] = line.trim().split(/\s+/);
    try {
      switch (cmd) {
        case '':
          break;
        case 'help':
          printHelp();
          break;
        case 'ring':
          printRing();
          break;
        case 'fingers':
          printFingers(Number(args[0]));
          break;
        case 'add-node':
          await addNode(Number(args[0]), `infra-${args[0]}`);
          break;
        case 'kill': {
          const port = Number(args[0]);
          const n = nodes.get(port);
          if (n && n.alive) {
            n.stop();
            console.log(`x Node ${n.label} (port ${port}) đã bị "kill" — mô phỏng sự cố thật (đóng socket, dừng mọi tác vụ).`);
          } else {
            console.log('Không tìm thấy node còn sống ở port này.');
          }
          break;
        }
        case 'status':
          printStatus();
          break;
        case 'spawn-entity': {
          const [name, portStr] = args;
          if (!name || !portStr) { console.log('Dùng: spawn-entity <name> <port>'); break; }
          const port = Number(portStr);
          const e = new Entity(name, port);
          e.start();
          const { owner, hops } = await e.register(aliveAddrs());
          entities.set(name, e);
          console.log(`+ Entity "${name}" (id=${e.id}) lắng nghe tại port ${port}.`);
          console.log(`  Đăng ký vào DHT xong sau ${hops} bước nhảy — node chịu trách nhiệm: ${owner.id}@${owner.addr.port}.`);
          break;
        }
        case 'move-entity': {
          const [name, newPortStr] = args;
          const e = entities.get(name);
          if (!e) { console.log('Không tìm thấy entity.'); break; }
          const { owner, hops } = await e.moveTo(Number(newPortStr), aliveAddrs());
          console.log(`~ Entity "${name}" đã chuyển sang port ${newPortStr} (mô phỏng đổi IP/port).`);
          console.log(`  ID vẫn giữ nguyên (${e.id}). Đăng ký lại xong sau ${hops} bước nhảy tại node ${owner.id}@${owner.addr.port}.`);
          break;
        }
        case 'message': {
          const [name, ...rest] = args;
          const text = rest.join(' ') || '(trống)';
          if (!name) { console.log('Dùng: message <name> <nội dung>'); break; }
          const id = hashId(name);
          const { value, owner, hops } = await dhtGet(aliveAddrs(), id);
          if (!value) { console.log(`Không tìm thấy "${name}" nào đã đăng ký trong DHT.`); break; }
          console.log(`  Tra cứu "${name}" (id=${id}) xong sau ${hops} bước nhảy DHT — bản ghi tại node ${owner.id}@${owner.addr.port}.`);
          console.log(`  Địa chỉ hiện tại của "${name}": 127.0.0.1:${value.port}`);
          const resp = await request('127.0.0.1', value.port, { type: 'MESSAGE', from: 'client', text });
          console.log(`  -> Phản hồi từ "${name}": ${resp.reply}`);
          break;
        }
        case 'exit':
          console.log('Tạm biệt!');
          process.exit(0);
        default:
          console.log(`Lệnh không hợp lệ: "${cmd}". Gõ "help" để xem danh sách lệnh.`);
      }
    } catch (err) {
      console.log('Lỗi: ' + (err && err.message ? err.message : err));
    }
    try {
      rl.prompt();
    } catch {}
  }
  process.exit(0);
}

main();
