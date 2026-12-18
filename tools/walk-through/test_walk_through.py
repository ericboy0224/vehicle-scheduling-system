import http.server
import threading
import unittest

import walk_through as wt


class ParseArgsTests(unittest.TestCase):
    def test_start_has_the_defaults(self):
        args = wt.parse_args(["start"])
        self.assertEqual(
            (args.command, args.project, args.port, args.no_open), ("start", None, 8080, False)
        )

    def test_stop_keeps_the_volume_unless_asked(self):
        self.assertFalse(wt.parse_args(["stop"]).volumes)
        self.assertTrue(wt.parse_args(["stop", "--volumes"]).volumes)

    def test_a_command_is_required(self):
        with self.assertRaises(SystemExit):
            wt.parse_args([])

    def test_stop_command_adds_v_only_with_volumes(self):
        self.assertEqual(wt.compose_command(None, "down"), ["docker", "compose", "down"])
        self.assertEqual(
            wt.compose_command("vss-tour", "down", "-v"),
            ["docker", "compose", "-p", "vss-tour", "down", "-v"],
        )


class OpenCommandTests(unittest.TestCase):
    def test_each_platform_has_its_command(self):
        url = "http://localhost:8080"
        self.assertEqual(wt.open_command("darwin", url), ["open", url])
        self.assertEqual(wt.open_command("linux", url), ["xdg-open", url])
        self.assertEqual(wt.open_command("win32", url), ["cmd", "/c", "start", "", url])


class FakeHealth(http.server.BaseHTTPRequestHandler):
    answers = []

    def do_GET(self):
        self.send_response(self.answers.pop(0) if self.answers else 200)
        self.end_headers()

    def log_message(self, *args):
        pass


class WaitForHealthTests(unittest.TestCase):
    def setUp(self):
        self.server = http.server.HTTPServer(("127.0.0.1", 0), FakeHealth)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/health"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def test_waits_until_the_backend_answers(self):
        FakeHealth.answers = [503, 502]
        self.assertTrue(wt.wait_for_health(self.url, 5, interval_s=0.01))
        self.assertEqual(FakeHealth.answers, [])

    def test_gives_up_at_the_time_limit(self):
        FakeHealth.answers = [503] * 1000
        now = [0.0]

        def sleep(seconds):
            now[0] += seconds

        self.assertFalse(
            wt.wait_for_health(self.url, 3, interval_s=1, clock=lambda: now[0], sleep=sleep)
        )
        self.assertEqual(now[0], 3)

    def test_gives_up_when_nothing_listens(self):
        self.server.shutdown()
        self.server.server_close()
        self.assertFalse(wt.wait_for_health(self.url, 0, interval_s=0))


if __name__ == "__main__":
    unittest.main()
