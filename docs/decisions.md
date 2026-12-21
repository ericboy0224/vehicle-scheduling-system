# Decisions

This file holds only the decisions that the user accepted. Proposals, open questions, and discussions live on the ticket board. A decision keeps the ID that it had on the ticket board.

## D-1 Layers with one direction of imports

Each change must touch the smallest layer. The backend has domain, application, API, and infrastructure layers. The frontend has domain, core, data-access, shared, and feature layers. Import tools reject wrong imports.

Trade-off: Small features need more files than a flat structure. The gain is a short path from a symptom to its cause. See the change locator in docs/architecture.md.

## D-2 English only

All text in the repository is English. A file under an i18n folder is exempt. The hygiene check enforces it.

## D-3 No comments without a human notice

Code must explain itself through names. A comment is allowed only after a human notice, and it starts with `keep:`. The hygiene check enforces it.

Trade-off: A hard rule can hide a real need for a comment. The `keep:` prefix is the way out.

## D-4 One Glossary for documents and code

docs/Glossary.md holds one term for each concept. The Avoid column lists words that the hygiene check rejects. AGENTS.md imports the Glossary, so each agent session starts with it.

Trade-off: A new concept needs a Glossary row first. The cost is small. The gain is one name for each thing in code and documents.

## D-5 Docs hold decisions, the ticket board holds the talk

The ticket board: https://share.orca.dev/a/K2a64gUi53kI .

The docs folder holds only accepted decisions and done work. Each file stays short. The ticket board is an Orca artifact. It holds the tickets, the open questions, the discussions, and the experiment data. Docs do not copy the ticket board.

Trade-off: An agent must read the ticket board to see an open discussion. The gain is that docs stay small and every line in them is true.

## D-6 The domain layer uses Pydantic

The domain layer uses Pydantic models for entities and their value checks. It does not import FastAPI, Starlette, or SQLAlchemy. If the shapes are equal, an API schema can reuse a domain entity.

Trade-off: The domain depends on Pydantic, so a major Pydantic release can change domain code. The gain is less mapping code.

## D-7 Ports belong to the application layer

Repository and unit of work protocols live in `app/ports.py`. Adapters in the infrastructure layer implement them. The main module connects them with FastAPI dependency overrides.

Trade-off: The wiring is indirect. The gain is that the API layer never imports the infrastructure layer, and use case tests run with fake repositories.

## D-8 / D-12 API contract first, generated code committed

FastAPI writes `contracts/openapi.json`. Hey API writes the Angular client from it. Both outputs are committed. CI makes sure that a new codegen run gives no difference.

Trade-off: Each interface change needs one extra command. The gain is that the frontend and the backend cannot drift apart.

## D-9 The backend owns every rule

Path checks, conflicts, battery levels, and schedule generation run in the backend only. Playback in the frontend only moves along the timeline.

Trade-off: A hint in the editor waits for one request. The gain is that no rule exists twice.

## D-11 Synchronous database access

The backend uses synchronous SQLAlchemy. FastAPI runs each synchronous endpoint in a thread pool, which is enough for this workload.

## D-13 Short names in paths and identifiers

Folders, files, and identifiers use the short names in the Short names table of docs/Glossary.md. For example, the application layer is the folder `app`, and the infrastructure layer is the folder `infra`. Documents keep the full Glossary terms. The hygiene check rejects a full name in a path.

## D-14 The backend root package is scheduler

The short name `app` is the application layer, so the root package cannot be `app`.

## D-15 No effect in the frontend

The frontend does not call `effect` or `afterRenderEffect`. A derived value uses `computed`. A derived value that a user can also set uses `linkedSignal`. The hygiene check rejects both calls in TypeScript files.

Trade-off: Code that must talk to a non-signal API has no direct tool. The gain is that no code runs as a hidden side effect of a signal change.

## D-17 A walking skeleton first, then vertical slices

The first ticket is the walking skeleton. Each later ticket is a vertical slice for one page. docs/tickets.md shows the status of each ticket.

Trade-off: The first ticket delivers no feature. The gain is that each later ticket adds a feature and does not change the tools.

## D-18 One data model for all tickets

The data model has its own design on the ticket board, apart from the tickets. docs/data-model.md holds the accepted tables. A ticket builds only those tables.

Trade-off: Table design starts before a ticket needs a table. The gain is that the tables fit together, and the README explains one data model.

## D-19 Meaningful commits with a checked format

Each commit is one change with one purpose and one ticket. The commit check rejects a message that breaks the format in docs/harness.md, and the guard blocks `--no-verify`.

Trade-off: Small fixes need their own commit message. The gain is that `git log` leads from a problem to its change and its ticket.

## Q-1 The backend rejects an overlap conflict and a continuity conflict

The backend saves nothing for a create or an update that causes an overlap conflict or a continuity conflict.

Trade-off: A user who changes several linked services must change them in a safe order. The gain is that the stored schedule never has these two conflicts.

## Q-2 The track map uses ngx-vflow

The prototypes: Cytoscape.js https://share.orca.dev/a/OxooQ1Yjkzzs , ngx-vflow https://share.orca.dev/a/8PxJORw6T78E , and SVG https://share.orca.dev/a/dd2NsscukqgU .

Three prototypes followed the source image: Cytoscape.js, ngx-vflow, and an SVG with no library. All three built a path by clicks and moved a vehicle mark. The user picked ngx-vflow. Its templates read signals with no `effect`, and it has keyboard and ARIA support. The map component in shared/track-map holds all ngx-vflow code. If a real build of ngx-vflow fails `make check`, the project uses Cytoscape.js.

Trade-off: ngx-vflow is new and has a small community. The wrapper component limits a later change of library to one component.

## Q-3 Plain signal stores

A feature keeps its state in a store class built on signals. The frontend has no state library.

## Q-4 Four backend layers

The backend keeps the domain, application, API, and infrastructure layers.

## Q-5 The timeline is computed on each request

The backend computes the timeline from the schedule on each request and does not store it.

Trade-off: Each request computes the timeline again. The gain is that the timeline never goes out of sync.

## Q-6 Times are whole seconds from 00:00

Each time in the schedule is a whole number of seconds from 00:00 of the day. For example, 08:00:30 is 28830. The pages show clock times.

Trade-off: A direct database query shows 28830 and not 08:00:30. The gain is that each rule uses integer math with no date and no time zone.

## Q-7 No login

The system has no login, because the requirements do not mention one.

## Q-8 Poetry and pnpm

The backend uses Poetry. The frontend uses pnpm.

## Q-9 No subscribe in components

A component does not call `subscribe`. It turns an observable into a signal with `toSignal`.

## Q-10 Strict TypeScript from the start

The frontend uses `strict`, `strictTemplates`, and no `any` from the first commit.

## Q-11 The guard parses shell commands

The guard splits each `Bash` command into words. It blocks shell writes to generated files. Quoted text does not trigger the dev and build block.

Trade-off: The guard is more complex, and it still cannot see every write.

## Q-13 Alembic migrations

Alembic changes the database tables. The backend container runs `alembic upgrade head` before it starts.

## Q-14 The track map is domain constants

The nodes, the adjacency list, and the interlock groups are constants in the domain layer. The database stores only the traversal time of each block.

Trade-off: The database cannot reject an unknown node in a path. The domain rejects it. The gain is that rule tests need no database.

## Q-15 No vehicle table

A vehicle is the column `services.vehicle_id`. No table holds vehicles.

Trade-off: A typing error makes a new vehicle. The gain is one table less, and schedule generation can make new vehicle IDs.

## Q-16 The system assigns the service ID

The database assigns the service ID as an identity value. A user cannot type or change it. Nothing reads a meaning from the number (D-27).

Trade-off: The number has no meaning, such as a vehicle or a line. The gain is that a duplicate ID cannot occur, and the API needs no duplicate check. A future ticket can add a separate service number with a meaning.

