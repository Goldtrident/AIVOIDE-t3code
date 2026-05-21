# CLAUDE.md

## Required First Step

- Before making changes in this branch, read `CLAUDE.md`, `AGENT.md`, and `AGENTS.md`.
- Follow `AGENTS.md` for repository-wide rules and `AGENT.md` for this branch's UI-only workflow.

## Scope For This Branch

- The user wants simple natural-language UI changes.
- Work should stay in `apps/web` unless the user explicitly asks otherwise.
- Do not touch backend, provider runtime, orchestration, protocol, persistence, contracts, or shared runtime behavior for UI-only requests.

## UI Change Rules

- Make small, targeted visual changes.
- Preserve current behavior, state flow, WebSocket subscriptions, provider dispatch, and data models.
- Prefer existing components and style tokens instead of inventing new local patterns.
- Keep light mode, dark mode, responsive layout, and Electron shell behavior working.
- Do not remove or rename `data-*` attributes unless you have verified they are not used.

## Important UI Files

- App entry: `apps/web/src/main.tsx`
- Root shell: `apps/web/src/routes/__root.tsx`
- Chat shell: `apps/web/src/components/ChatView.tsx`
- Composer: `apps/web/src/components/chat/ChatComposer.tsx`
- Sidebar: `apps/web/src/components/Sidebar.tsx`
- UI primitives: `apps/web/src/components/ui`
- Global styles and tokens: `apps/web/src/index.css`

## Styling Expectations

- Use semantic Tailwind classes and CSS variables already defined in `index.css`.
- Use `cn()` for class merging.
- Prefer changing component class names over adding broad global CSS.
- Keep accessibility intact: labels, focus-visible states, disabled states, keyboard behavior, and sufficient contrast.

## Completion

- After code changes, run `bun fmt`, `bun lint`, and `bun typecheck`.
- Never run `bun test`; use `bun run test` only when tests are needed.
