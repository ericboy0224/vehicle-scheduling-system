# Glossary

This file is the single source of names for documents and code. One concept has one term. The hygiene check reads the Avoid column and rejects those words everywhere except in this file.

## How to use this file

1. Before you name a file, class, function, table, endpoint, or heading, look for the concept here.
2. Use the term exactly as written. Python uses snake_case, TypeScript uses camelCase, and file names use kebab-case. In paths and identifiers, use the short name from the Short names table.
3. If the concept has no term, add a row in the same change that uses it.
4. If you want to rename a term, change this file first. Then change every use in code and documents.
5. Write each meaning in simple English. Keep it under 25 words.

## Track terms

| Term | Meaning | Avoid |
|---|---|---|
| Track map | The fixed network of the yard, stations, platforms, and blocks. | `rail map`, `network diagram` |
| Node | One element of the track map: the yard, a platform, or a block. | `vertex`, `waypoint` |
| Yard | The node Y where vehicles are stored and charged. | `depot`, `garage` |
| Station | A place where passengers board. It has two platforms. The stations are S1, S2, and S3. | `terminus` |
| Platform | A node where a vehicle stops at a station. The platforms are P1A to P3B. | |
| Block | A node that is a piece of track between other nodes. The blocks are B1 to B14. | `segment` |
| Junction point | A point in the track map image where blocks meet. It is a drawing point and not a node. | |
| Adjacency list | The list of allowed links between nodes. A link is one-way or two-way. | `connection table` |
| Interlock group | A set of blocks where only one block can hold a vehicle at a time. | `block group`, `exclusion group`, `mutex group` |
| Traversal time | The seconds that a vehicle needs to cross one block. Each block has its own value. | `transit time`, `travel time`, `block duration` |
| Traversal time change | A new traversal time for one block. A Block Configuration request holds a list of them. | `block update` |
| Block tag | The rounded label on a block line of the track map. It holds the block ID and the travel direction (D-37). | `block badge` |
| Station area | The light box around the two platforms of one station on the track map. | |
| Yard area | The light box around the yard on the track map. It holds the marks of the vehicles at the yard. | |
| Interlock overlay | The light band under the blocks of each interlock group on the track map. Block Configuration shows it. | `group highlight` |

## Schedule terms

| Term | Meaning | Avoid |
|---|---|---|
| Service | One scheduled run of one vehicle along one path. It has a numeric service ID. | `trip`, `journey` |
| Vehicle | A unit that moves on the track and has a battery. Its ID looks like V1. | `train`, `tram` |
| Path | The ordered list of nodes that a service uses. | `itinerary`, `trajectory`, `track path` |
| Path node | One place in a path: a node and its position. A path node at a platform holds a stop. | |
| Path history | The steps of a path in the Service drawer. Undo goes back one step, and Reset goes back to the saved path. | `undo stack` |
| Stop | The arrival time and the departure time of a service at one platform. | `halt`, `dwell` |
| Start time | The time when a service is at its first node. The user enters it. | |
| Stop time | The seconds that a service stays at one platform. The user enters it. | `dwell time` |
| Service input | The values that a user enters for one service: the vehicle, the start time, and the path with its stop times. | |
| Timed path node | A path node with the arrival time and the departure time that the backend computes (D-26). | |
| Timed service | A service with its end time and its timed path nodes. A service that is not saved has no service ID. | |
| Service time change | A service whose times change in a dry run of a traversal time change, with its timed service before and after the change. | |
| Schedule | The set of all services. | `timetable` |
| Departure interval | The time between two departures in schedule generation. | `headway`, `frequency` |
| Generation window | The start time and the end time of schedule generation. | `operating hours`, `service hours` |
| Schedule generation | The creation of a schedule without conflicts from a departure interval and a generation window. | `auto scheduler`, `schedule builder` |
| Loop | The fixed path of schedule generation from P1A through S2 and S3 back to P1A (Q-35). | `circuit` |
| Yard service | A generated service between the yard and P1A through B1 (Q-34). | |
| Shift | The loops that one vehicle runs between leaving the yard and coming back. A shift change swaps the vehicle at P1A. | |
| Fleet size | The count of vehicles that schedule generation uses. | |
| Minimum interval | The smallest spacing at which schedule generation builds a schedule without conflicts. | |
| Spacing | The time between two loop departures that schedule generation uses. It is at or below the departure interval. | |
| Generation input | The departure interval and the generation window that a user enters for schedule generation. | |
| Lane | One of the fixed sets of loops that schedule generation gives in turn to each shift (D-35). | |
| Station wait | The maximum wait and the first departure of one station in a generation preview. | |
| Generation preview | The dry run result of schedule generation: the timed services, the spacing, the fleet size, each station wait, the removed services count, and any conflicts. | |
| Maximum wait | The longest time that a passenger waits at a station. It must not exceed the departure interval. | `passenger waiting` |

