# Requirements

The source is the assignment "Vehicle Scheduling System" at https://hackmd.io/@preston-tseng/ryyg7AysWe. This file restates the source in our terms. The requirement IDs are ours. The terms follow docs/Glossary.md.

## Context

1. The assignment is part of an interview. The submission is the base of the next interview discussion.
2. The reviewers look at design decisions, code quality, and problem-solving approach.
3. The deadline is two weeks after the date of the assignment.
4. Our goal is to meet every core requirement and every bonus requirement.

## Track map

| Component | Names | Description |
|---|---|---|
| Yard | Y | Where vehicles are stored and charged |
| Stations | S1, S2, S3 | Passenger stations |
| Platforms | P1A, P1B, P2A, P2B, P3A, P3B | Two platforms at each station |
| Blocks | B1 to B14 | Pieces of track that connect the other nodes |

S1 has P1A and P1B. S2 has P2A and P2B. S3 has P3A and P3B.

A path must follow the adjacency list. The source gives this list:

```
Y  <--> B1  <--> P1A
Y  <--> B2  <--> P1B
P1A -> B3  -> B5  -> P2A
P1B -> B4  -> B5  -> P2A
P2A -> B6  -> B7  -> P3A
P2A -> B6  -> B8  -> P3B
P3A -> B10 -> B11 -> P2B
P3B -> B9  -> B11 -> P2B
P2B -> B12 -> B14 -> P1B
P2B -> B12 -> B13 -> P1A
```

The symbol `->` is a one-way link. The source legend does not define `<-->`.

### Track map image

The source has an image of the track map at https://hackmd.io/_uploads/HknXXRyjbl.png. The image shows these facts:

1. The yard is at the right. The stations run from S1 on the right to S3 on the left.
2. In each station, the A platform is on top and the B platform is below it.
3. Small circles are junction points where blocks meet. The source does not name them.
4. The image matches the adjacency list.

### Interlock groups

In each group, only one vehicle can occupy any block of the group at a time.

| Group | Blocks |
|---|---|
| 1 | B1, B2 |
| 2 | B3, B4, B13, B14 |
| 3 | B7, B8, B9, B10 |

## Core requirements

| ID | Requirement |
|---|---|
| R-1 | A service is one scheduled run of a vehicle. It has a numeric service ID (for example 101 or 102) and a vehicle ID (for example V1 or V2). It also has a path and, for each platform of the path, an arrival time and a departure time. A path is an ordered list of blocks and platforms, for example Y, B1, P1A. |
| R-2 | A user can create, read, update, and delete services. |
| R-3 | A user creates or updates a service. The system must make sure that the blocks of the path follow the adjacency list, one block after another. |
| R-4 | A vehicle can have many services. The system must handle conflicts between the services of one vehicle, such as an overlap conflict and a continuity conflict. |
| R-5 | The Schedule Editor is a read and write page. A user adds, edits, and deletes services with it, including path, vehicle, and times. |
| R-6 | The Schedule Viewer is a read-only page that shows the full schedule in a clear and organized layout. |
| R-7 | Block Configuration is a read and write page that sets the traversal time of each block. Each block can have a different value. |
| R-8 | The backend has unit tests. We choose the scope and the coverage. |

## Bonus requirements

The bonus requirements are independent. We plan to build all of them.

| ID | Requirement |
|---|---|
| B-1.1 | The system reports an occupancy conflict. Two or more vehicles in one block at overlapping times are a conflict. A vehicle holds a block for the traversal time of that block. |
| B-1.2 | The system reports a low-battery conflict. The battery level starts at 80, the maximum is 100, and the battery cost is 1 for each block. A vehicle must return to the yard before its battery level falls below the low-battery threshold of 30. A battery level below 30 outside the yard is a conflict. |
| B-1.3 | The system reports an insufficient-charge conflict. A vehicle must leave the yard with a battery level of at least 80. The charge rate in the yard is 12 seconds for each unit. A departure with a lower battery level is a conflict. |
| B-2 | The track map is drawn as in the source image. The source suggests d3.js or an equivalent library. |
| B-2.1 | A user clicks blocks, platforms, and the yard to build a path with the path builder. The map highlights the selected path. |
| B-2.2 | Playback runs the schedule in accelerated time on the track map. It shows as much live information as possible: vehicle positions, the active service of each vehicle, battery levels, and conflicts. |
| B-3 | Schedule generation takes a departure interval (for example every 5 minutes) and a generation window (for example 08:00 to 18:00). Each generated service has no occupancy conflict and no interlock violation. At every station, a passenger waits at most one departure interval for a vehicle in any direction. For example, with an interval of 5 minutes, a passenger at any station can board a vehicle within 5 minutes, whatever the destination. |

## Technical requirements

| Layer | Technology |
|---|---|
| Frontend | Angular, latest stable version |
| Backend | Python with FastAPI |
| Database | PostgreSQL |
| Packaging | Docker and Docker Compose |

## Submission

1. A GitHub repository. It is public, or it is private and the reviewers have access.
2. A README.md. It covers setup and run steps, the data model and its reason, the API design, and the assumptions. It also covers at least one design trade-off and the reason for the choice.
3. A Dockerfile and a docker-compose.yml. The whole application must start with the single command `docker compose up`.
4. The repository link goes to the reviewers within two weeks of the assignment.
5. D-36 changes item 4: the submission sends nothing. A demo video in a private Google Drive folder replaces it.

## Points that the source leaves open

1. The meaning of `<-->`: we read it as a two-way link.
2. The result of a path that breaks R-3: we reject it with HTTP 422. The source says only that the system makes sure that the path is connected.
3. Junction points: we treat them as drawing points. The adjacency list links B3 and B4 straight to B5, so a junction is not a node.
4. Interlock rule: Bonus 3 names block occupancy conflicts and interlock violations as two items. D-10 settles it: one occupancy conflict covers blocks, interlock groups, and platforms.
5. Path ends: the source does not say where a path starts or ends, or where a vehicle waits between services. D-33 settles it: a path starts and ends at the yard or a platform, the first service of a vehicle starts in the yard, and a vehicle that waits at a platform holds it. If the last service of a vehicle in the day ends outside the yard, the system reports a yard return warning. The warning does not block a save (D-41).
