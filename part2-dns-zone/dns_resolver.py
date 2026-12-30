"""
INT1405 - Distributed Systems - Lecture 02 (Part 2: DNS Zone & Name Resolution)

Doc cac file zone chuan BIND (SOA, NS, A, CNAME), khoi chay 4 may chu DNS
giao tiep qua UDP Socket thuc te tren localhost:
  - Root Server (.)                      : 127.0.0.1:15300
  - TLD Server (vn.)                     : 127.0.0.1:15301
  - Authoritative (ptithcm-lab.vn.)      : 127.0.0.1:15302
  - Local Recursive Resolver (co cache)  : 127.0.0.1:15303

Minh hoa dung Slide 33-34 (Lecture 02):
  1. Iterative Resolution (RD=0) - Client tu theo tung referral tu Root -> TLD -> Auth
  2. Recursive Resolution (RD=1, Cold Cache) - Local Resolver tra cuu thay va luu cache
  3. Recursive Resolution (RD=1, Warm Cache) - Cache Hit (0 truy van upstream)
  4. Kiem chung cac loai ban ghi: A, CNAME, NS, SOA va truong hop NXDOMAIN
"""

import contextlib
import io
import json
import os
import re
import socket
import sys
import threading
import time

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ZONES_DIR = os.path.join(BASE_DIR, "zones")

ROOT_ADDR = ("127.0.0.1", 15300)
TLD_ADDR = ("127.0.0.1", 15301)
AUTH_ADDR = ("127.0.0.1", 15302)
LOCAL_RESOLVER_ADDR = ("127.0.0.1", 15303)

# Bang anh xa IP mo phong (RFC 5737) -> dia chi UDP localhost
IP_TO_UDP = {
    "192.0.2.1": ROOT_ADDR,
    "192.0.2.53": TLD_ADDR,
    "198.51.100.10": AUTH_ADDR,
}


def normalize_fqdn(name: str) -> str:
    name = name.strip().lower()
    if not name.endswith("."):
        name += "."
    return name


def parse_bind_zone(filepath: str):
    """Parser gon nhe cho file zone BIND: $ORIGIN, $TTL, SOA, NS, A, CNAME."""
    with open(filepath, "r", encoding="utf-8") as f:
        raw_lines = f.readlines()

    # Bo comment ';' va gop cac dong SOA nhieu dong (...)
    cleaned = []
    in_parens = False
    buf = ""
    for line in raw_lines:
        line = line.split(";", 1)[0].strip()
        if not line:
            continue
        if "(" in line and ")" not in line:
            in_parens = True
            buf = line.replace("(", " ")
            continue
        if in_parens:
            if ")" in line:
                buf += " " + line.replace(")", " ")
                cleaned.append(" ".join(buf.split()))
                buf = ""
                in_parens = False
            else:
                buf += " " + line
            continue
        cleaned.append(line)

    origin = "."
    default_ttl = 300
    records = []  # list of dicts: {name, ttl, rtype, value}
    last_name = None

    for line in cleaned:
        if line.upper().startswith("$ORIGIN"):
            origin = normalize_fqdn(line.split()[1])
            continue
        if line.upper().startswith("$TTL"):
            default_ttl = int(line.split()[1])
            continue

        tokens = line.split()
        # Xac dinh owner name (neu co)
        if tokens[0].upper() == "IN":
            owner = last_name or origin
            idx = 0
        else:
            raw_owner = tokens[0]
            if raw_owner == "@":
                owner = origin
            elif raw_owner.endswith("."):
                owner = normalize_fqdn(raw_owner)
            else:
                owner = normalize_fqdn(f"{raw_owner}.{origin}")
            last_name = owner
            idx = 1

        ttl = default_ttl
        if tokens[idx].isdigit():
            ttl = int(tokens[idx])
            idx += 1
        if tokens[idx].upper() == "IN":
            idx += 1

        rtype = tokens[idx].upper()
        rdata_tokens = tokens[idx + 1 :]
        if rtype == "SOA":
            value = " ".join(rdata_tokens)
        elif rtype in ("NS", "CNAME"):
            target = rdata_tokens[0]
            if target.endswith("."):
                value = normalize_fqdn(target)
            else:
                value = normalize_fqdn(f"{target}.{origin}")
        elif rtype == "A":
            value = rdata_tokens[0]
        else:
            continue

        records.append({"name": owner, "ttl": ttl, "type": rtype, "value": value})

    return origin, records


