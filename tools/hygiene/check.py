import ast
import io
import json
import re
import subprocess
import sys
import tokenize
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GLOSSARY = ROOT / "docs" / "Glossary.md"
GLOSSARY_REL = Path("docs/Glossary.md")
DECISIONS = ROOT / "docs" / "decisions.md"
TICKETS_REL = Path("docs/tickets.md")

C_LIKE = {".ts", ".tsx", ".js", ".mjs", ".cjs"}
CSS_LIKE = {".css", ".scss"}
HASH_SUFFIXES = {".yml", ".yaml", ".toml", ".sh", ".ini", ".cfg"}
HASH_NAMES = {"Dockerfile", "Makefile", ".gitignore", ".dockerignore", ".importlinter"}
TEXT_SUFFIXES = C_LIKE | CSS_LIKE | HASH_SUFFIXES | {".py", ".html", ".md", ".json"}
SKIPPED_PARTS = {".git", "node_modules", ".venv", "dist", ".angular", "__pycache__", "generated"}
SKIPPED_NAMES = {"poetry.lock", "pnpm-lock.yaml"}

CJK = re.compile("[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]")
ALLOWED = re.compile(
    r"^(keep:|noqa|type:|pragma|pyright:|ruff:|fmt:|isort:|pylint:|eslint-|@ts-|"
    r"prettier-ignore|istanbul|c8 |webpack|syntax=|escape=|<reference|!)"
)
HTML_COMMENT = re.compile(r"<!--(.*?)-->", re.DOTALL)
BANNED_CALL = re.compile(r"(?<![\w$.])(effect|afterRenderEffect)\s*\(")
NATIVE_TAG = re.compile(r"<(table|input|textarea|select|button)\b((?:\"[^\"]*\"|'[^']*'|[^'\">])*)>", re.IGNORECASE)
SLIDER_THUMB = re.compile(r"\b(matSliderThumb|matSliderStartThumb|matSliderEndThumb)\b")
SLIDER_OPEN = re.compile(r"<mat-slider\b", re.IGNORECASE)
SLIDER_CLOSE = re.compile(r"</mat-slider\s*>", re.IGNORECASE)
INLINE_TEMPLATE = re.compile(r"\btemplate\s*:\s*`((?:\\.|[^`\\])*)`")
INLINE_CODE = re.compile(r"`([^`\n]+)`")
FENCE = re.compile(r"^```.*?^```", re.DOTALL | re.MULTILINE)
PLACEHOLDER = re.compile(r"[<>*{}$\s]|(?:^|/)name\b")
DOC_FOLDERS = {".claude/rules"}
DECISION_ID = re.compile(r"\b[DQ]-\d+\b")
DECISION_HEADING = re.compile(r"^##\s.*", re.MULTILINE)
TICKET_ROW = re.compile(r"^\|\s*T-\d+\s*\|.*\|\s*$", re.MULTILINE)
MATERIAL_ATTR = {
    "table": re.compile(r"\bmat-table\b"),
    "input": re.compile(r"\bmatInput\b"),
    "textarea": re.compile(r"\bmatInput\b"),
    "button": re.compile(r"\b(matButton|matIconButton|matFab|matMiniFab|mat-(flat-|stroked-|raised-|icon-)?button|mat-(mini-)?fab)\b"),
}
MATERIAL_HINT = {
    "table": "use mat-table",
    "input": "add matInput inside mat-form-field, or matSliderThumb inside mat-slider",
    "textarea": "add matInput inside mat-form-field",
    "select": "use mat-select",
    "button": "add matButton",
}


def python_comments(text):
    found = []
    try:
        for token in tokenize.generate_tokens(io.StringIO(text).readline):
            if token.type == tokenize.COMMENT:
                found.append((token.start[0], token.string[1:]))
        tree = ast.parse(text)
    except (tokenize.TokenError, SyntaxError, ValueError):
        return found
    owners = (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)
    for node in ast.walk(tree):
        if isinstance(node, owners) and node.body:
            first = node.body[0]
            is_text = isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant)
            if is_text and isinstance(first.value.value, str):
                found.append((first.lineno, first.value.value))
    return found


def c_like_comments(text, line_comments, skip_urls):
    found = []
    i, n, line = 0, len(text), 1
    while i < n:
        char, pair = text[i], text[i : i + 2]
        if char == "\n":
            line += 1
            i += 1
        elif char in "'\"`":
            i += 1
            while i < n and text[i] != char:
                if text[i] == "\\":
                    i += 1
                if i < n and text[i] == "\n":
                    line += 1
                    if char != "`":
                        break
                i += 1
            i += 1
        elif pair == "//" and line_comments:
            end = text.find("\n", i)
            end = n if end == -1 else end
            found.append((line, text[i + 2 : end]))
            i = end
        elif pair == "/*":
            end = text.find("*/", i + 2)
            end = n if end == -1 else end + 2
            found.append((line, text[i + 2 : end - 2]))
            line += text.count("\n", i, end)
            i = end
        elif skip_urls and text.startswith("url(", i):
            end = text.find(")", i)
            i = n if end == -1 else end + 1
        else:
            i += 1
    return found


