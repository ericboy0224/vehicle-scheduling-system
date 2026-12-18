import tempfile
import unittest
from pathlib import Path

import check

GLOSSARY_TEXT = """
| Term | Meaning | Avoid |
|---|---|---|
| Widget | A thing. | `gadget`, `thing part` |
| Plain | Nothing to avoid. | |

| Full | Short |
|---|---|
| application | `app` |
| repositories | `repos` |

| Term | Meaning | Avoid |
|---|---|---|
| Ticket status | To do, Design, Build, or Done. It is a state. A future ticket has the status Future. | |
"""

TICKET_HEAD = "| Ticket | Title | Requirements | Stages | Status | Current stage |\n|---|---|---|---|---|---|\n"


def lines(findings):
    return [line for line, _ in findings]


class CommentTests(unittest.TestCase):
    def test_python_comment_and_docstring_are_found(self):
        text = '"""module doc"""\nx = 1  # note\ndef f():\n    """doc"""\n'
        self.assertEqual(lines(check.comment_findings("a.py", text)), [1, 2, 4])

    def test_keep_and_pragma_comments_are_allowed(self):
        text = "x = 1  # keep: human asked\ny = 2  # noqa: E501\n#!/usr/bin/env python3\n"
        self.assertEqual(check.comment_findings("a.py", text), [])

    def test_python_hash_inside_string_is_not_a_comment(self):
        self.assertEqual(check.comment_findings("a.py", 'x = "# not a comment"\n'), [])

    def test_typescript_url_in_string_is_not_a_comment(self):
        text = "const u = 'http://x.test';\nconst v = `a // b`;\n"
        self.assertEqual(check.comment_findings("a.ts", text), [])

    def test_typescript_line_and_block_comments_are_found(self):
        text = "const a = 1; // note\n/* block\nmore */\nconst b = 2;\n"
        self.assertEqual(lines(check.comment_findings("a.ts", text)), [1, 2])

    def test_scss_url_is_skipped_but_line_comment_is_found(self):
        text = "a { background: url(http://x.test/a.png); }\n// note\n"
        self.assertEqual(lines(check.comment_findings("a.scss", text)), [2])

    def test_css_has_no_line_comments(self):
        self.assertEqual(check.comment_findings("a.css", "a { b: c; } // x\n"), [])

    def test_html_comment_is_found(self):
        self.assertEqual(lines(check.comment_findings("a.html", "<p></p>\n<!-- note -->\n")), [2])

    def test_yaml_comment_is_found(self):
        self.assertEqual(lines(check.comment_findings("a.yml", "a: 1\n# note\n")), [2])


class TermTests(unittest.TestCase):
    def setUp(self):
        self.rules = check.load_rules(GLOSSARY_TEXT)

    def test_rules_come_from_the_avoid_column(self):
        self.assertEqual(self.rules, [("Widget", "gadget"), ("Widget", "thing part")])

    def test_camel_case_snake_case_and_plural_match(self):
        for text in ("const gadgetCount = 1", "gadget_count = 1", "Two gadgets here"):
            self.assertEqual(len(check.term_findings(text, self.rules)), 1, text)

    def test_longer_word_does_not_match(self):
        self.assertEqual(check.term_findings("gadgetry", self.rules), [])

    def test_phrase_matches_across_separators(self):
        self.assertEqual(len(check.term_findings("thingPart", self.rules)), 1)


class BannedApiTests(unittest.TestCase):
    def test_effect_calls_are_found_in_typescript(self):
        text = "effect(() => {});\nafterRenderEffect(() => {});\nconst x = 1;\n"
        self.assertEqual(lines(check.api_findings("a.ts", text)), [1, 2])

    def test_lookalikes_and_other_languages_pass(self):
        text = "createEffect(() => 1);\nstore.effect(1);\nconst sideEffect = 1;\n"
        self.assertEqual(check.api_findings("a.ts", text), [])
        self.assertEqual(check.api_findings("a.py", "effect(1)\n"), [])


class ShortNameTests(unittest.TestCase):
    def setUp(self):
        self.names = check.load_short_names(GLOSSARY_TEXT)

    def test_short_names_come_from_the_full_column(self):
        self.assertEqual(self.names, {"application": "app", "repositories": "repos"})

    def test_full_name_in_any_path_part_is_found(self):
        for path in ("backend/scheduler/application/a.py", "infra/db/repositories.py"):
            self.assertEqual(len(check.path_findings(Path(path), self.names)), 1, path)

    def test_short_name_and_longer_word_pass(self):
        self.assertEqual(check.path_findings(Path("backend/scheduler/app/applications.py"), self.names), [])


