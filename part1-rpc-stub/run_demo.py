"""
Chay tu dong RPC Server + RPC Client trong 1 lenh duy nhat
va luu output trace thuc te vao rpc_trace.txt.
"""

import io
import os
import sys
import threading
import contextlib

# Dam bao import duoc cac module cung thu muc du chay tu bat ky cwd nao
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from server import serve, HOST, PORT
from client import run_client


class Tee(io.TextIOBase):
    def __init__(self, *streams):
        self.streams = streams
        self.lock = threading.Lock()

    def write(self, data):
        with self.lock:
            for s in self.streams:
                s.write(data)
                s.flush()
        return len(data)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    buf = io.StringIO()
    tee = Tee(sys.stdout, buf)

    ready = threading.Event()
    with contextlib.redirect_stdout(tee):
        print("================================================================")
        print(" INT1405 LAB 02 - PART 1: RPC CLIENT-SERVER STUB & MARSHALING")
        print(" Sinh vien: Nguyen Quoc Duong | MSSV: N23DCCN150")
        print("================================================================\n")

        t = threading.Thread(
            target=serve,
            kwargs={"host": HOST, "port": PORT, "max_requests": 4, "ready_event": ready},
            daemon=True,
        )
        t.start()
        ready.wait(timeout=3)
        print()
        run_client(HOST, PORT)
        t.join(timeout=3)
        print("================================================================")
        print(" HOAN THANH END-TO-END RPC CALL TRACE")
        print("================================================================")

    trace_path = os.path.join(BASE_DIR, "rpc_trace.txt")
    with open(trace_path, "w", encoding="utf-8") as f:
        f.write(buf.getvalue())
    print("\n[Da luu trace vao: part1-rpc-stub/rpc_trace.txt]")


if __name__ == "__main__":
    main()