## Q-17 One row for each path node

The table `path_nodes` holds one row for each node of a path, in the order of `seq`. A row at a platform also holds the stop.

Trade-off: A path change replaces all rows of the service. The gain is that each stop stays with its place in the path. A node can occur two times in one path.

## Q-19 Schedule generation replaces the schedule

Schedule generation shows a preview first. After the user accepts it, it replaces all services.

Trade-off: Services that a user made by hand are deleted. The page warns the user before the change.

## Q-21 A traversal time change runs a dry run first

A change of a traversal time does not save at once. The backend first computes the conflicts that the new value causes and returns them without a change to the database. The change saves only after the user accepts the result.

Trade-off: The API needs a dry run and an apply step. The gain is that the user sees each new conflict before the schedule changes. This is the same pattern as schedule generation (Q-19).

## Q-20 A traversal time is a whole number from 1 to 3600 seconds

The API, the page, and a CHECK on `blocks` accept only whole numbers from 1 to 3600.

Trade-off: The requirements do not give 3600. The gain is that a typing error, such as one extra zero, does not save.

## Q-22 Block Configuration changes many blocks in one request

`GET /blocks` lists all blocks. `POST /blocks/dry-run` takes `{changes}`, a list of objects with a `block_id` and a `traversal_time_s`. It returns the new conflicts of all changes together and saves nothing (Q-21). `PUT /blocks` takes the same body and saves all changes in one transaction, or none of them. Each conflict lists the changed blocks that cause it. No endpoint changes one block.

Trade-off: An error can belong to any change in the list, so each field error gives the position of the change, such as `changes.2.traversal_time_s`. The gain is one dry run and one confirmation for many changes, and a conflict that two changes cause together shows before anything is saved.

## Q-23 One error format for all endpoints

Each error response uses the `ErrorResponse` schema in the API contract. It has a code, a message, and a list of field errors. An exception handler converts the FastAPI 422 response to this schema.

Trade-off: We write and test the handler. The gain is that the generated client has a type for each error, and later tickets add conflict lists to the same schema.

## Q-24 The frontend uses Angular Material

Pages use Angular Material components for forms, tables, and error messages.

Trade-off: Angular Material is a large dependency with a standard look. The gain is ready form behavior and accessibility.

## Q-25 A top navigation bar holds the pages

The routes are `/schedule-viewer`, `/schedule-editor`, `/block-config`, and `/playback`. The home route redirects to `/schedule-viewer`. The app shell keeps the backend status as state and does not show it (D-24).

Trade-off: Many more pages will need a new layout. The gain is that the track map keeps the full width.

## Q-26 Tests that need PostgreSQL use testcontainers-python

Repository and migration tests start a PostgreSQL container for each test run.

Trade-off: A local run needs Docker, and the tests are slower. The gain is one setup for local runs and CI, with a clean database each time.

## Q-27 No end-to-end test before T-9

Component tests and API tests cover T-2 to T-8. T-9 adds one end-to-end test across pages.

Trade-off: Until T-9, only a manual check proves that the full stack works. The gain is smaller tickets.

## D-20 A CHECK holds the format of the vehicle ID

`services.vehicle_id` has `CHECK (vehicle_id ~ '^V[1-9][0-9]{0,8}$')`. The number of a vehicle ID is from 1 to 999999999 and has no leading zero.

Trade-off: The API and the page must give the same rule and error. The gain is that a later vehicles table can add a foreign key without bad IDs in the data.

## D-21 A page starts from an accepted mock

Before a Page stage starts, the agent makes a mock of the page on a design canvas artifact. The user reviews the mock. The page is built only after the user accepts it, and the page must match the mock.

Trade-off: Each page needs one more review step. The gain is that the user decides the layout before code exists, and the page reads as well as the mock.

## D-22 The Block Configuration page edits a batch of blocks

The page follows mock D on the design canvas. Each row is an input. A changed row shows its saved value and its new value, and it has an Undo button. A value that equals the saved value is not a change. Submit opens a dialog that shows the dry run of all changes, with Apply and Cancel. Cancel keeps the changes on the page. If unsaved changes exist, the page asks before the user leaves it, through a route guard and the `beforeunload` event.

Trade-off: The page holds a draft of many rows, so the store and the tests are larger. The gain is that the user sees the impact of all changes together, because the range of values is small.

## D-23 The hygiene check enforces Angular Material controls

In a template under `frontend/src/app`, the hygiene check rejects a native `table`, `input`, `textarea`, `select`, or `button` that does not use its Angular Material form (Q-24). The frontend rule file says the same. A mock decides the look, and Q-24 decides the component. If the two disagree, the agent asks the user. A mock names the Material component of each control.

Trade-off: A page cannot use a native control without a change to this decision. The gain is that an agent cannot replace a Material component on its own, as happened on the T-2 page.

## D-24 The backend status is state, not a visible part of the page

The app shell reads the health check and keeps the result in the signal `backendStatus`. The navigation bar does not show it. A page shows its own error state when a call fails, such as the load error of Block Configuration.

Trade-off: A user does not see that the backend is down until a page call fails. The gain is that the navigation bar shows only the pages, and the status stays available to code.

## D-25 Each review finding becomes a check

A light review of the harness found 30 rule breaks, and no check caught any of them. The user accepted the recommended fixes:

1. The hygiene check reads inline templates in TypeScript files, and its tag pattern skips quoted attribute values.
2. The hygiene check makes sure that each repository path in docs and rule files exists.
3. `make check` runs the same checks as CI. The Stop hook runs the fast part. CI also runs Prettier.
4. The layer checks forbid Angular, RxJS, and d3 in the frontend domain layer. They forbid `scheduler.config`, Alembic, and psycopg in the backend domain and application layers. A unit test fails if it loads the database code.
5. ESLint rejects `subscribe` in a component and the suffix Service. `firstValueFrom` is allowed only for the result of a dialog.
6. Each error response of the backend is an `ErrorResponse`, also for an unexpected error (Q-23).
7. The database rejects an unknown block ID, and a test makes sure that the records and the migrations match.
8. The frontend reads the traversal time range from the API contract.
9. Before a ticket is Done, three light review workers check the backend, the frontend, and the harness. Each reads at most 10 files. Each finding becomes a check, a rule, or an open question.

Trade-off: The hooks take a few more seconds, and each ticket has one more review step. The gain is that a rule break is found when it happens, not in a later review.

## D-26 The backend computes every stop from the start time

A service stores its start time at the first node and a stop time for each platform. The backend computes each arrival time and each departure time from these values and the traversal times. A block takes its traversal time. A platform takes its stop time. This replaces the earlier rule for the times at the yard.

Each change of the schedule follows one rule. The backend first runs a dry run, and the change saves only if it adds no conflict. The backend checks again when it saves. This covers a traversal time change, a service change, and schedule generation (Q-19, Q-21).

A dry run of a traversal time change also lists each service whose times change, with the old times and the new times. The Impact holds them as service time changes, ordered by start time, and leaves out each block whose new value equals its saved value.

The system does not keep a change history, does not let a traversal time start at a later time, and does not move later services by itself.

Trade-off: R-1 names an arrival time and a departure time for each platform. The system computes them, and a user does not type them. The gain is that a stored time cannot disagree with the traversal times, and a user can undo a traversal time change when the user sets the old value again.

## D-27 The Schedule Editor design

The mock: https://share.orca.dev/a/zOMr1EEZ52_N .

The user accepted the design of the Schedule Editor page.

