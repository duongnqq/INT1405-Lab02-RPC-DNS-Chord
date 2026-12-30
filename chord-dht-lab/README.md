# Bài Lab: Mini-DHT Registry & Messaging Client (Chord)

INT1405 — Hệ Phân Tán, Lecture 02: "Communication and Naming in Distributed
Systems". Đây là bài triển khai đầy đủ cho phần **Synthesis & Practical
Assignment** ở cuối slide, gồm 2 phần: trả lời 3 câu hỏi ôn tập, và code
thật cho "Lab Briefing".

> ⚡ **HƯỚNG DẪN CHẠY NHANH:**
> - **Demo tự động (Khuyên dùng)**: `npm run demo` (Kiểm thử tự động toàn bộ yêu cầu đề bài).
> - **Dòng lệnh tương tác (CLI)**: `npm run cli` (Gõ lệnh thủ công trong Terminal).
> - **Giao diện Web (Tùy chọn)**: `npm start` -> Mở `http://localhost:3000`.
> 
> Chi tiết xem tại: [HUONG_DAN_CHAY.md](../HUONG_DAN_CHAY.md)

---

## PHẦN 1 — Trả lời Review Diagnostics

### 1. Vì sao client stub và server stub của RPC phải được biên dịch từ cùng một đặc tả (specification)?

RPC tồn tại để tạo ra "ảo giác" rằng gọi hàm ở máy khác giống hệt gọi hàm
cục bộ. Ảo giác đó chỉ đứng vững nếu hai bên **hiểu message theo đúng cùng
một cách** — cùng thứ tự tham số, cùng kiểu dữ liệu, cùng quy ước đóng gói
(marshaling) thành byte. Slide "The Parameter Marshaling Chasm" minh họa rõ:
client ở máy little-endian gói `char x; float y; int z[5]` thành một luồng
byte tuyến tính; nếu server ở máy big-endian tự viết code giải mã theo suy
đoán riêng của nó (không dùng đúng cùng bộ quy tắc), nó sẽ đọc sai vị trí
từng trường — dữ liệu nhận được là byte rác có cấu trúc khác hoàn toàn.

IDL (Interface Definition Language) giải quyết vấn đề này bằng cách làm
**một** đặc tả duy nhất mô tả chữ ký thủ tục (tên, số tham số, kiểu từng
tham số), rồi trình biên dịch IDL sinh ra **cả hai** stub (client & server)
từ đúng đặc tả đó. Vì cả hai stub cùng "học" quy tắc đóng gói/mở gói từ một
nguồn duy nhất, chúng luôn đồng bộ: client đóng gói theo thứ tự nào, server
mở gói đúng theo thứ tự đó — bất kể hai máy có kiến trúc byte-order hay biểu
diễn ký tự khác nhau ra sao (Big-Endian vs Little-Endian, ASCII vs EBCDIC).

Nếu hai stub được viết tay riêng lẻ (không từ cùng một đặc tả), chỉ cần một
lập trình viên đổi thứ tự tham số hoặc thêm một trường ở một phía mà quên
cập nhật phía kia, hệ thống sẽ "biên dịch được nhưng chạy sai" — loại lỗi
nguy hiểm nhất vì không bị bắt lúc build, chỉ lộ ra lúc runtime dưới dạng dữ
liệu bị đọc lệch.

### 2. MOM vượt trội hơn RPC trong điều kiện mạng nào?

Nhìn vào ma trận "Decoupling Space & Time": RPC nằm ở góc *Synchronous +
Transient* — bên gửi bị **block** chờ phản hồi, và message bị **hủy** nếu
bên nhận không online. MOM (Message-Oriented Middleware) nằm ở góc
*Asynchronous + Persistent* — hàng đợi (queue) giữ message tới khi được lấy
ra, sender và receiver **không cần chạy cùng lúc**.

MOM vượt trội RPC rõ rệt trong các điều kiện mạng sau:

