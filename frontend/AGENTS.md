# Altitude frontend: coding standards for agents

## 1. Scope and authority

These instructions govern work under `frontend/`. They cover React UI, frontend configuration, assets, and frontend-facing integration with the Tauri shell. They do not establish backend coding standards or authorize backend changes.

- Follow higher-priority instructions and explicit user requests. Read applicable nested `AGENTS.md` files before editing.
- MUST and MUST NOT indicate requirements; SHOULD indicates a default that may be varied for a concrete technical reason explained at delivery.
- Do not weaken these standards, disable checks, or edit this file merely to make an implementation compliant. Changes to standards require a request to change standards.
- Existing code provides compatibility context, not permission to repeat defects. Improve touched code as needed without turning a focused task into a migration.
- If a frontend task requires a changed API or native contract, identify that dependency. Do not silently expand it into backend, database, or Rust implementation work.

This document reflects source and configuration inspected on 2026-11-18. Configuration defines exact compiler and tool behavior; the conventions below guide new work and do not claim every existing file complies.

## 2. Working process

Before editing:

1. Inspect version-control status when available and preserve existing user changes. If the workspace has no Git metadata, say so and inspect changes without claiming a Git diff was reviewed.
2. Read the implementation, callers, shared types, CSS selectors, and nearest comparable feature.
3. Search for an existing control, hook, icon, or helper before adding one.
4. Identify effects on demo/account mode, selected list/task, web/Tauri transport, keyboard interaction, and responsive layout.
5. Choose the smallest coherent change that completes the request.

Keep unrelated formatting, renames, dependency upgrades, generated files, and architecture changes out of the patch. Preserve public props, API field names, IDs, storage keys, and interaction contracts unless the task changes them. Fix causes rather than hiding failures with arbitrary timers, empty success responses, or suppressed diagnostics.

Before delivery, inspect the complete patch or changed files, perform relevant checks, and report changes, validation results, and limitations accurately.

## 3. Project identity and tooling

Altitude is a personal task manager with a compact, calm interface. It uses React, TypeScript, Vite, plain CSS, and the same React UI inside a Tauri 2 shell. Read current versions from `package.json` and `package-lock.json`; do not hardcode version assumptions from this document.

- Use npm and preserve `package-lock.json`. Do not introduce Bun, Yarn, or pnpm lockfiles.
- Respect the Node engine requirement in `package.json` (currently `>=22.12.0`).
- Reuse installed packages. Add dependencies only for a concrete need, updating the manifest and lockfile together without unrelated churn.
- Do not introduce another router, global store, query framework, styling system, icon library, date library, or translation framework for an ordinary feature change.
- Do not edit `node_modules/`, `dist/`, `src-tauri/target/`, `src-tauri/gen/`, or `*.tsbuildinfo` as source implementations.
- Internal package/native identifiers still include `height-personal` and `HEIGHT_API_URL`. Do not rename them incidentally as part of Altitude branding changes.

All frontend command examples below run from `frontend/`.

## 4. Source layout and naming

| Location | Responsibility |
| --- | --- |
| `src/main.tsx` | DOM entry, Strict Mode, global stylesheet import |
| `src/App.tsx` | Workspace orchestration, authentication UI, selection, filtering, mutations, overlays |
| `src/types.ts` | Shared task, list, workspace, status, and priority contracts |
| `src/api.ts` | Web/native transport, authenticated requests, refresh, sign-in/out, workspace loading |
| `src/demo.ts` | In-memory demo workspace |
| `src/components/atoms/` | Icons, logo, small visual primitives |
| `src/components/molecules/` | Rows, inline editing, pickers, shared popup menu |
| `src/components/organisms/` | Sidebar lists and task detail composition |
| `src/hooks/` | Reusable React behavior, including sidebar resizing |
| `src/constants/listAppearance.ts` | List icon/color options and legacy icon normalization |
| `src/style.css` | Shared styling, responsive rules, UI tokens, reduced-motion handling |
| `public/` | Static assets copied into the web build |
| `src-tauri/` | Native shell and build configuration; inspect when integration requires it |

- Use PascalCase component names and matching `.tsx` filenames; hooks use `use…`; functions and variables use descriptive camelCase.
- Keep feature-specific helpers near their owner. Extract a component or hook when it has a clear responsibility, rather than adding unrelated orchestration to a primitive.
- Extend the existing atoms/molecules/organisms structure. Do not introduce screens, providers, queries, or barrel-export layers solely to imitate another application.
- Use relative ES module imports. No application path alias is currently configured.

## 5. Formatting and TypeScript

