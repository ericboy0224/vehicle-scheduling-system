---
description: Backend layers and dependency direction
paths:
  - "backend/**"
---

1. Import direction is contract, then main, then API and infra, then app and config, then domain. App and config do not import each other. The root package is `scheduler`. A layer must not import from a layer above it. API and infra must not import each other.
2. Inside the domain layer, the direction is generation, conflicts, timeline, schedule, track.
3. The domain layer uses Pydantic models for entities. It must not import FastAPI, Starlette, SQLAlchemy, Alembic, psycopg, or `scheduler.config`.
4. The application layer must not import FastAPI, Starlette, SQLAlchemy, Alembic, psycopg, or `scheduler.config`. It owns the ports in `app/ports.py`.
5. Put each HTTP detail in the API layer. Put each database detail in `infra`.
6. Use absolute imports only. Use the short names from docs/Glossary.md in every path and identifier.
7. Add a unit test for each new rule in the domain layer. A unit test must not need a database. A unit test fails if it loads SQLAlchemy, testcontainers, or `scheduler.infra`.
8. After you change a router or a schema, run `make codegen`.
9. Run `make arch` before you finish. Fix each import error at the cause. Do not move code to a wrong layer to hide it.
10. A use case saves through the unit of work port. Only the unit of work commits. A repository never commits.
11. Each error response is an `ErrorResponse`, also for an unexpected error. Each route declares its error responses. A response schema lives in the API layer.
12. A record change needs a migration. A test makes sure that the records and the migrations match.
