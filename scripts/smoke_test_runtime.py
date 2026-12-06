"""Authenticated smoke test for a deployed QuOLab quantum runtime.

Set QUOLAB_RUNTIME_URL and SUPABASE_ACCESS_TOKEN in the local shell.
The access token is sent only to the configured runtime host and is never printed.
"""
import json
import os
import sys
import urllib.error
import urllib.request


def request(url, token=None, payload=None):
    headers = {"Accept": "application/json"}
    data = None
    if token:
        headers["Authorization"] = "Bearer " + token
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read(1_000_000).decode("utf-8"))


def main():
    base = os.environ.get("QUOLAB_RUNTIME_URL", "").strip().rstrip("/")
    token = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
    if not base or not token:
        print("Set QUOLAB_RUNTIME_URL and SUPABASE_ACCESS_TOKEN.", file=sys.stderr)
        return 2
    try:
        health = request(base + "/health")
        if health.get("status") != "ok":
            print("Runtime is not ready:", json.dumps({
                "status": health.get("status"),
                "identity": health.get("identity"),
                "sandbox": health.get("sandbox"),
            }, ensure_ascii=False))
            return 1
        print("Health: ready; identity and sandbox configured.")
        result = request(base + "/run", token, {
            "code": "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.h(0)\nprint(qc.draw())"
        })
        if result.get("success") is not True:
            print("Execution failed:", result.get("error") or result.get("output") or "unknown_error")
            return 1
        print("Authenticated Qiskit smoke test: passed.")
        print("Output:", str(result.get("output", ""))[:1000])
        return 0
    except urllib.error.HTTPError as exc:
        print("HTTP failure:", exc.code, exc.reason)
        return 1
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        print("Runtime smoke test failed:", str(exc))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