- Match existing source formatting: two spaces, double-quoted strings, semicolons, and multiline trailing commas. Use installed Prettier for touched files when useful; do not reformat the whole application.
- There is no checked-in custom formatter configuration or ESLint setup. Do not claim an import-order or lint rule is enforced when it is not.
- Write `.ts` for logic and `.tsx` for JSX. Preserve strict TypeScript checking in `tsconfig.json`.
- Reuse `Task`, `TaskList`, `Workspace`, `Status`, `Priority`, and `statuses` from `src/types.ts` rather than duplicating domain contracts.
- Preserve numeric IDs, nullable `due_date`, boolean `is_favorite`, and the API's snake_case fields. Do not add a DTO mapping layer without a demonstrated need.
- Type props, callbacks, nullable state, and API boundaries meaningfully. Inline prop contracts and named types are both acceptable; follow the local style.
- Prefer concrete types and `unknown` with narrowing over `any`. A generic request type is not runtime validation of a response.
- Do not use assertions, non-null assertions, or suppression comments to conceal unchecked absence. Handle missing lists, deleted tasks, invalid persisted preferences, and failed requests explicitly.
- Use named exports for shared components/hooks, following neighboring files; `App` currently uses a default export.
- Comment non-obvious constraints and public helper behavior when useful. Do not require boilerplate JSDoc on every multiline function.

## 6. React and state ownership

- Keep workspace orchestration in `App` and transient control state in the owning component unless a focused extraction improves the task. Do not duplicate workspace state in a new store.
- Derive filtered/sorted tasks and selected records from canonical state. Avoid effects that merely copy derived values into state.
- Call hooks unconditionally at the top level. Model effect dependencies correctly and clean up listeners, observers, timers, and subscriptions.
- Account for React Strict Mode. Setup and cleanup must tolerate repeated execution; do not remove Strict Mode to hide lifecycle problems.
- Use functional updates when changes depend on previous state. Update arrays and nested records immutably; use stable domain IDs as keys.
- Prevent stale asynchronous results from overwriting a different account, selected record, or newer edit. Capture the intended record ID and check ownership of pending work where necessary.
- Tie busy state to actual operation completion, restore it on every completion path, and prevent duplicate writes. Optimistic changes require rollback and reconciliation.
- Keep rendering free of side effects. Memoize only for a concrete identity or performance need.

## 7. Domain behavior and demo isolation

- The workspace contains flat `lists` and `tasks`; tasks belong directly to a list through `list_id`. Do not reintroduce projects or nested lists.
- Preserve exact statuses `Backlog`, `In progress`, and `Done`, and priorities `None`, `Low`, `Medium`, and `High`. New and reopened tasks use Backlog unless the action explicitly selects another status.
- Preserve list-name normalization: trim, lowercase, replace whitespace with dashes, collapse repeated dashes, and remove leading/trailing dashes. Keep frontend validation consistent with the existing API contract.
- Favorites and list appearance are list properties. Preserve selected-list behavior, favorite grouping, collapse preferences, and task movement between lists.
- Preserve search, status filtering, sort tie-breakers, list/board switching, and draft-task behavior when changing workspace views.
- Demo edits are in-memory only and reset on reload. Clone the demo fixture before mutation. Never send demo writes to the API or import demo records into a newly authenticated account.
- Keep loading, demo, and authenticated states distinct. Clear account-specific selections, drafts, and data appropriately when changing sessions; never expose one account's stale data in another session.
- Board drag and drop, offline sync, teams, and account recovery are not established features. Do not imply unsupported behavior through inert controls or unrelated scope expansion.

## 8. API and authentication boundaries

- Use the shared exports from `src/api.ts` for application requests. Do not add direct `fetch`, Axios, a second native bridge, or component-specific token refresh.
- Preserve relative endpoint paths and existing HTTP methods, bodies, and response semantics. Workspace data comes from `/workspace`; list/task operations use `/lists` and `/tasks` with IDs where applicable.
- Web transport uses `VITE_API_URL` or `/api`, includes cookies, and attaches the in-memory bearer token. Vite's development proxy uses `API_PROXY_TARGET`. Do not hardcode deployment origins in components.
- Native transport uses the `api_request` command. Its fixed API destination and cookie handling belong to Rust; the frontend must not supply arbitrary destination URLs or extract refresh cookies.
- Preserve centralized refresh deduplication, the bounded retry after eligible 401 responses, authentication-endpoint exclusions, and 204 handling.
- Keep access tokens in memory. Do not persist tokens, passwords, or refresh credentials in localStorage, sessionStorage, fixtures, logs, or plaintext files.
- Authentication and request failures must remain failures. Present actionable errors at the owning UI boundary; do not turn a failed mutation into successful local state.
- Commit success-only UI changes after confirmed success, or implement explicit optimistic rollback. Keep selected task details, rows, board cards, and list metadata consistent after writes.
- Backend authorization remains authoritative. Frontend visibility and validation do not replace ownership checks.

## 9. UI, styling, and accessibility

