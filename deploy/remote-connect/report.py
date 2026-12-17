"""Forward only aggregate iroh-relay counters from the shared loopback interface."""
import http.client
import json
import os
import re
import time
from urllib.parse import urlsplit


def counters(body):
    values = {}
    for line in body.splitlines():
        match = re.fullmatch(r"relayserver_(bytes_sent|bytes_recv|accepts|disconnects)_total ([0-9]+)", line)
        if match:
            values[match[1]] = int(match[2])
    return {
        "sent": values["bytes_sent"],
        "received": values["bytes_recv"],
        "connections": max(0, values["accepts"] - values["disconnects"]),
    }


def read_metrics():
    client = http.client.HTTPConnection("127.0.0.1", 9090, timeout=3)
    try:
        client.request("GET", "/metrics")
        response = client.getresponse()
        if response.status != 200:
            raise ValueError("Metrics unavailable")
        return counters(response.read(65536).decode())
    finally:
        client.close()


def destination(origin):
    api = urlsplit(origin)
    if (api.scheme != "https" or not api.hostname or api.username is not None
            or api.query or api.fragment or api.path not in ("", "/") or api.port == 0):
        raise ValueError("Set the account API HTTPS origin")
    return api


def report(api, token, sample):
    # No proxy discovery or redirects. Never forward a bearer to another origin.
    client = http.client.HTTPSConnection(api.hostname, api.port, timeout=6)
    try:
        client.request("POST", "/v1/agents/remote/report", json.dumps(sample), {
            "Content-Type": "application/json", "Authorization": "Bearer " + token,
        })
        if client.getresponse().status != 204:
            raise ValueError("Report rejected")
    finally:
        client.close()


if __name__ == "__main__":
    endpoint = destination(os.environ["IROH_ACCOUNT_ORIGIN"])
    secret = os.environ["IROH_ADMISSION_TOKEN"]
    if not re.fullmatch("[0-9a-f]{64}", secret):
        raise SystemExit("Generate a separate 32-byte hexadecimal node key")
    failed = False
    while True:
        try:
            report(endpoint, secret, read_metrics())
            if failed:
                print("Relay reporting restored")
            failed = False
        except (OSError, http.client.HTTPException, KeyError, ValueError):
            if not failed:
                print("Relay metrics unavailable or rejected. Check local counters and node registration.")
            failed = True
        time.sleep(15)
