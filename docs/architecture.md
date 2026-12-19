# Architecture

## Goal

Each change must touch one layer. A bug must lead you to one folder. A tool swap must replace one layer and no other. Tools reject imports that break the direction of a layer.

## System view

```
Browser
   |
Angular frontend --- HTTP and JSON ---> FastAPI backend --- SQL ---> PostgreSQL
   ^                                         |
   |                                         v
   +-- generated client <-- contracts/openapi.json (API contract)
```

In Docker Compose, nginx in the frontend container serves the page. It sends each path under the API base URL to the backend and removes the `/api` prefix. On the events route, nginx does not buffer and waits up to one hour for data (Q-31).

The events route `GET /events` is a Server-Sent Events stream. A new connection first gets the stored schedule version. After each commit of the unit of work, the `ScheduleEvents` port sends a schedule event with the stored value to every open connection of the process. FastAPI sends a keep-alive comment every 15 seconds. When the backend shuts down, uvicorn waits at most 3 seconds for open requests, and then the lifespan ends every stream. The route is not in the API contract, because a gateway written by hand reads the stream (Q-31).

The backend owns every rule. The frontend shows data and collects input. The API contract is the only link between the two code bases. Codegen makes the generated client from the API contract.

## Backend layers

The import direction goes down the table. A layer can import only from the layers below it. The root package is `scheduler`. Folder names use the short names in docs/Glossary.md.

| Layer | Folder | Holds | Can import |
|---|---|---|---|
| Main | backend/scheduler/main.py | The application factory. It connects adapters to ports. | All layers |
| API | backend/scheduler/api | Routers, schemas, error mapping, dependency stubs. | Application, domain |
| Infrastructure | backend/scheduler/infra | Records, repositories, database session, migrations. | Application, domain |
| Application | backend/scheduler/app | Use cases and ports. | Domain |
| Domain | backend/scheduler/domain | Entities and rules in Python. | The Python standard library and Pydantic (D-6) |

The API layer and the infrastructure layer do not import each other. The API layer declares dependency stubs. The main module replaces each stub with an adapter.

The domain layer has five packages. The direction inside it goes down the list.

1. generation: schedule generation.
2. conflicts: one detector for each conflict kind.
3. timeline: occupancy intervals, battery levels, and the vehicle constants.
4. schedule: services, stops, vehicles, and the continuity rule.
5. track: nodes, links, interlock groups, and the path rule.

```
backend/
  scheduler/
    main.py
    contract.py
    track_codegen.py
    config.py
    domain/
      track/
        track_map.py
        block.py
        adjacency.py
      schedule/
        service.py
      timeline/
        timeline.py
      conflicts/
        conflict.py
      generation/
        generation.py
    app/
      ports.py
      use_cases/
        blocks.py
        conflicts.py
        generation.py
        services.py
        timeline.py
    api/
      routers/
        blocks.py
        conflicts.py
        events.py
        generation.py
        health.py
        services.py
        timeline.py
      schemas/
        blocks.py
        errors.py
        generation.py
        health.py
        services.py
        timeline.py
      deps.py
      errors.py
      schedule_version.py
    infra/
      db/
        base.py
        records.py
        session.py
        migrations/
          env.py
          versions/
      repos/
        blocks.py
        services.py
      schedule_events.py
      unit_of_work.py
  tests/
    unit/
    integration/
  alembic.ini
  .importlinter
  ruff.toml
  Dockerfile
  .dockerignore
```

## Frontend layers

The import direction goes down the table. A layer can import only from the layers below it.

| Layer | Folder | Holds | Can import |
|---|---|---|---|
| Feature | src/app/features/name | One user flow: pages, components, and a store. | Shared, data-access, core, domain |
| Shared | src/app/shared | Presentational components, such as the track map. | Domain |
| Data-access | src/app/data-access | Generated client, gateways, and shared stores. | Core, domain |
| Core | src/app/core | Configuration, error handling, interceptors. | Domain |
| Domain | src/app/domain | Pure TypeScript: track graph, path history, playback engine, service filter. | Nothing |

One feature never imports another feature. State that two features use moves to `data-access/stores`.

The app shell is `src/app/app.ts` and `src/app/app.routes.ts`. It is outside the layer table. It holds the top navigation bar (Q-25). It keeps the backend status as state and does not show it (D-24). It can import features, through lazy routes, and data-access. A feature page file is `features/name/name-page.ts`. If a feature needs a route guard, it exports its routes from `features/name/name.routes.ts`, and the app shell loads them with `loadChildren`. The Angular Material theme is the prebuilt `azure-blue.css`, set in `angular.json` (Q-24).

