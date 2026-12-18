---
description: Never edit generated files by hand
paths:
  - "contracts/**"
  - "frontend/src/app/data-access/generated/**"
  - "frontend/src/app/domain/generated/**"
---

1. The file `contracts/openapi.json` comes from the backend. Do not edit it by hand.
2. The folder `frontend/src/app/data-access/generated` comes from `contracts/openapi.json`. Do not edit it by hand.
3. To change the HTTP interface, change a router or a schema in `backend/scheduler/api`. Then run `make codegen`.
4. Commit the changed contract, the changed generated client, and the changed track map file together with the backend change.
5. The file `frontend/src/app/domain/generated/track-map.ts` comes from `backend/scheduler/domain/track` and the battery constants of `backend/scheduler/domain/timeline`. Do not edit it by hand. Change the backend constants, then run `make codegen`.
