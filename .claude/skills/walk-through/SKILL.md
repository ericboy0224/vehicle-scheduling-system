---
name: walk-through
description: Start the Vehicle Scheduling System with Docker Compose and open its pages in the browser. Use when the user types /walk-through, or asks to run, try, or see the app.
---

# Walk-through

The walk-through starts the app and shows it to the user. The script is `tools/walk-through/walk_through.py`. It needs only Python 3 and Docker.

## Rules

1. The user typed /walk-through, so the user asks you to start the app (AGENTS.md rule 6). This covers only the commands of this skill.
2. Do not run any other dev, build, start, or serve script, such as `pnpm dev`, `pnpm build`, or `ng serve`.
3. Never delete user data without a clear yes from the user. `docker compose down -v` deletes the database volume. Run `stop --volumes` only when the user asks for it.
4. Run each command from the root folder of the repository. Show the user the output of each command.

## Start

1. Run `python3 tools/walk-through/walk_through.py start`.
2. If the script exits with code 3, Docker does not run. Tell the user to start Docker, then run the command again.
3. If the script exits with code 4, the backend did not start in 300 seconds. Run `docker compose logs backend`, and tell the user the last error lines.
4. If the script exits with code 0, the app runs and the browser opens http://localhost:8080. Give the user the list of pages from the output. Each page has one line that says what it is for.

Then offer to stop the app. Wait for the answer.

## Stop

1. Run `python3 tools/walk-through/walk_through.py stop`. It runs `docker compose down` and keeps the database volume, so the schedule stays.
2. Add `--volumes` only if the user asks to delete the data. Say first that this deletes the whole schedule.
