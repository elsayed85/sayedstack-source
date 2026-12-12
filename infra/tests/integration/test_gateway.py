"""Exercise the shared Traefik middlewares and the documented API label set."""

import http.client
import re
import subprocess
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import require_tools

COMPOSE_FILE = Path(__file__).resolve().parent / "gateway" / "compose.yml"
PROJECT = f"sayedstack-gateway-it-{uuid.uuid4().hex[:8]}"
API_HOST = "api.sayedstack.com"


MIDDLEWARES = (
    Path(__file__).resolve().parents[2]
    / "ansible/roles/platform/files/traefik/dynamic/middlewares.yml"
).read_text()
AVERAGE = int(re.search(r"(?m)^\s+average: (\d+)$", MIDDLEWARES)[1])
BURST = int(re.search(r"(?m)^\s+burst: (\d+)$", MIDDLEWARES)[1])


def compose(*args):
    return subprocess.run(
        [
            "docker",
            "compose",
            "--project-name",
            PROJECT,
            "-f",
            str(COMPOSE_FILE),
            *args,
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


@require_tools("docker")
class GatewayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(compose, "down", "--volumes", "--remove-orphans")
        compose("up", "--detach", "--wait")
        cls.port = int(compose("port", "traefik", "80").rsplit(":", 1)[1])
        cls.wait_until(lambda: cls.request("/v1/ready")[0] == 200)

    @classmethod
    def wait_until(cls, condition, timeout=30):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if condition():
                return
            time.sleep(0.5)
        raise AssertionError("condition not met before timeout")

    @classmethod
    def request(cls, path, method="GET", body=None):
        connection = http.client.HTTPConnection("127.0.0.1", cls.port, timeout=10)
        try:
            connection.request(method, path, body=body, headers={"Host": API_HOST})
            response = connection.getresponse()
            return response.status, response.headers, response.read().decode()
        finally:
            connection.close()

    def test_security_headers_present(self):
        status, headers, _ = self.request("/v1/posts")

        self.assertEqual(status, 200)
        self.assertEqual(
            headers["Strict-Transport-Security"], "max-age=31536000; includeSubDomains"
        )
        self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(headers["X-Frame-Options"], "DENY")
        self.assertEqual(headers["Referrer-Policy"], "strict-origin-when-cross-origin")

    def test_ops_openapi_path_is_rewritten(self):
        status, _, body = self.request("/ops/content/openapi.json")

        self.assertEqual(status, 200)
        self.assertIn("GET /openapi.json HTTP/1.1", body)

    def test_ops_health_path_is_rewritten(self):
        # whoami answers /health itself with an empty 200; any other path would
        # be echoed back, so an empty body proves the rewrite reached /health.
        status, _, body = self.request("/ops/content/health")

        self.assertEqual(status, 200)
        self.assertEqual(body, "")

    def test_internal_and_unknown_paths_are_not_routed(self):
        for path in (
            "/internal/v1/user-deletions",
            "/ops/content/internal/v1/users",
            "/ops/content/admin",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 404)

    def test_oversized_body_rejected(self):
        self.assertEqual(
            self.request("/v1/questions", "POST", b"x" * (100 * 1024))[0], 200
        )
        self.assertEqual(
            self.request("/v1/questions", "POST", b"x" * (2 * 1024 * 1024))[0], 413
        )

    def test_rate_limit_allows_the_burst_then_rejects(self):
        # api-ratelimit: average 10/s, burst 50. Concurrent requests show the
        # configured numbers rather than only "something was limited".
        self.addCleanup(self.wait_until, lambda: self.request("/v1/ready")[0] == 200)
        self.wait_for_full_bucket()

        started = time.monotonic()
        with ThreadPoolExecutor(max_workers=30) as pool:
            responses = list(pool.map(lambda _: self.request("/v1/posts"), range(150)))
        elapsed = time.monotonic() - started

        statuses = [status for status, _, _ in responses]
        self.assertEqual(set(statuses), {200, 429})
        allowed = statuses.count(200)
        self.assertGreaterEqual(allowed, BURST)
        # The bucket refills at the average rate while the burst is served.
        self.assertLessEqual(allowed, BURST + AVERAGE * elapsed + 2)
        limited = [headers for status, headers, _ in responses if status == 429]
        self.assertEqual(limited[0]["X-Content-Type-Options"], "nosniff")

    def wait_for_full_bucket(self):
        # Earlier tests spent tokens; the bucket is full again after
        # BURST / AVERAGE seconds.
        time.sleep(BURST / AVERAGE + 1)


if __name__ == "__main__":
    unittest.main()
