# Harness

The harness is the set of files that keep agents and humans on the same rules. It makes sure that language, comments, terms, and layers stay the same in every change.

## Parts

| Part | File | Job |
|---|---|---|
| Project guide | AGENTS.md and CLAUDE.md | Holds the rules that always apply. CLAUDE.md imports AGENTS.md. |
| Glossary | docs/Glossary.md | Holds one term for each concept. AGENTS.md imports it, so each session reads it. |
| Rule files | .claude/rules | Hold rules for one area. The backend, frontend, docs, and codegen rules load only for matching paths. |
| Hooks | .claude/settings.json | Run the hygiene check after each edit. Run the hygiene check and the fast check at the end of each agent turn. |
| Fast check | tools/hygiene/fast_check.py | Runs `make check-fast` for the backend or the frontend when a file in it changed. |
| Guard | tools/hygiene/guard.py | Runs before a tool call. Blocks an edit of a generated file and a dev or build command. |
| Hygiene check | tools/hygiene/check.py | Rejects non-English text, comments, avoided words, full names in paths, banned calls, native controls, missing paths in docs, decision IDs without a heading, and wrong ticket rows. |
| Layer check, backend | backend/.importlinter | Rejects imports that break a backend layer, and an import from one router into another. |
| Layer check, frontend | frontend/.dependency-cruiser.cjs | Rejects imports that break a frontend layer, an import from one feature into another, and an import from shared into data-access or a feature. |
| Duplication check | tools/hygiene/jscpd.json | Runs jscpd on the frontend and backend source. Fails when the copied lines go above the threshold (D-38). |
| Wiring test | tools/hygiene/test_harness_wiring.py | Fails when `make check` or the CI workflow drops the duplication check, or when a layer rule of this table disappears. |
| Commit check | tools/hygiene/commit_msg.py, .githooks/commit-msg | Rejects a commit message that breaks the format below. |
| Codegen | Makefile, frontend/openapi-ts.config.ts, backend/scheduler/track_codegen.py | Makes the API contract, the generated client, and the track map file. |
| Make check | Makefile | Runs the checks of the CI workflow on your computer. |
| CI workflow | .github/workflows/ci.yml | Runs every check of the harness on each push and pull request. |

## Commit check

Each commit is one meaningful change. It has one purpose, one ticket, and its tests and documents. A reader who tracks a problem finds the change from the first line. Run `make hooks` once after a clone. Git then runs the check on each commit message.

```
<type>(<scope>): <summary>

<body that says why>

Ticket: T-3
```

1. Type: feat, fix, refactor, perf, test, docs, build, ci, chore, or revert.
2. Scope: backend, frontend, contracts, harness, docs, compose, or ci. Separate several scopes with commas. Each changed file must belong to a scope. Files under docs and the root README fit every scope.
3. Summary: three words or more, a lowercase verb first, no period at the end. The first line has 72 characters or fewer.
4. The ticket line names a ticket in docs/tickets.md, or says `Ticket: none`.
5. The message is English and uses Glossary terms.
6. A change to the generated client needs the API contract in the same commit. A change to the API contract or to the track map file needs the backend change in the same commit.

The guard blocks `git commit --no-verify`, so an agent cannot skip the check.

The command `python3 tools/hygiene/commit_msg.py --commit <hash>` checks one commit. It reads the message and the changed paths of that commit. The CI workflow runs it on each commit of a pull request. On a push, it runs it on each commit from `github.event.before` to `github.sha`.

## Hygiene check

The check runs nine tests.