- **Độ trễ cao hoặc không ổn định (mạng WAN, vệ tinh, di động)**: RPC block
  bên gửi trong suốt round-trip; nếu độ trễ lớn hoặc dao động mạnh, toàn hệ
  thống "đứng chờ". MOM cho sender `put` vào queue rồi tiếp tục làm việc
  khác ngay — độ trễ mạng không còn nằm trên đường tới hạn (critical path).
- **Bên nhận không đảm bảo luôn online (kết nối gián đoạn, thiết bị di động
  ngủ/thức không định kỳ)**: RPC giả định người nhận đang chạy và sẵn sàng
  trả lời ngay; nếu không, request bị mất hoặc timeout. MOM lưu message
  "up to minutes/hours" trong hàng đợi trung gian, nên bên nhận offline tạm
  thời không làm mất dữ liệu.
- **Cần khớp nối lỏng (loose coupling) về không gian và thời gian**: khi hệ
  thống có nhiều thành phần độc lập, thay đổi độc lập theo lịch khác nhau
  (ví dụ kiến trúc microservices, tích hợp hệ thống cũ - EAI), RPC tạo phụ
  thuộc trực tiếp point-to-point còn MOM qua message broker cho phép thêm/
  bớt thành phần mà không ảnh hưởng các bên còn lại — đúng như slide "The
  Message Broker as Translator" mô tả việc dịch giữa mainframe cũ (EBCDIC)
  và web app hiện đại (JSON) mà không bên nào cần biết bên kia tồn tại.
- **Tải đột biến (burst load)**: hàng đợi hấp thụ (buffer) các đợt tải cao
  thay vì để bên nhận bị quá tải ngay lập tức như khi nhận trực tiếp qua RPC.

Ngược lại, khi mạng ổn định, độ trễ thấp, và logic nghiệp vụ cần biết ngay
kết quả để quyết định bước tiếp theo (ví dụ `k = add(i,j)` rồi dùng `k` liền
sau đó), RPC vẫn là lựa chọn tự nhiên hơn vì mô hình lập trình đơn giản, và
không phải trả chi phí duy trì hàng đợi/broker.

### 3. Vì sao độ phức tạp tra cứu (resolution) của Chord DHT là logarithmic (O(log N)) chứ không phải linear (O(N))?

Nếu không có finger table, một node muốn tìm ai chịu trách nhiệm cho một ID
sẽ phải đi từng bước một qua con trỏ `successor` — mỗi bước chỉ nhảy được
đúng 1 vị trí kế tiếp trên vòng, nên trong trường hợp xấu phải đi qua gần
hết N node: đó là O(N).

Chord tránh điều này bằng **bảng finger** gồm đúng *m* mục (slide "Distributed
Hash Tables: The Chord Ring" minh họa với node 4: các mục 2^0, 2^1, 2^2,
... nhảy tới 5, 12, 20, 28, 36...). Mục thứ *i* trong bảng finger của một
node trỏ tới node chịu trách nhiệm cho vị trí `(id + 2^i) mod 2^m` trên vòng.
Vì các khoảng nhảy tăng theo lũy thừa của 2 (1, 2, 4, 8, 16, ...), mỗi lần
tra cứu chọn finger xa nhất mà vẫn còn nằm trước đích (`closestPrecedingNode`)
sẽ luôn đi được **ít nhất phân nửa khoảng cách còn lại** trên vòng tới đích.

Cụ thể: gọi d là khoảng cách còn lại tới ID cần tìm. Sau một bước nhảy dùng
finger phù hợp, khoảng cách còn lại giảm xuống dưới d/2 (vì luôn tồn tại
một finger nằm trong nửa sau của khoảng cách còn lại, theo đúng chứng minh
gốc của Chord — "finger interval halving"). Khoảng cách ban đầu tối đa là
2^m (toàn bộ không gian ID), nên số bước cần để khoảng cách giảm về 0 (hay
về đúng 1 node) là số lần chia đôi 2^m, tức log_2(2^m) = m bước trong
trường hợp xấu nhất. Với N node đang tham gia thực tế (thường N <= 2^m),
kỳ vọng số bước nhảy là O(log N) vì phần lớn các mục finger trỏ tới cùng
một vài node thật khi N nhỏ, còn khi N tiến gần 2^m thì cận trên tiến
về O(m) = O(log(2^m)) — bản chất là "chia đôi tìm kiếm" (giống binary
search) áp trên một cấu trúc vòng phân tán, thay vì dò tuyến tính từng phần
tử một như danh sách liên kết.

