import unittest

import fast_check


class ChangedAreaTests(unittest.TestCase):
    def test_areas_come_from_the_changed_paths(self):
        porcelain = " M backend/scheduler/main.py\n?? frontend/src/a.ts\n M docs/a.md\n"
        self.assertEqual(fast_check.changed_areas(porcelain), ["backend", "frontend"])

    def test_rename_uses_the_new_path(self):
        self.assertEqual(fast_check.changed_areas("R  docs/a.md -> frontend/a.md\n"), ["frontend"])

    def test_no_change_gives_no_area(self):
        self.assertEqual(fast_check.changed_areas(" M docs/a.md\n"), [])

    def test_second_stop_runs_nothing(self):
        self.assertEqual(fast_check.main({"stop_hook_active": True}), 0)


if __name__ == "__main__":
    unittest.main()