1. The page shows a list of services, grouped by vehicle and sorted by start time.
2. A drawer opens from the right side and pushes the list. The list keeps four columns: service, vehicle, start, and end. D-31 replaces the push: the drawer floats over the list.
3. The user enters the vehicle, the start time, the path, and a stop time for each platform. The backend computes every other time (D-26).
4. The vehicle field starts with V. It shows the next free number, and a list of the vehicles in use.
5. The start time uses the Material timepicker with options every 5 minutes. A user can also type the time to the second.
6. The path grows one node at a time. A select shows only the valid next nodes. The track map is not on this page. D-32 replaces this: the drawer shows the track map while a user edits a path (T-6).
7. After each change, the page waits 0.4 seconds, then sends a dry run. A new request cancels an older one. The page sends nothing while the form is not valid.
8. Save and Delete are possible only if the dry run shows no new conflict. The backend checks again and answers 409 with an `ErrorResponse`. A delete can cause a continuity conflict, so it also runs a dry run.

Trade-off: The page sends many small dry run requests. The data is small, so each request is cheap. The gain is that the user sees each time and each conflict before a save.

## D-28 The Schedule Viewer design

The mock: https://share.orca.dev/a/qrmtjLHbhJ5e .

The user accepted the design of the Schedule Viewer page. The page is read-only and is the start page (Q-25). It uses `GET /services` from T-3 and adds no read endpoint. Q-31 adds `GET /events` in T-4.

1. The top of the page is a Gantt chart: one row for each vehicle and one bar for each service, drawn with CSS widths.
2. A red vertical line shows the current time of day (Q-6). It moves every 30 seconds. If the current time is outside the chart, the chart shows no line.
3. The chart always fits the whole schedule. A zoom of one or two hours waits for schedule generation (T-8). D-37 replaces this item: the chart has a scale floor and scrolls.
4. Below the chart is a read-only stop table. A user switches between a view by vehicle and a view by station.
5. A click on a row opens the stops of that service inside the row. Several rows can be open at the same time. D-37 replaces the bar part of this item: a click on a bar selects it and opens its bar card.
6. The page has no vehicle filter and no station filter. They wait for schedule generation (T-8), when the schedule is large.
7. The current time comes from the clock of the browser. The system has no time zone, because it watches one site. If a user in another time zone opens the page, the line shows that user's local time. A later change can add one configured time zone for the site.
8. A burst of change events causes at most one read of `GET /services` in 0.4 seconds. An event with the version on the screen causes no read.
9. The chart tracks each bar by its service ID, and derives each row with `computed`, so a read redraws only the bars that changed.
10. The current time line has its own signal and moves with a CSS transform, so it does not redraw the bars.
11. During a read, the page keeps the old data on the screen and shows no placeholder rows.

Trade-off: The page has two views of the same data, so it needs more tests. The gain is that a user can check the departure interval of each station before T-8 exists.

## Q-31 Live updates use Server-Sent Events

The design: https://share.orca.dev/a/OlI9SOMvFLTr .

After each successful commit, the backend sends a small event on `GET /events`: the schedule changed, with a new version. The Schedule Viewer and the service list of the Schedule Editor read `GET /services` again when the version differs. The drawer keeps the values that the user is editing. A new connection first gets the current version, so a client misses no change after a reconnect.

The database stores the schedule version in one row of the table `schedule_versions`. Each write transaction takes the schedule lock and adds one to the version before it commits. So each backend process sees the same version, and a write that waits for the lock sees the version of the write before it. After the commit, the schedule event sends the stored value.

`GET /services` also returns the schedule version in the `Schedule-Version` response header. `GET /conflicts`, `GET /timeline`, and `GET /schedule-generations/minimum-interval` return it too. The router reads the version before it reads the services, so the version is never newer than the data. A store keeps this version with the data on the screen. A schedule event with the same version causes no read. During a read, the store waits for the result before it compares the versions. The page load and the event of an own write then cause one read each, and a write that commits during a read causes one more read.

The application layer owns a `ScheduleEvents` port. The unit of work calls it after a commit. The first adapter broadcasts inside one backend process. A new connection reads the stored version, but an event reaches only the connections of the process that committed. A later adapter can use PostgreSQL `LISTEN` and `NOTIFY` for several processes, with no change to the API.

Trade-off: The events route is the only async route, and nginx needs no buffering on it. The API contract cannot describe the stream, so the frontend gateway for it is written by hand. Safety does not depend on the events: each write still checks for new conflicts (D-26), and an apply of schedule generation compares the stored version under the schedule lock. Each commit writes one more row, so a write takes a little longer.

## D-10 One occupancy conflict covers blocks, interlock groups, and platforms

The system reports one kind of occupancy conflict. It covers two vehicles in one block, two vehicles in two blocks of one interlock group, and two vehicles at one platform, at overlapping times. A vehicle holds a platform from its arrival to its departure. The yard has no limit.

Trade-off: The requirements name only blocks and interlock groups, so the README states the platform rule as an assumption. The gain is one detector for every piece of track that holds one vehicle, and no two vehicles at one platform.

## Q-28 Vehicle types wait for a requirement

The requirements have one kind of vehicle, so the system has no vehicle types and the data model does not prepare for them. If a requirement adds vehicle types, a new design can attach the type to the service definition and give the service a suitable path and traversal times. Future ticket T-10 holds this note.

## D-29 The conflict report design

The mock: https://share.orca.dev/a/PIuwndOVpxNh .

The user accepted the design of T-5 (Conflict report).

1. Every new conflict with level error blocks a save: overlap, continuity, occupancy, low-battery, and insufficient-charge conflicts (D-26, D-41).
2. Each vehicle starts the day at battery level 80. A vehicle loses one unit when it enters a block. The yard and the platforms cost nothing.
3. A vehicle charges only while it waits in the yard between two services. It gains one unit for each full 12 seconds, to a maximum of 100.
4. The system checks the low-battery threshold each time a vehicle enters a block. It checks the departure minimum each time a service starts in the yard.
5. A conflict is new if the conflicts before the change do not hold an equal conflict, with the same kind, services, place, and times. A conflict whose times moved is new, so it blocks the save. Its message says that the conflict existed before the change and that its times moved.
6. Each write takes a PostgreSQL advisory lock, checks for new conflicts again in the same transaction, and then commits. T-3 adds the lock, and the traversal time change of T-2 gets it too.
7. `GET /conflicts` returns the conflicts of the current schedule. Like `GET /services`, it returns the schedule version in the `Schedule-Version` header (Q-31). `GET /timeline` waits for Playback (T-7).
8. The Schedule Viewer shows a red banner only when the schedule has conflicts. The banner lists each conflict, and the chart marks each bar of a service with a conflict. The chart shows the marks only when the conflicts and the services on the screen have the same schedule version. If the conflicts cannot load, the page shows an error block and no banner. The Schedule Editor shows the new conflicts of a dry run (D-27).

Trade-off: Conflicts can appear only through a change outside the API, so the page shows a small safety banner and has no separate conflict list card. Schedule generation (T-8) must plan charge time, or it cannot produce a schedule.

## D-30 The services API shapes and the track map codegen

The coordinator answered the open questions of the T-3 backend worker, and the user accepted the track map source for the frontend.

1. A request body is a service input: the vehicle ID, the start time, and the path. Each path node has a node ID and a stop time. Only a platform has a stop time.
2. A response is a timed service: the service, its end time, and each path node with the computed arrival time and departure time. A service that is not saved has no service ID.
3. A dry run takes `replaces` and `service`. A delete sends no service. The response holds the timed service and the new conflicts.
4. A conflict holds its kind, the vehicle IDs, the service IDs, the node IDs, the block IDs, the start time, and the end time. A null service ID marks the service that is not saved.
5. A path has two nodes or more. A shorter path gives 422.
6. A stop time is from 0 to 3600 seconds, the same upper limit as a traversal time (Q-20). A value outside the range gives 422. The API, the domain, and a database CHECK hold the range.
7. A service ID above the 32-bit integer range gives 404 on `GET`, `PUT`, and `DELETE`, the same as any unknown service.
8. `make codegen` writes the nodes, the adjacency list, and the interlock groups from the backend domain constants into a TypeScript file in the frontend domain layer. It also writes the battery constants: the starting battery level, the maximum battery level, the low-battery threshold, and the departure minimum. The frontend never copies them by hand. The node coordinates of the track map drawing stay a frontend constant.

