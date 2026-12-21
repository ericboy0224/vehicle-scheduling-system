# Vehicle Scheduling System

## Demo video

Watch the [narrated demo video](https://drive.google.com/file/d/1dk8NE786jmHQ9lz8ejqVlhM-ThN3WNCH/view?usp=sharing) on Google Drive (18 minutes, with sound). It shows each page and each feature from start to end.

## Design artifacts

Each page started from a mock that the user accepted (D-21). The ticket board and the mocks are Orca artifacts. They show the options, the reasons, and the screens of each decision. The screens are in English. The notes are in Traditional Chinese.

| Artifact | What it shows | Decision |
|---|---|---|
| [Ticket board](https://share.orca.dev/a/K2a64gUi53kI) | Each ticket with its stages, open questions, discussions, and experiment data | [D-5](docs/decisions.md#d-5-docs-hold-decisions-the-ticket-board-holds-the-talk) |
| [Track map prototypes](https://share.orca.dev/a/8PxJORw6T78E) | The ngx-vflow prototype. The [Cytoscape.js](https://share.orca.dev/a/OxooQ1Yjkzzs) and [SVG](https://share.orca.dev/a/dd2NsscukqgU) prototypes are the other two options | [Q-2](docs/decisions.md#q-2-the-track-map-uses-ngx-vflow) |
| [Schedule Editor](https://share.orca.dev/a/zOMr1EEZ52_N) | The service list and the Service drawer | [D-27](docs/decisions.md#d-27-the-schedule-editor-design) |
| [Schedule Viewer](https://share.orca.dev/a/qrmtjLHbhJ5e) | The Gantt chart and the stop table | [D-28](docs/decisions.md#d-28-the-schedule-viewer-design) |
| [Live updates](https://share.orca.dev/a/OlI9SOMvFLTr) | Server-Sent Events and the schedule version | [Q-31](docs/decisions.md#q-31-live-updates-use-server-sent-events) |
| [Conflict report](https://share.orca.dev/a/PIuwndOVpxNh) | Each conflict kind and where a page shows it | [D-29](docs/decisions.md#d-29-the-conflict-report-design) |
| [Track map and path builder](https://share.orca.dev/a/hzalFDHZJoOV) | The map drawing and the path builder | [D-32](docs/decisions.md#d-32-the-track-map-and-path-builder-design) |
| [Playback](https://share.orca.dev/a/VkIyf-1bbHAG) | The Playback controls and the vehicle marks | [D-34](docs/decisions.md#d-34-the-playback-design) |
| [Schedule generation](https://share.orca.dev/a/dGNuK7Dlh1d7) | The Generation drawer, the generator method, and its experiment data | [Q-32 to Q-38](docs/decisions.md#q-32--q-33--q-34--q-35--q-36--q-37--q-38-the-schedule-generation-design) |
| [Page improvements](https://share.orca.dev/a/WGVbiiRzcCoI) | The wide Gantt chart, the service filter, and the Block Configuration map | [D-37](docs/decisions.md#d-37-the-page-improvements-design) |
| [Bar focus](https://share.orca.dev/a/N1uXYcVqGTJD) | A click on one Gantt bar and its bar card | [D-37](docs/decisions.md#d-37-the-page-improvements-design) |
| [Impact dialog](https://share.orca.dev/a/uRtBYxoeXuI9) | The impact of a traversal time change before an apply | [D-40](docs/decisions.md#d-40-the-qa-fixes) |
| [Yard return warning](https://share.orca.dev/a/TvLEJ54uv-hB) | The warning level and its yellow marks | [D-41](docs/decisions.md#d-41--q-39--q-40-the-yard-return-warning) |

## AI-first: try it with one command

1. Install Docker and start it.
2. Open this repository in Claude Code.
3. Type `/walk-through`.

The agent starts the app with Docker Compose, opens it in your browser, and lists each page. Then it offers a tour. The tour plays each feature live in a browser window, with a short card for each step. The tour changes the schedule. If your schedule is not empty, the agent asks first. It can run the tour in a separate copy of the app, so your data stays untouched.

If you do not use an agent, follow [Setup and run](#setup-and-run).

## About the system

This system plans services for vehicles on a fixed track map. A service is one scheduled run of one vehicle along one path. A user builds the schedule, sets the traversal time of each block, and watches the schedule play on the track map. The backend checks every change and blocks each change that adds a conflict.

The stack is Angular, FastAPI, PostgreSQL, and Docker Compose. The source assignment and our requirement IDs are in [docs/requirements.md](docs/requirements.md). Each term in this file has one meaning, given in [docs/Glossary.md](docs/Glossary.md).

## Contents

1. [Demo video](#demo-video)
2. [Design artifacts](#design-artifacts)
3. [AI-first: try it with one command](#ai-first-try-it-with-one-command)
4. [Pages and features](#pages-and-features)
5. [Setup and run](#setup-and-run)
6. [Data model](#data-model)
7. [API design](#api-design)
8. [Assumptions](#assumptions)
9. [Design trade-offs](#design-trade-offs)
10. [Architecture](#architecture)
11. [Harness](#harness)
12. [More documents](#more-documents)

## Pages and features

| Page | URL path | What a user does |
|---|---|---|
| Schedule Viewer | `/schedule-viewer` | Sees the full schedule as a Gantt chart and a stop table. It is read-only and is the start page. |
| Schedule Editor | `/schedule-editor` | Adds, edits, and deletes services in the Service drawer. Opens the Generation drawer for schedule generation. |
| Block Configuration | `/block-config` | Sets the traversal time of each block, sees the impact, and applies the changes. |
| Playback | `/playback` | Plays the schedule on the track map at 10x, 60x, or 300x. |

The system meets every core requirement (R-1 to R-8) and every bonus requirement:

1. B-1.1: The system reports an occupancy conflict for a block, an interlock group, or a platform.
2. B-1.2: The system reports a low-battery conflict.
3. B-1.3: The system reports an insufficient-charge conflict.
4. B-2: The track map follows the source image. The Schedule Editor and Playback show it.
5. B-2.1: The path builder lets a user click nodes on the track map to build a path.
6. B-2.2: Playback shows each vehicle position, its active service, its battery level, and each conflict.
7. B-3: Schedule generation builds a schedule without conflicts from a departure interval and a generation window.

The pages update live. When another user changes the schedule, the Schedule Viewer and the Schedule Editor read it again.

## Setup and run

You need Docker with Docker Compose. Run this command in the root folder:

```
docker compose up
```

Docker Compose starts three containers.

| Container | Image or build | Port |
|---|---|---|
| db | `postgres:17-alpine` | Not published |
| backend | `backend/Dockerfile`, uvicorn on port 8000 | Not published |
| frontend | `frontend/Dockerfile`, nginx on port 80 | Published as 8080 |

The backend waits for the health check of the database. Then it runs `alembic upgrade head` and starts uvicorn. The migrations create the 14 blocks with a traversal time of 30 seconds each. The schedule starts empty.

Open the pages at these URLs:

1. Schedule Viewer: http://localhost:8080/schedule-viewer
2. Schedule Editor: http://localhost:8080/schedule-editor
3. Block Configuration: http://localhost:8080/block-config
4. Playback: http://localhost:8080/playback

To publish the app on another port, set `FRONTEND_PORT`, for example `FRONTEND_PORT=8090 docker compose up`.

The URL http://localhost:8080 opens the Schedule Viewer. nginx in the frontend container sends each path under `/api` to the backend and removes the prefix. For example, the health check is at http://localhost:8080/api/health.

To make a full schedule fast, open the Schedule Editor and click Generate schedule.

### Run the tests

The tests run on your computer, not in Docker Compose. You need Python 3.13, Poetry, Node.js 22, pnpm 10, and a running Docker. The backend tests start a PostgreSQL container with testcontainers-python.

1. Run `poetry install` in the `backend` folder.
2. Run `pnpm install` in the `frontend` folder.
3. Run `make hooks` once. Git then runs the commit check on each commit.
4. Run `make check` in the root folder.

The command `make check` runs the same checks as the CI workflow, except the production build, the codegen check, and `docker compose build`.

| Command | Checks |
|---|---|
| `make hygiene` and `make hygiene-test` | The hygiene check and its tests |
| `make check-backend` | Ruff, the backend layer check, pytest, and `alembic upgrade head --sql` |
| `make check-frontend` | Prettier, ESLint, the frontend layer check, and the unit tests |

The backend has unit tests in `backend/tests/unit` and integration tests in `backend/tests/integration`. The unit tests cover each domain rule and each use case and need no database. The integration tests call the API against PostgreSQL.

## Data model

The database stores only what a user enters: traversal times, services, paths, start times, and stop times. It also stores the schedule version. The backend computes everything else on each request.

```mermaid
erDiagram
    services ||--|{ path_nodes : "has 2 or more"
    services {
        integer service_id PK "identity"
        text vehicle_id "V1 to V999999999"
        integer start_s "0 to 86399"
    }
    path_nodes {
        integer service_id PK,FK "ON DELETE CASCADE"
        integer seq PK "position from 0"
        text node_id "Y, a platform, or a block"
        integer stop_time_s "0 to 3600, platforms only"
    }
    blocks {
        text block_id PK "B1 to B14"
        integer traversal_time_s "1 to 3600"
    }
    schedule_versions {
        integer row_id PK "always 1"
        bigint version "0 or more"
    }
```

| Table | Holds |
|---|---|
| `blocks` | One row for each block B1 to B14 with its traversal time. |
| `services` | One row for each service: the vehicle ID and the start time at the first node. |
| `path_nodes` | One row for each path node of a service, in order. A row at a platform holds the stop time. |
| `schedule_versions` | One row with the schedule version. Each write adds one to it. |

The column `path_nodes.node_id` has no foreign key. The track map is not in the database. The domain layer checks each node. The full column rules and the CHECK names are in [docs/data-model.md](docs/data-model.md).

### Why this data model

1. Store only input. The backend computes each arrival time and departure time from the start time, the stop times, and the traversal times. A stored time cannot disagree with a traversal time ([D-26](docs/decisions.md#d-26-the-backend-computes-every-stop-from-the-start-time)).
2. Store no timeline, battery level, or conflict. The backend computes them on each request, so they never go out of sync ([Q-5](docs/decisions.md#q-5-the-timeline-is-computed-on-each-request)).
3. The track map is constants in the domain layer. The rule tests need no database ([Q-14](docs/decisions.md#q-14-the-track-map-is-domain-constants)).
4. Each time is whole seconds from 00:00. Each rule uses integer math with no date and no time zone ([Q-6](docs/decisions.md#q-6-times-are-whole-seconds-from-0000)).
5. One row for each path node keeps each stop with its place in the path. A node can occur two times in one path ([Q-17](docs/decisions.md#q-17-one-row-for-each-path-node)).
6. No table holds vehicles. A vehicle is the column `services.vehicle_id`, so schedule generation can make new vehicle IDs ([Q-15](docs/decisions.md#q-15-no-vehicle-table)). A CHECK holds the format, so a later vehicles table can add a foreign key ([D-20](docs/decisions.md#d-20-a-check-holds-the-format-of-the-vehicle-id)).
7. The database assigns the service ID, so a duplicate ID cannot occur ([Q-16](docs/decisions.md#q-16-the-system-assigns-the-service-id)).
8. The schedule version is in the database, so each backend process sees the same version ([Q-31](docs/decisions.md#q-31-live-updates-use-server-sent-events)).
9. The database holds keys and checks on one row. The domain layer holds each rule that needs several rows or the track map ([D-9](docs/decisions.md#d-9-the-backend-owns-every-rule)).

Alembic creates and changes the tables. The migrations are in `backend/scheduler/infra/db/migrations/versions`.

## API design

The API contract is [contracts/openapi.json](contracts/openapi.json). FastAPI writes it, and codegen makes the generated client of the frontend from it. Each body is JSON. Each time is whole seconds from 00:00.

| Method and path | Purpose |
|---|---|
| `GET /health` | The health check. |
| `GET /blocks` | List each block with its traversal time. |
| `POST /blocks/dry-run` | Compute the impact of a list of traversal time changes. Save nothing. |
| `PUT /blocks` | Save a list of traversal time changes in one transaction, or none of them. |
| `GET /services` | List the timed services of the schedule. |
| `GET /services/{service_id}` | Read one timed service. |
| `POST /services/dry-run` | Compute the timed service and the new conflicts of a create, an update, or a delete. Save nothing. |
| `POST /services` | Create a service from a service input. |
| `PUT /services/{service_id}` | Replace a service with a new service input. |
| `DELETE /services/{service_id}` | Delete a service. |
| `GET /conflicts` | List the conflicts of the current schedule. |
| `GET /timeline` | Read the occupancy intervals and the battery levels of each vehicle, and the conflicts. Playback uses it. |
| `GET /schedule-generations/minimum-interval` | Read the minimum interval for the current traversal times. |
| `POST /schedule-generations/dry-run` | Compute the generation preview of a generation input. Save nothing. |
| `POST /schedule-generations` | Replace the whole schedule with the generated services. |
| `GET /events` | A Server-Sent Events stream of schedule events. It is not in the API contract. |

A service input holds the vehicle ID, the start time, and the path. Each path node holds a node ID, and a platform also holds a stop time. A timed service adds the service ID, the end time, and the arrival time and departure time of each path node ([D-30](docs/decisions.md#d-30-the-services-api-shapes-and-the-track-map-codegen)).

### Dry run, then write

Each change of the schedule follows one pattern ([D-26](docs/decisions.md#d-26-the-backend-computes-every-stop-from-the-start-time)):

1. The page sends a dry run. The backend computes the result and the new conflicts, and does not change the database.
2. The page shows the result. If the dry run shows a new conflict, the user cannot save.
3. The write takes the schedule lock, a PostgreSQL advisory lock. It checks for new conflicts again in the same transaction.
4. If the write adds a new conflict, the backend saves nothing and answers 409 with the code `new_conflict`.

A new conflict is a conflict with no equal conflict before the change. Equal means the same kind, services, place, and times ([D-29](docs/decisions.md#d-29-the-conflict-report-design)).

### Error response

Each error uses one schema, `ErrorResponse`, with a code, a message, and a list of field errors ([Q-23](docs/decisions.md#q-23-one-error-format-for-all-endpoints)). A field error names a request field, such as `changes.2.traversal_time_s`, and says what is wrong with it.

| Status | Codes |
|---|---|
| 404 | `unknown_service`, `unknown_block` |
| 409 | `new_conflict`, `schedule_changed` |
| 422 | `validation_error`, `invalid_path`, `generation_failed` |
| 500 | `internal_error` |

### Schedule version and schedule events

Each committed write of the schedule or of a traversal time adds one to the schedule version ([Q-31](docs/decisions.md#q-31-live-updates-use-server-sent-events)).

1. `GET /services`, `GET /conflicts`, `GET /timeline`, the minimum interval, and the generation preview return the version in the `Schedule-Version` header.
2. After each commit, the backend sends a schedule event with the new version on `GET /events`. A new connection first gets the stored version.
3. If the version differs from the version on the screen, a page reads its data again. Else it reads nothing.
4. An apply of schedule generation sends the version of its preview. If the version changed, the backend answers 409 with `schedule_changed`, and the user must preview again.

The events only refresh the pages. Safety does not depend on them, because each write checks for new conflicts again.

## Assumptions

The source leaves some points open. These are our answers.

1. The symbol `<-->` in the adjacency list is a two-way link ([docs/requirements.md](docs/requirements.md#points-that-the-source-leaves-open)).
2. A path that breaks the adjacency list gets HTTP 422. A path has two nodes or more ([D-30](docs/decisions.md#d-30-the-services-api-shapes-and-the-track-map-codegen)).
3. A junction point in the track map image is a drawing point and not a node.
4. One occupancy conflict covers two vehicles in one block, in two blocks of one interlock group, or at one platform at overlapping times. A vehicle holds a platform from its arrival to its departure. The yard has no limit ([D-10](docs/decisions.md#d-10-one-occupancy-conflict-covers-blocks-interlock-groups-and-platforms)).
5. A path starts and ends at the yard or a platform. The first service of each vehicle starts in the yard. A vehicle that waits at a platform between services holds that platform, and so does a vehicle after its last service ([D-33](docs/decisions.md#d-33-a-vehicle-is-always-at-a-known-place)).
6. A user enters the start time and a stop time for each platform. The backend computes each arrival time and departure time ([D-26](docs/decisions.md#d-26-the-backend-computes-every-stop-from-the-start-time)).
7. The backend rejects each change that adds a conflict of any kind: overlap, continuity, occupancy, low-battery, or insufficient-charge ([Q-1](docs/decisions.md#q-1-the-backend-rejects-an-overlap-conflict-and-a-continuity-conflict), [D-29](docs/decisions.md#d-29-the-conflict-report-design)).
8. Each vehicle starts the day at battery level 80. It loses one unit on each block that it enters. The yard and the platforms cost nothing ([D-29](docs/decisions.md#d-29-the-conflict-report-design)).
9. A vehicle charges only while it waits in the yard between two services. It gains one unit for each full 12 seconds, to a maximum of 100 ([D-29](docs/decisions.md#d-29-the-conflict-report-design)).
10. The system checks the low-battery threshold each time a vehicle enters a block. It checks the departure minimum each time a service starts in the yard ([D-29](docs/decisions.md#d-29-the-conflict-report-design)).
11. A traversal time is a whole number from 1 to 3600 seconds ([Q-20](docs/decisions.md#q-20-a-traversal-time-is-a-whole-number-from-1-to-3600-seconds)). A stop time is from 0 to 3600 seconds ([D-30](docs/decisions.md#d-30-the-services-api-shapes-and-the-track-map-codegen)).
12. A vehicle ID is V and a number from 1 to 999999999 with no leading zero ([D-20](docs/decisions.md#d-20-a-check-holds-the-format-of-the-vehicle-id)).
13. Each time is in one day, from 00:00:00 to 23:59:59. The system has no time zone, and the current time line uses the clock of the browser ([Q-6](docs/decisions.md#q-6-times-are-whole-seconds-from-0000), [D-28](docs/decisions.md#d-28-the-schedule-viewer-design)).
14. The system has no login, because the requirements do not mention one ([Q-7](docs/decisions.md#q-7-no-login)).
15. The system has one kind of vehicle ([Q-28](docs/decisions.md#q-28-vehicle-types-wait-for-a-requirement)).
16. The app supports Google Chrome only. Safari can show old text in the bar card ([D-42](docs/decisions.md#d-42-the-app-supports-google-chrome-only)).

Schedule generation uses these answers ([Q-32 to Q-38](docs/decisions.md#q-32--q-33--q-34--q-35--q-36--q-37--q-38-the-schedule-generation-design), [D-35](docs/decisions.md#d-35-the-schedule-generator-method)):

1. The loop is fixed: P1A, B3, B5, P2A, B6, B7, P3A, B10, B11, P2B, B12, B13, and P1A again. One loop is one service.
2. A yard service between Y and P1A through B1 is its own service.
3. Each stop of a generated service is 60 seconds.
4. The system finds the smallest fleet size that its method allows and names the vehicles from V1 upward.
5. A departure interval below the minimum interval gets a field error that names the minimum.
6. If the departure interval does not work, the generator uses the largest spacing below it that works. The preview shows that spacing.
7. The system measures the maximum wait of each station, with both platforms, over the whole generation window.
8. A generated vehicle enters no block below battery level 35. This battery margin absorbs a small traversal time change.
9. An apply replaces the whole schedule. The replace dialog shows the count of removed services first.

## Design trade-offs

These are the five most important trade-offs. Each decision in [docs/decisions.md](docs/decisions.md) has its own trade-off line.

1. The backend computes each arrival time and departure time ([D-26](docs/decisions.md#d-26-the-backend-computes-every-stop-from-the-start-time)). R-1 names times at each platform, but a user does not type them. The gain is that a stored time cannot disagree with a traversal time. A user can also undo a traversal time change with the old value.
2. The backend blocks every new conflict ([Q-1](docs/decisions.md#q-1-the-backend-rejects-an-overlap-conflict-and-a-continuity-conflict), [D-29](docs/decisions.md#d-29-the-conflict-report-design)). A user who changes several linked services must change them in a safe order. The gain is that the stored schedule has no conflict, which matters on a rail system.
3. The timeline is computed on each request and is not stored ([Q-5](docs/decisions.md#q-5-the-timeline-is-computed-on-each-request)). Each request does the work again. The gain is that the timeline, the conflicts, and Playback never go out of sync with the schedule.
4. The track map is constants in the domain layer ([Q-14](docs/decisions.md#q-14-the-track-map-is-domain-constants)). The database cannot reject an unknown node in a path, so the domain layer rejects it. The gain is that the rule tests need no database, and codegen gives the same track map to the frontend ([D-30](docs/decisions.md#d-30-the-services-api-shapes-and-the-track-map-codegen)).
5. Schedule generation replaces the whole schedule ([Q-32](docs/decisions.md#q-32--q-33--q-34--q-35--q-36--q-37--q-38-the-schedule-generation-design)). It deletes each service that a user made by hand, and the system keeps no change history. The replace dialog and the count of removed services are the protection. The gain is one simple rule that a preview can show in full.

## Architecture

Each layer has one job and one direction of imports. A layer imports only from the layers below it. The tools `lint-imports` and `depcruise` reject a wrong import ([D-1](docs/decisions.md#d-1-layers-with-one-direction-of-imports)).

| Backend layer | Folder | Holds |
|---|---|---|
| Main | `backend/scheduler/main.py` | The application factory. It connects adapters to ports. |
| API | `backend/scheduler/api` | Routers, schemas, and error mapping. |
| Infrastructure | `backend/scheduler/infra` | Records, repositories, the database session, and migrations. |
| Application | `backend/scheduler/app` | Use cases and ports. |
| Domain | `backend/scheduler/domain` | The track map, services, the timeline, conflicts, and schedule generation. |

The API layer and the infrastructure layer do not import each other. The domain layer uses no web or database framework.

| Frontend layer | Folder | Holds |
|---|---|---|
| Feature | `frontend/src/app/features` | One folder for each page, with its store. |
| Shared | `frontend/src/app/shared` | Presentational components, such as the track map. |
| Data-access | `frontend/src/app/data-access` | The generated client, gateways, and shared stores. |
| Core | `frontend/src/app/core` | Application-wide configuration, such as the API base URL. |
| Domain | `frontend/src/app/domain` | Pure TypeScript: the track graph, the path history, and the playback engine. |

The backend owns every rule ([D-9](docs/decisions.md#d-9-the-backend-owns-every-rule)). The frontend shows data and collects input. Playback only moves along the timeline of the backend. The change locator in [docs/architecture.md](docs/architecture.md#change-locator) maps each kind of change to one folder.

## Harness

The harness is the set of rules, hooks, and checks that keep each change on the same rules. Details are in [docs/harness.md](docs/harness.md).

1. Hygiene check: `tools/hygiene/check.py` rejects non-English text, comments, avoided Glossary words, native HTML controls, and broken paths in docs.
2. Commit check: `tools/hygiene/commit_msg.py` makes sure that each commit message has a type, a scope, a summary, and a ticket line.
3. Codegen: `make codegen` writes the API contract, the generated client, and the track map file of the frontend. The generated files are committed ([D-8 / D-12](docs/decisions.md#d-8--d-12-api-contract-first-generated-code-committed)).
4. Layer checks: `backend/.importlinter` and `frontend/.dependency-cruiser.cjs` reject imports that break a layer.
5. CI workflow: `.github/workflows/ci.yml` runs on each push and pull request. It runs the hygiene check, the commit check, the backend tests, and the frontend tests. It also runs the production build, the codegen check, and `docker compose build`.

## More documents

| File | Content |
|---|---|
| [docs/requirements.md](docs/requirements.md) | The track map data and each requirement with an ID. |
| [docs/decisions.md](docs/decisions.md) | Each accepted decision with its trade-off. |
| [docs/data-model.md](docs/data-model.md) | The accepted tables and their CHECKs. |
| [docs/architecture.md](docs/architecture.md) | Layers, folders, the request flow, and the change locator. |
| [docs/harness.md](docs/harness.md) | Rules, hooks, checks, and codegen commands. |
| [docs/Glossary.md](docs/Glossary.md) | One term for each concept. |
| [docs/tickets.md](docs/tickets.md) | The status of each ticket. |
