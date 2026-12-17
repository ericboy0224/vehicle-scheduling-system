import unittest

import guard


def bash(command):
    return {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(guard.ROOT)}


def edit(path):
    return {"tool_name": "Edit", "tool_input": {"file_path": str(guard.ROOT / path)}}


class DevOrBuildTests(unittest.TestCase):
    def test_dev_and_build_commands_are_blocked(self):
        for command in (
            "npm run dev",
            "npm run build",
            "cd frontend && npm run build:prod",
            "rtk pnpm build",
            "yarn dev",
            "npm start",
            "pnpm --filter frontend build",
            "FOO=1 pnpm dev",
            "npx ng serve",
            "pnpm exec ng build",
            "bash -c 'npm run dev'",
            'echo "npm run build',
        ):
            self.assertEqual(guard.verdict(bash(command)), guard.DEV_OR_BUILD_MESSAGE, command)

    def test_other_commands_pass(self):
        for command in (
            "npm test",
            "npm run builder",
            "npm run dev-tools",
            "make codegen",
            "git status",
            "pnpm install",
            "pnpm exec openapi-ts",
            'git commit -m "npm run build is blocked"',
            "echo 'pnpm dev'",
        ):
            self.assertIsNone(guard.verdict(bash(command)), command)


class CommitCheckTests(unittest.TestCase):
    def test_skipping_the_commit_hook_is_blocked(self):
        for command in ("git commit --no-verify -m x", "git commit -nm 'feat(backend): add a thing'"):
            self.assertEqual(guard.verdict(bash(command)), guard.NO_VERIFY_MESSAGE, command)

    def test_normal_commits_pass(self):
        for command in ("git commit -m 'feat(backend): add n things'", "git commit -am x", "git commit -F msg.txt"):
            self.assertIsNone(guard.verdict(bash(command)), command)


class ShellWriteTests(unittest.TestCase):
    def test_writes_to_generated_files_are_blocked(self):
        for command in (
            "sed -i 's/a/b/' contracts/openapi.json",
            "perl -pi -e 's/a/b/' contracts/openapi.json",
            "echo x > contracts/openapi.json",
            "cat a.json | tee contracts/openapi.json",
            "cd frontend && rm -rf src/app/data-access/generated",
            "cp /tmp/a.ts frontend/src/app/data-access/generated/a.ts",
            "echo x > frontend/src/app/domain/generated/track-map.ts",
            "bash -c 'echo x >> contracts/openapi.json'",
        ):
            self.assertEqual(guard.verdict(bash(command)), guard.GENERATED_MESSAGE, command)

    def test_reads_and_other_writes_pass(self):
        for command in (
            "cat contracts/openapi.json",
            "cp contracts/openapi.json /tmp/openapi.json",
            "sed 's/a/b/' contracts/openapi.json",
            "grep -r x frontend/src/app/data-access/generated",
            "echo x > /tmp/openapi.json",
        ):
            self.assertIsNone(guard.verdict(bash(command)), command)


class FileTests(unittest.TestCase):
    def test_generated_files_are_blocked(self):
        for path in (
            "contracts/openapi.json",
            "frontend/src/app/data-access/generated/types.gen.ts",
            "frontend/src/app/domain/generated/track-map.ts",
        ):
            self.assertEqual(guard.verdict(edit(path)), guard.GENERATED_MESSAGE, path)

    def test_other_files_pass(self):
        for path in (
            "contracts/readme.md",
            "frontend/src/app/data-access/gateways/schedule.gateway.ts",
            "backend/scheduler/api/schemas/service.py",
        ):
            self.assertIsNone(guard.verdict(edit(path)), path)

    def test_path_outside_the_repository_passes(self):
        event = {"tool_name": "Write", "tool_input": {"file_path": "/tmp/openapi.json"}}
        self.assertIsNone(guard.verdict(event))


if __name__ == "__main__":
    unittest.main()
