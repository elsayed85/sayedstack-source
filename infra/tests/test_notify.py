import os
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
NOTIFY = REPO_ROOT / "ansible/roles/monitoring/files/sayedstack-notify"
TOKEN = "123456:secret-bot-token-value"

FAKE_CURL = """#!/usr/bin/env bash
printf '%s\\n' "$@" >"$FAKE_DIR/argv"
cat >"$FAKE_DIR/stdin"
printf '%s' "$FAKE_RESPONSE"
"""


class NotifyTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.fake_dir = Path(self.temporary.name)
        curl = self.fake_dir / "curl"
        curl.write_text(FAKE_CURL)
        curl.chmod(0o755)

    def notify(self, *args, response='{"ok":true}'):
        env = {
            "PATH": f"{self.fake_dir}:{os.environ['PATH']}",
            "FAKE_DIR": str(self.fake_dir),
            "FAKE_RESPONSE": response,
            "TELEGRAM_BOT_TOKEN": TOKEN,
            "TELEGRAM_CHAT_ID": "-1001234567890",
        }
        return subprocess.run(
            ["bash", str(NOTIFY), *args],
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )

    def test_sends_message_without_token_in_arguments(self):
        result = self.notify("Backup failed")

        self.assertEqual(result.returncode, 0, result.stderr)
        argv = (self.fake_dir / "argv").read_text()
        self.assertNotIn(TOKEN, argv)
        self.assertIn("chat_id=-1001234567890", argv)
        self.assertIn("text=Backup failed", argv)
        config = (self.fake_dir / "stdin").read_text()
        self.assertIn(f"https://api.telegram.org/bot{TOKEN}/sendMessage", config)

    def test_fails_when_telegram_rejects(self):
        result = self.notify("Backup failed", response='{"ok":false}')

        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(TOKEN, result.stderr)

    def test_requires_message(self):
        result = self.notify()

        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.fake_dir / "argv").exists())


if __name__ == "__main__":
    unittest.main()
