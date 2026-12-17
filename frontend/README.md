# Frontend

This folder holds the Angular app of the vehicle scheduling system. The app shows the pages of the system, such as Block Configuration. It calls the backend through the API base URL `/api`.

## Folders

The code in `src/app` has five layers. A layer imports only from the layers below it. The rules are in `docs/architecture.md` and `.claude/rules/frontend.md`.

1. `features`: one folder for each user flow, with its pages, dialogs, and store.
2. `shared`: presentational components and helpers that know no feature.
3. `data-access`: the generated client, the gateways, and the shared stores.
4. `core`: application-wide configuration.
5. `domain`: pure TypeScript rules. It does not import Angular, RxJS, or d3.

## Generated client

The generated client in `src/app/data-access/generated` comes from the API contract `contracts/openapi.json`. Do not edit it. If the API contract changes, run `make client` from the repository root.

## Checks

Run these commands in this folder before you finish a change.

```bash
pnpm exec prettier --check src
pnpm exec ng lint
pnpm exec ng test --watch=false
```

Run `make arch` from the repository root to check the layer directions.
