# INT1405 — Hệ thống Phân tán | Bài tập Chương 02 (Lecture 02)

## (A) Thông tin sinh viên & học phần

| Mục | Thông tin |
|---|---|
| **Trường / Khoa** | Khoa Công nghệ Thông tin 2, Học viện Công nghệ Bưu chính Viễn thông - Phân viện Thành phố Hồ Chí Minh |
| **Môn học phần** | INT1405 — Hệ thống Phân tán |
| **Họ và tên sinh viên** | Nguyễn Quốc Dương |
| **Mã sinh viên** | N23DCCN150 |
| **Email trường cung cấp** | `n23dccn150@student.ptithcm.edu.vn` |
| **Giảng viên hướng dẫn** | `lehathanh@ptithcm.edu.vn` |

---

## (B) Mô tả bài tập (Lecture 02 — Communication and Naming in Distributed Systems)

### 1. Đề bài theo Rubric môn học (100% — 10 điểm)

| Hạng mục | Nội dung |
|---|---|
| **Chương / Chủ đề** | Lecture 02 — Communication & Naming Lab (RPC / DNS) |
| **Công cụ gợi ý** | Python / C / Linux CLI (`dig`, BIND) |
| **Nhiệm vụ** | Configure a basic RPC client-server stub or test DNS hierarchical zone and record resolution. |
| **Sản phẩm nộp** | RPC stub or DNS zone config, query trace output, short verification summary. |
| **Thang điểm** | • **RPC Stub / DNS Zone Configuration (40%)**: Correctly configured RPC marshaling stub or DNS resource records (`A`, `NS`, `CNAME`).<br>• **Resolution & Query Trace Verification (40%)**: Demonstrated iterative/recursive resolution or end-to-end RPC call trace.<br>• **Short Lab Summary (20%)**: Concise explanation of naming/communication behavior observed. |

### 2. Đề bài bổ sung cuối slide giảng (`Lect02_Distributed_Communication_and_Naming.pdf` — Slide 38)

- **Review Diagnostics**:
  1. Why must RPC client and server stubs be compiled from the identical specification?
  2. Under what network conditions does MOM outperform RPC?
  3. Why does Chord DHT resolution scale logarithmically rather than linearly?
- **Lab Briefing**:
  - **Task**: Implement a mini-DHT registry and messaging client.
  - **Step 1**: Use Sockets/MPI to establish node communication.
  - **Step 2**: Build an $O(\log N)$ finger table for flat name resolution.
  - **Deliverable**: A fault-tolerant system where a client can discover and message a node even if its IP address changes.

> Repo này triển khai đầy đủ **cả 2 phần chính theo Rubric** (`part1-rpc-stub/`, `part2-dns-zone/` — Python thuần, không cần cài thêm thư viện) **và phần mở rộng theo Slide 38** (`chord-dht-lab/` — Node.js + TCP Socket), đơn giản và dễ kiểm tra.

---

## Cấu trúc thư mục

```text
.
├── README.md                          # Báo cáo chính (thông tin A, B, hướng dẫn chạy, tóm tắt, ảnh minh chứng)
├── .gitignore
├── screenshots/                       # Hình ảnh kết quả chạy thực tế
│   ├── 01_rpc_trace.png
│   ├── 02_dns_trace.png
│   └── 03_chord_dht_demo.png
├── part1-rpc-stub/                    # [Rubric] RPC Client-Server Stub & Binary Marshaling (Python)
│   ├── calc.idl                       # Đặc tả giao diện IDL duy nhất cho cả client & server
│   ├── idl_stub.py                    # Client Stub & Server Stub, Big-Endian marshaling ('!'), interface_id
│   ├── server.py                      # RPC Server lắng nghe TCP 127.0.0.1:50051
│   ├── client.py                      # RPC Client gọi từ xa + demo lỗi lệch endianness (Slide 13)
│   ├── run_demo.py                    # Chạy tự động server + client và lưu trace
│   └── rpc_trace.txt                  # Output trace thực tế
├── part2-dns-zone/                    # [Rubric] DNS Hierarchical Zone (BIND) & Resolution (Python UDP)
│   ├── zones/
│   │   ├── root.zone                  # Root zone (.) ủy quyền xuống vn.
│   │   ├── vn.zone                    # TLD zone (vn.) ủy quyền xuống ptithcm-lab.vn.
│   │   └── ptithcm-lab.vn.zone        # Authoritative zone (SOA, NS, A, CNAME)
│   ├── dns_resolver.py                # 4 UDP server + trace Iterative (RD=0), Recursive (RD=1), Cache Hit
│   └── dns_trace.txt                  # Output trace thực tế
└── chord-dht-lab/                     # [Slide 38] Mini-DHT Registry & Messaging Client (Chord, Node.js)
    ├── demo.js                        # Chạy tự động kiểm chứng đủ 5 yêu cầu Slide 38
    ├── orchestrator.js                # Giao diện CLI tương tác (tùy chọn)
    ├── src/                           # hashing.js, rpc.js, chordNode.js, dhtClient.js, entity.js
    └── chord_trace.txt                # Output trace thực tế
```

