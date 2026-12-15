"""Prepare a fresh relay directory for the Cloud admin console, without starting it."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import secrets
from urllib.parse import urlsplit


def origin(value):
    parsed = urlsplit(value)
    if (not re.fullmatch(r"https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?/?", value)
            or not parsed.hostname or "." not in parsed.hostname or parsed.port == 0
            or parsed.hostname.endswith((".local", ".localhost", ".internal"))
            or parsed.hostname.split(".")[-1].isdigit()
            or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part)
                       for part in parsed.hostname.split("."))):
        raise ValueError("Use a complete HTTPS origin without a path")
    return value.rstrip("/")


def prepare(directory, node, api):
    node, api = origin(node), origin(api)
    root = Path(directory).resolve()
    if not re.fullmatch(r"/[a-zA-Z0-9_./-]+", str(root)) or Path(__file__).resolve().parents[2] in root.parents:
        raise ValueError("Choose a directory outside the checkout without spaces or shell characters")
    template = Path(__file__).with_name("relay.example.toml").read_text()
    origins = {"https://relay.example.org": node, "https://sync.example.org": api}
    contents = re.sub("|".join(map(re.escape, origins)), lambda match: origins[match.group()], template)
    contents = contents.replace("enable_metrics = false", 'enable_metrics = true\nmetrics_bind_addr = "127.0.0.1:9090"')
    root.mkdir(mode=0o700, parents=True, exist_ok=False)
    config = root / "config"
    config.mkdir(mode=0o755)
    config.chmod(0o755)
    token = secrets.token_hex(32)
    with open(root / "node.env", "x", opener=lambda path, flags: os.open(path, flags, 0o600)) as env:
        env.write(f"IROH_CONFIG_DIR={config}\nIROH_ACCOUNT_ORIGIN={api}\nIROH_ADMISSION_TOKEN={token}\n")
    path = config / "relay.toml"
    path.write_text(contents)
    path.chmod(0o644)
    return hashlib.sha256(token.encode("ascii")).hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", required=True, help="A new, private directory outside the repository")
    parser.add_argument("--node", required=True, type=origin, help="Public HTTPS origin of this relay")
    parser.add_argument("--api", required=True, type=origin, help="Cloud account API HTTPS origin")
    args = parser.parse_args()
    print("SHA-256 key fingerprint")
    print(prepare(args.directory, args.node, args.api))
