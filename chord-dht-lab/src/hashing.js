const crypto = require('crypto');

// m = 16 bit -> không gian ID có 2^16 = 65536 giá trị.
// Bảng finger có đúng m = 16 mục -> đây chính là hệ số O(log N)
// (số bước nhảy tối đa tỉ lệ với m, tức log2 của kích thước không gian ID,
// và trong thực tế với N node đang tham gia thì số bước nhảy trung bình ~ log2(N)).
const M = 16;
const RING_SIZE = 2 ** M;

/**
 * Băm một chuỗi (tên logic) thành ID trên vòng Chord bằng SHA-1,
 * lấy 2 byte đầu rồi mod vào không gian ID.
 */
function hashId(str) {
  const digest = crypto.createHash('sha1').update(String(str)).digest();
  return digest.readUInt16BE(0) % RING_SIZE;
}

// Kiểm tra id có nằm trong khoảng (a, b] trên vòng tròn (có thể "vòng qua 0") hay không.
function inRangeOpenClosed(id, a, b) {
  if (a === b) return true; // chỉ có 1 node -> node đó chịu trách nhiệm toàn bộ vòng
  if (a < b) return id > a && id <= b;
  return id > a || id <= b;
}

// Kiểm tra id có nằm trong khoảng mở (a, b) hay không.
function inRangeOpen(id, a, b) {
  if (a === b) return id !== a;
  if (a < b) return id > a && id < b;
  return id > a || id < b;
}

module.exports = { M, RING_SIZE, hashId, inRangeOpenClosed, inRangeOpen };