Đây chính là lý do trong code của bài lab, `fingers[i].start = (id + 2^i) mod
2^m` — mỗi lần `message <name>`, số "bước nhảy" in ra console chính là minh
chứng thực nghiệm cho O(log N) này (xem phần demo bên dưới).

---

## PHẦN 2 — Lab Briefing: cài đặt Mini-DHT Registry & Messaging Client

### Kiến trúc & ánh xạ tới bài giảng

| Khái niệm trong slide | Cài đặt trong code |
|---|---|
| **Name → ID → Address** (The Taxonomy of Entity Location) | `Entity`: `name` (con người đọc được) → `id = hashId(name)` (cố định, không đổi) → `{host, port}` (địa chỉ hiện tại, **đổi được**) |
| **Sockets** (Step 1) | `src/rpc.js`: giao tiếp node-to-node qua TCP Socket thật (`net.createServer`, `net.createConnection`), không mô phỏng |
| **Chord Ring + Finger table O(log N)** (Step 2) | `src/chordNode.js`: mỗi node có đúng `M=16` mục finger, `closestPrecedingNode()` chọn bước nhảy xa nhất |
| **Flat naming / DHT** | `STORE` / `GET` trong `ChordNode.handle()` — registry key-value phân tán trên vòng |
| **Fault-tolerant system** (Deliverable) | `successorList` (r=3 bản sao) + `replicate()` khi `STORE` + `stabilize()`/`promoteNextSuccessor()` tự hồi phục khi node chết |
| **Relocation Transparency** (client discover/message dù IP đổi) | `Entity.moveTo()`: đóng socket cũ, mở socket mới, **đăng ký lại cùng ID** — client tra cứu lại DHT sẽ luôn thấy địa chỉ mới nhất |

### Vì sao hệ thống chịu lỗi (fault-tolerant) thật, không phải nói suông

Khi một entity `STORE` một bản ghi, node chịu trách nhiệm (owner) không chỉ
lưu cục bộ mà còn đẩy bản sao sang **toàn bộ successor list** của nó (mặc
định 2 bản sao dự phòng, tổng cộng 3 nơi giữ dữ liệu). Theo tính chất của
Chord, nếu owner chết, node kế nhiệm hợp lệ **chính là** một trong các
successor đó — tức nơi kế nhiệm vốn đã có sẵn dữ liệu từ trước, không cần
"phục hồi" gì cả. Đây là lý do khi bạn `kill` một node hạ tầng rồi lập tức
`message` một entity đang đăng ký ở đó, hệ thống vẫn trả lời đúng ngay (đã
kiểm chứng thực tế ở phần Test bên dưới).

Song song đó, `stabilize()` chạy mỗi ~1 giây trên mọi node để phát hiện
successor/predecessor đã chết (qua lỗi Socket thật — `ECONNREFUSED`) và tự
sửa lại vòng bằng `successorList` dự phòng — đúng nguyên lý "feedback
control loop" (Monitor → Analyze → Act) trong bài giảng trước.

---

## Cách chạy — chỉ cần trình duyệt, không cần gõ lệnh

```bash
npm install
npm start
```

Đợi khoảng 4 giây (chương trình tự khởi tạo 4 máy chủ hạ tầng và chờ chúng
"làm quen" với nhau), rồi mở trình duyệt vào:

```
http://localhost:3000
```

Toàn bộ thao tác đều bằng **nút bấm và ô nhập liệu** trên trang web:

