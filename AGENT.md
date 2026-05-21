# AGENT.md

## Startup Requirement

- At the start of every new task in this branch, read `AGENT.md`, `CLAUDE.md`, and `AGENTS.md` before making changes.
- Treat this file as the branch-specific UI-change brief. Treat `AGENTS.md` as the repository-wide engineering policy.

## Branch Goal

- This branch is dedicated to simple UI changes requested in natural language.
- Keep work focused on the React/Vite web interface in `apps/web`.
- Do not change backend behavior, provider orchestration, WebSocket protocols, persistence, contracts, or shared runtime logic unless the user explicitly changes the scope.

## Allowed UI Work

- Update layout, spacing, typography, colors, borders, shadows, icons, copy, empty states, and component composition in `apps/web`.
- Prefer editing feature UI components under `apps/web/src/components` and reusable primitives under `apps/web/src/components/ui`.
- Use `apps/web/src/index.css` only for global tokens, theme variables, app-wide utilities, markdown styling, scrollbar styling, and truly global surface behavior.
- Preserve existing responsive behavior, dark mode, Electron window-control behavior, safe-area handling, and accessibility semantics.

## Boundaries

- Do not modify `apps/server`, provider runtime code, orchestration code, persistence code, `packages/contracts`, or `packages/shared` for UI-only requests.
- Do not alter RPC method names, schemas, event shapes, state-machine behavior, data fetching, session lifecycle, or provider dispatch.
- Do not change tests that validate logic unless the UI change requires a selector or copy update and the reason is obvious.
- Do not introduce new dependencies for simple visual changes.

## Styling Rules

- Use existing semantic Tailwind tokens: `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`, and related variables.
- Prefer existing UI primitives such as `Button`, `Card`, `Dialog`, `Menu`, `Select`, `Tooltip`, and `Sidebar` before adding custom controls.
- Use the existing `cn()` utility for conditional class names.
- Keep visual changes consistent with the app's current restrained, desktop-app style unless the user asks for a stronger redesign.
- Avoid hardcoded light-only colors. If a hardcoded color is necessary, verify it works in both light and dark themes.

## Layout Safety

- Preserve `min-h-0`, `min-w-0`, `h-dvh`, `h-svh`, `overflow-hidden`, and safe-area classes unless there is a clear layout reason to change them.
- Preserve Electron-specific classes and behavior such as `drag-region`, `wco:*`, and titlebar inset handling.
- Preserve `data-*` attributes used by layout, resizing, testing, or interaction code, especially composer and sidebar attributes.
- Be careful with virtualized lists, sticky composer layout, side panels, terminal drawer, and resizable sidebars; small class changes can affect scrolling and sizing.

## Natural Language UI Workflow

- Translate the user's natural language request into the smallest UI-only change that satisfies it.
- Inspect the relevant component before editing; do not guess file locations.
- Prefer targeted edits over broad rewrites.
- If the request is ambiguous but low risk, make a reasonable UI assumption and state it in the final response.
- If the request could imply backend or logic changes, stop and clarify before editing.

## Verification

- For completed code changes, run `bun fmt`, `bun lint`, and `bun typecheck`.
- Never run `bun test`; use `bun run test` only if tests are specifically needed.
- If verification cannot be run, state exactly why in the final response.
