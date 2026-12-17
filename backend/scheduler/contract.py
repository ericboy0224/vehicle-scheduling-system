import json
import sys
from pathlib import Path

from scheduler.main import create_app


def write_contract(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(create_app().openapi(), indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    write_contract(Path(sys.argv[1]))
