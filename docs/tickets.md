# Tickets

This file shows the status of each ticket. The [ticket board](https://share.orca.dev/a/K2a64gUi53kI) holds the goals, the stage outputs, and the discussions.

1. T-1 is the walking skeleton. Each later ticket is a vertical slice for one page.
2. Each stage has one state: To do, Design, Build, or Done.
3. The current stage is the first stage that is not Done. The ticket status is the state of the current stage. If that stage is To do and an earlier stage is Done, the status is Build.
4. If the work moves to a new stage, change this file in the same change.
5. The data model is not a ticket. A Data model stage builds only the tables in docs/data-model.md.
6. A future ticket has no stages, and its status is Future. We do not build it.

| Ticket | Title | Requirements | Stages | Status | Current stage |
|---|---|---|---|---|---|
| T-1 | Walking skeleton | R-8, Submission | Harness, Backend base, Database, Frontend base, Codegen, Docker Compose, CI | Done | None |
| T-2 | Block Configuration | R-7 | Rules, Data model, API, Page | Done | None |
| T-3 | Schedule Editor | R-1 to R-5 | Rules, Data model, API, Page | Done | None |
| T-4 | Schedule Viewer | R-6 | API, Page | Done | None |
| T-5 | Conflict report | B-1.1, B-1.2, B-1.3 | Rules, API, Page | Done | None |
| T-6 | Track map and path builder | B-2, B-2.1 | Rules, Page | Done | None |
| T-7 | Playback | B-2.2 | API, Page | Done | None |
| T-8 | Schedule generation | B-3 | Rules, API, Page | Done | None |
| T-9 | Submission | Submission | README, Clean run, Demo video | Done | None |
| T-10 | Vehicle types | None | None | Future | None |
| T-11 | Service number | None | None | Future | None |
| T-12 | Page improvements | B-2, R-6, R-5, R-7 | Track map drawing, Viewer, Editor filter, Block map, Bar focus | Done | None |
| T-13 | Walk-through | Submission | Skill, Tour, README | Done | None |
| T-14 | QA fixes | R-5, R-7, B-2.2, B-3 | Safety, Rest | Done | None |
| T-15 | Yard return warning | B-1 | Rules, API, Page | Done | None |