Trade-off: Codegen adds one more generated file, but the frontend and the backend cannot disagree about which path is valid.

## D-31 A drawer floats over the page

A drawer opens from the right over the page and never pushes the page content. The list under it keeps its width and its columns. This replaces D-27 item 2. The Schedule Editor drawer always shows the track map (D-32), so it is 780 px wide. It takes the full width on a screen narrower than 600 px. A light backdrop covers the page. A click on the backdrop never closes the drawer. Escape closes the drawer only when the form has no change from the saved service, or from the start values of a new service. Otherwise Escape does nothing. If a popup is open, such as a select panel or the time picker, Escape closes only the popup. So a backdrop click and Escape never drop a changed value. Cancel and the close button still close the drawer with no confirmation, because a discard confirmation waits for a mock.

A new platform in a path gets a stop time of 60 seconds. The user can change it.

Trade-off: The drawer hides part of the list while it is open. The gain is that the list does not move each time the drawer opens.

## D-32 The track map and path builder design

The mock: https://share.orca.dev/a/hzalFDHZJoOV .

The user accepted the design of T-6.

1. The map follows the source image. A platform and the yard are boxes. A block is a line that a user can click. A junction point is a small circle that a user cannot click. D-37 adds a block tag on each block line.
2. The map sits above the path list in the Schedule Editor drawer. The Add next node select stays for keyboard and screen reader users. The drawer always shows the map, so it is 780 px wide, and it takes the full width on a screen narrower than 600 px (D-31).
3. A click on the map adds a valid next node to the end of the path and does nothing else. When the path is empty, a click on any node starts it. A user can also focus a node and press Enter. After the map or the select adds a node, a live region tells a screen reader, for example "Added B6. The path has 7 nodes."
4. Remove last removes the last node. Undo goes back one step. Reset goes back to the saved path, or to an empty path for a new service. The steps live in the frontend store and end when the drawer closes or a save succeeds. A stop time that a user types goes into every step, so Undo never changes it back. Reset restores the saved stop times.
5. The Schedule Editor and Playback (T-7) show the map. The Schedule Viewer does not.

Trade-off: A click on a node in the middle of the path does not cut the path, because a two-way block can appear twice in one path. A user who wants to change an early node presses Remove last or Undo more than once.

## D-33 A vehicle is always at a known place

The user chose where a vehicle waits when it runs no service (option A).

1. The first service of each vehicle in the day starts in the yard. Each vehicle is in the yard before its first service. A first service that starts at another node is a continuity conflict.
2. A path starts and ends at the yard or a platform, never at a block. A path that breaks this rule gets HTTP 422 like any other path error.
3. A vehicle that waits at a platform between two of its services holds that platform from the end of the first service to the start of the next one. After its last service, it holds the platform to the end of the day. The end of the day is 86400, or the latest end time in the schedule if that is later. The occupancy conflict covers these idle holds (D-10).

Trade-off: A user cannot park a vehicle on a block, and a parked vehicle blocks a platform. The gain is that the system sees every place that holds a vehicle.

## D-34 The Playback design

The mock: https://share.orca.dev/a/VkIyf-1bbHAG .

The user accepted the design of T-7 (Playback).

1. The backend computes the timeline on each request and does not store it (Q-5). `GET /timeline` returns the occupancy intervals and the battery level changes of each vehicle, and the conflicts of the schedule. It returns the `Schedule-Version` header (Q-31). The occupancy intervals and the battery levels of each vehicle are in time order, also when two services of one vehicle overlap. The page only plays the timeline.
2. A vehicle is always at a known place (D-33). An idle hold has no service ID in the timeline.
3. The range goes from the start of the first service to the end of the last service. If a conflict is outside it, the range grows to cover the conflict, to at most 23:59:59. If the current time of day is inside the range, the page opens at it. Else it opens at the start of the range. The page opens paused.
4. The speeds are 10x, 60x, and 300x. The default is 60x.
5. If a schedule event arrives, the page does not read the timeline again. It shows "Schedule changed" with a Reload button. Reload keeps the playback time and the speed, also when a read fails and Try again loads the timeline.
6. D-29 blocks every new conflict, so the timeline is expected to have none. If it has one, the page shows a summary line above the map, such as "This schedule has 2 conflicts." It also shows a conflict banner while the playback time is inside the conflict, and the map marks its nodes in red. A conflict holds the playback time from its start time to just before its end time, like the backend detector. A conflict with equal start and end times holds only that time.
7. The map takes the full page width at the top. The controls are below it, and the vehicle table is at the bottom. Several vehicles at one node show as chips side by side. D-37 moves the vehicle marks at the yard into the yard area, and a mark on a block sits beside its block tag.
8. The battery level follows D-29. It starts at 80 and loses one unit when a vehicle enters a block. A vehicle charges only while it waits in the yard for its next service. It gains one unit for each full 12 seconds, to a maximum of 100 (D-29 item 3).
9. A vehicle in the yard that does not charge shows "In yard". This happens before its first service, or at battery level 100. A vehicle in the yard that charges shows "In yard, charging".

Trade-off: Each request computes the timeline again, so a large schedule from T-8 needs a time measurement. The gain is that the page never plays a timeline that disagrees with the conflict rules.

## Q-32 / Q-33 / Q-34 / Q-35 / Q-36 / Q-37 / Q-38 The schedule generation design

The mock: https://share.orca.dev/a/dGNuK7Dlh1d7 .

The user accepted the seven questions of T-8 (Schedule generation) with the recommended option. The coordinator then answered three questions of the build worker.

1. Q-32: A dry run shows a generation preview first. Apply replaces the whole schedule in one transaction. It takes the schedule lock and checks for new conflicts again (D-29). The replace dialog shows the count of removed services.
2. Q-33: The system computes the smallest fleet size that its method finds. It names the vehicles from V1 upward. It tries each shift length and keeps the result with the fewest vehicles (D-35). The example case uses 3 vehicles with shifts of 3 loops.
3. Q-34: One loop is one service. Each yard service, Y to P1A or P1A to Y through B1, is its own service.
4. Q-35: The loop is fixed: P1A, B3, B5, P2A, B6, B7, P3A, B10, B11, P2B, B12, B13, and P1A again. S1 uses P1A, S3 uses P3A, and S2 uses both platforms.
5. Q-36: Each stop of a generated service is 60 seconds, the same as the default of the Schedule Editor.
6. Q-37: The system compares the departure interval with the minimum interval first. If the interval is smaller, a field error names the minimum. Each result goes through the conflict detectors (D-29). A result with a conflict cannot be applied.
7. Q-38: A Generate schedule button in the Schedule Editor opens the generation drawer. The drawer holds the inputs, the generation preview, and Apply with the replace dialog. The preview shows a Gantt chart, the measured maximum wait of each station, the fleet size, and the count of removed services.
8. The minimum interval is the smallest spacing at which the generator builds a schedule with shift changes and no conflict. Two vehicles alone allow a smaller spacing, but then P1A is never free, so no vehicle can go to the yard to charge.
9. If the generator cannot use the departure interval itself, it uses the largest spacing below it that works. The measured maximum wait then stays at or below the interval. The preview shows the real spacing next to the requested interval, so the change is never silent.
10. The system measures each station, with both of its platforms, from the start to the end of the generation window. If needed, the first loop starts before the window, so that each station has a departure within one interval of the window start. The preview lists the first departure at each station.
11. `GET /schedule-generations/minimum-interval` returns the minimum interval for the current traversal times, with the `Schedule-Version` header. The page reads it again on each schedule event, because a traversal time change moves the minimum. The drawer shows it before a preview, as the mock asks (Q-37). A dry run and an apply below the minimum still answer 422.
12. `POST /schedule-generations/dry-run` returns the generation preview and the `Schedule-Version` header. `POST /schedule-generations` sends the same input and that version. The apply takes the schedule lock and reads the stored version before the generation (Q-31). If the version changed after the preview, the apply answers 409, and the user must preview again. The generator gives equal results for equal input, so an equal version gives the schedule that the user saw (D-26).
13. The backend gives each verdict of the preview. Each station wait holds a flag that says if the maximum wait is at or below the interval. The page compares no value with the minimum or the interval. An interval below the minimum gets the field error of the backend. The Gantt chart of the preview marks each yard gap, like the Schedule Viewer.
14. A schedule event clears the preview, so Apply waits for a new preview. A preview without the `Schedule-Version` header is a failed preview. A field error for a field that the drawer does not have shows as a general error.
15. The page keeps four small differences from the mock, and the mock lists them. The fleet card says "1 vehicle" for one vehicle, because a Glossary term takes the singular. The replace dialog adds "The schedule did not change. Close this dialog and preview again." after a failed apply, because the user must preview again (D-26). The time pickers offer an option every 30 minutes, because the mock shows no option list and the Angular Material timepicker needs an interval. The interval error is one line of text under the two interval fields and not a `mat-error`, because a `mat-error` belongs to one field.