class DNSZoneServer:
    """May chu DNS uy quyen (Root / TLD / Authoritative) lang nghe UDP."""

    def __init__(self, role: str, addr: tuple[str, int], zone_file: str):
        self.role = role
        self.addr = addr
        self.origin, self.records = parse_bind_zone(zone_file)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind(addr)
        self.sock.settimeout(0.2)
        self.running = False
        self.thread = None

    def start(self):
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False
        if self.thread:
            self.thread.join(timeout=1)
        self.sock.close()

    def _loop(self):
        while self.running:
            try:
                data, client_addr = self.sock.recvfrom(4096)
            except socket.timeout:
                continue
            except OSError:
                break
            req = json.loads(data.decode("utf-8"))
            resp = self.handle_query(req["name"], req["type"])
            self.sock.sendto(json.dumps(resp).encode("utf-8"), client_addr)

    def _glue_for(self, ns_name: str):
        return [
            r for r in self.records if r["name"] == ns_name and r["type"] == "A"
        ]

    def handle_query(self, qname: str, qtype: str):
        qname = normalize_fqdn(qname)
        qtype = qtype.upper()

        # 1. Kiem tra uy quyen (delegation) xuong zone con dai nhat truoc
        #    (dung chuan RFC 1034: parent server chi tra referral AA=0, khong
        #    tu nhan la authoritative cho zone con nhu ptithcm-lab.vn. NS).
        delegations = []
        for r in self.records:
            if r["type"] == "NS" and r["name"] != self.origin:
                if qname == r["name"] or qname.endswith("." + r["name"]):
                    delegations.append(r)
        if delegations:
            max_len = max(len(r["name"]) for r in delegations)
            ns_recs = [r for r in delegations if len(r["name"]) == max_len]
            additional = []
            for ns in ns_recs:
                additional.extend(self._glue_for(ns["value"]))
            return {
                "server": self.role,
                "status": "NOERROR",
                "AA": False,
                "answers": [],
                "authority": ns_recs,
                "additional": additional,
            }

        # 2. Tim cau tra loi truc tiep (exact match) trong chinh zone nay
        exact = [r for r in self.records if r["name"] == qname and r["type"] == qtype]
        if exact:
            return {
                "server": self.role,
                "status": "NOERROR",
                "AA": True,
                "answers": exact,
                "authority": [],
                "additional": [],
            }

        # 3. Neu co CNAME cho qname (va client khong hoi CNAME truc tiep)
        if qtype != "CNAME":
            cname = [r for r in self.records if r["name"] == qname and r["type"] == "CNAME"]
            if cname:
                return {
                    "server": self.role,
                    "status": "NOERROR",
                    "AA": True,
                    "answers": cname,
                    "authority": [],
                    "additional": [],
                }

        # 4. Khong tim thay -> NXDOMAIN
        return {
            "server": self.role,
            "status": "NXDOMAIN",
            "AA": True,
            "answers": [],
            "authority": [],
            "additional": [],
        }


def udp_query(addr: tuple[str, int], name: str, qtype: str, rd: int = 0):
    payload = json.dumps({"name": name, "type": qtype, "RD": rd}).encode("utf-8")
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.settimeout(2.0)
        s.sendto(payload, addr)
        data, _ = s.recvfrom(4096)
    return json.loads(data.decode("utf-8"))


