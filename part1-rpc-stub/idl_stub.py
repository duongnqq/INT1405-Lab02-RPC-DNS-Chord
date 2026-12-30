"""
Client Stub & Server Stub cho RPC (tuan thu dac ta calc.idl).

Minh hoa dung Slide 11-13 cua Lecture 02:
  - Client Stub dong goi (marshal) tham so thanh chuoi byte Big-Endian ('!')
  - Server Stub mo goi (unmarshal), kiem tra interface_id, goi ham local
  - Frame header: [4B total_len][4B interface_id][1B opcode][payload...]
"""

import hashlib
import os
import socket
import struct

IDL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "calc.idl")

# Tinh interface_id 32-bit tu chinh file dac ta calc.idl (giong UUID/version trong DCE RPC)
with open(IDL_PATH, "rb") as _f:
    _IDL_NORMALIZED = b"".join(_f.read().split())
INTERFACE_ID = int.from_bytes(hashlib.sha256(_IDL_NORMALIZED).digest()[:4], "big")

OP_ADD = 1
OP_PACK_PAYLOAD = 2
OP_MESSAGE = 3

# Khung header: total_len (uint32), interface_id (uint32), opcode (uint8)
FRAME_HEADER_FMT = "!IIB"
FRAME_HEADER_SIZE = struct.calcsize(FRAME_HEADER_FMT)


def _pack_string(s: str) -> bytes:
    raw = s.encode("utf-8")
    return struct.pack("!I", len(raw)) + raw


def _unpack_string(buf: bytes, offset: int):
    (length,) = struct.unpack_from("!I", buf, offset)
    offset += 4
    text = buf[offset : offset + length].decode("utf-8")
    return text, offset + length


def recv_exact(sock, n: int) -> bytes:
    data = bytearray()
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:
            raise ConnectionError("Ket noi bi dong truoc khi nhan du byte")
        data.extend(chunk)
    return bytes(data)


def build_frame(opcode: int, payload: bytes, iface_id: int = INTERFACE_ID) -> bytes:
    body_len = 4 + 1 + len(payload)  # interface_id + opcode + payload
    return struct.pack("!I", body_len) + struct.pack("!IB", iface_id, opcode) + payload


def recv_frame(sock):
    (body_len,) = struct.unpack("!I", recv_exact(sock, 4))
    body = recv_exact(sock, body_len)
    iface_id, opcode = struct.unpack_from("!IB", body, 0)
    payload = body[5:]
    return iface_id, opcode, payload, struct.pack("!I", body_len) + body


# ---------------------------------------------------------------------------
# Marshaling helpers theo dung chu ky trong calc.idl (Big-Endian '!')
# ---------------------------------------------------------------------------
def marshal_add_req(i: int, j: int, endian: str = "!") -> bytes:
    return struct.pack(f"{endian}ii", i, j)


def unmarshal_add_req(payload: bytes):
    return struct.unpack("!ii", payload)


def marshal_add_resp(result: int) -> bytes:
    return struct.pack("!i", result)


def unmarshal_add_resp(payload: bytes) -> int:
    return struct.unpack("!i", payload)[0]


def marshal_pack_payload_req(x: bytes, y: float, z: list[int], endian: str = "!") -> bytes:
    # Slide 13: char x; float y; int z[5];
    if len(x) != 1 or len(z) != 5:
        raise ValueError("pack_payload yeu cau char(1 byte) va mang int z[5]")
    return struct.pack(f"{endian}cf5i", x, y, *z)


def unmarshal_pack_payload_req(payload: bytes):
    unpacked = struct.unpack("!cf5i", payload)
    x = unpacked[0]
    y = unpacked[1]
    z = list(unpacked[2:])
    return x, y, z


def marshal_message_req(sender: str, text: str) -> bytes:
    return _pack_string(sender) + _pack_string(text)


def unmarshal_message_req(payload: bytes):
    sender, off = _unpack_string(payload, 0)
    text, off = _unpack_string(payload, off)
    return sender, text


def marshal_string_resp(value: str) -> bytes:
    return _pack_string(value)


def unmarshal_string_resp(payload: bytes) -> str:
    value, _ = _unpack_string(payload, 0)
    return value


def marshal_error_resp(msg: str) -> bytes:
    return _pack_string(msg)