Reason: A passenger at any station must wait at most one interval during the whole window (B-3). The preview lets the user see the result and the removed services before the schedule changes.

Trade-off: Generation deletes each service that a user made by hand, and the system keeps no change history (D-26). The replace dialog and the count of removed services are the only protection. The fixed loop leaves P1B and P3B unused. The user cannot set the fleet size, the stop time, or the platforms. A write between the preview and the apply makes the user preview again.

## D-35 The schedule generator method

The schedule generator of T-8 uses these rules.

1. Each loop departs P1A once per spacing. The loops go in turn to a fixed set of lanes. The lane count is the loop time plus two yard traversal times, divided by the spacing and rounded up.
2. A shift takes a vehicle from the yard, runs loops of one lane, and returns it to the yard. A vehicle keeps a battery margin of 5 units, so it enters no block with a battery level below 35. The longest shift is the largest number of loops that keeps this margin at battery level 100, with both yard services. With default times, it is 7 loops. A shift is never longer than the battery level of its vehicle allows.
3. The fleet size search starts at the lane count, which is the lower bound of the fleet size. For each fleet size, the generator tries each shift length from the longest shift down to 1 loop. It keeps the first result that the conflict detectors accept. So the result has the fewest vehicles, and for that fleet size the longest shifts. The search stops at the first such result, so a result at the lower bound ends it at once.
4. The minimum interval search tries each whole second from the largest loop block time or the stop time upward. A spacing works if a test schedule of 12 loops in each lane has no conflict. The conflict detectors of T-5 decide, not a formula.
5. Each result goes through the conflict detectors. A result with a conflict is never a success.

Reason: The margin of 5 units absorbs a small traversal time change without a low-battery conflict. The search with the real detectors finds every case that a formula misses, such as the interlock group of B7 and B10. Q-33 asks for the smallest fleet. A long shift drains the battery, so the vehicle waits longer in the yard and the schedule needs a spare vehicle. In the example case, shifts of 5 loops need 4 vehicles, but shifts of 1 to 3 loops need only 3. With the same fleet size, a longer shift needs fewer yard services.

Trade-off: Shorter shifts mean more yard services. The example case has 200 services, of which 80 are yard services. The case of 06:00 to 23:00 at the minimum interval uses 5 vehicles with shifts of 1 loop. The search costs about 0.7 seconds for that case and about 0.5 seconds for each new set of traversal times. The minimum interval search still uses the longest shift. The fleet size is the smallest for this method, not for every possible schedule.

## D-36 The last stage of T-9 is a demo video

On 2026-12-18 the user decided that the submission sends nothing to the reviewers. The last stage of T-9 changes from Delivery to Demo video. It makes one video of the running application.

1. The video is a real screen recording of the application, which runs from a fresh clone with `docker compose up`. It is not built from screenshots.
2. Each scene has a caption with the requirement IDs, for example "R-3 · B-2.1".
3. Each feature shows its full lifecycle: the start state, the create step, the change, the safety check, the error case, and the end state.
4. The file goes to a private folder in Google Drive. Nobody else gets access to it.

Reason: The user wants to show the finished work in one place, and the user decides when and to whom to give it. A real recording shows that the system works. A reader of the captions can find the requirement behind each scene.

Trade-off: The reviewers get no repository link and no video from the submission. The user must send them later. A private folder keeps control with the user, but it adds one manual step. A recording takes more work than screenshots, and it shows a past state that does not change when the code changes.

## D-37 The page improvements design

On 2026-12-19 the user asked for four improvements. The user delegated the discussion, the build, and the tests to the coordinator and the workers. So the coordinator accepted the mock in place of the user, and the user reviews the result. The mock is t12-page-improvements-design.html on the ticket board: https://share.orca.dev/a/WGVbiiRzcCoI .

1. Track map drawing. Each block is a line with one block tag. The tag holds the block ID and the travel direction as one or two arrows. The ends of a line have no arrowhead. A line meets a platform at the middle of its side. Each station area and the yard area are light boxes with no hatch. Each block tag keeps at least 8 map units from every other line, tag, box, and junction point. A test holds this rule. Only the color and the border of a tag change with its state. The yard area holds the vehicle marks at the yard, in two columns below the yard box, and its label sits at the top. It keeps up to 12 marks clear of each other, of the box, of the label, and of its border. The app sets no fleet limit for the services that a user enters, so 12 is the limit of the drawing. A mark on a block sits beside its block tag and never covers a tag. Block Configuration can turn on the interlock overlay. Each input of the shared track map names what it shows, such as lit, changed, faulty, or interlockOverlay, and never a page. Each page gives the legend items, the hint for a narrow screen, and the screen reader text of each node. On a screen narrower than 600 px, the minimum zoom of the map is 0.1 and not 0.2, so Fit shows the whole map at 400 px.
2. Schedule Viewer. The first principle of the Gantt chart is clarity first. The chart never shrinks to fit the whole day. The scale floor is 6 px per minute, because a loop of 7 min 58 s needs 47 px for a four-digit service ID. The zoom steps are 30 min, 15 min, and 5 min between ticks, at 6, 12, and 30 px per minute. No zoom step goes below the floor. A bar shows its service ID and its ends, or only its ID, or no label. A yard gap label shows in full, in short, or not at all. No label is ever clipped. The chart scrolls along the time axis, and the vehicle column is sticky. Follow-now keeps the current time line at 25% of the visible width. A wheel, drag, or key input turns it off. The Now button turns it on again. An overview strip shows the whole range, the visible window, the current time, and conflict marks, with no labels.
3. Schedule Editor. A service filter above the list has a search field, vehicle chips, and a From and To time. A search token matches a service ID prefix, a vehicle, a node, or a station. All tokens must match. The page shows "Showing N of M services" and a Clear filters button. The filter lives in the URL query, so Back and reload keep it. The frontend filters the loaded list. Rows are 44 px high.
4. Block Configuration. The track map is at the top at full width, with the interlock overlay on. Two tables sit side by side at 1100 px and wider, B1 to B7 and B8 to B14. A narrower page has one table. Hover or focus on a row lights its block tag on the map. A click on a block tag focuses its row. A tag with an unsaved change or a draft that is not valid has the color of its row. New columns show the links from the adjacency list and the interlock group.

Reason: The user said that the Gantt chart was not readable. At 1440 px it had 1.42 px per minute, and none of the 200 bars showed a full label. The scale floor comes from a measured label width. The overview strip keeps each conflict mark of D-29 in view when the chart scrolls. In the Schedule Editor, the three main lookups are by service ID, by vehicle and time, and by node. Each one has a control. In Block Configuration, the map and all 14 rows fit in 877 px of a 900 px window, and the map has the scale of Playback.