## Battery terms

| Term | Meaning | Avoid |
|---|---|---|
| Battery level | The units of charge in a vehicle. It starts at 80 and has a maximum of 100. | `charge level`, `state of charge` |
| Battery cost | The battery level that a vehicle loses on one block. The value is 1. | `battery drain` |
| Low-battery threshold | The battery level below which a vehicle must be in the yard. The value is 30. | |
| Departure minimum | The lowest battery level for leaving the yard. The value is 80. | `departure threshold` |
| Battery margin | The 5 units above the low-battery threshold that schedule generation keeps. No generated vehicle enters a block below 35 (D-35). | |
| Charge rate | The time that the yard needs to add one unit of battery level. The value is 12 seconds. | `charging speed` |

## Conflict terms

| Term | Meaning | Avoid |
|---|---|---|
| Conflict | A rule break that the system finds in the schedule. The system reports it. Its conflict level says if it blocks a write. | `clash`, `collision` |
| Conflict level | Error or warning. A new conflict with level error blocks a write. A conflict with level warning never blocks a write (D-41). | `conflict severity`, `conflict priority` |
| Overlap conflict | Two services of one vehicle overlap in time. | `double booking` |
| Continuity conflict | The next service of a vehicle starts at a different node than the end of its last service. | `location discontinuity`, `teleport` |
| Occupancy conflict | Two vehicles hold one block, two blocks of one interlock group, or one platform at the same time (D-10). | `block clash` |
| Low-battery conflict | A vehicle has a battery level below the low-battery threshold outside the yard. | `low charge` |
| Insufficient-charge conflict | A vehicle leaves the yard with a battery level below the departure minimum. | `undercharge` |
| Yard return warning | A conflict with level warning. The last service of a vehicle in the day ends outside the yard (D-41). | `end-of-day conflict`, `parking warning`, `stranded vehicle` |
| New conflict | A conflict after a change with no equal conflict before the change. Equal means the same kind, services, place, and times (D-29). | |
| Occupancy interval | The time span in which a vehicle holds a block or a platform. On a block it lasts one traversal time. On a platform it lasts one stop time. | `occupation`, `block hold` |
| Idle hold | The occupancy interval of a vehicle that waits at a platform or in the yard between two of its services, or after its last service (D-33). | |
| Timeline | The backend result that lists occupancy intervals and battery levels for each vehicle over time. | `trace` |

## Page and interface terms