```
frontend/
  openapi-ts.config.ts
  .dependency-cruiser.cjs
  Dockerfile
  nginx.conf
  .dockerignore
  src/app/
    app.ts
    app.routes.ts
    domain/
      generated/
        track-map.ts
      track-graph.ts
      path-history.ts
      playback.ts
      filter.ts
      time-range.ts
      time-of-day.ts
      vehicle.ts
    core/
      api-base-url.ts
    data-access/
      generated/
      generated-client.ts
      gateways/
      stores/
        service-list.ts
        reload-on-reconnect.ts
    shared/
      clock.ts
      plural.ts
      text-width.ts
      conflict-list/
        conflict-list.ts
      leave-guard/
        leave-guard.ts
        leave-dialog.ts
      track-map/
        track-map.ts
        track-map-drawing.ts
    features/
      schedule-editor/
        schedule-editor.routes.ts
        filter-query-guard.ts
        schedule-editor-page.ts
        schedule-editor-store.ts
        service-drawer.ts
        delete-dialog.ts
        generation-store.ts
        generation-drawer.ts
        replace-dialog.ts
      schedule-viewer/
        schedule-viewer-page.ts
        schedule-viewer-store.ts
        gantt-chart.ts
        overview-strip.ts
      block-config/
        block-config.routes.ts
        block-config-page.ts
        block-config-store.ts
        impact-dialog.ts
      playback/
        playback-page.ts
        playback-store.ts
```

## Shared pieces

Two or more features use each piece in this table. Look here before you write a new piece. The reuse rule file .claude/rules/reuse.md says when to move a piece (D-38).

| Piece | Lives in | Used by |
|---|---|---|
| Track map, its marks, its node states, and its legend items | `frontend/src/app/shared/track-map` | Playback, the path builder of the Schedule Editor, and Block Configuration |
| Clock time, hours and minutes, duration, interval text, and the seconds of a date in the day | `frontend/src/app/domain/time-of-day.ts` | Playback, Schedule Viewer, Schedule Editor, the service filter |
| Gantt chart, its overview strip, its zoom steps, its scale floor, its follow-now state, its selected bar, and the bar card | `frontend/src/app/shared/gantt-chart` | Schedule Viewer, the Generation drawer of the Schedule Editor |
| Reduced motion and narrow screen checks | `frontend/src/app/shared/motion.ts` | The Gantt chart, Schedule Viewer |
| Load failure box with Try again | `frontend/src/app/shared/load-failure` | Schedule Viewer, Schedule Editor, Block Configuration, Playback |
| Conflict list, one row for each conflict, with an optional limit | `frontend/src/app/shared/conflict-list` | The service drawer, the delete dialog, and the Generation drawer of the Schedule Editor, the impact dialog of Block Configuration |
| Conflict level helpers: `isBlocking`, `hasBlockingConflict`, `conflictCount`, which counts conflicts and warnings apart, and `levelByKey` and `keysAt`, which give each mark its level with the error first (D-41) | `frontend/src/app/shared/conflict-list/conflict-list.ts` | Schedule Editor, Schedule Viewer, Block Configuration, Playback, the Gantt chart |
| Leave guard and leave dialog | `frontend/src/app/shared/leave-guard` | Block Configuration, the service drawer of the Schedule Editor |
| Current time signal | `frontend/src/app/shared/clock.ts` | Playback, Schedule Viewer |
| Text that only a screen reader reads, the `hidden-label` class | `frontend/src/styles.css` | Schedule Viewer, Schedule Editor, Playback |
| Count with a plural word | `frontend/src/app/shared/plural.ts` | Every feature |
| Vehicle order and the grouping of items by vehicle | `frontend/src/app/domain/vehicle.ts` | Playback, Schedule Viewer, Schedule Editor |
| Time range check and clamp | `frontend/src/app/domain/time-range.ts` | Playback (Jump to now), Schedule Viewer (Now button) |
| Node kinds, stations, the next nodes of a path, and the links and the interlock group of a block | `frontend/src/app/domain/track-graph.ts` | Playback, Schedule Viewer, Schedule Editor, Block Configuration, the track map |
| Service list that reads again after a schedule event and keeps the shown list | `frontend/src/app/data-access/stores/service-list.ts` | Schedule Viewer, Schedule Editor |
| Conflict list that reads again after the service list, keeps the shown conflicts, and gives the conflicts of the shown schedule version | `frontend/src/app/data-access/stores/conflict-list.ts` | Schedule Viewer, Schedule Editor |
| Read again after the schedule events connect again, when the last read failed | `frontend/src/app/data-access/stores/reload-on-reconnect.ts` | Block Configuration, Playback, Schedule Editor |
| Schedule events | `frontend/src/app/data-access/gateways/schedule-events-gateway.ts` | Playback, Schedule Viewer, Schedule Editor |
| Conflict titles | `frontend/src/app/data-access/gateways/conflicts-gateway.ts` | Every feature |
| Traversal time of each block as a map | `backend/scheduler/domain/track/block.py` | The use cases of services, blocks, conflicts, and generation |
| Schedule version header of a read | `backend/scheduler/api/schedule_version.py` | The routers of services, conflicts, timeline, and generation |

