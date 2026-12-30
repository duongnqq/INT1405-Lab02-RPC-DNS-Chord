# Hướng dẫn chạy nhanh — INT1405 Lab 02

Xem hướng dẫn đầy đủ, thông tin (A), mô tả đề bài (B), ảnh minh chứng và tóm tắt kiểm chứng tại [README.md](README.md).

## 3 lệnh chạy trực tiếp (từ thư mục gốc `lab2/`)

```bash
# 1. Phần RPC Client-Server Stub & Marshaling (Python, không cần cài thư viện)
python part1-rpc-stub/run_demo.py

# 2. Phần DNS Hierarchical Zone & Iterative/Recursive Trace (Python, không cần cài thư viện)
python part2-dns-zone/dns_resolver.py

# 3. Phần mở rộng Slide 38: Mini-DHT Chord (Node.js)
node chord-dht-lab/demo.js
```

*(Không bắt buộc chạy Web Dashboard trong `chord-dht-lab/server.js`.)*
