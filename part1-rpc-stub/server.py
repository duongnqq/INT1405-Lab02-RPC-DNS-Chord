"""
RPC Server: cai dat cac thu tuc local va lang nghe TCP socket thong qua CalcServerStub.
"""

import socket
from idl_stub import CalcServerStub, INTERFACE_ID

HOST = "127.0.0.1"
PORT = 50051


class CalcServiceImpl:
    def add(self, i: int, j: int) -> int:
        return i + j

    def pack_payload(self, x: bytes, y: float, z: list[int]) -> int:
        # Ham local tra ve tong mang z[5] de de kiem chung sai lech khi sai endianness
        return sum(z)

    def message(self, sender: str, text: str) -> str:
        return f"ACK from server: da nhan tin tu {sender} -> \"{text}\""


def serve(host: str = HOST, port: int = PORT, max_requests: int = 0, ready_event=None):
    stub = CalcServerStub(CalcServiceImpl())
    count = 0
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server_sock:
        server_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server_sock.bind((host, port))
        server_sock.listen(5)
        print(f"[RPC Server] Dang lang nghe tai {host}:{port} | interface_id={INTERFACE_ID:#010x}")
        if ready_event:
            ready_event.set()
        while True:
            conn, addr = server_sock.accept()
            with conn:
                try:
                    stub.dispatch_socket(conn, addr)
                except Exception as exc:
                    print(f"[RPC Server] Loi xu ly request tu {addr}: {exc}")
            count += 1
            if max_requests and count >= max_requests:
                break


if __name__ == "__main__":
    serve()