1. **Mục 1 (Các máy chủ hạ tầng)** — xem danh sách "tổng đài", bấm **"Làm
   sập"** để mô phỏng 1 tổng đài hỏng, hoặc **"+ Thêm máy chủ hạ tầng"** để
   thêm tổng đài mới. Bấm **"Xem bảng tra cứu"** để thấy finger table.
2. **Mục 2 (Người dùng)** — nhập tên + port rồi bấm **"+ Tạo người dùng"**
   để tạo một "người dùng" mới (giống đăng ký 1 người vào danh bạ). Có thể
   nhập port mới rồi bấm **"Đổi"** để mô phỏng người đó đổi địa chỉ.
3. **Mục 3 (Gửi tin nhắn)** — nhập tên người nhận + nội dung rồi bấm
   **"Gửi"**. Hệ thống tự tìm địa chỉ mới nhất rồi gửi tin trực tiếp.
4. **Nhật ký hoạt động** — mọi kết quả, kể cả số "bước nhảy" khi tra cứu,
   được ghi lại ở đây bằng tiếng Việt dễ hiểu.

Trang tự làm mới trạng thái mỗi 4 giây, không cần bấm F5.

### Kịch bản đề xuất để thấy rõ nhất tính năng chịu lỗi

1. Tạo người dùng "alice" ở port 9101, bấm Gửi thử 1 tin.
2. Đổi port của "alice" sang 9201, gửi tin lại — vẫn nhận được dù đổi địa chỉ.
3. Bấm "Làm sập" một máy chủ hạ tầng bất kỳ.
4. Gửi tin cho "alice" lần nữa — vẫn nhận được bình thường, vì dữ liệu đã có
   sẵn bản sao ở máy chủ khác từ trước (xem giải thích ở trên).

### Nếu vẫn muốn dùng terminal (tùy chọn, không bắt buộc)

Bản dòng lệnh (CLI) cũ vẫn còn, dùng để tham khảo thêm nếu cần:
```bash
npm run cli
```

### Đã kiểm thử thực tế

Đã thử kịch bản khó nhất: tạo người dùng, đổi địa chỉ, rồi **làm sập 2 máy
chủ hạ tầng liên tiếp ngay lập tức** (không chờ) — tin nhắn vẫn gửi đến nơi
đúng cả 3 lần thử, không lỗi.

## Giới hạn đã biết (để minh bạch, không "giấu lỗi")

- `M = 16` (không gian ID 65536 giá trị) — đủ cho vài chục node demo trên
  1 máy; không nhằm mô phỏng DHT thật với hàng triệu node.
- Bảng finger hội tụ **dần** sau vài giây (mỗi chu kỳ `fixFingers` chỉ sửa
  1 mục, đúng thuật toán gốc Chord) — mới `add-node` xong, gọi `fingers`
  ngay có thể thấy nhiều mục vẫn trỏ về chính nó; đợi thêm vài giây sẽ thấy
  bảng "chín" hơn.
- Không có bảo mật (không mã hóa, không xác thực) — đúng phạm vi bài lab
  là tập trung vào cơ chế định tuyến & chịu lỗi, không phải bảo mật mạng.
- Toàn bộ node/entity chạy trong **1 tiến trình Node.js**, giao tiếp qua
  TCP Socket thật tới `127.0.0.1` với các port khác nhau — đúng yêu cầu
  "Use Sockets to establish node communication", chỉ khác là để demo dễ
  quản lý trên 1 máy thay vì nhiều máy vật lý (đổi `127.0.0.1` thành IP
  thật ở `chordNode.js`/`entity.js` là chạy được trên nhiều máy không cần
  sửa logic).
- Trang web (`server.js` + `public/`) chỉ là lớp giao diện gọi lại đúng
  logic Chord trong `src/` — không viết lại thuật toán, nên mọi giải thích
  ở PHẦN 2 phía trên vẫn đúng nguyên vẹn.
