import argparse
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PORT = 8080
HEALTH_TIMEOUT_S = 300
EXIT_NO_DOCKER = 3
EXIT_NOT_HEALTHY = 4
PAGES = (
    ("Schedule Viewer", "/schedule-viewer", "See the whole day as a Gantt chart. It is read-only."),
    ("Schedule Editor", "/schedule-editor", "Add, edit, and delete services. Generate a full day."),
    (
        "Block Configuration",
        "/block-config",
        "Set the traversal time of each block and see the impact.",
    ),
    ("Playback", "/playback", "Play the schedule on the track map at a faster speed."),
)


def parse_args(argv):
    parser = argparse.ArgumentParser(prog="walk_through.py")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("start", "stop"):
        command = commands.add_parser(name)
        command.add_argument("--project", default=None)
        command.add_argument("--port", type=int, default=DEFAULT_PORT)
    commands.choices["start"].add_argument("--no-open", action="store_true")
    commands.choices["stop"].add_argument("--volumes", action="store_true")
    return parser.parse_args(argv)


def base_url(port):
    return f"http://localhost:{port}"


def compose_command(project, *args):
    prefix = ["docker", "compose"] + (["-p", project] if project else [])
    return prefix + list(args)


def open_command(platform, url):
    if platform == "darwin":
        return ["open", url]
    if platform.startswith("win"):
        return ["cmd", "/c", "start", "", url]
    return ["xdg-open", url]


def wait_for_health(url, timeout_s, interval_s=2.0, clock=time.monotonic, sleep=time.sleep):
    deadline = clock() + timeout_s
    while True:
        try:
            with urllib.request.urlopen(url, timeout=5) as answer:
                if answer.status == 200:
                    return True
        except (urllib.error.URLError, OSError):
            pass
        if clock() >= deadline:
            return False
        sleep(interval_s)


def docker_runs():
    if not shutil.which("docker"):
        return False
    result = subprocess.run(["docker", "info"], capture_output=True, timeout=30)
    return result.returncode == 0


def compose_env(port):
    return {**os.environ, "FRONTEND_PORT": str(port)}


def say(text):
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


def start(args):
    if not docker_runs():
        say("Docker does not run. Start Docker Desktop or the Docker service, then try again.")
        return EXIT_NO_DOCKER
    command = compose_command(args.project, "up", "-d", "--build")
    say("Run: " + " ".join(command))
    subprocess.run(command, cwd=ROOT, env=compose_env(args.port), check=True)
    base = base_url(args.port)
    say(f"Wait for {base}/api/health, at most {HEALTH_TIMEOUT_S} s.")
    if not wait_for_health(base + "/api/health", HEALTH_TIMEOUT_S):
        logs = " ".join(compose_command(args.project, "logs", "backend"))
        say(f"The backend did not answer the health check in {HEALTH_TIMEOUT_S} s.")
        say(f"Read the backend log with: {logs}")
        return EXIT_NOT_HEALTHY
    say("The app runs.")
    for title, path, purpose in PAGES:
        say(f"{title}: {base}{path} ({purpose})")
    if not args.no_open:
        subprocess.run(open_command(sys.platform, base), check=False)
    return 0


def stop(args):
    command = compose_command(args.project, "down", *(["-v"] if args.volumes else []))
    say("Run: " + " ".join(command))
    return subprocess.run(command, cwd=ROOT, env=compose_env(args.port)).returncode


def main(argv):
    args = parse_args(argv)
    return {"start": start, "stop": stop}[args.command](args)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