- Reuse `PopupMenu`, `InlineText`, status/priority/due-date pickers, `TaskRow`, and `TaskDetail` where their contracts fit. Extend shared controls deliberately rather than duplicating slightly different versions.
- Use `AppIcons` for general UI icons and `ListIcon` plus `listAppearance.ts` for list symbols. Preserve legacy icon normalization and bundled third-party notices; do not add runtime icon CDNs or emoji substitutes.
- Use semantic HTML controls with accessible names. Decorative icons remain hidden from assistive technology; icon-only buttons need labels on the control.
- Preserve focus indicators, disabled/busy states, form labels, menu roles, checked/expanded state, and dialog semantics. Avoid clickable non-interactive elements and nested buttons.
- Preserve popup portal placement, viewport clamping, outside dismissal, arrow/Home/End navigation, Escape behavior, and focus restoration. A menu's Escape handler must not accidentally dismiss its parent overlay.
- Preserve inline-edit Enter, Escape, blur-save, duplicate-submit protection, and error feedback. Failed edits must allow recovery without silently losing unsaved input.
- Keep overlay focus containment and restoration usable with keyboard alone. Preserve Cmd/Ctrl+K search and existing navigation interactions.
- Extend `src/style.css` and existing class patterns. Reuse CSS variables such as `--radius`, `--popup-radius`, `--sidebar-width`, and priority colors where applicable. The app has no comprehensive spacing-token system or theme provider; do not invent requirements for nonexistent tokens or dark mode.
- Use CSS classes for shared presentation; inline styles are appropriate for dynamic geometry and list colors. Avoid accumulating conflicting overrides when an existing rule can be updated safely.
- Maintain the compact visual hierarchy while keeping controls usable. Essential state must not rely only on color or hover.
- Coordinate CSS breakpoints with JavaScript media queries; the mobile sidebar currently switches at 760px. Check narrow layouts, long labels, scrolling, touch, and open overlays.
- Preserve keyboard and pointer sidebar resizing, viewport constraints, remembered width/hidden state, and the separate mobile drawer. Preserve the 18px task completion checkbox unless the task changes it.
- Respect `prefers-reduced-motion` when adding animation. Do not assume desktop pointer behavior or browser-only APIs work identically in a native webview.

## 10. Preferences, dates, and user content

- Preserve existing preference keys: `altitude.sidebarWidth`, `altitude.sidebarHidden`, `altitude.showTaskIds`, `altitude.favoritesCollapsed`, and `altitude.listsCollapsed`.
- Handle unavailable storage and malformed/out-of-range values at the boundary. Preference persistence failure may fall back safely; server-write failure must not be swallowed by the same pattern.
- Do not persist account task data as an incidental preference or add offline synchronization without an explicit feature request.
- Due dates are date-only `YYYY-MM-DD` strings or `null`. Preserve the calendar day across timezones; avoid UTC conversions that shift it. Follow `DueDatePicker`'s local-date approach when extending display logic.
- Use browser locale formatting consistently. User-facing copy is currently English; there is no translation provider or remote translation provisioning workflow to invoke.
- Render user content as text, not unsanitized HTML. Preserve CSV quoting and spreadsheet-formula protection in exports, and release object URLs after use.
- Keep secrets, credentials, private task content, and sensitive API payloads out of source, logs, screenshots, and documentation. Do not inspect credential files merely to learn conventions.

## 11. Validation and release boundaries

For application or frontend configuration changes, run:

```sh
npm run build
```

This runs `tsc -b && vite build`. There are currently no `lint`, `test`, or `typecheck` package scripts and no configured frontend automated test runner. Do not claim those checks exist. Add meaningful regression tests for substantial logic when supported by the task; do not install a test framework for a documentation edit.

- For documentation-only changes, verify referenced paths, commands, examples, and patch cleanliness. Dependency installation, lockfile regeneration, and application builds are unnecessary.
- For interaction or styling changes, exercise affected behavior in the browser when available: success/failure, loading/empty state, repeated submissions, switching lists, demo/account isolation, and keyboard operation. Check desktop and mobile widths for layout changes.
- A web build does not establish native compatibility. Report browser, accessibility, and native checks separately, including anything not exercised.
- Use `npm run dev` for web development. `npm run tauri dev` launches native development; it requires the appropriate toolchain and is not a routine documentation check.
- Do not change native permissions, CSP, signing, app identifiers, API origins, release versions, or `public.htaccess` routing incidentally. Native builds, mobile initialization, deployment, signing, and publishing need task scope that includes them.
- Do not run backend migrations or backend test suites for a frontend-only documentation task. Read backend contracts only when needed to establish frontend compatibility.
- Never weaken compiler settings or conceal failures to make checks pass. Distinguish pre-existing failures from introduced failures with evidence.

## 12. Completion checklist

- [ ] The requested frontend behavior or documentation is complete within scope.
- [ ] Existing user work and API/native contracts are preserved.
- [ ] Shared components, types, styles, and transport are reused appropriately.
- [ ] Demo isolation, state consistency, and relevant failure paths are handled.
- [ ] Affected keyboard, responsive, date, storage, and accessibility behavior is preserved.
- [ ] No secrets, competing lockfiles, unrelated changes, or generated artifacts were added as source.
- [ ] Relevant validation actually ran, and results and limitations are reported accurately.
- [ ] The final patch or changed files were reviewed.

Use the source paths in section 4 as reference implementations. Consult `package.json`, `tsconfig.json`, `vite.config.ts`, and the repository README for exact tooling and integration details; examples are not blanket approval of every existing implementation choice.