1. Non-English text: the check rejects Chinese, Japanese, and Korean characters. A file under an i18n folder is exempt.
2. Comments: the check rejects each comment and each docstring that does not start with `keep:`. Tool pragmas such as `noqa`, `type:`, and `eslint-` are allowed.
3. Avoided words: the check rejects each phrase in the Avoid column of docs/Glossary.md. It splits camelCase and snake_case first. It also matches a plural. The Glossary file is exempt.
4. Short names: the check rejects a path that contains a full name from the Short names table of docs/Glossary.md. For example, backend/scheduler/application fails and `backend/scheduler/app` passes.
5. Banned calls: the check rejects a call to `effect` or `afterRenderEffect` in a TypeScript file.
6. Native controls: in a template under `frontend/src/app`, the check rejects a `table` without `mat-table`, an `input` without `matInput` or a slider thumb such as `matSliderThumb` inside `mat-slider`, a `textarea` without `matInput`, a `select`, and a `button` without a Material button attribute (D-23). A template is an HTML file or an inline `template:` string in a TypeScript file. The check also rejects an HTML comment in an inline template. A `>` inside a quoted attribute value does not end a tag.
7. Paths in docs: in docs/*.md, AGENTS.md, and .claude/rules/*.md, the check makes sure that each path in backticks exists. A path counts if it starts with a top folder of the repository, such as `backend/` or `docs/`. A path with a placeholder, such as `name`, `<`, or `*`, is skipped. A fenced code block is skipped.
8. Decision IDs: in the same files, each D- or Q- ID that a document cites must have a heading in docs/decisions.md. A heading such as `## D-8 / D-12` holds two IDs.
9. Ticket rows: each row of docs/tickets.md must have a status from the Ticket status row of docs/Glossary.md. The current stage must be one of the stages of the row, or None. A row with the status Done or Future must have the current stage None.

The hooks run the check in two places. After an edit, the check reads the edited file. When the agent stops, the check reads each changed file. If the check finds a problem, it exits with code 2 and prints the findings. The agent must fix them.

The command `make hygiene` reads the tracked files and the new files that git does not ignore. Add a local scratch folder, such as `.playwright-mcp/`, to .gitignore.

You can run the check by hand:

```
make hygiene
make hygiene-test
```

## Guard

The guard runs as a `PreToolUse` hook on `Edit`, `Write`, `MultiEdit`, and `Bash`. If the guard blocks a call, it exits with code 2 and the tool does not run. It blocks four things.

1. An edit of `contracts/openapi.json`, of a file under `frontend/src/app/data-access/generated`, or of a file under `frontend/src/app/domain/generated`. The `make codegen` command can still write these files, because it runs through `Bash`.
2. A `Bash` command that runs a dev, build, start, or serve script. This covers `npm`, `pnpm`, `yarn`, and `ng`. If the user wants the command, the user runs it with the `!` prefix.
3. A `Bash` command that writes to a generated file. This covers redirects, `tee`, `cp`, `mv`, `rm`, `sed -i`, and `perl -i`.
4. A `git commit` with `--no-verify` or `-n`, because it skips the commit check.

The guard splits each `Bash` command into words with a shell parser. Quoted text is one word, so a commit message that names a build command passes. The guard follows `cd` and `bash -c`. It cannot see every write. For example, a script in another language can still change a generated file.

## Limits of the comment check

1. In YAML, TOML, shell, and Dockerfile, the check finds only a comment that starts a line. A comment after a value is not found.
2. In TypeScript, a regular expression literal that contains `//` can give a false finding.
3. JSON and Markdown files have no comment check.

## Kept comments

A comment is allowed only after a human notice. When the human asks for one, start the comment with `keep:`. The check accepts it. An agent must not add a kept comment on its own.

## Change a term

1. Edit the row in docs/Glossary.md.
2. Run `make hygiene`.
3. Fix each finding. The new Avoid entry now rejects the old word.

## Write documents

Write each document in simple English. Use the `/simple-english:simple-english` skill for a new document. The main rules are:

1. Use short sentences. Procedural text has 20 words at most in a sentence. Descriptive text has 25.
2. Use active voice and simple tenses. Name the actor.
3. Put the condition before the command.
4. Use only the modals can, will, and must.
5. Use one word for one meaning. Use the Glossary term.
6. Do not use contractions, semicolons, or em-dashes.

The simple-english linter marks the word harness as a slop word. In this project, harness is a Glossary term. Ignore that finding.

## Codegen commands

| Command | Result |
|---|---|
| make contract | Writes contracts/openapi.json from the backend application. |
| make client | Writes frontend/src/app/data-access/generated from the contract. |
| make track-map | Writes the track map file frontend/src/app/domain/generated/track-map.ts from backend/scheduler/domain/track and the battery constants of backend/scheduler/domain/timeline. |
| make codegen | Runs the three commands in order. |
| make arch | Runs the backend layer check and the frontend layer check. |

## Make check

The command `make check` runs the checks of the CI workflow on your computer. Docker must run, because pytest starts a PostgreSQL container. Run it before a ticket stage is Done.

| Command | Checks |
|---|---|
| make check | `make hygiene`, `make hygiene-test`, `make dup`, `make check-backend`, and `make check-frontend`. |
| make dup | The duplication check. |
| make check-backend | `make check-backend-fast`, pytest, and `alembic upgrade head --sql`. |
| make check-backend-fast | Ruff, Ruff format, and the backend layer check. |
| make check-frontend | `make check-frontend-fast` and the unit tests. |
| make check-frontend-fast | Prettier, lint, and the frontend layer check. |
| make check-fast | `make check-backend-fast` and `make check-frontend-fast`. |

The command `make check` does not run three CI checks. The production build is a build script (AGENTS.md rule 6). The codegen check and `docker compose build` change files or start containers. CI runs them.

The Stop hook runs tools/hygiene/fast_check.py. If a file under backend/ changed, the script runs `make check-backend-fast`. If a file under frontend/ changed, it runs `make check-frontend-fast`. Each part takes a few seconds. If a check fails, the script exits with code 2 and prints the output. It does not run again in the same stop, so a failure cannot loop.

Prettier reads frontend/.prettierrc. The file frontend/.prettierignore excludes the generated client and the track map file.

## Light review

Before a ticket is Done, three review workers do a light review (D-25). The coordinator starts them after `make check` passes.

1. One worker reviews the backend, one reviews the frontend, and one reviews the harness and the documents.
2. Each worker runs the existing checks first.
3. Each worker reads at most 10 files and reports at most 10 findings.
4. Each finding names the file and line, the broken rule, the severity, and whether a check caught it.
5. Each finding becomes a check, a rule, or an open question on the ticket board. A finding that a check can catch becomes a check.
6. Each worker checks reuse and coupling. Look for a piece that two features copy, a piece that a second feature needs but that one feature still owns, a shared component that knows a feature, and a constant that the frontend copies from the backend. Use the rules in .claude/rules/reuse.md and the shared pieces table of docs/architecture.md.
7. The workers do not change files. The review reports go on the ticket board.

## Backend tests

Run `poetry run pytest` in the backend folder. The command runs the unit tests and the integration tests.

1. Unit tests in `tests/unit` need no database.
2. Integration tests in `tests/integration` start one PostgreSQL container with testcontainers-python for each test run (Q-26). Docker must run on your computer.
3. The container uses the image `postgres:17-alpine`, the same image as Docker Compose. The tests run `alembic upgrade head` on it first.
4. After each test, a fixture sets each traversal time back to 30 seconds.

The CI runner of GitHub Actions has Docker, so the backend job needs no extra step.

## CI workflow

GitHub Actions runs .github/workflows/ci.yml on each push and each pull request. The workflow has five jobs.

| Job | Checks |
|---|---|
| hygiene | `make hygiene`, `make hygiene-test`, and the commit check on each commit of a pull request or a push. |
| backend | Ruff, pytest, the backend layer check, and `alembic upgrade head --sql`. |
| frontend | Prettier, lint, the frontend layer check, the duplication check, the unit tests, and the production build. |
| codegen | `make codegen`, then `git diff --exit-code` on the API contract, the generated client, and the track map file. |
| compose | `docker compose build`. |

The frontend unit tests run in jsdom, which is a browser DOM in Node.js.