---

## Hướng dẫn cài đặt và chạy chương trình

### Yêu cầu môi trường
- **Python 3.10+** (không cần `pip install` bất kỳ thư viện ngoài nào — chỉ dùng stdlib: `socket`, `struct`, `hashlib`, `json`, `threading`).
- *(Tùy chọn cho phần mở rộng `chord-dht-lab/`)* **Node.js 18+**.

### Bước 1: Clone repository
```bash
git clone https://github.com/duongnqq/INT1405-Lab02-RPC-DNS-Chord.git
cd INT1405-Lab02-RPC-DNS-Chord
```

### Bước 2: Chạy Phần 1 — RPC Client-Server Stub & Marshaling (Python)
```bash
python part1-rpc-stub/run_demo.py
```
Chương trình tự khởi động RPC Server trên `127.0.0.1:50051`, chạy 4 kịch bản kiểm thử từ Client Stub (`add`, `pack_payload` đúng Big-Endian, `message` UTF-8, và `pack_payload` sai Little-Endian để minh họa *Marshaling Chasm*), in full trace 8 bước kèm byte hex trên dây mạng và lưu vào `part1-rpc-stub/rpc_trace.txt`.

*(Hoặc chạy tách 2 terminal: Terminal 1 chạy `python part1-rpc-stub/server.py`, Terminal 2 chạy `python part1-rpc-stub/client.py`.)*

### Bước 3: Chạy Phần 2 — DNS Hierarchical Zone & Resolution (Python + BIND zone files)
```bash
python part2-dns-zone/dns_resolver.py
```
Chương trình đọc 3 file zone chuẩn BIND (`root.zone`, `vn.zone`, `ptithcm-lab.vn.zone`), mở 4 UDP server thật trên localhost (`15300` Root, `15301` TLD `.vn`, `15302` Authoritative, `15303` Local Recursive Resolver), chạy lần lượt:
- **Test 1**: Iterative Resolution (`RD=0`) cho `portal.ptithcm-lab.vn` (`CNAME → www.ptithcm-lab.vn → A 203.0.113.10`).
- **Test 2**: Recursive Resolution (`RD=1`, Cold Cache) qua Local Resolver.
- **Test 3**: Recursive Resolution (`RD=1`, Warm Cache — `CACHE HIT`, 0 truy vấn upstream).
- **Test 4**: Kiểm chứng bản ghi `NS`, `SOA`, `A` và trường hợp `NXDOMAIN`.

Kết quả được in ra console và lưu vào `part2-dns-zone/dns_trace.txt`.