The build of the Schedule Viewer made these choices that the mock does not show:

1. A manual scroll turns off follow-now when the scroll position differs from the follow-now position by more than 1 px. The chart does not listen for wheel, pointer, or key events. A click on a bar must not turn off follow-now, and the position check catches the scrollbar, the wheel, a trackpad, a touch drag, and the keys. A plain vertical wheel scrolls the page, so it does not turn off follow-now.
2. The mock keeps a bar label at the left edge of the visible window. The build does the same at the right edge and for yard gap labels. Each label fits the visible part of its bar or gap, or it does not show.
3. A new zoom step keeps the time at the middle of the visible window. After a schedule event, the time at the left edge stays. With follow-now on, the current time line stays at 25%.
4. A press on the overview strip outside the visible window moves the window to that place, and the drag continues from there. The strip captures the pointer, and a release, a cancel, or a lost capture ends the drag. Screen readers skip the strip. The scroll region of the chart is the keyboard path.
5. The By vehicle and By station switch stays above the chart (D-28, item 4).
6. At 400 px the page links scroll inside the toolbar, so no page scrolls sideways.
7. The page measures each label with the canvas `measureText` in the font of the label, and keeps each width. The store holds the fonts, the paddings, and the borders, and the chart reads them. Each bar has a tooltip with its service ID, which replaces the title (bar focus rule 10 below).
8. The current time line lies under the bars and the yard gaps, so it never cuts a label. Only the Now tag lies over the bars and the time axis. A tick label that the Now tag would cover does not show.
9. The scroll region keeps a focused bar clear of the sticky vehicle column and the time axis. A focus that scrolls the chart turns off follow-now, like any other scroll.
10. The name of a bar starts with its full label, for example "#12 S1 → S3, V1, 08:00:00 to 08:07:58". The Now button has the fixed name "Follow now" and tells its state with aria-pressed. Each of its visible texts holds the word Now. A status region announces when follow-now is off.

The build of the Schedule Editor made these choices that the mock does not show:

1. The matcher lives in `frontend/src/app/domain/filter.ts`, so the Schedule Viewer list can use it later. The file name is not service-filter, because that path holds an Avoid phrase of the Glossary.
2. The URL query is the source of the filter. The page follows each new query, also a link to the same page. Each change writes the URL with replaceUrl. The search field writes it 300 ms after the last key press, and the list follows each key press at once. The chips, the times, and the clear actions write it at once. A search text that differs from the URL only in spaces stays as the user typed it.
3. The count shows also with no filter, for example "Showing 200 of 200 services".
4. A service matches the time range when it ends at or after From and starts at or before To.
5. The empty result names the first search word that is not a service ID, a vehicle, a node, or a station. With no search word, it says that no service runs in the time range.
6. The filter row shows only when the schedule has services. An empty schedule keeps the empty state of D-27.
7. Escape in the search field clears it only while no drawer is open.
8. If From is after To, both time fields show the error "From must not be after To.", and the empty result says so.
9. A route guard replaces a URL query with bad values by its normal form. It drops a time that is not valid, a vehicle ID that is not valid, and a second copy of a vehicle. The search text has at most 100 characters. A vehicle with no service in the loaded list does not filter the list.

The build of Block Configuration made these choices that the mock does not show:

1. The error text of a row that is not valid is visually hidden, as in mock K-2, so each row stays 48 px high. A screen reader still reads it, and the action bar names each block that is not valid.
2. The lit block is the hovered row, or else the focused row. On the map, only the blocks are in the tab order, and Enter on a block focuses its row input.
3. On a screen narrower than 600 px, the map moves when a row gets focus, not on hover.
4. The 400 px hint "A tap on the map scrolls the row of the block into view" is not built. The focus of the input scrolls the row into view.
5. The inputs use Roboto with tabular numbers, not Roboto Mono.
6. On a new schedule version, the page loads the saved blocks again and keeps each draft. A draft that equals the new saved value is not an unsaved change. If a saved value changes while the impact dialog checks or waits, the dialog shows its failed state, and the user must submit again (Q-31, D-26).

Later on 2026-12-19 the user said that the generation preview chart squeezed 08:00 to 18:00 into the drawer, so no bar could be read. The Generation drawer now shows the same Gantt chart as the Schedule Viewer. The chart and the overview strip live in `frontend/src/app/shared/gantt-chart`. The chart takes the services, the conflicts, a heading, and the follow-now start state, and it emits the service ID of a clicked bar. The zoom, scroll, and follow-now state stays in each chart. The preview made these choices:

1. The preview keeps the scale floor, the zoom steps, the sticky vehicle column and time axis, the overview strip, and the label rules.
2. A service that is not saved has no service ID. Its bar shows the first label that fits: its ends and its start time, such as "P1A → P1A 08:00", then its ends, then a short word. The short word is "Loop" for a loop, "Yard →" for a yard service from the yard, and "→ Yard" for a yard service to the yard. A bar has no label only when even the short word does not fit. So a loop has a label at every zoom step. A line above the chart says that the services are not saved, so their bars have no service ID. The labels of saved services do not change.
3. The current time line shows when the current time is inside the range, as in the Schedule Viewer. Follow-now is off at the start, so the chart opens at the start of the range. A user checks a new schedule from its first departure, and the preview does not run yet. The Now button turns follow-now on.
4. A conflict of the preview marks each bar of its vehicles that overlaps its time, because the conflict has no service ID.
5. A bar of the preview is not a button. The drawer has no stop rows, and the preview is not saved, so a click has nothing to open. The title of the bar and its screen reader name give its ends, its vehicle, and its times.
6. The look of the button toggles moves to the global styles, and Playback keeps its own look.

Later on 2026-12-19 the user accepted the bar focus mock t12-bar-focus-design.html on the ticket board: https://share.orca.dev/a/N1uXYcVqGTJD . The QA pass found that a bar click opened a row far below the chart, that bars worked like a multi-select, and that short services could not be found. The shared Gantt chart now follows these rules:

1. Single selection. One bar at most is the selected bar. It has a dark fill, a 2 px white edge, and a 2 px blue ring, also on a conflict bar.
2. A readable bar is at least 12 px wide and shows its label inside it or as an outside label. A click on a readable bar does not zoom or scroll.
3. A click on a bar that is not readable picks the first finer zoom step at which it is readable, or 5 min. The chart centers the service and animates for 250 ms, or jumps when the system asks for reduced motion. The zoom turns off follow-now.
4. The bar card shows the service ID, the kind and the ends, the vehicle, the start, the end, the duration, one row for each platform with its arrival, departure, and stop time and the blocks before it, and the conflicts of this service. Its actions are Show in table, Edit service, and Zoom to service (D-40 item 22). The card is a shared component, so a page decides its actions (BF-3).
5. Escape, a click outside the chart and the card, or a second click on the same bar closes the card and clears the selection. The focus goes back to the bar. A click on another bar moves the selection and the card. The chart goes back to its earlier zoom step, scroll position, and follow-now state only if the click zoomed and the user did not zoom or scroll after it.
6. A selected bar lights its table rows and does not scroll the page. Show in table opens the row, scrolls to it, and focuses it. An opened row selects its bar and scrolls the chart to it, with no card. A closed row clears the selection. Several rows can still be open, and only the row of the selected bar has a blue left edge. The view by station lights the stops of the selected bar, and Show in table scrolls to its first stop.
7. Edit service goes to /schedule-editor?q=570&edit=570. The Schedule Editor opens the edit drawer of that service, with the list filtered to it, and then drops edit from the URL. It does not replace an open drawer with a change (BF-1).
8. At 600 px and narrower, the card is a bottom sheet with no backdrop. A drag down, the close button, or a click outside the chart closes it.
9. The chart has one Tab stop. Tab goes to the selected bar, or to the first visible bar. Left and Right move to the previous or next service of the same vehicle, and they move the selection while the card is open. Enter or Space opens the card. Home and End scroll to the start or the end of the range. Up and Down do nothing for now (BF-2).
10. A short bar has a hit area of at least 24 px, which grows only into free space and never covers a neighbor. A bar with no label gets an outside label in the yard gap beside it when the pill fits. The yard gap label then gets shorter or hides. A tooltip on hover and on focus gives the service ID, the ends, the vehicle, the times, and the duration.
11. In the Generation drawer, a preview bar is a button, and item 5 of the preview list above no longer holds. The card title is the kind of service, the subtitle says "Not saved yet" with the ends, and Zoom to service is the only action. The first Escape closes the card, and the second one closes the drawer if it has no change (D-31).

