# E-Library AI — Phase 3 showcase handoff

Updated December 5, 2026 (Asia/Manila). The backend and current web bundle are live on
Wasmer. This separates source/test evidence from manual device and classroom checks.

## Demo sequence

1. Sign in with a test account. Search Rust books, filter by category/access, and open
   a book detail page.
2. Open the assistant and ask “Compare beginner Rust books.” Show the assistant's
   `search_books` and `get_book_details` steps, then ask a contextual follow-up.
3. Choose **Save to My Library**, inspect the confirmation, and confirm. Open My Library
   and show the saved title. Canceling confirmation must leave the library unchanged.
4. Open a free online title in the app reader. If its publisher blocks embedding, use
   **Open full online edition**. Read the bundled Eloquent JavaScript PDF in the reader,
   save it through the Android document picker, and retry it without using another slot.
5. Show guest/account limits, synchronized records on Android, administrator reporting,
   and author-submission review using prepared test accounts.

The Gemini response/tool loop has automated mocked-provider coverage and was verified
live on Wasmer. A temporary guest asked for a beginner Rust book; Gemini returned
`mode: llm`, used `search_books`, and matched *The Rust Programming Language*. The guest
session was revoked afterward. Never expose the provider key in frontend assets or
screenshots.

## Implemented behavior

- Shared React/Capacitor UI and FastAPI/PostgreSQL API.
- 200 programming catalog records, free/paid filters and peso-price metadata.
- Account-backed favorites and private My Library history.
- Five distinct-title guest slots and ten account slots, enforced by the server.
- One packaged, licensed PDF (`backend/app/data/downloads/eloquent-javascript-4e.pdf`)
  with authenticated delivery, web/native reading, and Android save support.
- Free online books open in an in-app reader when their source permits embedding, with
  a direct authorized-source fallback. Reading-only online editions do not consume a
  download slot.
- Assistant comparisons use real catalog data, allowlisted read-only tools, and
  confirmation before the existing favorites service saves to My Library.
- Gemini is the preferred configured backend provider; OpenAI remains supported.
  Keys stay in backend environment variables.

## Latest local evidence

- 38 frontend unit tests passed.
- 101 backend tests passed against an isolated PostgreSQL test database.
- 23 desktop/mobile browser tests passed; one duplicate mobile viewport matrix was
  skipped by design.
- All 3 cross-site cookie tests passed with third-party cookies blocked. They reproduce
  the old unpartitioned-cookie failure and confirm the partitioned cookie works locally.
- TypeScript/Vite build, Android Gradle APK build, Ruff, and `pip check` passed.
- Wasmer backend preflight passed; live health, Gemini status, one generated catalog
  answer, and temporary guest logout passed.
- `docs/showcase/` contains Phase 1, 2, and 3 PowerPoints with five slides each, plus
  a valid three-page final technical documentation PDF. Files were structurally checked;
  presentation/submission and visual review are not confirmed here.

## Deployment and handoff limits

The backend is deployed at `https://backend-shiodr.wasmer.app`; secure partitioned
cookies and the corrected Gemini endpoint are live. The current frontend is deployed
at `https://elibrary-ai.wasmer.app`; its page and current JavaScript bundle returned
HTTP 200. Full production login, My Library, Favorites, Assistant, admin, and session
persistence flows still need a manual smoke test.

The current debug APK was built but not reinstalled on the Samsung A55 in this audit.
Docker could not be exercised because Docker is not installed in the environment.
The complete phase-by-phase status and remaining evidence are in
[the current audit](phase1-phase2-audit.md).
