# Project guide

This repository builds a vehicle scheduling system for a fixed track map. The requirements are in docs/requirements.md. The stack is Angular, FastAPI, PostgreSQL, and Docker Compose.

@docs/Glossary.md

## Rules that always apply

1. Write all text in English. This covers code, identifiers, documents, commit messages, and configuration. The only exception is a file under an i18n folder.
2. Do not write comments or docstrings. If a human notice asks for one, start it with `keep:`.
3. Use the terms in docs/Glossary.md. If a concept has no term, add one to the Glossary in the same change. Never use a word from the Avoid column. In paths and identifiers, use the short name from the Short names table.
4. Read docs/architecture.md before you add a file. Obey the layer directions. The tools `lint-imports` and `depcruise` reject wrong imports.
5. Do not edit generated files. Change the API contract, then run `make codegen`.
6. Do not run a dev, build, start, or serve script, such as `pnpm dev` or `pnpm build`, unless the user asks.
7. Write documents in simple English. The style rules are in docs/harness.md.
8. Record each accepted decision in docs/decisions.md. Record each requirement change in docs/requirements.md.
9. Keep docs short. Docs hold only accepted decisions and done work. Discussions, options, and experiment data go on the ticket board artifact. Docs do not copy the ticket board.
10. If the work on a ticket moves to a new stage, change its row in docs/tickets.md in the same change. Then update the ticket board.
11. Make each commit one meaningful change: one purpose, one ticket, with its tests and documents. The commit check enforces the message format in docs/harness.md.
12. Before you build a page, make a mock on a design canvas artifact. Build the page only after the user accepts the mock. The page must match the mock (D-21).
13. Before a ticket is Done, run `make check`. Then do the light review in docs/harness.md. Each finding becomes a check, a rule, or an open question.

## Where to find things

1. docs/tickets.md: the status of each ticket. Read it first.
2. docs/data-model.md: the accepted tables.
3. docs/decisions.md: the accepted decisions.
4. docs/architecture.md: layers, folders, and the table that maps a change to a layer.
5. docs/harness.md: rules, hooks, and codegen commands.
6. .claude/rules: rules that apply to one area of the repository.
7. tools/hygiene/check.py: the check that enforces rules 1 to 3.