The build of the bar focus made these choices that the mock does not show:

1. The card lives in the chart box and not in an overlay, so Tab goes from the selected bar to the card actions. It opens below the bar, or above it when less than 360 px of the window is free below.
2. The outside label uses the font of the mock, 11 px. A 26 min yard gap at 30 min then has room only for the short gap label "26m" between two pills.
3. The status line says "Zoomed to show #599. Press Escape to go back." while a zoom from a click can go back.
4. The bottom sheet does not lock the page scroll, and it moves the focus to its first action, so Escape closes it.

Trade-off: The Gantt chart never shows the whole day at a readable size, so a user scrolls or uses the overview strip. The new map drawing changes the screenshots of three pages. The service filter adds one row of controls. At 1440 by 900, Block Configuration does not scroll. At 1280 by 800, it scrolls 66 px.

## D-38 Reuse rules and a duplication check

On 2026-12-19 the user asked for stronger checks for reuse and decoupling, and delegated the choices. The coordinator and a worker made these choices.

1. A piece that a second feature needs moves to its layer in the same change. Pure TypeScript goes to domain, format helpers and presentational components go to shared, and shared state goes to data-access stores. The rule file is .claude/rules/reuse.md.
2. The architecture document lists each shared piece.
3. `make dup` runs jscpd on the frontend source and the backend source. Spec files, tests, generated files, and migrations are out of scope. The threshold is 1.2% of lines. After the T-12 follow-ups, the value is 0.88%.
4. A new import-linter contract rejects an import from one router into another.
5. Each light review checks reuse and coupling.
6. A copy whose look differs from page to page stays until a mock decides one look, because a merge changes what the user sees.
7. Every page shows the load failure box through the shared component `LoadFailure`. The box has the look of mock D of Block Configuration (frame 02): a padding of 14 px 18 px, and a white Try again button with a red outline. The page sets the space around the box.

Reason: The review found the same helpers copied in three or four features, and T-12 adds more pages that use them. A copy of 50 tokens adds about 0.1% of lines, so the threshold fails on one new copy. jscpd reads TypeScript, HTML, CSS, and Python with one configuration.

Trade-off: The threshold is a total, so a removed copy gives room for a new one until the threshold goes down. CSS and template copies of the placeholder rows stay, because their spacing differs between pages.

The basis of item 7: the four pages split two and two. Block Configuration follows mock D, and the Schedule Editor copied it. The Schedule Viewer follows mock T-4, and Playback copied it. Mock T-4 says that its box is the same as the box of Block Configuration, so all four pages point to mock D. The Schedule Viewer and Playback get 2 px more padding on each side.


## D-39 The walk-through skill and the tour

On 2026-12-19 the user asked for a project skill /walk-through and an AI-first part at the top of the README. The user delegated the choices. The coordinator and a worker made these choices.

1. The script `tools/walk-through/walk_through.py` runs each command, and `.claude/skills/walk-through/SKILL.md` tells the agent when to run it and what to ask. The script uses only the Python standard library, because the hooks of the harness already need Python 3.
2. Start runs `docker compose up -d --build`, waits at most 300 s for `/api/health`, opens http://localhost:8080 with `open`, `xdg-open`, or `start`, and prints each page with its purpose. The `--build` flag makes sure that the containers run the current code after a pull. On a failure, the agent reads `docker compose logs backend`.
3. Stop runs `docker compose down` and keeps the database volume. The script adds `-v` only with `--volumes`, and the skill asks the user first.
4. A call of the skill counts as a request to start the app (AGENTS.md rule 6). The skill allows no other dev, build, start, or serve script.
5. The tour runs the scenes of the demo video live in a browser window, with the cursor and the callouts. It has no recording, no voice, and no video cards. A short card opens each scene. Each callout stays for 1.2 s plus 0.3 s for each word. The first scene of the video is not in the tour, because start does the same work. The conflict report scene still puts one service straight into the database with psql.
6. The callout texts come from the demo video and follow its language rules: no codes and no jargon.
7. Playwright is a dependency of `tools/walk-through/package.json` and not of the frontend, because the app does not need it. The skill asks before it runs `npm ci --prefix tools/walk-through`. The tour first uses Google Chrome, then the Chromium of Playwright.
8. The tour runs only when the schedule is empty and each traversal time is 30 s, because its scenes start from that state. Else the agent offers two options: stop, or the tour copy. The tour copy is `docker compose -p vss-tour` on port 8081. Docker Compose reads the port from `FRONTEND_PORT`, with 8080 as the default.
9. `make check-walk-through` and the CI workflow run the unit tests, Ruff, and Prettier on `tools/walk-through`.

Reason: A reviewer with Claude Code gets the running app and a tour of each feature with one command. A reviewer without an agent still has the plain commands. The scenes of the video already ran against the app, so the tour reuses them.

Trade-off: The tour copy builds its own images the first time, which takes a few minutes. The tour leaves its data in the copy where it ran. The tour depends on the structure of the pages, so a page change can break a scene. A headless run of the tour finds that break.

## D-40 The QA fixes

On 2026-12-19 a full QA pass found 34 findings. The coordinator chose a fix for each finding of T-14 (QA fixes). The safety and data fixes come first.

1. QA-04: The Schedule Editor uses the leave guard of Block Configuration. If the service drawer has a change, the leave dialog asks before the user leaves by the navigation bar or Back. A reload gets the `beforeunload` question. A change of the query on the same page passes. The leave guard and the leave dialog move to `frontend/src/app/shared/leave-guard`. Escape keeps its behavior (D-31).

