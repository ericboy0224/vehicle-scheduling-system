import re
import subprocess
import sys
from pathlib import Path

from check import CJK, GLOSSARY, ROOT, load_rules, term_findings

TICKETS = ROOT / "docs" / "tickets.md"

TYPES = ("feat", "fix", "refactor", "perf", "test", "docs", "build", "ci", "chore", "revert")
SCOPES = {
    "backend": ("backend/",),
    "frontend": ("frontend/",),
    "contracts": ("contracts/",),
    "harness": ("tools/", ".claude/", ".githooks/", "AGENTS.md", "CLAUDE.md", "Makefile", ".gitignore"),
    "docs": ("docs/", "README.md"),
    "compose": ("docker-compose.yml", "compose.yaml", ".dockerignore"),
    "ci": (".github/",),
}
EVERY_SCOPE = ("docs/", "README.md")
DERIVED = (
    ("frontend/src/app/data-access/generated/", "contracts/openapi.json"),
    ("contracts/openapi.json", "backend/"),
    ("frontend/src/app/domain/generated/", "backend/"),
)
HEADER = re.compile(rf"^({'|'.join(TYPES)})\(([a-z-]+(?:,[a-z-]+)*)\): (.+)$")
TICKET = re.compile(r"^Ticket: (T-\d+|none)$", re.M)
TICKET_ROW = re.compile(r"^\| (T-\d+) \|", re.M)
MADE_BY_GIT = re.compile(r'^(Merge |Revert ")')
SCISSORS = "# ------------------------ >8 ------------------------"
VAGUE = {"wip", "update", "updates", "fix", "fixes", "misc", "change", "changes", "stuff", "tmp", "tweak", "cleanup"}
MAX_HEADER = 72
MIN_WORDS = 3
FORMAT_HELP = (
    "Format: '<type>(<scope>): <summary>', an empty line, an optional body, and a line "
    "'Ticket: T-<n>' or 'Ticket: none'. The rules are in docs/harness.md."
)


def cleaned(message):
    text = message.split(SCISSORS)[0]
    return "\n".join(line for line in text.splitlines() if not line.startswith("#")).strip()


def in_scope(path, scopes):
    prefixes = EVERY_SCOPE + tuple(prefix for scope in scopes for prefix in SCOPES.get(scope, ()))
    return path.startswith(prefixes)


def header_findings(header):
    match = HEADER.match(header)
    if not match:
        return [
            "The first line must look like 'feat(backend): add the health check'. "
            f"Types: {', '.join(TYPES)}. Scopes: {', '.join(SCOPES)}."
        ], []
    scopes = match.group(2).split(",")
    summary = match.group(3)
    words = summary.split()
    found = [f"Unknown scope '{scope}'. Scopes: {', '.join(SCOPES)}." for scope in scopes if scope not in SCOPES]
    if len(header) > MAX_HEADER:
        found.append(f"The first line has {len(header)} characters. The limit is {MAX_HEADER}.")
    if len(words) < MIN_WORDS or all(word.lower() in VAGUE for word in words):
        found.append("The summary must say what changed in three words or more, such as 'add the block table'.")
    if not summary[0].islower():
        found.append("Start the summary with a lowercase verb, such as 'add' or 'fix'.")
    if summary.endswith("."):
        found.append("Do not end the summary with a period.")
    return found, scopes


def path_findings(paths, scopes):
    found = []
    outside = sorted(path for path in paths if not in_scope(path, scopes))
    if scopes and outside:
        found.append(
            f"These files are outside the scope ({', '.join(scopes)}): {', '.join(outside)}. "
            "Add the scope or split the commit."
        )
    for derived, source in DERIVED:
        if any(path.startswith(derived) for path in paths) and not any(path.startswith(source) for path in paths):
            found.append(f"A change under {derived} needs its source {source} in the same commit.")
    return found


def load_tickets(text):
    return set(TICKET_ROW.findall(text))


def findings(message, paths, rules=(), tickets=None):
    text = cleaned(message)
    if MADE_BY_GIT.match(text):
        return []
    lines = text.splitlines() or [""]
    found, scopes = header_findings(lines[0])
    if len(lines) > 1 and lines[1].strip():
        found.append("Leave the second line empty.")
    ticket = TICKET.search(text)
    if not ticket:
        found.append("Add a line 'Ticket: T-<n>' with the ticket of this change, or 'Ticket: none'.")
    elif tickets is not None and ticket.group(1) not in tickets | {"none"}:
        found.append(f"The ticket {ticket.group(1)} is not in docs/tickets.md.")
    if CJK.search(text):
        found.append("Write the commit message in English.")
    found.extend(f"Line {number}: {issue}" for number, issue in term_findings(text, rules))
    return found + path_findings(paths, scopes)


def git_output(*args, cwd=None):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True, cwd=cwd).stdout


def staged_paths():
    return [line for line in git_output("diff", "--cached", "--name-only").splitlines() if line]


def commit_message_and_paths(commit, cwd=None):
    message = git_output("log", "-1", "--format=%B", commit, cwd=cwd)
    changed = git_output("diff-tree", "--no-commit-id", "--name-only", "-r", "--root", commit, cwd=cwd)
    return message, [line for line in changed.splitlines() if line]


def main(argv):
    if len(argv) == 3 and argv[1] == "--commit":
        message, paths = commit_message_and_paths(argv[2])
    else:
        message, paths = Path(argv[1]).read_text(encoding="utf-8"), staged_paths()
    tickets = load_tickets(TICKETS.read_text(encoding="utf-8"))
    problems = findings(message, paths, load_rules(GLOSSARY.read_text(encoding="utf-8")), tickets)
    for problem in problems:
        print(problem, file=sys.stderr)
    if problems:
        print(FORMAT_HELP, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
