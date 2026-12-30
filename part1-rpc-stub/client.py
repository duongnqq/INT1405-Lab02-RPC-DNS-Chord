"""
RPC Client: goi thu tuc tu xa thong qua CalcClientStub.
Minh hoa:
  1. add(15, 27)                                     - Slide 11
  2. pack_payload(b'A', 3.5, [10,20,30,40,50])       - Slide 13 (dung Big-Endian)
  3. message("N23DCCN150", "Xin chao RPC")           - Chuoi UTF-8 co do dai
  4. pack_payload voi Little-Endian '<' (SAI dac ta) - chung minh Marshaling Chasm (Slide 13)
"""

from idl_stub import CalcClientStub, INTERFACE_ID

HOST = "127.0.0.1"
PORT = 50051


def run_client(host: str = HOST, port: int = PORT):
    stub = CalcClientStub(host, port)
    print(f"[RPC Client] Ket noi toi {host}:{port} | interface_id={INTERFACE_ID:#010x}\n")

    print("--- Test 1: add(15, 27) ---")
    k = stub.add(15, 27)
    assert k == 42, f"Ky vong 42, nhan {k}"
    print(f"=> KET QUA: 15 + 27 = {k} [PASS]\n")

    print("--- Test 2: pack_payload(b'A', 3.5, [10,20,30,40,50]) [Big-Endian dung] ---")
    total_ok = stub.pack_payload(b"A", 3.5, [10, 20, 30, 40, 50], endian="!")
    assert total_ok == 150, f"Ky vong 150, nhan {total_ok}"
    print(f"=> KET QUA: sum(z) = {total_ok} [PASS]\n")

    print("--- Test 3: message('N23DCCN150', 'Xin chao RPC!') ---")
    reply = stub.message("N23DCCN150", "Xin chao RPC!")
    print(f"=> KET QUA: {reply} [PASS]\n")

    print("--- Test 4: Demo loi Marshaling Chasm (Client Little-Endian '<' vs Server Big-Endian '!') ---")
    total_bad = stub.pack_payload(b"A", 3.5, [1, 2, 3, 4, 5], endian="<")
    assert total_bad != 15
    print(f"=> KET QUA BI LECH BYTE ORDER: ky vong 15, nhung server tinh ra {total_bad}!")
    print("   (Giai thich: Little-Endian '<' khac Big-Endian '!' -> float va int[5] bi doc sai hoan toan)\n")


if __name__ == "__main__":
    run_client()
