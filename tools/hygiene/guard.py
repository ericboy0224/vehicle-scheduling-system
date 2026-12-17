import json
import re
import shlex
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GENERATED = re.compile(r"^(contracts/openapi\.json$|frontend/src/app/(data-access|domain)/generated(/|$))")
UNPARSED_DEV_OR_BUILD = re.compile(r"(?<![\w-])(npm|pnpm|yarn)\s+(run\s+)?(dev|build)(?![\w-])")
CONTROL = {"&&", "||", ";", "|", "&", "|&", "(", ")", ";;"}
REDIRECTS = {">", ">>", ">|", "&>", "&>>"}
WRAPPERS = {"rtk", "proxy", "sudo", "command", "exec", "time", "nohup", "env"}
SHELLS = {"sh", "bash", "zsh"}
PACKAGE_MANAGERS = {"npm", "pnpm", "yarn"}
EXEC_PREFIXES = (["npx"], ["pnpm", "exec"], ["pnpm", "dlx"], ["yarn", "exec"])
BLOCKED_SCRIPTS = {"dev", "build", "start", "serve"}
FLAGS_WITH_VALUE = {"--filter", "-F", "-C", "--dir", "--prefix", "--cwd", "-w", "--workspace"}
WRITES_EVERY_ARG = {"rm", "mv", "touch", "truncate", "tee", "patch", "unlink"}
WRITES_LAST_ARG = {"cp", "ln", "install", "rsync"}
IN_PLACE = re.compile(r"^(-[a-zA-Z]*i|--in-place)")

GENERATED_MESSAGE = (
    "This file is generated. Change a router or a schema in backend/scheduler/api, "
    "then run make codegen."
)
NO_VERIFY_MESSAGE = (
    "Do not skip the commit-msg hook. Fix the commit message so that the commit check passes."
)
DEV_OR_BUILD_MESSAGE = (
    "Do not run a dev, build, start, or serve command. Run it only when the user asks. "
    "The user can run it with the ! prefix."
)


def command_parts(command):
    lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    found, current = [], []
    for word in lexer:
        if word in CONTROL:
            found.append(current)
            current = []
        else:
            current.append(word)
    found.append(current)
    return [words for words in found if words]


def without_wrappers(words):
    while words and (words[0] in WRAPPERS or re.match(r"^\w+=", words[0])):
        words = words[1:]
    return words


def skips_commit_check(words):
    flags = [word for word in words[2:] if word.startswith("-")]
    return words[:2] == ["git", "commit"] and any(
        flag == "--no-verify" or (not flag.startswith("--") and "n" in flag[1:]) for flag in flags
    )


def runs_dev_or_build(words):
    for prefix in EXEC_PREFIXES:
        if words[: len(prefix)] == prefix:
            return words[len(prefix) : len(prefix) + 2] in (["ng", "serve"], ["ng", "build"])
    if words[:2] in (["ng", "serve"], ["ng", "build"]):
        return True
    if words[0] not in PACKAGE_MANAGERS:
        return False
    args, skip = [], False
    for word in words[1:]:
        if skip:
            skip = False
        elif word in FLAGS_WITH_VALUE:
            skip = True
        elif not word.startswith("-"):
            args.append(word)
    if args[:1] in (["run"], ["run-script"]):
        args = args[1:]
    return bool(args) and args[0].split(":")[0] in BLOCKED_SCRIPTS


def written_paths(words):
    paths = [words[i + 1] for i in range(len(words) - 1) if words[i] in REDIRECTS]
    plain = [
        word
        for i, word in enumerate(words)
        if word not in REDIRECTS and (i == 0 or words[i - 1] not in REDIRECTS)
    ]
    if not plain:
        return paths
    name = Path(plain[0]).name
    args = [word for word in plain[1:] if not word.startswith("-")]
    if name in WRITES_EVERY_ARG:
        paths += args
    elif name in WRITES_LAST_ARG and args:
        paths.append(args[-1])
    elif name in {"sed", "perl"} and any(IN_PLACE.match(word) for word in plain[1:]):
        paths += args
    elif name == "dd":
        paths += [word[3:] for word in args if word.startswith("of=")]
    return paths


def resolve(cwd, path):
    return (cwd / Path(path).expanduser()).resolve()


def is_generated(path):
    return path.is_relative_to(ROOT) and bool(GENERATED.match(path.relative_to(ROOT).as_posix()))


def bash_verdict(command, cwd):
    try:
        parsed = command_parts(command)
    except ValueError:
        return DEV_OR_BUILD_MESSAGE if UNPARSED_DEV_OR_BUILD.search(command) else None
    for words in map(without_wrappers, parsed):
        if not words:
            continue
        if words[0] == "cd":
            cwd = resolve(cwd, words[1]) if len(words) > 1 else Path.home()
            continue
        if Path(words[0]).name in SHELLS and "-c" in words[:-1]:
            message = bash_verdict(words[words.index("-c") + 1], cwd)
            if message:
                return message
            continue
        if skips_commit_check(words):
            return NO_VERIFY_MESSAGE
        if runs_dev_or_build(words):
            return DEV_OR_BUILD_MESSAGE
        if any(is_generated(resolve(cwd, path)) for path in written_paths(words)):
            return GENERATED_MESSAGE
    return None


def verdict(event):
    tool_input = event.get("tool_input", {})
    if event.get("tool_name") == "Bash":
        return bash_verdict(tool_input.get("command", ""), Path(event.get("cwd") or ROOT))
    file_path = tool_input.get("file_path")
    if not file_path:
        return None
    return GENERATED_MESSAGE if is_generated(Path(file_path).resolve()) else None


def main():
    message = verdict(json.load(sys.stdin))
    if message:
        print(message, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