2. QA-29: Block Configuration, Playback, and the traversal times of the Schedule Editor load again by themselves when the schedule events connect again after a failed read. The schedule events gateway counts each open connection. A read that worked does not run again on a reconnect.
3. QA-33: When a schedule event clears the generation preview, the generation drawer says that the schedule changed and that the user must press Preview again (Q-38 item 14). The line goes away when the input changes or a new preview starts.
4. QA-03: If the impact has a new conflict with level error, the Apply button of the impact dialog is disabled. A line above the buttons says why, and asks the user to change the drafts. Save in the service drawer works the same way (D-26, D-29 item 1). The 409 answer of the backend stays as the second guard.
5. The coordinator accepted the mock of the impact dialog on 2026-12-19: https://share.orca.dev/a/uRtBYxoeXuI9 . The coordinator asked for two changes. The conflict rows show with a limit of 8 and "and N more", and a start time that changes shows its old and new value too.
6. QA-22: The impact dialog shows the conflicts through the conflict list of the service drawer, with one row for each conflict. The conflict list moves to `frontend/src/app/shared/conflict-list`. The 409 answer of an apply holds all conflicts in one message. So after a 409 for a new conflict, the dialog runs the dry run again and shows its conflicts as rows. The title says Apply failed, and the top line says that nothing was saved.
7. QA-02: The impact dialog lists the service time changes of the dry run in the order of the backend, by start time. Each row shows the service ID, the vehicle, the start time, and the end time. A time that changes shows its old and new value. The title gives the count. The list shows at most 8 rows and then "and N more". With no service time change, one line says so.
8. Short bars (user report, D-37 clarity first). The identity of a service matters more than the length of a gap. The drawn space between two bars is at least 2 px. The shorter bar gives the space, and a bar keeps at least 3 px, so it can move up to 2 px into free space. A yard service has the yard style of the bar focus mock, and a loop keeps the loop style. A short bar first shows its label inside. Else its outside label goes into the free space before it, else into the free space after it. Free space is a yard gap, a wait at a platform, or the space at the start or the end of the range. In a yard gap, the outside labels of both bordering services come first, and the yard gap label uses the rest. The yard gap label has three forms: "Yard 26m 02s", "Yard 26m", and "26m". A short bar with no room keeps its hit area, its tooltip, its name, and the click zoom. Build choice 2 of the bar focus in D-37 no longer holds.
9. QA-25, QA-28, and the default vehicle: The default vehicle of a new service is the next free number of the loaded list. It follows a new list until the user types a number. Before, a drawer that opened before the list loaded showed V1 while its hint named V4 (coordinator report). The first build had this race, so it is not a regression. While the services cannot load, + New service and Generate schedule are disabled, and the page shows only the failure box of the services.
10. QA-17: The edit drawer shows no service ID hint and no vehicle hint, because the service has its ID and its vehicle.
11. QA-09: The path builder offers only the yard and the platforms as the first node (D-33 item 2). The backend check stays.
12. QA-13: An error box does not repeat a field error with the same message as the error.
13. QA-14, QA-15: The # column of a path table counts from 1. The Computed column of the service drawer shows each time in full, as "08:10:15 – 08:10:45", like the bar card.
14. QA-10: If the search alone finds a service, the empty result says that the vehicle chips or the time range hide it. It names an unknown search word only when the search alone finds nothing.
15. QA-11: An unknown route opens the Schedule Viewer, the start page (Q-25).
16. QA-20: Each duration has one format: minutes and two-digit seconds, such as "8m 00s" and "0m 30s".
17. QA-23: Space plays or pauses also while the focus is on the chosen speed toggle, because Space on that toggle does nothing else. Space on another toggle still chooses its speed.
18. QA-26: Playback has a level one heading "Playback" that only a screen reader reads, so the accepted look of the page stays.
19. QA-27: An answer with HTTP status 502, 503, or 504 comes from the proxy when the backend does not run. The page then says "The backend does not answer. Try again later.", as for no answer. Another status says "The backend failed with HTTP status 500. Try again later."
20. QA-21: After a save, a status line says "Service 204 saved.". If the filters hide the service, it also says so and offers Clear filters. The line goes away when a drawer opens or the filter changes.
21. QA-32: The Schedule Editor reads the conflicts of the schedule. A line above the list gives their count, and a red mark beside the service ID shows each service of a conflict. The conflict list store moves to `frontend/src/app/data-access/stores/conflict-list.ts`, because the Schedule Viewer uses it too.
22. Batch A open item: The card action "Open in Schedule Editor" is now "Edit service", and the actions use the 13.5 px font of the mock. The three actions then fit one row of the 372 px card. In the mock, they took two rows. The new label also says what the action opens.
23. Batch A open item: The bottom sheet captures the pointer on its handle, so a drag down with a mouse closes it too. Before, only touch kept the pointer on the handle.
24. QA-12, QA-18: At 600 px and narrower, the header cells of the maximum wait table wrap, so the Generation drawer has no sideways scroll. The Schedule Viewer stop table shows Service, the ends of the path, and Start, as in mock V-5. It hides the stop chips, End, and Duration. QA asked for End too, but the mock decides the look (D-21). jsdom has no layout, so a browser measurement in the clean run checks these two fixes and QA-30.
25. QA-30: Each Material button and each button toggle shows a 2 px dark focus ring on keyboard focus, like a bar of the Gantt chart.
26. QA-34: The track map makes no selection announcement of its own. Each page announces the result of a click, such as "Added B1. The path has 2 nodes."
27. QA-24: When the schedule events connection fails, a status line under the navigation bar says "Live updates stopped. The page shows the last loaded data and connects again by itself." It goes away when the connection opens again. This changes D-24 only for the live updates. The health check stays hidden state. QA-16 did not happen again in the clean run at 1440 x 900: with the vehicle list open, one click on Y added Y. No fix is made for it.
28. Light review of batches A to C: The leave guard of the Schedule Editor also asks when the Generation drawer has a changed input, as Escape does (D-31).
29. Light review of batches A to C, kept as they are: The beforeunload handler of the Schedule Editor and of Block Configuration has the same five lines. Each page asks its own store for its unsaved changes, so a shared helper adds an import and removes almost nothing. The duplication check finds 120 copied lines (0.92%), all in templates and styles, under the threshold of 1.2%.

Reason: A user must not lose the typed input of a service with no question (D-22). A page must not wait for Try again after the backend comes back (Q-31). A preview must not disappear with no reason. Every new conflict blocks a save, so a button that always fails must not be offered. The Impact holds the service time changes, so the user must see them before an apply.

Trade-off: The leave dialog counts the changed drawer as one unsaved change. A page that loaded before the backend stopped keeps its data until the next schedule event.

## D-41 / Q-39 / Q-40 The yard return warning

The mock: https://share.orca.dev/a/TvLEJ54uv-hB .

On 2026-12-19 the user decided that a vehicle whose last service of the day ends outside the yard gets a warning and not a blocking conflict. The coordinator accepted the mock of T-15 (Yard return warning) for the user, with Q-39 and Q-40.

1. Each conflict has a conflict level: error or warning. The kind sets the level. The five earlier kinds are errors. The new kind `yard_return` is a warning. The data model does not change.
2. The last service of a vehicle is its service with the latest end time. If the end times are equal, the larger service ID wins. If the last node of that service is not Y, the vehicle gets a yard return warning.
3. The warning names the vehicle, the last service, and the platform. Its start time and end time are both the end time of the last service, so the Playback range does not grow (D-34).
4. Only a new conflict with level error blocks a write. The backend write check, the 409 answer, and the Save, Delete, and Apply buttons use the same filter. A warning never blocks a write.
5. Q-39: The test for a new conflict does not change (D-29 item 5). A warning whose times moved is new, so the Impact dialog lists it.
6. Q-40: A page can say "1 conflict and 1 warning". There, conflict means a conflict with level error.
7. A warning row is yellow and has a ⚠ sign and the word warning in its title. It uses `role="status"`, so a screen reader does not stop for it. The Viewer banner and the Playback summary are yellow when all their rows are warnings, and red when one row is an error.
8. The level goes on the existing conflict. There is no new endpoint and no separate warning list.
9. Each mark of a warning is yellow: the Gantt chart bar and its mark, the overview strip bar and mark, the bar card, the Playback node and node chip, and the Schedule Editor list mark and note. If one service, node, or time has an error and a warning, the mark is red. One shared helper, `levelByKey`, holds this rule.

Reason: A user builds a chain of services one by one. When the user saves a service that ends at P3A, it is the last service of the vehicle. A blocking rule would stop each chain.

Trade-off: Schedule generation always ends with a yard service (Q-34), so it never makes this warning.

## D-42 The app supports Google Chrome only

On 2026-12-19 the user decided that the app supports only the current Google Chrome for now.

1. The pages are built and checked in Chrome. The walk-through tour also uses Chrome (D-39).
2. Known Safari issue, not fixed: when the user clicks a second bar while the bar card is open, Safari keeps some text of the first service in the card, such as the title and the stop rows. Chrome shows the second service correctly.

Reason: The user tests the app in Chrome. A fix for each other browser costs time and adds no feature.

Trade-off: A Safari or Firefox user can see wrong text. A later ticket can add other browsers and a browser check in CI.