class FileTests(unittest.TestCase):
    def test_cjk_is_found_outside_i18n(self):
        found = check.file_findings(Path("a/b.md"), "\u4e2d\u6587\n", [])
        self.assertEqual(found, [(1, "non-English text")])

    def test_cjk_is_allowed_in_i18n(self):
        self.assertEqual(check.file_findings(Path("a/i18n/zh.json"), "\u4e2d\u6587\n", []), [])

    def test_glossary_file_is_exempt_from_term_rules(self):
        rules = [("Widget", "gadget")]
        self.assertEqual(check.file_findings(check.GLOSSARY_REL, "gadget\n", rules), [])
        self.assertEqual(len(check.file_findings(Path("docs/a.md"), "gadget\n", rules)), 1)


class MaterialTests(unittest.TestCase):
    PAGE = Path("frontend/src/app/features/x/x-page.html")

    def test_native_controls_are_found(self):
        text = '<table>\n<input type="number">\n<select></select>\n<textarea></textarea>\n<button\n  type="button">Go</button>\n'
        found = check.template_findings(self.PAGE, text)
        self.assertEqual([line for line, _ in found], [1, 2, 3, 4, 5])
        self.assertIn("use mat-table (Q-24)", found[0][1])

    def test_material_controls_pass(self):
        text = (
            '<table mat-table [dataSource]="rows"></table>\n'
            '<mat-form-field><input matInput type="number"></mat-form-field>\n'
            '<textarea matInput></textarea>\n'
            '<mat-slider><input matSliderThumb></mat-slider>\n'
            '<button matButton="filled" type="button">A</button>\n'
            '<button mat-stroked-button type="button">B</button>\n'
            '<button matIconButton type="button">C</button>\n'
        )
        self.assertEqual(check.template_findings(self.PAGE, text), [])

    def test_slider_thumb_outside_mat_slider_is_found(self):
        text = '<input matSliderThumb>\n<mat-slider>\n<input matSliderEndThumb>\n</mat-slider>\n<input matSliderStartThumb>\n'
        found = check.template_findings(self.PAGE, text)
        self.assertEqual(lines(found), [1, 5])
        self.assertIn("matSliderThumb inside mat-slider", found[0][1])

    def test_only_app_templates_are_checked(self):
        self.assertEqual(check.template_findings(Path("frontend/src/index.html"), "<button>"), [])
        self.assertEqual(check.template_findings(Path("docs/a.html"), "<table>"), [])
        self.assertEqual(check.template_findings(Path("frontend/src/app/a.ts"), "<table>"), [])
        self.assertEqual(check.template_findings(Path("frontend/src/main.ts"), "template: `<table>`"), [])

    def test_greater_than_inside_a_quoted_attribute_does_not_end_the_tag(self):
        text = '<button [disabled]="a > b" matButton type="button">Go</button>\n<button title=\'x > y\'>No</button>\n'
        self.assertEqual(lines(check.template_findings(self.PAGE, text)), [2])

    def test_inline_template_in_typescript_is_checked(self):
        text = (
            "@Component({\n"
            "  selector: 'app-x',\n"
            "  template: `\n"
            "    <button matButton type=\"button\">Ok</button>\n"
            "    <button type=\"button\">No</button>\n"
            "    <!-- note -->\n"
            "    <!-- keep: human asked -->\n"
            "  `,\n"
            "})\n"
        )
        found = check.template_findings(Path("frontend/src/app/features/x/x-dialog.ts"), text)
        self.assertEqual(found, [(5, "native <button>: add matButton (Q-24)"), (6, "comment without the keep: prefix")])


class DocPathTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = Path(self.folder.name)
        (self.root / "backend" / "scheduler" / "api").mkdir(parents=True)
        (self.root / "docs").mkdir()

    def tearDown(self):
        self.folder.cleanup()

    def findings(self, rel, text):
        return check.doc_path_findings(Path(rel), text, self.root)

    def test_missing_path_is_found(self):
        text = "Change `backend/scheduler/api` or `backend/app/api/`.\n"
        self.assertEqual(self.findings("docs/a.md", text), [(1, "the path 'backend/app/api' does not exist")])

    def test_agents_and_rule_files_are_read(self):
        for rel in ("AGENTS.md", ".claude/rules/a.md"):
            self.assertEqual(len(self.findings(rel, "`docs/missing.md`\n")), 1, rel)

    def test_other_files_and_other_words_are_skipped(self):
        self.assertEqual(self.findings("backend/README.md", "`docs/missing.md`\n"), [])
        self.assertEqual(self.findings("docs/sub/a.md", "`docs/missing.md`\n"), [])
        text = "`make codegen`, `features/x/x-page.ts`, `docs`, `app/ports.py`\n"
        self.assertEqual(self.findings("docs/a.md", text), [])

    def test_placeholders_and_fenced_blocks_are_skipped(self):
        text = "`backend/name/name.py`, `docs/<file>.md`, `docs/*.md`\n```\n`docs/missing.md`\n```\n"
        self.assertEqual(self.findings("docs/a.md", text), [])


