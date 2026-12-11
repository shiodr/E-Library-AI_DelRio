# Phase 1–3 implementation and evidence audit

Updated: December 5, 2026 (Asia/Manila).

This audit checks the official IPT102 rubric previously supplied by the owner,
the current source tree, local automated checks, and available presentation files.
It distinguishes implemented source from live deployment and human demonstration.

## Assessment

- **Phase 1 functional foundation: implemented and verified locally.** Web and
  Android share the FastAPI/PostgreSQL service; guest access, accounts, navigation,
  catalog, and planned assistant architecture are present. Current automated checks
  pass. Presentation and submission attendance cannot be inferred from source files.
- **Phase 2 functional requirements: implemented and verified locally.** The tested
  paths include catalog/search/details, account and guest behavior, admin management,
  shared REST API, tracking, and catalog-grounded assistant retrieval. A live Wasmer
  Gemini request now returned a generated answer with a real catalog match.
- **Phase 3 implementation: the core requested slices are present.** The app delivers
  one packaged, licensed PDF, opens free online editions in its reader, applies server
  download limits, and implements assistant comparisons, two catalog tools, and a
  confirmation step before saving to My Library. Browser/backend tests verify these
  behaviors; live Gemini execution is verified, while current-phone testing remains open.
- **Presentation artifacts exist:** Phase 1, Phase 2, and Phase 3 PowerPoints each
  contain exactly five slides, and the final technical documentation PDF is present.
  File structure is checked; instructor submission, attendance, and presentation
  delivery are not established by this audit.

## Feature status

| Requirement | Current status and evidence |
| --- | --- |
| Shared web and Android apps | React/Vite/TypeScript plus Capacitor; production web build and Android debug APK build pass. Same FastAPI API serves both. |
| Guest and registered access | Auth, persistence, logout, guest limits, ownership, and feature-denial recovery pass backend and browser tests. |
| Catalog, search, filters, details | 200-book shared database; search/filter/detail flows pass browser tests. Catalog metadata includes free online editions and paid publisher listings. |
| My Library and favorites | Shared account-backed records; ownership, navigation, persistence, and removal pass browser/API tests. |
| Admin and book management | Role checks and create/edit/archive/restore and author-submission review flows pass browser tests. |
| Download tracking and delivery | Server quotas remain 5 distinct titles for guests and 10 for accounts. One packaged licensed PDF is delivered; Android save and reader code builds. |
| Free book reading | Reader embeds authorized online sources when allowed and provides an external-source fallback; the packaged PDF also has web/native reader paths. |
| Assistant | Gemini is preferred when `GEMINI_API_KEY` is set; OpenAI remains a fallback. Two allowlisted, read-only catalog tools and confirmation-based saving are implemented. Live `gemini-3.8-flash` chat returned `mode: llm` and `search_books`. |
| Database and deployment | PostgreSQL migrations and isolated test database pass. Backend and current web frontend are deployed. Backend health, assistant status, Gemini chat, temporary guest logout, public page, and current JS bundle all returned HTTP 200. |
| Security and configuration | Provider and database credentials remain server-side. Cookie, session, CORS, role, and quota checks are covered by tests. |

## Checks run for this audit

| Check | Result |
| --- | --- |
| Frontend unit tests | 38 passed |
| Backend tests | 101 passed against isolated `elibrary_test` PostgreSQL database |
| Desktop/mobile browser suite | 23 passed; one duplicate mobile viewport matrix skipped by design |
| Cross-site cookie suite | 3 passed, including blocked third-party-cookie cases and the legacy failure reproduction |
| Web production build | Passed |
| Android Gradle debug APK build | Passed earlier in this work; fresh physical-device installation not repeated |
| Ruff and Python dependency check | Ruff passed; `pip check` found no broken requirements |
| Wasmer backend preflight | Passed: PostgreSQL, migration `0004`, 13 routes, verified TLS CA bundle |
| Live backend | Health and Gemini status passed; one guest chat returned `mode: llm` with a catalog book; guest session was revoked |
| Live frontend | Deployment completed; page and current JS asset returned HTTP 200 |
| Presentation files | Three `.pptx` files pass archive integrity checks and contain five slides each; technical PDF identified as a valid three-page PDF |

Browser suites used only the isolated loopback `_test` database. The cross-site suite
emulates the Wasmer origins and blocks third-party cookies; it does not mutate the
production database or contact the live AI provider.

## Live and manual work still required

1. **Verify current web session flows live.** Check
   login/guest access, My Library, Favorites, Assistant, admin, and persistence after
   refresh. Cross-site browser tests pass locally, but these production UI flows remain
   unverified; the deployment smoke test checked page and asset availability only.
2. **Install the current APK on the Samsung A55.** The owner tested an earlier build;
   this Android reader build has not been reinstalled on the phone during this audit.
3. **Run Docker acceptance.** Docker is not installed in this environment, so the
   backend Docker image/runtime and Compose setup were not executed.
4. **Confirm classroom evidence.** Review presentation content visually, submit the
   decks/PDF/APK/source as required, and retain live demonstration evidence. File
   existence alone does not prove submission or presentation.
5. **Review catalog sources.** The full set of external publisher and license links was
   not rechecked during this audit.

No additional files were deleted: beyond the previously removed confirmed placeholder
components, this review found no other safe, confirmed dead code. Migrations, native
resources, compatibility paths, and platform-specific files remain intact. The Gemini
endpoint path was corrected and deployed. No schema, production data, secrets, or API
contracts were changed in this audit.