def iterative_resolve(qname: str, qtype: str, indent: str = "  "):
    """Client (hoac Local Resolver) tu gui tung truy van RD=0 theo referral."""
    qname = normalize_fqdn(qname)
    qtype = qtype.upper()
    hops = 0
    collected_answers = []
    current_target = qname
    visited_cnames = set()

    while True:
        server_addr = ROOT_ADDR
        while True:
            hops += 1
            resp = udp_query(server_addr, current_target, qtype, rd=0)
            srv_label = f"{resp['server']} ({server_addr[0]}:{server_addr[1]})"
            print(f"{indent}[Hop {hops}] Query {current_target} {qtype} (RD=0) -> {srv_label}")

            if resp["answers"]:
                ans = resp["answers"][0]
                collected_answers.extend(resp["answers"])
                print(
                    f"{indent}         <- Answer (AA={int(resp['AA'])}, TTL={ans['ttl']}): "
                    f"{ans['name']} {ans['type']} {ans['value']}"
                )
                # Neu gap CNAME thi tiep tuc tra cuu ten canonical
                if ans["type"] == "CNAME" and qtype != "CNAME":
                    if ans["value"] in visited_cnames:
                        return "SERVFAIL", collected_answers, hops
                    visited_cnames.add(ans["value"])
                    current_target = ans["value"]
                    print(f"{indent}         -> Theo doi CNAME: {ans['name']} -> {current_target}")
                    break
                return resp["status"], collected_answers, hops

            if resp["authority"] and resp["additional"]:
                ns_rec = resp["authority"][0]
                glue = resp["additional"][0]
                next_ip = glue["value"]
                print(
                    f"{indent}         <- Referral: {ns_rec['name']} NS {ns_rec['value']} "
                    f"(Glue A: {next_ip})"
                )
                if next_ip not in IP_TO_UDP:
                    return "SERVFAIL", collected_answers, hops
                server_addr = IP_TO_UDP[next_ip]
                continue

            print(f"{indent}         <- Status: {resp['status']} (khong co ban ghi)")
            return resp["status"], collected_answers, hops


class LocalRecursiveResolver:
    """May chu phan giai de quy cuc bo (co TTL cache), lang nghe UDP."""

    def __init__(self, addr: tuple[str, int]):
        self.addr = addr
        self.cache = {}  # (name, type) -> (status, answers, expire_at)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind(addr)
        self.sock.settimeout(0.2)
        self.running = False
        self.thread = None

    def start(self):
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False
        if self.thread:
            self.thread.join(timeout=1)
        self.sock.close()

    def _loop(self):
        while self.running:
            try:
                data, client_addr = self.sock.recvfrom(4096)
            except socket.timeout:
                continue
            except OSError:
                break
            req = json.loads(data.decode("utf-8"))
            qname = normalize_fqdn(req["name"])
            qtype = req["type"].upper()
            key = (qname, qtype)
            now = time.time()

            if key in self.cache and self.cache[key][2] > now:
                status, answers, expire_at = self.cache[key]
                rem_ttl = max(0, int(expire_at - now))
                resp = {
                    "server": "Local Recursive Resolver",
                    "cache_hit": True,
                    "remaining_ttl": rem_ttl,
                    "upstream_hops": 0,
                    "status": status,
                    "answers": answers,
                }
            else:
                status, answers, hops = iterative_resolve(qname, qtype, indent="      ")
                ttl = min((a["ttl"] for a in answers), default=60)
                if status == "NOERROR" and answers:
                    self.cache[key] = (status, answers, now + ttl)
                resp = {
                    "server": "Local Recursive Resolver",
                    "cache_hit": False,
                    "remaining_ttl": ttl if answers else 0,
                    "upstream_hops": hops,
                    "status": status,
                    "answers": answers,
                }
            self.sock.sendto(json.dumps(resp).encode("utf-8"), client_addr)


