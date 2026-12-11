# Phase 1–3 completion roadmap

Updated December 5, 2026 (Asia/Manila). The official rubric comparison is in the
[phase audit](phase1-phase2-audit.md); this file tracks what remains after the latest
local verification.

## Implemented and locally verified

- Shared React/Capacitor clients, FastAPI API, PostgreSQL schema and migrations.
- Guest and registered authentication, private favorites/library, and five/ten-book
  server quotas.
- 200-title programming catalog, search, filters, book details, price metadata, admin
  management, and author-submission review.
- Assistant retrieval from live database records, Gemini/OpenAI provider code,
  `search_books` and `get_book_details`, and confirmation-based My Library saving.
- Delivery and reader support for one packaged licensed PDF, plus in-app access to
  free online editions when source framing is allowed.
- Frontend/backend unit tests, desktop/mobile browser tests, cross-site cookie tests,
  web build, Android Gradle build, Ruff, and dependency consistency checks.
- Five-slide Phase 1, Phase 2, and Phase 3 decks and the final technical PDF exist in
  `docs/showcase/`.

## Remaining before calling the whole system complete

1. **Publish the current backend and frontend.** The last production inspection found that the
   backend response did not include `Secure` and `Partitioned`. Local Wasmer config now
   sets HTTPS secure `SameSite=None`, and the public frontend still serves older assets.
   Local cross-site browser tests pass. Redeploy both apps, then repeat web login/guest
   navigation through My Library, Favorites, and the assistant, including refresh.
2. **Verify Gemini on the deployed backend.** Check configured provider status, make a
   single deliberate request, and confirm an `llm` result with real catalog records and
   both tool steps. Automated provider tests are mocked and do not prove this live flow.
3. **Install the current APK on the Samsung A55** and recheck sign-in persistence, reader,
   PDF save, shared favorites/history, guest limits, and app navigation. The current APK
   has not been installed on the phone during this audit.
4. **Run Docker acceptance.** Docker is unavailable in the current environment.
5. **Review the slide/PDF contents and retain school evidence.** The files are present and
   have expected slide/page structure, but their submission and presentation are not proven.
6. **Recheck external catalog licenses and publisher prices** before the next public release.

## Deployment order

1. Deploy the backend package with its server-side environment variables; do not put
   credentials in frontend `VITE_*` values.
2. Verify `/health`, CORS, authentication cookies, and database connectivity.
3. If the frontend source changed, build and deploy the Wasmer static frontend.
4. Rebuild/sync the Capacitor APK after frontend changes and test it on the target phone.

Use [Wasmer deployment instructions](deployment.md), [AI architecture](ai-architecture.md),
and the [Phase 3 handoff](phase3-showcase.md). Never call a mocked provider test a live
AI demonstration, and never claim APK hardware acceptance from a Gradle build alone.
