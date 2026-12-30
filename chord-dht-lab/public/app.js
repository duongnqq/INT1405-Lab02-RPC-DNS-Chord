const logEl = document.getElementById('log');
let fingersOpenFor = null;

function log(text, kind) {
  const line = document.createElement('div');
  line.className = kind || '';
  const time = new Date().toLocaleTimeString('vi-VN');
  line.textContent = `[${time}] ${text}`;
  logEl.prepend(line);
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra.');
  return data;
}

async function refresh() {
  try {
    const status = await api('GET', '/api/status');
    renderRing(status.ring, status.deadNodes);
    renderEntities(status.entities);
    if (fingersOpenFor) await loadFingers(fingersOpenFor);
  } catch (e) {
    log('Không tải được trạng thái: ' + e.message, 'err');
  }
}

function renderRing(ring, dead) {
  const tbody = document.querySelector('#ringTable tbody');
  tbody.innerHTML = '';
  ring.forEach((n) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${n.label}</td>
      <td>${n.id}</td>
      <td>${n.port}</td>
      <td>${n.successor}</td>
      <td><button class="danger" onclick="killNode(${n.port})">Làm sập</button></td>
    `;
    tbody.appendChild(tr);
  });
  dead.forEach((n) => {
    const tr = document.createElement('tr');
    tr.style.opacity = 0.5;
    tr.innerHTML = `<td>${n.label}</td><td>${n.id}</td><td>${n.port}</td><td colspan="2">đã sập</td>`;
    tbody.appendChild(tr);
  });
}

function renderEntities(entities) {
  const tbody = document.querySelector('#entityTable tbody');
  tbody.innerHTML = '';
  if (entities.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="color:#9ca3af">Chưa có người dùng nào.</td></tr>';
    return;
  }
  entities.forEach((e) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${e.name}</td>
      <td>${e.id}</td>
      <td>${e.port}</td>
      <td>
        <input type="number" id="move-${e.name}" placeholder="port mới" style="width:90px" />
        <button class="small" onclick="moveEntity('${e.name}')">Đổi</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function addNode() {
  const port = document.getElementById('addNodePort').value;
  if (!port) return log('Hãy nhập port cho máy chủ mới.', 'err');
  try {
    const r = await api('POST', '/api/add-node', { port: Number(port) });
    log(r.message, 'ok');
    document.getElementById('addNodePort').value = '';
    await refresh();
  } catch (e) {
    log(e.message, 'err');
  }
}

async function killNode(port) {
  try {
    const r = await api('POST', '/api/kill', { port });
    log(r.message, 'ok');
    await refresh();
  } catch (e) {
    log(e.message, 'err');
  }
}

async function spawnEntity() {
  const name = document.getElementById('entityName').value.trim();
  const port = document.getElementById('entityPort').value;
  if (!name || !port) return log('Hãy nhập đủ tên và port.', 'err');
  try {
    const r = await api('POST', '/api/spawn-entity', { name, port: Number(port) });
    log(r.message, 'ok');
    document.getElementById('entityName').value = '';
    document.getElementById('entityPort').value = '';
    await refresh();
  } catch (e) {
    log(e.message, 'err');
  }
}

async function moveEntity(name) {
  const input = document.getElementById(`move-${name}`);
  const newPort = input.value;
  if (!newPort) return log('Hãy nhập port mới.', 'err');
  try {
    const r = await api('POST', '/api/move-entity', { name, newPort: Number(newPort) });
    log(r.message, 'ok');
    await refresh();
  } catch (e) {
    log(e.message, 'err');
  }
}

async function sendMessage() {
  const name = document.getElementById('msgName').value.trim();
  const text = document.getElementById('msgText').value;
  if (!name) return log('Hãy nhập tên người nhận.', 'err');
  try {
    const r = await api('POST', '/api/message', { name, text });
    log(r.message, 'ok');
    log(`  -> Phản hồi: ${r.reply}`, 'ok');
  } catch (e) {
    log(e.message, 'err');
  }
}

async function loadFingers(port) {
  try {
    const r = await api('GET', `/api/fingers/${port}`);
    const box = document.getElementById('fingersBox');
    const lines = [
      `Bảng tra cứu (finger table) của "${r.label}" (mã số ${r.id}) — ${r.fingers.length} mục:`,
      ...r.fingers.map((f) => `  [${f.i}] điểm bắt đầu=${f.start}  ->  trỏ tới máy chủ ${f.nodeId} (port ${f.nodePort})`),
      ``,
      `Danh sách dự phòng (nếu máy chủ này sập, dùng để chịu lỗi): ${r.successorList.join(', ')}`,
    ];
    box.textContent = lines.join('\n');
  } catch (e) {
    log('Không lấy được bảng tra cứu: ' + e.message, 'err');
  }
}

function toggleFingers() {
  const box = document.getElementById('fingersBox');
  if (!box.classList.contains('hidden')) {
    box.classList.add('hidden');
    fingersOpenFor = null;
    return;
  }
  const firstRow = document.querySelector('#ringTable tbody tr');
  if (!firstRow) return log('Chưa có máy chủ nào để xem.', 'err');
  const port = Number(firstRow.children[2].textContent);
  fingersOpenFor = port;
  box.classList.remove('hidden');
  loadFingers(port);
}

refresh();
setInterval(refresh, 4000); // tự cập nhật định kỳ, không cần bấm F5
log('Đã kết nối tới hệ thống. Vòng mạng ban đầu đang được khởi tạo...', 'ok');
