---
description: Frontend layers and dependency direction
paths:
  - "frontend/**"
---

1. Import direction is features, then shared, then data-access, then core, then domain. A layer must not import from a layer above it.
2. A feature must not import another feature. State that two features use moves to `data-access/stores`.
3. Only the data-access layer can import `data-access/generated`. Other code calls a gateway.
4. The domain layer is pure TypeScript. It must not import Angular, RxJS, or d3. The `make arch` check rejects these imports.
5. Use standalone components, signals, and the `inject` function.
6. Name an injectable class with the suffix Gateway or Store. Never use the suffix Service.
7. Keep presentational components in the shared layer. They take inputs and emit outputs. They do not call a gateway.
8. Do not edit files under `data-access/generated`. Run `make client` instead.
9. Do not use `effect` or `afterRenderEffect`. Use `computed` for a derived value and `linkedSignal` for a derived value that a user can also set.
10. Do not call `subscribe` in a component. Turn an observable into a signal with `toSignal` (Q-9). In a component, use `firstValueFrom` only on the result of a dialog, such as `afterClosed()`. ESLint rejects each other use, and it rejects a class name that ends in Service.
11. Keep feature state in a Store class built on signals. Do not add a state library.
12. Do not check a schedule rule in the frontend. Path checks, conflicts, and battery levels come from the backend.
13. Keep TypeScript strict: `strict`, `strictTemplates`, and no `any`.
14. Run `make arch` before you finish. Fix each import error at the cause.
15. Use Angular Material for tables, form fields, selects, buttons, and dialogs (Q-24, D-23). The hygiene check rejects a native control. A mock decides the look, and Q-24 decides the component. If the two disagree, stop and ask. Do not choose a native element on your own.