## Root files

| File | Job |
|---|---|
| docker-compose.yml | Starts the db, backend, and frontend containers. The backend waits for the db health check. The backend container runs `alembic upgrade head` before it starts uvicorn. |
| .github/workflows/ci.yml | The CI workflow. docs/harness.md describes its jobs. |

## Walk-through

The folder `tools/walk-through` holds the walk-through and the tour (D-39). It is outside every layer. No backend or frontend file imports it. It reaches the app only through HTTP and Docker Compose, as a user does.

| File | Job |
|---|---|
| `tools/walk-through/walk_through.py` | Starts and stops the app, waits for the health check, opens the browser, and checks that the tour can run. |
| `tools/walk-through/tour.js` | Seeds the schedule through the API and runs each scene in a browser. |
| `tools/walk-through/scenes.js` | The actions of each scene. |
| `tools/walk-through/steps.js` | The title and the text of each callout. |
| `tools/walk-through/guide.js` | The cursor, the pace of each step, and the window of each page. |
| `tools/walk-through/callout.js` | The overlay that draws each callout beside its target. |
| `tools/walk-through/api.js` | The API calls and the seed of the tour. |

The skill `.claude/skills/walk-through/SKILL.md` tells the agent how to run the script.

## API contract and codegen

1. Change a router or a schema in `backend/scheduler/api`.
2. Run `make contract`. The command writes `contracts/openapi.json`.
3. Run `make client`. The command writes `frontend/src/app/data-access/generated`.
4. Commit the contract and the generated client with the backend change.

The command `make track-map` writes `frontend/src/app/domain/generated/track-map.ts` from `backend/scheduler/domain/track` and the battery constants of `backend/scheduler/domain/timeline`. The command `make codegen` runs all three steps. A backend unit test fails if the track map file is stale.

If the contract and the generated client differ in a pull request, the change is not complete.

## Source of truth

1. The backend domain layer owns the track map: nodes, links, and interlock groups. Codegen writes them into the track map file in the frontend domain layer (D-30). The frontend builds its graph from that file.
2. The frontend owns the drawing positions of the nodes. They live in the shared layer.
3. The backend computes the timeline. Playback only moves along the timeline. The frontend does not repeat any conflict rule.
4. The backend decides whether a path follows the adjacency list. The path builder uses the track graph only to guide clicks.

## Change locator

| If you need to | Change this |
|---|---|
| Fix a wrong conflict result | backend/scheduler/domain/conflicts, plus a unit test |
| Change a battery number | backend/scheduler/domain/timeline |
| Fix a path that the system accepts but must reject | backend/scheduler/domain/track |
| Change the continuity rule | backend/scheduler/domain/schedule |
| Change schedule generation | backend/scheduler/domain/generation |
| Add or change a user action | backend/scheduler/app/use_cases |
| Change a request or a response body | backend/scheduler/api/schemas, then run `make codegen` |
| Change an error response | backend/scheduler/api/errors.py |
| Change a table or a query | backend/scheduler/infra |
| Replace PostgreSQL or the database library | backend/scheduler/infra only |
| Replace the web framework | backend/scheduler/api and backend/scheduler/main.py only |
| Replace the client generator | frontend/openapi-ts.config.ts and data-access/generated |
| Fix a wrong value on a page | The feature folder, then the gateway |
| Fix the track map drawing | frontend/src/app/shared |
| Fix a wrong position in playback | frontend/src/app/domain, in the playback code |
| Change how the frontend reaches the backend | frontend/src/app/core |

## Request flow

This is the flow for a new service.

1. The Schedule Editor calls a gateway.
2. The gateway calls the generated client.
3. A router in the API layer parses the request into a schema.
4. The router calls a use case with domain values.
5. The use case applies the path rule from the domain layer.
6. The use case saves the service through a repository port.
7. An adapter in the infrastructure layer writes the record.
8. The router returns a schema. The error handler maps each domain error to an HTTP status.

## Test plan

1. Domain tests run without a database. Each rule has a unit test.
2. Use case tests use fake adapters for the ports. Domain and use case tests live in `tests/unit`.
3. Integration tests call the API against a PostgreSQL container. Repository and migration tests use the same container. They live in `tests/integration`.
4. Frontend domain tests cover the track graph, the playback engine, and the service filter.
