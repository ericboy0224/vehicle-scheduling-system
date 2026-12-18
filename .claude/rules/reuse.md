---
description: Reuse pieces across pages and keep layers decoupled
---

1. Before you write a component, a pipe, a helper, or a store pattern, look for it in the shared pieces table of docs/architecture.md. Then look in `frontend/src/app/shared`, `frontend/src/app/data-access`, and `frontend/src/app/domain`. In the backend, look in `backend/scheduler/domain` and `backend/scheduler/api`.
2. If a piece exists, use it. Do not copy it into a feature.
3. If a second feature needs a piece of one feature, move the piece to the right layer in the same change. Pure TypeScript goes to domain. A presentational component or a format helper goes to shared. State that two features use goes to `frontend/src/app/data-access/stores`.
4. A shared component takes inputs and emits outputs. It knows no feature, no store, and no gateway. Name its inputs by what they show, not by the page that uses them.
5. Do not copy a constant that the backend owns. Read it from the track map file or the generated client.
6. If you move a piece, move its tests with it. Add the piece to the shared pieces table of docs/architecture.md.
7. The duplication check `make dup` fails when copied code goes above the threshold. Remove the copy. Raise the threshold only with a decision in docs/decisions.md.