def hash_comments(text):
    return [
        (number, line.lstrip()[1:])
        for number, line in enumerate(text.splitlines(), 1)
        if line.lstrip().startswith("#")
    ]


def html_comments(text):
    return [
        (text.count("\n", 0, match.start()) + 1, match.group(1))
        for match in HTML_COMMENT.finditer(text)
    ]


def comment_findings(name, text):
    path = Path(name)
    if path.suffix == ".py":
        found = python_comments(text)
    elif path.suffix in C_LIKE:
        found = c_like_comments(text, True, False)
    elif path.suffix in CSS_LIKE:
        found = c_like_comments(text, path.suffix == ".scss", True)
    elif path.suffix == ".html":
        found = html_comments(text)
    elif path.suffix in HASH_SUFFIXES or path.name in HASH_NAMES:
        found = hash_comments(text)
    else:
        found = []
    return [
        (line, "comment without the keep: prefix")
        for line, body in sorted(found)
        if not ALLOWED.match(body.strip().lstrip("/*").strip())
    ]


def load_rules(glossary_text):
    rules = []
    in_table = False
    for line in glossary_text.splitlines():
        if line.startswith("| Term"):
            in_table = True
        elif not line.startswith("|"):
            in_table = False
        elif in_table:
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            if len(cells) >= 3 and cells[0].strip("-: "):
                rules.extend((cells[0], phrase) for phrase in re.findall(r"`([^`]+)`", cells[2]))
    return rules


def load_short_names(glossary_text):
    names = {}
    in_table = False
    for line in glossary_text.splitlines():
        if line.startswith("| Full"):
            in_table = True
        elif not line.startswith("|"):
            in_table = False
        elif in_table:
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            if len(cells) >= 2 and cells[0].strip("-: "):
                names[cells[0].lower()] = cells[1].strip("`")
    return names


def path_findings(rel, short_names):
    return [
        (1, f"use '{short_names[part]}' instead of '{part}' in the path")
        for part in dict.fromkeys(re.split(r"[-_./]", rel.as_posix().lower()))
        if part in short_names
    ]


def normalize(text):
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", spaced.lower()).strip()


def term_findings(text, rules):
    patterns = [
        (term, phrase, re.compile(rf"(?<![a-z0-9]){re.escape(normalize(phrase))}s?(?![a-z0-9])"))
        for term, phrase in rules
    ]
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        flat = normalize(line)
        found.extend(
            (number, f"use '{term}' instead of '{phrase}'")
            for term, phrase, pattern in patterns
            if pattern.search(flat)
        )
    return found


def api_findings(name, text):
    if Path(name).suffix not in {".ts", ".tsx"}:
        return []
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        match = BANNED_CALL.search(line)
        if match:
            found.append((number, f"{match.group(1)} is banned: use computed or linkedSignal"))
    return found


def templates(rel, text):
    if rel.parts[:3] != ("frontend", "src", "app"):
        return []
    if rel.suffix == ".html":
        return [(0, text)]
    if rel.suffix == ".ts":
        return [(text.count("\n", 0, match.start(1)), match.group(1)) for match in INLINE_TEMPLATE.finditer(text)]
    return []


def inside_slider(body, position):
    before = body[:position]
    return len(SLIDER_OPEN.findall(before)) > len(SLIDER_CLOSE.findall(before))


def is_material(tag, attributes, body, position):
    rule = MATERIAL_ATTR.get(tag)
    if rule is not None and rule.search(attributes):
        return True
    return tag == "input" and bool(SLIDER_THUMB.search(attributes)) and inside_slider(body, position)


def template_findings(rel, text):
    found = []
    for offset, body in templates(rel, text):
        for match in NATIVE_TAG.finditer(body):
            tag = match.group(1).lower()
            if not is_material(tag, match.group(2), body, match.start()):
                line = offset + body.count("\n", 0, match.start()) + 1
                found.append((line, f"native <{tag}>: {MATERIAL_HINT[tag]} (Q-24)"))
        if rel.suffix == ".ts":
            found.extend(
                (offset + line, "comment without the keep: prefix")
                for line, comment in html_comments(body)
                if not ALLOWED.match(comment.strip())
            )
    return found


def is_doc(rel):
    return rel.suffix == ".md" and (rel.parent.as_posix() in DOC_FOLDERS | {"docs"} or rel == Path("AGENTS.md"))