class DecisionIdTests(unittest.TestCase):
    DECISIONS = "# Decisions\n\n## D-1 First\n\nQ-9 in a body is not a heading.\n\n## D-8 / D-12 Two IDs\n\n## Q-2 Second\n"

    def setUp(self):
        self.ids = check.load_decision_ids(self.DECISIONS)

    def test_ids_come_from_headings(self):
        self.assertEqual(self.ids, {"D-1", "D-8", "D-12", "Q-2"})

    def test_cited_id_without_heading_is_found(self):
        text = "See D-1 and Q-2.\nAlso Q-12, D-9, and Q-12.\n"
        found = check.decision_id_findings(Path("docs/a.md"), text, self.ids)
        self.assertEqual(found, [(2, "Q-12 has no heading in docs/decisions.md"), (2, "D-9 has no heading in docs/decisions.md")])

    def test_rule_files_and_agents_are_read(self):
        for rel in ("AGENTS.md", ".claude/rules/a.md"):
            self.assertEqual(len(check.decision_id_findings(Path(rel), "Q-12\n", self.ids)), 1, rel)

    def test_other_files_and_missing_decisions_file_are_skipped(self):
        self.assertEqual(check.decision_id_findings(Path("backend/a.md"), "Q-12\n", self.ids), [])
        self.assertEqual(check.decision_id_findings(Path("docs/a.md"), "Q-12\n", None), [])

    def test_other_id_kinds_pass(self):
        self.assertEqual(check.decision_id_findings(Path("docs/a.md"), "B-1.1, R-7, T-3, ND-5\n", self.ids), [])


class TicketRowTests(unittest.TestCase):
    TICKETS = Path("docs/tickets.md")

    def setUp(self):
        self.statuses = check.load_statuses(GLOSSARY_TEXT)

    def findings(self, *rows):
        return check.ticket_findings(self.TICKETS, TICKET_HEAD + "\n".join(rows) + "\n", self.statuses)

    def test_statuses_come_from_the_glossary(self):
        self.assertEqual(self.statuses, {"To do", "Design", "Build", "Done", "Future"})

    def test_valid_rows_pass(self):
        rows = (
            "| T-1 | A | R-1 | Rules, Page | Done | None |",
            "| T-2 | B | R-2 | Rules, Page | Build | Page |",
            "| T-3 | C | R-3 | Rules | To do | Rules |",
            "| T-4 | D | None | None | Future | None |",
        )
        self.assertEqual(self.findings(*rows), [])

    def test_unknown_status_is_found(self):
        found = self.findings("| T-1 | A | R-1 | Rules | Doing | Rules |")
        self.assertEqual(found, [(3, "T-1 has the unknown status 'Doing'")])

    def test_current_stage_must_be_one_of_the_stages(self):
        found = self.findings("| T-1 | A | R-1 | Rules, Page | Build | API |")
        self.assertEqual(found, [(3, "T-1 has the current stage 'API' that is not one of its stages")])

    def test_done_and_future_need_the_current_stage_none(self):
        done = self.findings("| T-1 | A | R-1 | Rules | Done | Rules |")
        future = self.findings("| T-2 | A | None | None | Future | Rules |")
        self.assertEqual(done, [(3, "T-1 is Done and must have the current stage None")])
        self.assertEqual(len(future), 2)

    def test_other_files_and_other_lines_are_skipped(self):
        text = TICKET_HEAD + "| T-1 | A | R-1 | Rules | Doing | Rules |\n"
        self.assertEqual(check.ticket_findings(Path("docs/a.md"), text, self.statuses), [])
        self.assertEqual(check.ticket_findings(self.TICKETS, "1. T-1 is the walking skeleton.\n", self.statuses), [])


if __name__ == "__main__":
    unittest.main()
