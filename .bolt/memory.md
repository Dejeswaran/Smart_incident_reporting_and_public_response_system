# Project memory

## Product intent & audience

- Web application converted from a provided local URL (localhost dev server) and uploaded PDF instructions; goal is full functional parity with the PDF-described operations, error checking, and hosting readiness.
- Audience: end users in the browser; developer expects production-quality output.

## Brand personality & voice

- Polished, production-grade product feel rather than a prototype/demo.

## Visual design & UX direction

- Vite + React + Tailwind CSS + lucide-react icons (per `.bolt/prompt` constraints).
- Fully featured, responsive, visually distinctive (not template-like); dashboard-style interface with demo fallback data.

## Decisions, constraints & rationale

- Stack: Vite + React, JSX, Tailwind, lucide-react; `@/` path alias (see `.bolt/prompt`).
- Backend: Supabase, provisioned via environment variables only; no secrets in memory or code.
- Env resolution accepts both `VITE_`-prefixed and standard Supabase variable names (build config exposes standard names), since the hosted preview may use either.
- Added a contained offline fallback adapter: if no Supabase credentials exist at startup, the client no longer throws — the app loads the dashboard with demo records instead of a blank-page crash. Real Supabase persistence remains the first choice whenever credentials are present.
- Quality gates: type check, lint, production build, and browser diagnostics must pass; unused placeholder args in the fallback adapter were cleaned to satisfy lint.

## Open questions & assumptions

- Assumption: all PDF-specified operations are implemented; feature-completeness verification against the PDF is pending user confirmation.
- Unresolved: formal hosting readiness assessment beyond successful build checks; user should refresh the preview to clear the stale cached snapshot before final review.