| Term | Meaning | Avoid |
|---|---|---|
| Schedule Editor | The read and write page where a user adds, edits, and deletes services. | `schedule manager` |
| Schedule Viewer | The read-only page that shows the full schedule. | `timetable viewer` |
| Block Configuration | The read and write page where a user sets the traversal time of each block. | `block settings` |
| Draft | The value that a user typed in one row of Block Configuration and did not save yet. | |
| Lit block | The block tag of the Block Configuration row that has hover or focus. The track map draws it with a blue ring. | |
| Unsaved change | A row whose draft is not valid, or is a valid traversal time that differs from the saved value. | `dirty row`, `pending edit` |
| Impact | The result of a dry run of all unsaved changes: the changes, the new conflicts, and the service time changes. | |
| Impact dialog | The Block Configuration dialog that shows the impact and asks the user to apply the changes. | `preview dialog` |
| Leave guard | The route guard that asks the user before the user leaves a page with unsaved changes. | |
| Leave dialog | The dialog that the leave guard opens. It asks the user to stay or to leave without saving. | `exit dialog` |
| Service drawer | The Schedule Editor side panel where a user adds or edits one service and sees its dry run (D-27). | |
| Service filter | The search field, the vehicle chips, and the time range that limit the rows of the Schedule Editor list. | `service search` |
| Generation drawer | The Schedule Editor side panel where a user enters a departure interval and a generation window and sees the generation preview (Q-38). | |
| Replace dialog | The dialog that asks the user to replace the whole schedule with the generation preview (Q-32). | |
| Delete dialog | The Schedule Editor dialog that shows the dry run of a delete and asks the user to delete the service. | |
| Gantt chart | The chart with one row for each vehicle and one bar for each service. The Schedule Viewer and the Generation drawer show it (D-28, D-37). | |
| Current time line | The red vertical line in the Gantt chart at the current time of day (D-28). | `now line` |
| Yard gap | The time that a vehicle waits in the yard between two of its services. The Gantt chart marks it. | |
| Scale floor | The smallest scale of the Gantt chart, 6 px per minute, at which each loop bar shows its full service ID (D-37). | |
| Selected bar | The one bar of the Gantt chart that a user picked with a click, a key, or an open table row. It has a dark fill and a blue ring (D-37). | `highlighted bar` |
| Readable bar | A bar that is at least 12 px wide and shows its label inside it or as an outside label (D-37). | |
| Bar card | The card beside the selected bar with the service, its path and stop times, its conflicts, and actions. At 400 px it is a bottom sheet (D-37). | `bar popup` |
| Outside label | The service ID of a short bar in a small white pill in the free space beside the bar (D-37, D-40). | |
| Hit area | The part of the Gantt chart that a click on one bar and its focus ring cover. It is at least 24 px wide (D-37). | |
| Zoom step | One of the three scales of the Gantt chart, named by the time between ticks: 30 min, 15 min, or 5 min. | `zoom level` |
| Follow-now | The Gantt chart mode that keeps the current time line at one place and scrolls the chart as time moves. | `auto scroll`, `live mode` |
| Overview strip | The thin bar above the Gantt chart that shows the whole range, the visible window, and conflict marks, with no labels. | `minimap` |
| Conflict banner | The red box above the Gantt chart that lists each conflict of the schedule. It shows only when conflicts exist (D-29). | |
| Load failure box | The red box that says that a page cannot load its data. It has a Try again button (D-38). | `error banner` |
| Placeholder row | A gray table row that a page shows while its data loads. | `skeleton row` |
| Path builder | The part of the track map where a user clicks nodes to build a path. | `route builder`, `path picker` |
| Mark | A label that the track map draws at a node, such as a vehicle in Playback. | |
| Playback | The replay of the schedule on the track map at a faster speed. | `simulation`, `simulator`, `replay` |
| Playback time | The time of day that Playback shows. It moves while Playback plays. | |
| Playback range | The span of Playback, from the start of the first service to the end of the last service. | |
| Playback speed | The seconds of the schedule that Playback shows in one real second: 10, 60, or 300. | |
| Held node | A node that a vehicle holds at the playback time. The track map draws it with an orange border. | |
| Changed block | A block tag that the track map draws in amber. Block Configuration uses it for an unsaved change. | |
| Faulty block | A block tag that the track map draws in red with a dashed border. Block Configuration uses it for a draft that is not valid. | |
| Legend item | One swatch with its text, or one text, in the legend below the track map. Each page gives its own list. | |

## Architecture terms

| Term | Meaning | Avoid |
|---|---|---|
| Layer | A group of folders with one job and one direction of imports. | `tier` |
| Domain layer | The layer of rules and entities. It uses no web or database framework. It exists in the backend and in the frontend. | `core logic`, `business layer` |
| Application layer | The backend layer that holds use cases and ports. | `service layer` |
| API layer | The backend layer that holds routers, schemas, and error mapping. | `controller layer`, `presentation layer` |
| Infrastructure layer | The backend layer that holds records, repositories, and the database session. | `persistence layer`, `data layer` |
| Use case | One backend function for one user action. It lives in the application layer. | `interactor`, `application service`, `domain service` |
| Port | An interface that an inner layer owns and an outer layer implements. | |
| Adapter | A class in the infrastructure layer that implements a port. | |
| Repository | A port that stores and loads entities of one kind. | `dao` |
| Unit of work | One database transaction that spans several repositories. | `session scope` |
| Schedule lock | The PostgreSQL advisory lock that each write takes before it checks for new conflicts again (D-29). | `write lock` |
| Entity | A domain object that has an identity. | `domain model` |
| Record | An infrastructure class that maps to one database table. | `orm model`, `db model`, `database model`, `table model` |
| Schema | An API layer class that describes the body of a request or a response. | `dto` |
| API contract | The file contracts/openapi.json. It is the source of truth for the HTTP interface. | `swagger file`, `api spec` |
| Generated client | The TypeScript code that codegen makes from the API contract. | `sdk` |
| Track map file | The TypeScript file that codegen makes from the track map constants and the battery constants of the backend domain layer (D-30). | |
| Schedule version | A number in the database that each committed write of the schedule or of a traversal time increases by one (Q-31). | |
| Schedule event | A message on `GET /events` that holds the new schedule version. | |
| Dry run | A request that computes the result of a change and returns it. It does not change the database. | |
| Codegen | The step that makes code from the API contract or from another source file. | |
| Error response | The one schema of each error body. It has a code, a message, and a list of field errors (Q-23). | `error payload` |
| Field error | One part of an error response. It names a request field and says what is wrong with it. | |
| Health check | The endpoint `GET /health`. It shows that the backend runs. | |
| API base URL | The path prefix `/api` that the frontend puts before each backend path. | |
| Gateway | A frontend class that wraps the generated client for one backend resource. | `api service`, `http service` |
| Store | A frontend class that holds the signal state of one feature. | `state service` |
| Feature | A folder under frontend/src/app/features that owns one user flow. | `feature module` |
| Core layer | The frontend layer for application-wide singletons, such as configuration and interceptors. | |
| Data-access layer | The frontend layer that holds the generated client, gateways, and shared stores. | |
| Shared layer | The frontend layer for presentational components that know no feature. | |

