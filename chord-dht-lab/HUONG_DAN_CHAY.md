# HƯỚNG DẪN CHẠY BÀI LAB 02: CHORD MINI-DHT & MESSAGING CLIENT

> **Môn học:** Hệ thống phân tán (Distributed Systems) - INT1405  
> **Chủ đề:** Communication and Naming in Distributed Systems  

---

## ⚡ CÁCH 1: CHẠY DEMO TỰ ĐỘNG (KHUYÊN DÙNG - ĐƠN GIẢN NHẤT)
Không cần thao tác gì thêm, một lệnh duy nhất sẽ tự động chạy và kiểm chứng **100% tất cả yêu cầu đề bài** (Sockets, Finger Table O(log N), Đăng ký thực thể, Gửi tin nhắn, Đổi IP/Port, Đánh sập node chịu lỗi):

1. Mở PowerShell / Terminal tại thư mục này (`chord-dht-lab`):
   ```bash
   npm install
   npm run demo
   ```
2. Màn hình sẽ chạy tự động 6 bước kiểm thử và in kết quả chi tiết từng bước.

---

## 💻 CÁCH 2: CHẠY DÒNG LỆNH CLI TƯƠNG TÁC (TỰ GÕ LỆNH)
Dành cho việc demo trực tiếp từng lệnh trong terminal:

1. Chạy lệnh:
   ```bash
   npm run cli
   ```
2. Đợi ~2 giây cho vòng Chord khởi động và ổn định, sau đó bạn có thể gõ các lệnh:
   - `ring` : Xem trạng thái các node trên vòng Chord.
   - `fingers 9001` : Xem Finger Table $O(\log N)$ của node port 9001.
   - `spawn-entity alice 9101` : Tạo người dùng Alice ở port 9101 và đăng ký lên DHT.
   - `message alice Xin chao` : Tra cứu địa chỉ Alice qua DHT rồi gửi tin nhắn qua Socket.
   - `move-entity alice 9201` : Đổi địa chỉ của Alice sang port 9201 (mô phỏng đổi IP).
   - `message alice Gui lai sau khi doi port` : Tra cứu lại và gửi tin nhắn đến địa chỉ mới.
   - `kill 9002` : Đánh sập node 9002 (mô phỏng sự cố).
   - `message alice He thong van song` : Kiểm tra tin nhắn vẫn đến đích thành công.
   - `exit` : Thoát chương trình.

---

## 🌐 CÁCH 3: CHẠY GIAO DIỆN WEB DASHBOARD (TÙY CHỌN)
*(Lưu ý: Đề bài không bắt buộc làm Web, đây là tính năng bổ trợ trực quan nếu muốn bấm chuột)*:

1. Chạy lệnh:
   ```bash
   npm start
   ```
2. Mở trình duyệt vào địa chỉ: `http://localhost:3000`
3. Bạn có thể bấm nút thêm node, làm sập node, tạo người dùng, đổi port và gửi tin nhắn trực tiếp trên giao diện web.

---

## 📚 TRẢ LỜI 3 CÂU HỎI LÝ THUYẾT (REVIEW DIAGNOSTICS)
Nội dung trả lời chi tiết 3 câu hỏi ôn tập trong slide (Về RPC Stubs, MOM vs RPC, và ĐPT Chord $O(\log N)$) đã được trình bày đầy đủ trong file:
👉 [README.md](file:///c:/Users/PC/OneDrive/Máy tính/Hệ thống phân tán/lab2/chord-dht-lab/README.md)
