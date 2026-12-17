import json
import subprocess
import sys

from check import ROOT

AREAS = ("backend", "frontend")


def changed_areas(porcelain):
    tops = {line[3:].split(" -> ")[-1].split("/")[0] for line in porcelain.splitlines()}
    return [area for area in AREAS if area in tops]


def main(event):
    if event.get("stop_hook_active"):
        return 0
    status = subprocess.run(
        ["git", "-C", str(ROOT), "status", "--porcelain", "--", *AREAS], capture_output=True, text=True
    )
    targets = [f"check-{area}-fast" for area in changed_areas(status.stdout)]
    if not targets:
        return 0
    result = subprocess.run(
        ["make", "-C", str(ROOT), "--no-print-directory", "--keep-going", *targets], capture_output=True, text=True
    )
    if result.returncode:
        print(result.stdout + result.stderr, file=sys.stderr)
        print("Fix every finding above. Run make check before a ticket stage is Done.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(json.load(sys.stdin)))
