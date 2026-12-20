import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


class DuplicationCheckTests(unittest.TestCase):
    def test_make_check_runs_the_duplication_check(self):
        check = re.search(r"^check:(.*)$", read("Makefile"), re.MULTILINE)
        self.assertIsNotNone(check)
        self.assertIn("dup", check.group(1).split())

    def test_ci_runs_the_duplication_check(self):
        self.assertIn("make -C .. dup", read(".github/workflows/ci.yml"))

    def test_threshold_stays_at_the_recorded_value(self):
        config = json.loads(read("tools/hygiene/jscpd.json"))
        self.assertLessEqual(config["threshold"], 1.2)
        self.assertEqual(config["path"], ["../../frontend/src/app", "../../backend/scheduler"])


class WalkThroughCheckTests(unittest.TestCase):
    def test_make_check_runs_the_walk_through_check(self):
        check = re.search(r"^check:(.*)$", read("Makefile"), re.MULTILINE)
        self.assertIn("check-walk-through", check.group(1).split())

    def test_ci_tests_and_lints_the_walk_through(self):
        ci = read(".github/workflows/ci.yml")
        self.assertIn("unittest discover -s tools/walk-through", ci)
        self.assertIn("ruff check --config ruff.toml ../tools/walk-through", ci)
        self.assertIn('prettier --config .prettierrc --check "../tools/walk-through/*.js"', ci)


class LayerCheckTests(unittest.TestCase):
    def test_frontend_rejects_feature_and_shared_imports(self):
        rules = read("frontend/.dependency-cruiser.cjs")
        self.assertIn("name: 'features-are-isolated'", rules)
        self.assertIn("name: 'shared-imports-only-domain'", rules)

    def test_backend_rejects_an_import_between_routers(self):
        contracts = read("backend/.importlinter")
        self.assertIn("type = independence", contracts)
        self.assertIn("scheduler.api.routers.*", contracts)


if __name__ == "__main__":
    unittest.main()