## Harness terms

| Term | Meaning | Avoid |
|---|---|---|
| Harness | The rules, hooks, and codegen configuration that guide agents and humans. | `guardrails` |
| Rule file | A file under .claude/rules that tells the agent how to work in one area. | |
| Hook | A command that the agent tool runs on an event, such as after a file edit. | |
| Hygiene check | The script tools/hygiene/check.py. It rejects non-English text, comments, avoided words, and native controls. | `lint script` |
| Native control | An HTML table, input, textarea, select, or button in a template that does not use its Angular Material form. | |
| Duplication check | The jscpd run of `make dup`. It fails when copied lines in the source go above the threshold of tools/hygiene/jscpd.json. | `copy check` |
| Shared piece | A component, helper, or store that two or more features use. The architecture document lists each one. | |
| Commit check | The script tools/hygiene/commit_msg.py. The git commit-msg hook runs it on each commit message. | |
| CI workflow | The GitHub Actions file .github/workflows/ci.yml. It runs every check of the harness on each push and pull request. | |
| Kept comment | A comment that starts with `keep:`. Only a human notice can ask for it. | |
| Human notice | A direct written request from a human, in the chat or in an issue. | |
| Walk-through | The project skill /walk-through. It starts the app with Docker Compose, opens the pages, and offers the tour (D-39). | `walkthrough`, `onboarding` |
| Tour | The live run of each feature in a browser window, with a callout for each step. It follows the demo video. | `guided tour`, `product tour` |
| Callout | The card of one tour step beside one part of a page. It has a step number, a title, and one or two sentences. | `annotation` |
| Tour copy | The Docker Compose project vss-tour on port 8081. It has its own database, so the tour leaves the user data untouched. | `sandbox`, `test instance` |

## Process terms

| Term | Meaning | Avoid |
|---|---|---|
| Ticket | One unit of planned work. It has a goal, stages, and a status. docs/tickets.md lists every ticket. | `work item`, `user story` |
| Ticket board | The Orca artifact that shows tickets by status. It holds open questions, discussions, and experiment data. | `kanban` |
| Stage | One part of a ticket, such as the rules, the data model, the API, or the page. | `phase` |
| Ticket status | To do, Design, Build, or Done. It is the state of the current stage of the ticket. A future ticket has the status Future. | |
| Walking skeleton | The first ticket. It connects every tool from the database to the page and adds no feature. | |
| Vertical slice | A ticket that delivers one page and all the backend work that the page needs. | |
| Data model | The tables, their columns, and their links. One data model serves all tickets. | `schema design`, `database design` |
| Future ticket | A ticket that describes an extension that we do not build. It shows how to add the extension later without a breaking change. | |
| Open question | A decision that waits for the user. The ticket board holds it with an ID such as Q-1. | |

## Short names

A term keeps its full form in documents. A folder, a file, or an identifier uses the short name. The hygiene check rejects a full name in a path. The root package of the backend is `scheduler`, because `app` is the short name of the application layer.

| Full | Short |
|---|---|
| application | `app` |
| infrastructure | `infra` |
| database | `db` |
| repository | `repo` |
| repositories | `repos` |
| dependencies | `deps` |
| configuration | `config` |

## Reserved words

The words in this list have a fixed meaning in a framework. Do not use them for a Glossary term.

1. Service: In this project, a service is a scheduled run. Name an Angular injectable class with the suffix Gateway or Store, never Service.
2. Route: Use it only for the Angular router and for the HTTP path of an endpoint.
3. Model: Use it only in the phrase data model. Use Entity, Record, or Schema for a class.
