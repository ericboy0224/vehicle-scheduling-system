import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import commit_msg

GOOD = "feat(backend): add the health check\n\nThe page needs a status.\n\nTicket: T-1\n"
RULES = [("Widget", "gadget")]


def check(message, paths=("backend/scheduler/main.py",)):
    return commit_msg.findings(message, list(paths), RULES)


class FormatTests(unittest.TestCase):
    def test_good_message_passes(self):
        self.assertEqual(check(GOOD), [])

    def test_git_comment_lines_are_ignored(self):
        self.assertEqual(check(GOOD + "# Please enter the commit message\n"), [])

    def test_messages_made_by_git_pass(self):
        self.assertEqual(check("Merge branch 'main' into feature\n"), [])
        self.assertEqual(check('Revert "feat(backend): add the health check"\n'), [])

    def test_wrong_header_is_rejected(self):
        for message in ("add health check\n\nTicket: T-1", "feature(backend): add the health check\n\nTicket: T-1"):
            self.assertEqual(len(check(message)), 1, message)

    def test_unknown_scope_is_rejected(self):
        self.assertTrue(any("Unknown scope" in f for f in check("feat(server): add the health check\n\nTicket: T-1")))

    def test_vague_summary_is_rejected(self):
        for summary in ("fix bug", "update stuff", "wip wip wip"):
            message = f"fix(backend): {summary}\n\nTicket: T-1"
            self.assertTrue(any("three words" in f for f in check(message)), summary)

    def test_summary_style(self):
        found = check("feat(backend): Add the health check.\n\nTicket: T-1")
        self.assertTrue(any("lowercase" in f for f in found))
        self.assertTrue(any("period" in f for f in found))

    def test_long_header_is_rejected(self):
        message = "feat(backend): " + "add " * 20 + "\n\nTicket: T-1"
        self.assertTrue(any("characters" in f for f in check(message)))

    def test_body_needs_an_empty_second_line(self):
        self.assertTrue(any("second line" in f for f in check("feat(backend): add the health check\nmore\n\nTicket: T-1")))

    def test_ticket_line_is_required(self):
        self.assertTrue(any("Ticket" in f for f in check("feat(backend): add the health check\n")))
        self.assertEqual(check("chore(backend): bump the ruff version\n\nTicket: none"), [])

    def test_ticket_must_be_in_the_ticket_list(self):
        tickets = commit_msg.load_tickets("| Ticket | Title |\n|---|---|\n| T-1 | Walking skeleton |\n| T-3 | Schedule Editor |\n")
        self.assertEqual(tickets, {"T-1", "T-3"})
        self.assertEqual(commit_msg.findings(GOOD, ["backend/a.py"], RULES, tickets), [])
        found = commit_msg.findings(GOOD.replace("T-1", "T-99"), ["backend/a.py"], RULES, tickets)
        self.assertEqual(found, ["The ticket T-99 is not in docs/tickets.md."])
        none = GOOD.replace("T-1", "none")
        self.assertEqual(commit_msg.findings(none, ["backend/a.py"], RULES, tickets), [])

    def test_english_and_glossary(self):
        self.assertTrue(any("English" in f for f in check(GOOD + chr(0x4E2D) + "\n")))
        self.assertTrue(any("Widget" in f for f in check("feat(backend): add the gadget table\n\nTicket: T-3")))


class PathTests(unittest.TestCase):
    def test_files_outside_the_scope_are_rejected(self):
        found = check(GOOD, ("backend/scheduler/main.py", "frontend/src/app/app.ts"))
        self.assertTrue(any("outside the scope" in f for f in found))

    def test_docs_fit_every_scope(self):
        self.assertEqual(check(GOOD, ("backend/scheduler/main.py", "docs/tickets.md", "README.md")), [])

    def test_several_scopes(self):
        message = "feat(backend,contracts,frontend): add the health check\n\nTicket: T-1"
        paths = ("backend/scheduler/main.py", "contracts/openapi.json", "frontend/src/app/data-access/generated/types.gen.ts")
        self.assertEqual(check(message, paths), [])

    def test_derived_files_need_their_source(self):
        message = "feat(contracts,frontend): add the health check\n\nTicket: T-1"
        found = check(message, ("frontend/src/app/data-access/generated/x.ts",))
        self.assertTrue(any("contracts/openapi.json" in f for f in found))
        found = check(message, ("contracts/openapi.json",))
        self.assertTrue(any("needs its source backend/" in f for f in found))

    def test_track_map_file_needs_the_backend(self):
        message = "feat(backend,frontend): add the track map file\n\nTicket: T-3"
        found = check(message, ("frontend/src/app/domain/generated/track-map.ts",))
        self.assertTrue(any("needs its source backend/" in f for f in found))
        paths = ("backend/scheduler/track_codegen.py", "frontend/src/app/domain/generated/track-map.ts")
        self.assertEqual(check(message, paths), [])


class CommitModeTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.repo = Path(self.folder.name)
        self.git("init", "--quiet")

    def tearDown(self):
        self.folder.cleanup()

    def git(self, *args):
        identity = ("-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "core.hooksPath=/dev/null")
        return subprocess.run(["git", *identity, *args], cwd=self.repo, capture_output=True, text=True, check=True)

    def commit(self, message, path):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(message, encoding="utf-8")
        self.git("add", path)
        self.git("commit", "--quiet", "--message", message)
        return self.git("rev-parse", "HEAD").stdout.strip()

    def run_check(self, commit):
        script = Path(commit_msg.__file__).resolve()
        return subprocess.run([sys.executable, script, "--commit", commit], cwd=self.repo, capture_output=True, text=True)

    def test_reads_the_message_and_paths_of_one_commit(self):
        self.commit("chore(docs): add the first page\n\nTicket: none\n", "docs/a.md")
        second = self.commit(GOOD, "backend/scheduler/main.py")
        message, paths = commit_msg.commit_message_and_paths(second, cwd=self.repo)
        self.assertEqual(message.strip(), GOOD.strip())
        self.assertEqual(paths, ["backend/scheduler/main.py"])

    def test_good_commit_passes(self):
        result = self.run_check(self.commit(GOOD, "backend/scheduler/main.py"))
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_bad_commit_fails(self):
        result = self.run_check(self.commit(GOOD, "frontend/src/app/app.ts"))
        self.assertEqual(result.returncode, 1)
        self.assertIn("outside the scope", result.stderr)


if __name__ == "__main__":
    unittest.main()
