---
name: walk-through
description: Start the Vehicle Scheduling System with Docker Compose, open its pages in the browser, and offer a live tour of each feature. Use when the user types /walk-through, or asks to run, try, or see the app.
---

# Walk-through

The walk-through starts the app and shows it to the user. The script is `tools/walk-through/walk_through.py`. It needs only Python 3 and Docker. The tour also needs Node.js 22 and Playwright.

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

Then offer the user two options: the tour, and stop. Wait for the answer.

## Tour

The tour plays each feature live in a browser window. A card beside each part of the page explains it in plain words. It takes about 12 minutes. The tour changes the schedule and the traversal times, so it runs only on an empty schedule.

1. Run `python3 tools/walk-through/walk_through.py check`.
2. If the check exits with code 0, the schedule is empty and each traversal time is 30 seconds. Tell the user that the tour leaves a generated day in the schedule. Go to step 5.
3. If the check exits with code 5, the app holds user data. Tell the user the reason from the output. Offer two options: stop here, or run the tour in a separate copy of the app on port 8081. The separate copy has its own database, so the user data stays untouched.
4. If the user picks the separate copy, run `python3 tools/walk-through/walk_through.py start --project vss-tour --port 8081 --no-open`. Use `--project vss-tour --port 8081` in each later command of the tour.
5. Run `python3 tools/walk-through/walk_through.py tour`. Do not add `--headless`, because the user watches the browser window.
6. If the tour exits with code 6, Playwright or Node.js is missing. Tell the user the install command from the output, and ask before you run it. The command for Playwright is `npm ci --prefix tools/walk-through`. Then run the tour again.
7. If the separate copy holds the data of an earlier tour, the check exits with code 5. Ask the user before you run `python3 tools/walk-through/walk_through.py stop --project vss-tour --volumes`. This deletes only the database of the separate copy. Then start it again.
8. When the tour ends, tell the user which copy holds the tour data. If it is the separate copy, offer to remove it with `stop --project vss-tour --volumes`, and wait for a yes.

## Stop

1. Run `python3 tools/walk-through/walk_through.py stop`. It runs `docker compose down` and keeps the database volume, so the schedule stays.
2. Add `--volumes` only if the user asks to delete the data. Say first that this deletes the whole schedule.