def doc_path_findings(rel, text, root=ROOT):
    if not is_doc(rel):
        return []
    tops = {entry.name for entry in root.iterdir() if entry.is_dir() and entry.name not in SKIPPED_PARTS}
    prose = FENCE.sub(lambda match: "\n" * match.group(0).count("\n"), text)
    found = []
    for match in INLINE_CODE.finditer(prose):
        path = match.group(1).rstrip("/")
        top = path.split("/")[0]
        if "/" in match.group(1) and top in tops and not PLACEHOLDER.search(path) and not (root / path).exists():
            found.append((prose.count("\n", 0, match.start()) + 1, f"the path '{path}' does not exist"))
    return found


def load_decision_ids(decisions_text):
    return {match for heading in DECISION_HEADING.findall(decisions_text) for match in DECISION_ID.findall(heading)}


def load_statuses(glossary_text):
    for line in glossary_text.splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if line.startswith("|") and cells[0] == "Ticket status" and len(cells) >= 2:
            first = cells[1].split(".")[0]
            listed = re.split(r",\s*(?:or\s+)?|\s+or\s+", first)
            return {*listed, *re.findall(r"has the status (\w+)", cells[1])}
    return set()


def decision_id_findings(rel, text, decision_ids):
    if decision_ids is None or not is_doc(rel):
        return []
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        found.extend(
            (number, f"{match} has no heading in docs/decisions.md")
            for match in dict.fromkeys(DECISION_ID.findall(line))
            if match not in decision_ids
        )
    return found


def ticket_findings(rel, text, statuses):
    if rel != TICKETS_REL or not statuses:
        return []
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        if not TICKET_ROW.match(line):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) != 6:
            found.append((number, "a ticket row needs six columns"))
            continue
        ticket, _, _, stages, status, current = cells
        if status not in statuses:
            found.append((number, f"{ticket} has the unknown status '{status}'"))
        elif status in {"Done", "Future"} and current != "None":
            found.append((number, f"{ticket} is {status} and must have the current stage None"))
        if current != "None" and current not in [stage.strip() for stage in stages.split(",")]:
            found.append((number, f"{ticket} has the current stage '{current}' that is not one of its stages"))
    return found


def file_findings(rel, text, rules, short_names=None, decision_ids=None, statuses=None):
    found = path_findings(rel, short_names or {})
    if "i18n" not in rel.parts:
        found.extend(
            (number, "non-English text")
            for number, line in enumerate(text.splitlines(), 1)
            if CJK.search(line)
        )
    found.extend(comment_findings(rel.name, text))
    found.extend(api_findings(rel.name, text))
    found.extend(template_findings(rel, text))
    found.extend(doc_path_findings(rel, text))
    found.extend(decision_id_findings(rel, text, decision_ids))
    found.extend(ticket_findings(rel, text, statuses))
    if rel != GLOSSARY_REL:
        found.extend(term_findings(text, rules))
    return sorted(found)


def is_checked(rel):
    if SKIPPED_PARTS & set(rel.parts) or rel.name in SKIPPED_NAMES:
        return False
    return rel.name in HASH_NAMES or rel.suffix in TEXT_SUFFIXES


def git_files(*args):
    result = subprocess.run(
        ["git", "-C", str(ROOT), "ls-files", *args], capture_output=True, text=True
    )
    return [ROOT / name for name in result.stdout.splitlines()]


def targets(argv):
    if argv == ["--all"]:
        return git_files("-c", "-o", "--exclude-standard")
    if argv == ["--hook"]:
        event = json.load(sys.stdin)
        if event.get("hook_event_name") == "Stop":
            if event.get("stop_hook_active"):
                return []
            return git_files("-m", "-o", "--exclude-standard")
        file_path = event.get("tool_input", {}).get("file_path")
        return [Path(file_path)] if file_path else []
    return [Path(arg) for arg in argv]


def run(paths, rules, short_names, decision_ids=None, statuses=None):
    report = []
    for path in sorted(set(paths)):
        resolved = path.resolve()
        if not resolved.is_relative_to(ROOT):
            continue
        rel = resolved.relative_to(ROOT)
        if not resolved.is_file() or not is_checked(rel):
            continue
        text = resolved.read_text(encoding="utf-8", errors="replace")
        report.extend(f"{rel}:{n}: {message}" for n, message in file_findings(rel, text, rules, short_names, decision_ids, statuses))
    return report


def main(argv):
    glossary = GLOSSARY.read_text(encoding="utf-8") if GLOSSARY.exists() else ""
    decisions = DECISIONS.read_text(encoding="utf-8") if DECISIONS.exists() else None
    decision_ids = load_decision_ids(decisions) if decisions is not None else None
    report = run(targets(argv), load_rules(glossary), load_short_names(glossary), decision_ids, load_statuses(glossary))
    if report:
        print("\n".join(report), file=sys.stderr)
        print("Fix every finding above. The rules are in docs/harness.md.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