# ---------------------------------------------------------------------------
# Client Stub: giao dien giong ham local, an toan bo socket + marshaling
# ---------------------------------------------------------------------------
class CalcClientStub:
    def __init__(self, host: str = "127.0.0.1", port: int = 50051):
        self.host = host
        self.port = port

    def _call(self, opcode: int, payload: bytes, iface_id: int = INTERFACE_ID, label: str = ""):
        frame = build_frame(opcode, payload, iface_id=iface_id)
        print(f"  [Client Stub] 2. Marshal ({label}) -> {len(frame)} bytes: {frame.hex(' ')}")
        with socket.create_connection((self.host, self.port), timeout=5) as sock:
            print(f"  [Client Stub] 3. Gui request qua TCP -> {self.host}:{self.port}", flush=True)
            sock.sendall(frame)
            resp_iface, resp_op, resp_payload, resp_raw = recv_frame(sock)
        print(f"  [Client Stub] 7. Nhan reply ({len(resp_raw)} bytes): {resp_raw.hex(' ')}")
        if resp_op == 0xFF:
            err_msg, _ = _unpack_string(resp_payload, 0)
            raise RuntimeError(f"RPC Server bao loi: {err_msg}")
        if resp_iface != INTERFACE_ID:
            raise RuntimeError(f"Sai interface_id phan hoi: {resp_iface:#x}")
        return resp_payload

    def add(self, i: int, j: int) -> int:
        print(f"  [Client Stub] 1. Goi thu tuc tu xa: add(i={i}, j={j})")
        payload = marshal_add_req(i, j, endian="!")
        resp = self._call(OP_ADD, payload, label="int32, int32 [Big-Endian]")
        result = unmarshal_add_resp(resp)
        print(f"  [Client Stub] 8. Unmarshal ket qua -> {result}")
        return result

    def pack_payload(self, x: bytes, y: float, z: list[int], endian: str = "!") -> int:
        mode = "Big-Endian '!'" if endian == "!" else "Little-Endian '<' (SAI DAC TA)"
        print(f"  [Client Stub] 1. Goi thu tuc: pack_payload(x={x!r}, y={y}, z={z}) [{mode}]")
        payload = marshal_pack_payload_req(x, y, z, endian=endian)
        resp = self._call(OP_PACK_PAYLOAD, payload, label=f"char, float32, int32[5] [{mode}]")
        result = unmarshal_add_resp(resp)
        print(f"  [Client Stub] 8. Unmarshal ket qua (tong z[5]) -> {result}")
        return result

    def message(self, sender: str, text: str) -> str:
        print(f"  [Client Stub] 1. Goi thu tuc: message(sender={sender!r}, text={text!r})")
        payload = marshal_message_req(sender, text)
        resp = self._call(OP_MESSAGE, payload, label="len+utf8, len+utf8")
        result = unmarshal_string_resp(resp)
        print(f"  [Client Stub] 8. Unmarshal ket qua -> {result!r}")
        return result


# ---------------------------------------------------------------------------
# Server Stub: nhan raw bytes, kiem tra interface_id, unmarshal, goi ham local
# ---------------------------------------------------------------------------
class CalcServerStub:
    def __init__(self, impl):
        self.impl = impl

    def dispatch_socket(self, conn: socket.socket, addr):
        iface_id, opcode, payload, raw = recv_frame(conn)
        print(f"  [Server Stub] 4. Nhan {len(raw)} bytes tu {addr[0]}:{addr[1]} | iface={iface_id:#010x} | opcode={opcode}", flush=True)

        if iface_id != INTERFACE_ID:
            err = marshal_error_resp(
                f"Interface ID mismatch: nhan {iface_id:#010x}, mong doi {INTERFACE_ID:#010x}"
            )
            conn.sendall(build_frame(0xFF, err))
            return

        try:
            if opcode == OP_ADD:
                i, j = unmarshal_add_req(payload)
                print(f"  [Server Stub] 5. Unmarshal add -> i={i}, j={j}", flush=True)
                res = self.impl.add(i, j)
                print(f"  [Server Stub] 6. Ket qua ham local add -> {res}", flush=True)
                conn.sendall(build_frame(OP_ADD, marshal_add_resp(res)))

            elif opcode == OP_PACK_PAYLOAD:
                x, y, z = unmarshal_pack_payload_req(payload)
                print(f"  [Server Stub] 5. Unmarshal pack_payload -> x={x!r}, y={y:.4f}, z={z}", flush=True)
                res = self.impl.pack_payload(x, y, z)
                print(f"  [Server Stub] 6. Ket qua ham local pack_payload (sum z) -> {res}", flush=True)
                conn.sendall(build_frame(OP_PACK_PAYLOAD, marshal_add_resp(res)))

            elif opcode == OP_MESSAGE:
                sender, text = unmarshal_message_req(payload)
                print(f"  [Server Stub] 5. Unmarshal message -> sender={sender!r}, text={text!r}", flush=True)
                res = self.impl.message(sender, text)
                print(f"  [Server Stub] 6. Ket qua ham local message -> {res!r}", flush=True)
                conn.sendall(build_frame(OP_MESSAGE, marshal_string_resp(res)))

            else:
                err = marshal_error_resp(f"Opcode khong hop le: {opcode}")
                conn.sendall(build_frame(0xFF, err))
        except Exception as exc:
            err = marshal_error_resp(f"Server stub error: {exc}")
            conn.sendall(build_frame(0xFF, err))
