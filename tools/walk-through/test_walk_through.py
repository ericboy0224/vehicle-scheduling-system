import http.server
import tempfile
import threading
import unittest
from pathlib import Path

import walk_through as wt


def blocks(**changed):
    return [
        {"block_id": f"B{n}", "traversal_time_s": changed.get(f"B{n}", 30)} for n in range(1, 15)
    ]


class ParseArgsTests(unittest.TestCase):
    def test_start_has_the_defaults(self):
        args = wt.parse_args(["start"])
        self.assertEqual(
            (args.command, args.project, args.port, args.no_open), ("start", None, 8080, False)
        )

    def test_tour_takes_a_project_a_port_and_headless(self):
        args = wt.parse_args(["tour", "--project", "vss-tour", "--port", "8081", "--headless"])
        self.assertEqual((args.project, args.port, args.headless), ("vss-tour", 8081, True))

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


class TourSafetyTests(unittest.TestCase):
    def test_an_empty_schedule_with_default_times_is_safe(self):
        safe, _ = wt.tour_safety([], blocks())
        self.assertTrue(safe)

    def test_a_schedule_with_services_is_not_safe(self):
        safe, reason = wt.tour_safety([{"service_id": 1}], blocks())
        self.assertFalse(safe)
        self.assertIn("1 services", reason)

    def test_a_changed_traversal_time_is_not_safe(self):
        safe, reason = wt.tour_safety([], blocks(B6=28))
        self.assertFalse(safe)
        self.assertIn("B6", reason)


class PlaywrightTests(unittest.TestCase):
    def test_finds_a_package_in_any_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            missing, present = Path(folder, "a"), Path(folder, "b")
            self.assertFalse(wt.playwright_found((missing, present)))
            present.mkdir()
            (present / "package.json").write_text("{}")
            self.assertTrue(wt.playwright_found((missing, present)))


if __name__ == "__main__":
    unittest.main()
