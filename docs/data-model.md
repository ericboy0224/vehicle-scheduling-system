# Data model

This file holds the accepted data model. The ticket board holds the draft and the open questions. A ticket builds only the tables in this file. A table change starts on the ticket board.

## Accepted rules

1. The database stores only what a user enters: traversal times, services, paths, start times, and stop times (D-26). It also stores the schedule version (Q-31).
2. The backend does not store the timeline, battery levels, or conflicts. It computes them on each request (Q-5).
3. Each time is whole seconds from 00:00 of the day (Q-6).
4. The track map is constants in the domain layer (Q-14).
5. The backend computes each arrival time and departure time from the start time, the stop times, and the traversal times (D-26).
6. Schedule generation replaces all services after the user accepts a preview (Q-19).
7. The database holds keys and checks on one row. The domain holds each rule that needs several rows or the track map (D-9).
8. Alembic creates and changes the tables (Q-13).
9. The metadata of `RecordBase` has a naming convention, so each constraint has a fixed name. A primary key is `pk_<table>`. A CHECK is `ck_<table>_<name>`. A foreign key is `fk_<table>_<column>_<referred table>`. A unique constraint is `uq_<table>_<column>`. An index is `ix_<column label>`.

## Tables

### blocks

T-2 builds this table. Migration 0002 creates the table and adds the rows B1 to B14. Each row starts with a traversal time of 30 seconds. Migration 0003 adds the CHECK on `block_id`.

| Column | Type | Rule |
|---|---|---|
| block_id | text, primary key | B1 to B14. The CHECK is `ck_blocks_block_id_known`. |
| traversal_time_s | integer | From 1 to 3600 (Q-20). The CHECK is `ck_blocks_traversal_time_s_range`. |

### services

T-3 builds this table. Migration 0004 creates it, and migration 0006 narrows the vehicle ID format. The CHECKs are `ck_services_vehicle_id_format` and `ck_services_start_s_range`.

| Column | Type | Rule |
|---|---|---|
| service_id | integer, identity, primary key | The database assigns it (Q-16) |
| vehicle_id | text | V and a number from 1 to 999999999 with no leading zero, for example V1. A CHECK holds the format (D-20). No table holds vehicles (Q-15). |
| start_s | integer | The start time at the first node, from 0 to 86399 |

### path_nodes

T-3 builds this table. Migration 0004 creates it. Migration 0005 limits the stop time to 3600 seconds (D-30). Each row is one path node (Q-17). The primary key is `service_id` and `seq`.

| Column | Type | Rule |
|---|---|---|
| service_id | integer, foreign key to services | `ON DELETE CASCADE` |
| seq | integer | The position in the path, from 0 |
| node_id | text | A node of the track map. The domain checks it. |
| stop_time_s | integer or null | Set on a platform row only. From 0 to 3600. |

The table has two checks, `ck_path_nodes_stop_time_s_at_platform` and `ck_path_nodes_stop_time_s_range`:

```sql
CHECK ((node_id LIKE 'P%') = (stop_time_s IS NOT NULL)),
CHECK (stop_time_s BETWEEN 0 AND 3600)
```

### schedule_versions

T-8 builds this table. Migration 0007 creates it with one row and the version 0. Each write transaction adds one to the version under the schedule lock, before it commits (Q-31).

| Column | Type | Rule |
|---|---|---|
| row_id | integer, primary key | Always 1. The CHECK is `ck_schedule_versions_row_id_single`. |
| version | bigint | 0 or more. The CHECK is `ck_schedule_versions_version_range`. |
