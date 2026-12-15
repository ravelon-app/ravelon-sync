import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import report
from setup_managed import prepare


class ReportTests(unittest.TestCase):
    def test_setup_protects_the_key_and_enables_private_metrics(self):
        with TemporaryDirectory() as work:
            folder = Path(work) / "node"
            digest = prepare(folder, "https://node.example", "https://api.example")
            env = folder / "node.env"
            self.assertEqual(env.stat().st_mode & 0o777, 0o600)
            token = dict(line.split("=", 1) for line in env.read_text().splitlines())["IROH_ADMISSION_TOKEN"]
            self.assertEqual(digest, hashlib.sha256(token.encode()).hexdigest())
            config = (folder / "config" / "relay.toml").read_text()
            self.assertNotIn(token, config)
            self.assertIn('metrics_bind_addr = "127.0.0.1:9090"', config)
            self.assertIn("enable_metrics = true", config)
            self.assertIn("https://api.example/v1/agents/remote/admit", config)
            with self.assertRaises(FileExistsError):
                prepare(folder, "https://node.example", "https://api.example")

    def test_invalid_origins_create_no_configuration(self):
        with TemporaryDirectory() as work:
            folder = Path(work) / "node"
            for value in ("https://127.0.0.1", "https://node.local", "http://node.example",
                          "https://user@node.example", "https://node.example/path", "https://node.example?x=1"):
                with self.assertRaises(ValueError):
                    prepare(folder, value, "https://api.example")
                self.assertFalse(folder.exists())

    def test_only_aggregate_counters_leave_the_node(self):
        metrics = """# HELP relayserver_bytes_sent_total Number of bytes sent.
relayserver_bytes_sent_total 245
relayserver_bytes_recv_total 203
relayserver_accepts_total 35
relayserver_disconnects_total 33
other_metric{private="unrelated"} 7"""
        self.assertEqual(report.counters(metrics), {"connections": 2, "sent": 245, "received": 203})
        with self.assertRaises(KeyError):
            report.counters("relayserver_accepts_total 0")

    def test_requires_an_https_origin_and_never_follows_redirects(self):
        for origin in ("http://api.example", "https://x@api.example", "https://api.example/p", "https://api.example?x=1"):
            with self.assertRaises(ValueError):
                report.destination(origin)
        with patch("report.http.client.HTTPSConnection") as https:
            conn = https.return_value
            conn.getresponse.return_value.status = 307
            with self.assertRaises(ValueError):
                report.report(report.destination("https://api.example"), "test", {})
            conn.request.assert_called_once()
            conn.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