class Tee(io.TextIOBase):
    def __init__(self, *streams):
        self.streams = streams

    def write(self, data):
        for s in self.streams:
            s.write(data)
            s.flush()
        return len(data)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    buf = io.StringIO()
    tee = Tee(sys.stdout, buf)

    root = DNSZoneServer("Root Server (.)", ROOT_ADDR, os.path.join(ZONES_DIR, "root.zone"))
    tld = DNSZoneServer("TLD Server (vn.)", TLD_ADDR, os.path.join(ZONES_DIR, "vn.zone"))
    auth = DNSZoneServer(
        "Authoritative (ptithcm-lab.vn.)",
        AUTH_ADDR,
        os.path.join(ZONES_DIR, "ptithcm-lab.vn.zone"),
    )
    local_res = LocalRecursiveResolver(LOCAL_RESOLVER_ADDR)

    for s in (root, tld, auth, local_res):
        s.start()

    try:
        with contextlib.redirect_stdout(tee):
            print("================================================================")
            print(" INT1405 LAB 02 - PART 2: DNS HIERARCHICAL ZONE & RESOLUTION")
            print(" Sinh vien: Nguyen Quoc Duong | MSSV: N23DCCN150")
            print("================================================================\n")

            print("[1] Da nap thanh cong cac file zone chuan BIND (SOA, NS, A, CNAME):")
            for srv in (root, tld, auth):
                types = sorted({r["type"] for r in srv.records})
                print(
                    f"  - {srv.role:<32} @ {srv.addr[0]}:{srv.addr[1]} | "
                    f"{len(srv.records)} records ({', '.join(types)})"
                )
            print()

            print("--- Test 1: Iterative Resolution (RD=0) cho portal.ptithcm-lab.vn (CNAME -> A) ---")
            st, ans, hops = iterative_resolve("portal.ptithcm-lab.vn", "A")
            assert st == "NOERROR" and ans[-1]["value"] == "203.0.113.10"
            print(f"=> KET QUA: {st}, IP cuoi = {ans[-1]['value']}, client thuc hien {hops} truy van [PASS]\n")

            print("--- Test 2: Recursive Resolution (RD=1, Cold Cache) qua Local Resolver ---")
            print("  [Client] Gui 1 truy van duy nhat (RD=1) -> Local Resolver (127.0.0.1:15303)")
            r1 = udp_query(LOCAL_RESOLVER_ADDR, "portal.ptithcm-lab.vn", "A", rd=1)
            assert r1["status"] == "NOERROR" and not r1["cache_hit"]
            print(
                f"  [Client] <- Nhan ket qua sau {r1['upstream_hops']} truy van upstream "
                f"(cache_hit={r1['cache_hit']}, TTL={r1['remaining_ttl']}s): "
                f"{r1['answers'][-1]['value']} [PASS]\n"
            )

            print("--- Test 3: Recursive Resolution (RD=1, Warm Cache) - Truy van lap lai ---")
            print("  [Client] Gui lai 1 truy van (RD=1) -> Local Resolver (127.0.0.1:15303)")
            r2 = udp_query(LOCAL_RESOLVER_ADDR, "portal.ptithcm-lab.vn", "A", rd=1)
            assert r2["cache_hit"] and r2["upstream_hops"] == 0
            print(
                f"  [Client] <- CACHE HIT! 0 truy van upstream "
                f"(TTL con lai={r2['remaining_ttl']}s): "
                f"{r2['answers'][-1]['value']} [PASS]\n"
            )

            print("--- Test 4: Kiem chung ban ghi NS, SOA, A va NXDOMAIN ---")
            for qname, qtype in [
                ("ptithcm-lab.vn", "NS"),
                ("ptithcm-lab.vn", "SOA"),
                ("api.ptithcm-lab.vn", "A"),
                ("khongtontai.ptithcm-lab.vn", "A"),
            ]:
                st_i, ans_i, hops_i = iterative_resolve(qname, qtype)
                summary = ", ".join(f"{a['type']} {a['value']}" for a in ans_i) or "(khong co)"
                print(f"  => {qname} [{qtype}] -> {st_i} ({hops_i} hops): {summary}\n")

            print("================================================================")
            print(" HOAN THANH KIEM CHUNG DNS ZONE & ITERATIVE/RECURSIVE TRACE")
            print("================================================================")
    finally:
        for s in (local_res, auth, tld, root):
            s.stop()

    trace_path = os.path.join(BASE_DIR, "dns_trace.txt")
    with open(trace_path, "w", encoding="utf-8") as f:
        f.write(buf.getvalue())
    print("\n[Da luu trace vao: part2-dns-zone/dns_trace.txt]")


if __name__ == "__main__":
    main()