> **Ghi chú dữ liệu mẫu DNS**: Các địa chỉ IP trong `zones/*.zone` (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`) thuộc dải thử nghiệm chuẩn RFC 5737, chỉ phục vụ mô phỏng cục bộ.

### Bước 4 (Bổ sung Slide 38): Chạy Mini-DHT Chord Registry & Messaging Client
```bash
node chord-dht-lab/demo.js
```
Chương trình tự khởi tạo 5 node Chord giao tiếp qua TCP Socket thật, chờ hội tụ đủ 16 mục finger table, đăng ký `alice`, gửi tin nhắn, đổi port `9101 → 9201` (Relocation Transparency), rồi tắt **chính node owner** đang giữ bản ghi `alice` để kiểm chứng cơ chế chịu lỗi (Replication + Retry + Re-resolve sang successor dự phòng).

*(Lưu ý: Web Dashboard trong `chord-dht-lab/server.js` chỉ là tùy chọn làm thêm, đề bài không yêu cầu. Nếu muốn gõ lệnh CLI thủ công thì chạy `node chord-dht-lab/orchestrator.js`.)*

---

## Ảnh chụp màn hình kết quả chạy thực tế

> *(Ảnh dưới đây được kết xuất trực tiếp từ output thực tế lưu trong các file `*_trace.txt` sau khi chạy 3 lệnh trên.)*

### 1. Phần 1 — End-to-End RPC Call Trace & Marshaling (`part1-rpc-stub/run_demo.py`)
![RPC Trace](screenshots/01_rpc_trace.png)

### 2. Phần 2 — DNS Zone & Iterative/Recursive Trace (`part2-dns-zone/dns_resolver.py`)
![DNS Trace](screenshots/02_dns_trace.png)

### 3. Phần 3 (Slide 38) — Chord Mini-DHT Demo (`chord-dht-lab/demo.js`)
![Chord DHT Demo](screenshots/03_chord_dht_demo.png)

---

## Short Lab Summary (Tóm tắt kiểm chứng — 20% Rubric)

1. **RPC Client-Server Stub & Marshaling (`part1-rpc-stub/`)**:
   - Cả client và server cùng dùng chung đặc tả `calc.idl` (hash SHA-256 thành `interface_id = 0x3747b330`) và định dạng mạng **Big-Endian (`!`)**. Nhờ đó ứng dụng gọi `stub.add(15, 27)` giống như gọi hàm cục bộ, trong khi toàn bộ đóng gói byte, gửi/nhận TCP và giải mã đều được ẩn trong stub.
   - Ở **Test 4**, khi client cố tình đóng gói theo Little-Endian (`<`) trong khi server giải mã theo Big-Endian (`!`), giá trị `y = 3.5` và mảng `z = [1, 2, 3, 4, 5]` bị đọc lệch thành `y = 0.0000` và `z = [16777216, 33554432, 50331648, 67108864, 83886080]`, cho tổng `251658240` thay vì `15`. Điều này chứng minh trực tiếp hiện tượng **Parameter Marshaling Chasm** (Slide 13): nếu hai stub không tuân thủ cùng đặc tả wire format thì dữ liệu bị hỏng ngay ở runtime.

2. **DNS Hierarchical Zone & Resolution (`part2-dns-zone/`)**:
   - Quá trình phân giải luôn bắt đầu từ một điểm neo cố định (*Closure Mechanism* — Slide 33) là **Root Server (.)**, đi qua ủy quyền `NS` kèm *glue record* `A` (`AA=0` ở máy chủ cha) xuống **TLD (.vn)** rồi tới **Authoritative (`ptithcm-lab.vn.`)** (`AA=1`).
   - Khi tra cứu bản ghi bí danh `portal.ptithcm-lab.vn.` (`CNAME → www.ptithcm-lab.vn.`), resolver phải đi tiếp chuỗi tên canonical để lấy địa chỉ `A 203.0.113.10` (tổng cộng **6 truy vấn** khi cache rỗng).
   - **Iterative (`RD=0`)** giảm tải cho máy chủ nhưng client phải tự thực hiện đủ 6 truy vấn. **Recursive (`RD=1`)** chỉ cần 1 truy vấn từ client; ở lần hỏi lặp lại (**Test 3**), Local Resolver trả lời ngay từ bộ nhớ đệm (`CACHE HIT`, **0 truy vấn upstream**, TTL còn `599s`), minh họa rõ lợi ích caching của phân giải đệ quy (Slide 34). Các bản ghi `NS`, `SOA`, `A` và trạng thái `NXDOMAIN` cho tên không tồn tại đều hoạt động đúng chuẩn RFC 1034.

3. **Mini-DHT Chord (Bổ sung Slide 38 — `chord-dht-lab/`)**:
   - Định danh phẳng dùng hàm băm SHA-1 (`Name → ID → Address`) giúp tách rời danh tính logic khỏi địa chỉ mạng. Khi entity `alice` đổi port từ `9101` sang `9201`, `ID = 21035` giữ nguyên nên client chỉ cần tra cứu lại DHT là gửi được tin nhắn tới địa chỉ mới (*Relocation Transparency*).
   - Bảng *finger table* gồm `M = 16` mục rút ngắn độ phức tạp định tuyến về $O(\log N)$ bước nhảy. Khi chính node owner giữ bản ghi `alice` (`22028@9003`) bị tắt đột ngột, cơ chế sao lưu sang `successorList` cùng logic `retry + re-resolve` trong `dhtGet()` giúp tra cứu tự động chuyển sang node dự phòng (`25202@9002`) và giữ nguyên dữ liệu.

---

## Trả lời 3 câu hỏi Review Diagnostics (Slide 38)

1. **Vì sao client stub và server stub của RPC phải được biên dịch từ cùng một đặc tả (specification)?**  
   Để hai bên hiểu luồng byte mạng theo đúng cùng thứ tự tham số, kiểu dữ liệu, độ dài và quy ước byte order (*Big-Endian vs Little-Endian*), tránh lỗi đọc lệch dữ liệu ở runtime như đã kiểm chứng thực tế ở **Test 4** (`15` biến thành `251658240`).

2. **MOM vượt trội hơn RPC trong điều kiện mạng nào?**  
   Khi độ trễ mạng cao hoặc không ổn định (WAN, di động), bên nhận không online liên tục, tải đột biến (*burst load*), hoặc hệ thống cần khớp nối lỏng theo không gian và thời gian (*Asynchronous + Persistent queue*), vì sender không bị block chờ phản hồi và message không bị mất khi receiver tạm thời offline.

3. **Vì sao độ phức tạp tra cứu của Chord DHT là $O(\log N)$ thay vì $O(N)$?**  
   Mỗi node lưu bảng finger gồm `m` mục trỏ tới vị trí `(id + 2^i) mod 2^m`. Ở mỗi bước nhảy, `closestPrecedingNode()` chọn finger xa nhất còn nằm trước đích, giúp giảm ít nhất **một nửa** khoảng cách còn lại trên vòng (*interval halving*), tương tự tìm kiếm nhị phân trên vòng phân tán.
