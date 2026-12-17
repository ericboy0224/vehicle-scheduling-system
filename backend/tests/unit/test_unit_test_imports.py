import subprocess
import sys
from pathlib import Path

UNIT_TEST_FOLDER = Path(__file__).resolve().parent
BACKEND_FOLDER = UNIT_TEST_FOLDER.parents[1]
DATABASE_MODULES = ("sqlalchemy", "testcontainers", "scheduler.infra")
LOAD_UNIT_TESTS = """
import runpy
import sys

for path in sys.argv[1:]:
    runpy.run_path(path)
sys.stdout.write("\\n".join(sys.modules))
"""


def _is_database_module(name: str) -> bool:
    return any(name == root or name.startswith(f"{root}.") for root in DATABASE_MODULES)


def test_unit_tests_load_no_database_code() -> None:
    paths = [str(path) for path in sorted(UNIT_TEST_FOLDER.glob("*.py"))]
    loaded = subprocess.run(
        [sys.executable, "-c", LOAD_UNIT_TESTS, *paths],
        cwd=BACKEND_FOLDER,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()

    assert [name for name in loaded if _is_database_module(name)] == []
