# WasteLoop

A multi-stream food and organic waste exchange marketplace, built for CSE 412 against the WasteLoop SRS.

WasteLoop connects **providers** (households, restaurants, grocery stores, caterers, event organisers) who have surplus food or organic waste with **takers** (farmers, waste-to-energy plants, recyclers/buyers, charities) who can use it.

> WasteLoop is a **connection and coordination platform only**. It does not operate vehicles, hold funds, certify food safety, or process waste.

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Scaffold, Tailwind, shadcn/ui, next-intl (bn + en), Supabase clients, proxy, env template | ✅ Done |
| 2 | Migrations, enums, tables, PostGIS, indexes, `listings_public`, RLS, `is_admin()`, `get_listing_detail()`, seed | ✅ Done |
| 3 | Auth, roles, profiles, deactivation (FR-1.x) | ✅ Done |
| 3½ | UI redesign: black-and-white theme, logo, new login/register, app shell with bottom tabs, marketplace with categories, listing detail | ✅ Done |
| 4 | Listings wizard, photos, map picker, lifecycle, `ml/` seam (FR-3.x) | ✅ Done |
| 5 | Search: distance, filters, map view, your area, saved interests (FR-4.1–4.4) | ✅ Done |
| 6 | Requests, messaging, pickups, state machine (FR-5.x, FR-6.1–6.3) | ✅ Done |
| 7 | Payments (mock), receipts (FR-7.1–7.3) | ✅ Done |
| 8 | Ratings, reviews, reporting (FR-8.x) | ✅ Done |
| 9 | Notifications, preferences, realtime, cron (FR-9.x, FR-3.5, FR-6.2) | ✅ Done |
| 10 | Impact tracking (FR-10.x) | ✅ Done |
| 11 | Admin dashboard and audit log (FR-11.1–11.3) | ✅ Done |
| 12 | Organisation verification and badges (FR-2.x) | ✅ Done |
| 13 | Polish, accessibility, full traceability, deployment guide | ✅ Done |

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router), TypeScript strict |
| Styling | Tailwind CSS v4 + shadcn/ui (Radix) |
| Database | Supabase Postgres + PostGIS |
| Auth / Storage / Realtime | Supabase (`@supabase/ssr`, cookie sessions) |
| Hosting | Vercel |
| Maps | Leaflet + OpenStreetMap, Nominatim geocoding (server-side, rate-limited) |
| Forms | react-hook-form + zod |
| i18n | next-intl, Bangla (default) and English |
| Dates | date-fns |
| Tests | Node's built-in test runner (`node:test`) with native TypeScript |

## Getting started

Requirements: Node 20.9+ to build and run the app. Node 22.18+ to run the tests, which use Node's native TypeScript support.

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase keys
npm run dev                  # http://localhost:3000
```

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit and database tests in `tests/` |

### Supabase Auth settings

In the Supabase dashboard under **Authentication → URL Configuration**:

- **Site URL**: your deployment URL (for local work, `http://localhost:3000`).
- **Redirect URLs**: add `http://localhost:3000/**` and `https://<your-domain>/**`. For Vercel preview deployments, also add `https://*-<team>.vercel.app/**`.

Sign-up confirmation and password-reset e-mails land on [`/auth/confirm`](src/app/auth/confirm/route.ts). That route accepts both Supabase's default PKCE link (`?code=`) and the token-hash link that Supabase recommends for server-side rendering. To use the token-hash style, set the **Confirm signup** template link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/dashboard`, and the **Reset password** template link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`.
| `npm run demo:listings` | Add or refresh 13 demo listings from the demo providers (re-run before a demo; listings drop out when their pickup window ends) |
| `npm run db:types` | Regenerate `src/lib/supabase/database.types.ts` from the migrations |
| `npm run ml:labels` | Rebuild `public/ml/waste-labels.json` (photo classifier descriptions) after editing `src/lib/ml/clip/prompts.ts` |
| `npm run eval:vision -- <dataset-resized> [n\|all] [--split dev\|test]` | Measure the photo classifier on the TrashNet dataset |

### Database

The schema lives in hand-written SQL migrations in [`supabase/migrations/`](supabase/migrations/), applied in numeric order:

| File | Contents |
|---|---|
| `001_extensions.sql` | PostGIS and pgcrypto in the `extensions` schema |
| `002_enums.sql` | All enums (mirrored in [`src/lib/domain.ts`](src/lib/domain.ts), with a compile-time check that they match) |
| `003_profiles_roles.sql` | `profiles`, `user_roles`, `organisations`, `is_admin()` and role helpers, sign-up trigger |
| `004_listings.sql` | `listings`, `listing_photos`, `saved_interests`, GIST indexes |
| `005_exchange.sql` | `requests`, `messages`, `pickups`, `transactions`, `reviews` and their integrity triggers |
| `006_trust_notifications_impact.sql` | `reports`, `notifications`, `notification_preferences`, `impact_records`, `admin_audit_log` |
| `007_public_views.sql` | `listings_public`, `profiles_public`, `get_listing_detail()`, landing-page counters |
| `008_rls.sql` | Grants and RLS policies for every table |
| `009_storage.sql` | `listing-photos` (public) and `verification-docs` (private) buckets and policies |
| `010_account.sql` | E-mail sync, `data_removal_requests` |
| `011_listing_helpers.sql` | `price_reference()`: the FR-7.4 price-hint fallback |
| `012_search_and_interests.sql` | `search_listings()` (filters, distance, sort), `my_location()`, `my_interests()`, `interested_users_for_listing()` |
| `013_exchange.sql` | The exchange as atomic `SECURITY DEFINER` RPCs (request, accept, decline, withdraw, cancel, message, propose / confirm / cancel pickup, confirm handover), `create_notification()`, `quantity_to_kg()`, `my_requests()`, listing-match and review notifications, Realtime publication |
| `014_payments.sql` | `payment_start()`, `payment_record_result()` (service role only, idempotent), `receipt_for_request()` |
| `015_notifications_cron.sql` | `expire_listings()`, `send_pickup_reminders()` (24 h and 2 h), `pending_notification_dispatch()`, `mark_notifications_dispatched()`; all service role only |
| `016_more_streams.sql` | Two more waste streams, `paper_cardboard` and `glass_metal`, and their kg conversion |
| `017_wallet.sql` | Wallet: append-only `wallet_entries` ledger, ৳5,000 welcome credit (backfilled), payment/refund movements by trigger, balance check in `payment_start` |
| `018_admin_insights.sql` | `admin_dashboard()`: one admin-only call returning members, roles, exchanges, impact, money, moderation queues, 30-day sign-ups, 12-week exchanges, a live activity feed and leaderboards |
| `019_report_center.sql` | Permanent listing IDs (`WL-7K3P9X`, random, no look-alike characters), `lookup_listing_ref()`, report screenshots (`evidence_paths`, max 3) in the private `report-evidence` bucket, listing ID snapshot on each report, evidence is read-only once filed |

[`supabase/seed.sql`](supabase/seed.sql) creates eight demo accounts (password `WasteLoop#2026`) and 20 listings across Dhaka, in every stream, offer type and status. It also includes completed exchanges with reviews, a paid sale with a receipt, impact records, a verification queue and an open report.

The demo listings in the hosted project have real photos (CC0 / public domain, found through Openverse and chosen by hand). Sources are listed in [`docs/demo-photo-credits.md`](docs/demo-photo-credits.md).

| Account | Role |
|---|---|
| `admin@wasteloop.test` | Administrator |
| `shapla@wasteloop.test`, `nirob@wasteloop.test`, `utsob@wasteloop.test` | Providers |
| `sobuj@wasteloop.test` | Farmer |
| `biopower@wasteloop.test` | Waste-to-energy plant |
| `purnota@wasteloop.test` | Recycler |
| `annadan@wasteloop.test` | Charity (also a provider) |

**How address privacy works (SRS §4.4).** The exact pickup address and point are stored on `listings`, and RLS lets only the listing owner, a taker whose request was accepted, and admins read those rows. Everyone else reads `listings_public`, which omits the address and snaps the pickup point to a ~500 m grid, or calls `get_listing_detail()`, which returns the exact address only to those three viewers. [`tests/db/privacy.test.ts`](tests/db/privacy.test.ts) proves this for anonymous, wrong-user and authorised callers.

**How the database is tested.** `npm test` applies the real migrations and seed to PGlite, Postgres 18 compiled to WebAssembly, on top of a small shim of the schemas Supabase provides ([`tests/db/supabase-shim.sql`](tests/db/supabase-shim.sql)). Each query runs as an anonymous visitor, as a specific signed-in user, or as the table owner, the same way PostgREST runs it, with RLS in force. No Docker or Supabase project is needed.

### Environment variables

All variables are listed and explained in [`.env.example`](.env.example). Only `NEXT_PUBLIC_*` values reach the browser. `SUPABASE_SERVICE_ROLE_KEY` is read only by [`src/lib/supabase/admin.ts`](src/lib/supabase/admin.ts), which imports `server-only`, so importing it from client code fails the build.

## Project structure

```
src/
  app/            (auth)/ (app)/ (admin)/ auth/   route groups (login-first)
  components/     ui/ (shadcn)  layout/  listings/  map/  exchange/  admin/
  i18n/           locale config and next-intl request config
  lib/
    supabase/     client.ts  server.ts  middleware.ts  admin.ts  database.types.ts
    design/       streams.ts (WASTE_STREAM_STYLES)  status.ts
    domain.ts     enums mirrored from Postgres
    routes.ts     route guard rules shared by the proxy and layouts
  messages/       en.json  bn.json
  proxy.ts        session refresh and route guard (Next 16's renamed middleware)
supabase/
  migrations/     NNN_*.sql
  seed.sql
scripts/          gen-db-types.ts (types from migrations)
tests/            unit tests; db/ runs migrations + RLS tests in PGlite
```

## Visual design

The palette lives in [`src/app/globals.css`](src/app/globals.css) and is the only set of colours the app uses. The default Tailwind palette is removed (`--color-*: initial`), so classes like `bg-green-500` or `text-white` produce no CSS: always use `wl-*` tokens.

**Theme: premium lime and charcoal** (the product owner's reference screens; see decisions 32 and 69):

| Colour | Job |
|---|---|
| Soft green-tinted white / white | Page background (`wl-paper`), cards and header (`wl-surface`, `wl-chrome`) in light mode |
| Charcoal `#1C1C1C`–`#343434` | Dark mode surfaces, page banners and the wallet card in both modes |
| Lime `#B4E33F` | Accent: active navigation pill, key buttons, highlights, charts, your chat bubbles |
| Black | Text and primary buttons (white in dark mode) |
| Logo green / burgundy | The logo; green for success, burgundy for money |
| Amber | Reserved and pending states only |
| Six stream colours | Category chips, icons and map pins only, via [`WASTE_STREAM_STYLES`](src/lib/design/streams.ts) |

All text colours meet WCAG AA contrast (4.5:1) in both modes; they were checked with axe-core on every page (decision 71).

**Type:** Plus Jakarta Sans (600–800) for headlines and key numbers, Inter (400–600) for text, Hind Siliguri for Bangla.

**Motion:** page transitions, staggered entrances, count-up numbers, charts that draw in, cards that lift on hover. Everything is switched off when the device asks for reduced motion.

**Logo:** [`src/components/layout/logo.tsx`](src/components/layout/logo.tsx) redraws the supplied mark as SVG; [`src/app/icon.svg`](src/app/icon.svg) is the browser-tab icon.

**Layouts:**

- **Login first:** there is no public page. The auth pages show a three-line hero with live public counters and an animated globe of the six streams, next to a glass form card.
- **Signed in:** a glass top bar (logo, live notifications bell, settings), a left sidebar on desktop and a bottom tab bar on phones, with a lime pill that glides to the active item; charcoal banners at the top of each page.
- **Theme default:** light. Dark mode and "same as device" are in Settings → Theme.

## Requirement traceability

Every FR ID from the SRS maps to the file(s) that implement it, together with the features the product owner added during the build (rows marked —).

| FR | Requirement | Implemented in |
|---|---|---|
| §4.2 | Usability: mobile-first, large touch targets, plain language | [`src/components/ui/button.tsx`](src/components/ui/button.tsx) (44px default), [`src/components/layout/`](src/components/layout/) |
| §4.3 | Reliability: failures degrade, not crash | `error.tsx` + `loading.tsx` in each route group, [`src/app/global-error.tsx`](src/app/global-error.tsx) |
| §4.7 | Bangla and English, Bangla default | [`src/i18n/`](src/i18n/), [`src/messages/`](src/messages/), [`src/components/layout/language-switcher.tsx`](src/components/layout/language-switcher.tsx), [`tests/i18n.test.ts`](tests/i18n.test.ts) |
| §4.4 | Exact address revealed only after acceptance; coarse public location | [`004_listings.sql`](supabase/migrations/004_listings.sql), [`007_public_views.sql`](supabase/migrations/007_public_views.sql) (`listings_public`, `get_listing_detail`), [`008_rls.sql`](supabase/migrations/008_rls.sql), [`tests/db/privacy.test.ts`](tests/db/privacy.test.ts) |
| FR-1.1 | Registration, login, logout, password reset | [`src/lib/actions/auth.ts`](src/lib/actions/auth.ts), [`src/app/(auth)/`](src/app/(auth)/), [`src/components/auth/`](src/components/auth/), [`src/app/auth/confirm/route.ts`](src/app/auth/confirm/route.ts), [`src/lib/validation/auth.ts`](src/lib/validation/auth.ts), [`tests/validation.test.ts`](tests/validation.test.ts), [`tests/db/account.test.ts`](tests/db/account.test.ts) |
| FR-1.2 | Multiple roles per user, chosen at sign-up and editable; admin never self-granted | [`003_profiles_roles.sql`](supabase/migrations/003_profiles_roles.sql) (`user_roles`, `handle_new_user`), [`src/components/account/role-picker.tsx`](src/components/account/role-picker.tsx), [`src/lib/actions/account.ts`](src/lib/actions/account.ts) (`updateRolesAction`), [`tests/db/integrity.test.ts`](tests/db/integrity.test.ts) |
| FR-1.x | Profile editing; language saved to the profile and restored at login | [`src/app/(app)/settings/page.tsx`](src/app/(app)/settings/page.tsx), [`src/components/settings/`](src/components/settings/), [`src/app/actions/locale.ts`](src/app/actions/locale.ts), [`src/lib/validation/profile.ts`](src/lib/validation/profile.ts) |
| FR-1.x | Deactivation and data-removal request | [`010_account.sql`](supabase/migrations/010_account.sql), [`src/lib/actions/account.ts`](src/lib/actions/account.ts) (`deactivateAccountAction`), [`src/components/settings/deactivate-account.tsx`](src/components/settings/deactivate-account.tsx), [`tests/db/account.test.ts`](tests/db/account.test.ts) |
| FR-3.1 | Post a listing: three-step wizard (what / where and when / how), photos, map pin | [`src/app/(app)/listings/new/page.tsx`](src/app/(app)/listings/new/page.tsx), [`src/components/listings/listing-wizard.tsx`](src/components/listings/listing-wizard.tsx), [`src/components/listings/photo-uploader.tsx`](src/components/listings/photo-uploader.tsx), [`src/components/map/location-picker.tsx`](src/components/map/location-picker.tsx), [`src/lib/actions/listings.ts`](src/lib/actions/listings.ts) (`createListingAction`), [`src/lib/validation/listing.ts`](src/lib/validation/listing.ts), [`tests/db/listings.test.ts`](tests/db/listings.test.ts) |
| FR-3.6 | Photo → waste category suggestion, free and on the user's device (MobileCLIP in the browser), offered with "Use this", never applied automatically; 81% on held-out TrashNet photos | [`src/lib/ml/clip/`](src/lib/ml/clip/), [`src/components/listings/photo-suggestion.tsx`](src/components/listings/photo-suggestion.tsx), [`scripts/build-waste-labels.ts`](scripts/build-waste-labels.ts), [`scripts/eval-vision.ts`](scripts/eval-vision.ts), [`public/ml/waste-labels.json`](public/ml/waste-labels.json) |
| FR-3.2 | Edit a listing (locked once reserved, collected or removed) | [`src/app/(app)/listings/[id]/edit/page.tsx`](src/app/(app)/listings/[id]/edit/page.tsx), `updateListingAction` |
| FR-3.3 | Lifecycle: publish, pause, resume, delete; guarded transitions that throw | [`src/lib/exchange/transitions.ts`](src/lib/exchange/transitions.ts), [`src/app/(app)/my-listings/page.tsx`](src/app/(app)/my-listings/page.tsx), [`src/components/listings/my-listing-actions.tsx`](src/components/listings/my-listing-actions.tsx), [`tests/transitions.test.ts`](tests/transitions.test.ts) |
| FR-3.4 | Availability window, entered as Dhaka time, with quick presets | [`src/lib/datetime.ts`](src/lib/datetime.ts), [`tests/datetime.test.ts`](tests/datetime.test.ts) |
| — | Geocoding: server-side, rate-limited Nominatim wrapper | [`src/lib/geo/geocode.ts`](src/lib/geo/geocode.ts), [`src/lib/geo/bounds.ts`](src/lib/geo/bounds.ts) |
| FR-4.1 | Marketplace: browse public listings by waste category and offer type, 20 per page, filtered in SQL | [`src/app/(app)/marketplace/page.tsx`](src/app/(app)/marketplace/page.tsx), [`src/lib/listings/queries.ts`](src/lib/listings/queries.ts), [`src/components/listings/`](src/components/listings/) |
| FR-4.2 | Search filters: distance from your location, can-collect-by, verified only, sort (nearest / newest / ending); all in SQL, all in the URL | [`012_search_and_interests.sql`](supabase/migrations/012_search_and_interests.sql) (`search_listings`), [`src/lib/listings/filters.ts`](src/lib/listings/filters.ts), [`src/lib/listings/queries.ts`](src/lib/listings/queries.ts), [`src/components/listings/category-tabs.tsx`](src/components/listings/category-tabs.tsx), [`src/components/listings/location-bar.tsx`](src/components/listings/location-bar.tsx), [`tests/filters.test.ts`](tests/filters.test.ts), [`tests/db/search.test.ts`](tests/db/search.test.ts) |
| FR-4.3 | Saved interests: create, pause, delete, live match counts, "save this search"; matching function ready for alerts | [`src/app/(app)/interests/`](src/app/(app)/interests/), [`src/components/interests/`](src/components/interests/), [`src/components/listings/save-search.tsx`](src/components/listings/save-search.tsx), [`src/lib/actions/interests.ts`](src/lib/actions/interests.ts), `interested_users_for_listing()` |
| FR-4.4 | Map view of listings with stream pins (colour + letter) on the coarse point | [`src/components/map/market-map.tsx`](src/components/map/market-map.tsx) |
| — | Your area on the map (default search centre, stored coarse) | [`src/components/settings/my-area-form.tsx`](src/components/settings/my-area-form.tsx), `updateMyLocationAction` |
| §4.4 (UI) | Listing detail: approximate area for everyone, exact address only for owner / accepted taker / admin; food-safety notice on edible food | [`src/app/(app)/listings/[id]/page.tsx`](src/app/(app)/listings/[id]/page.tsx) |
| — | Community counters (kg diverted, active listings, completed handovers) | [`src/app/(app)/dashboard/page.tsx`](src/app/(app)/dashboard/page.tsx) (`public_impact_stats()`) |
| — | Login-first access (deny by default) | [`src/lib/routes.ts`](src/lib/routes.ts), [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), [`src/app/page.tsx`](src/app/page.tsx), [`tests/routes.test.ts`](tests/routes.test.ts) |
| — | Role-aware dashboard | [`src/app/(app)/dashboard/page.tsx`](src/app/(app)/dashboard/page.tsx) |
| FR-2.1 | Organisation verification: legal name, registration number, private document upload, resubmission | [`src/components/settings/verification-form.tsx`](src/components/settings/verification-form.tsx), [`src/lib/actions/verification.ts`](src/lib/actions/verification.ts), [`009_storage.sql`](supabase/migrations/009_storage.sql) (`verification-docs`) |
| FR-2.2 | Admin approves / rejects / asks for more info; verified badge on listings and profiles | [`src/app/(admin)/admin/verifications/page.tsx`](src/app/(admin)/admin/verifications/page.tsx), `reviewVerificationAction` in [`src/lib/actions/admin.ts`](src/lib/actions/admin.ts), [`src/app/(app)/users/[id]/page.tsx`](src/app/(app)/users/[id]/page.tsx) |
| FR-5.1 | Request a listing with a message (takers only, one open request each, not your own) | [`013_exchange.sql`](supabase/migrations/013_exchange.sql) (`exchange_create_request`), [`src/components/exchange/request-button.tsx`](src/components/exchange/request-button.tsx), [`src/lib/actions/exchange.ts`](src/lib/actions/exchange.ts), [`tests/db/exchange.test.ts`](tests/db/exchange.test.ts) |
| FR-5.2 | Accept (reserves the listing, tells other requesters), decline, withdraw, cancel | `exchange_accept_request`, `exchange_decline_request`, `exchange_withdraw_request`, `exchange_cancel`; [`src/lib/exchange/transitions.ts`](src/lib/exchange/transitions.ts), [`src/components/exchange/exchange-actions.tsx`](src/components/exchange/exchange-actions.tsx), [`src/app/(app)/requests/`](src/app/(app)/requests/), [`tests/transitions.test.ts`](tests/transitions.test.ts) |
| FR-5.3 | Messaging opens only after acceptance; live chat | `exchange_send_message` (direct inserts revoked), [`src/components/exchange/chat.tsx`](src/components/exchange/chat.tsx) (Realtime), [`tests/db/privacy.test.ts`](tests/db/privacy.test.ts) |
| FR-5.4 | Both sides confirm the handover; completion marks the listing collected | `exchange_confirm_handover`, [`src/components/exchange/pickup-panel.tsx`](src/components/exchange/pickup-panel.tsx), [`tests/db/exchange.test.ts`](tests/db/exchange.test.ts) |
| FR-6.1 | Propose, confirm, reschedule and cancel a pickup inside the availability window | `exchange_propose_pickup`, `exchange_confirm_pickup`, `exchange_cancel_pickup`, [`005_exchange.sql`](supabase/migrations/005_exchange.sql) (`pickups_validate_window`), [`src/components/exchange/pickup-panel.tsx`](src/components/exchange/pickup-panel.tsx) |
| FR-6.2 | Pickup reminders 24 h and 2 h before | [`015_notifications_cron.sql`](supabase/migrations/015_notifications_cron.sql) (`send_pickup_reminders`), [`src/app/api/cron/pickup-reminders/route.ts`](src/app/api/cron/pickup-reminders/route.ts), [`tests/db/cron.test.ts`](tests/db/cron.test.ts) |
| FR-6.3 | Exchange status at a glance | [`src/components/exchange/status-steps.tsx`](src/components/exchange/status-steps.tsx), [`src/app/(app)/requests/[id]/page.tsx`](src/app/(app)/requests/[id]/page.tsx) |
| FR-3.5 | Listings expire when their window ends | `expire_listings()`, [`src/app/api/cron/expire-listings/route.ts`](src/app/api/cron/expire-listings/route.ts), [`tests/db/cron.test.ts`](tests/db/cron.test.ts) |
| FR-7.1 | Pay for a for-sale listing through a provider interface (mock gateway) | [`014_payments.sql`](supabase/migrations/014_payments.sql), [`src/lib/payments/`](src/lib/payments/), [`src/app/api/payments/callback/route.ts`](src/app/api/payments/callback/route.ts), [`src/components/exchange/payment-panel.tsx`](src/components/exchange/payment-panel.tsx), [`tests/db/payments.test.ts`](tests/db/payments.test.ts) |
| FR-7.2 | Sequential receipt numbers; printable receipt | [`005_exchange.sql`](supabase/migrations/005_exchange.sql) (`receipt_number_seq`), `receipt_for_request()`, [`src/app/(app)/requests/[id]/receipt/page.tsx`](src/app/(app)/requests/[id]/receipt/page.tsx) |
| FR-7.3 | Free and donation listings never charged | [`004_listings.sql`](supabase/migrations/004_listings.sql) (`listings_price_only_for_sale`), [`005_exchange.sql`](supabase/migrations/005_exchange.sql) (`transactions_only_for_sale` + composite FK), [`tests/db/integrity.test.ts`](tests/db/integrity.test.ts) |
| FR-8.1 | Rate and review the other party after a completed exchange | [`src/components/exchange/review-form.tsx`](src/components/exchange/review-form.tsx), [`src/lib/actions/trust.ts`](src/lib/actions/trust.ts), [`005_exchange.sql`](supabase/migrations/005_exchange.sql) (review integrity) |
| FR-8.2 | Public profile with average rating and reviews | [`src/app/(app)/users/[id]/page.tsx`](src/app/(app)/users/[id]/page.tsx) |
| FR-8.3 | Report centre: report a post by its ID or a member, with a required description and up to 3 screenshots; members track their reports at `/reports` and are notified when a moderator closes one | [`src/app/(app)/reports/`](src/app/(app)/reports/), [`src/components/trust/report-form.tsx`](src/components/trust/report-form.tsx), `reportAction` / `lookupListingAction`, [`019_report_center.sql`](supabase/migrations/019_report_center.sql), [`tests/db/report-center.test.ts`](tests/db/report-center.test.ts) |
| FR-9.1 | In-app notifications for every exchange event, live bell, mark read | `create_notification()`, [`src/lib/notifications/`](src/lib/notifications/), [`src/components/app-shell/notification-bell.tsx`](src/components/app-shell/notification-bell.tsx), [`src/app/(app)/notifications/page.tsx`](src/app/(app)/notifications/page.tsx) |
| FR-9.2 | Per-channel preferences (in-app, e-mail, SMS); e-mail/SMS dispatch seam | [`src/components/settings/notification-preferences.tsx`](src/components/settings/notification-preferences.tsx), [`src/lib/notifications/dispatchers.ts`](src/lib/notifications/dispatchers.ts), `pending_notification_dispatch()` |
| FR-9.3 | Alerts for new listings matching saved interests | `notify_listing_published()` (called after publish / resume) |
| FR-10.1 | Personal impact: kg given and collected, by stream and month, meals equivalent | [`src/app/(app)/impact/page.tsx`](src/app/(app)/impact/page.tsx), `impact_records` written by `exchange_confirm_handover` |
| FR-10.2 | Documented kg conversion, identical in SQL and TypeScript | `quantity_to_kg()`, [`src/lib/impact/conversion.ts`](src/lib/impact/conversion.ts), [`tests/impact.test.ts`](tests/impact.test.ts) |
| FR-10.3 | Organisation dashboard (exchanges, partners, CO₂ avoided, electricity and cooking-gas potential) and resource calculator (electricity, biogas, LPG, compost, biodiesel, recycled plastic) | [`src/lib/impact/resources.ts`](src/lib/impact/resources.ts), [`src/components/impact/resource-calculator.tsx`](src/components/impact/resource-calculator.tsx), [`src/app/(app)/impact/page.tsx`](src/app/(app)/impact/page.tsx), [`tests/resources.test.ts`](tests/resources.test.ts) |
| — | Wallet (demo balance): ৳5,000 welcome credit, purchases move money buyer → seller, refunds move it back, can't pay more than you have; add money / withdraw via bKash, SSLCommerz and bank shown as coming soon | [`017_wallet.sql`](supabase/migrations/017_wallet.sql), [`src/components/wallet/`](src/components/wallet/), [`src/app/(app)/wallet/page.tsx`](src/app/(app)/wallet/page.tsx), [`tests/db/wallet.test.ts`](tests/db/wallet.test.ts) |
| FR-11.1 | Admin overview, listing moderation, reports queue | [`src/app/(admin)/admin/`](src/app/(admin)/admin/), [`src/lib/actions/admin.ts`](src/lib/actions/admin.ts) |
| FR-11.2 | Suspend / reinstate users; action data-removal requests | [`src/app/(admin)/admin/users/page.tsx`](src/app/(admin)/admin/users/page.tsx), `setSuspendedAction`, `completeRemovalRequestAction` |
| FR-11.1 / 11.2 | Admin mission control (live, auto-refreshing), member detail page (reports against them, exchanges, listings, wallet, admin history), all-exchanges view, delete any non-admin account with a reason, admin entry in the main navigation | [`018_admin_insights.sql`](supabase/migrations/018_admin_insights.sql), [`src/app/(admin)/admin/`](src/app/(admin)/admin/), `deleteUserAction` in [`src/lib/actions/admin.ts`](src/lib/actions/admin.ts), [`tests/db/admin-insights.test.ts`](tests/db/admin-insights.test.ts) |
| FR-11.3 | Append-only admin audit log, written by every admin action and shown to admins | [`006_trust_notifications_impact.sql`](supabase/migrations/006_trust_notifications_impact.sql), [`src/app/(admin)/admin/audit/page.tsx`](src/app/(admin)/admin/audit/page.tsx), [`tests/db/integrity.test.ts`](tests/db/integrity.test.ts) |
| — | RLS on every table; `is_admin()` from `user_roles` | [`008_rls.sql`](supabase/migrations/008_rls.sql), [`src/lib/auth.ts`](src/lib/auth.ts), [`tests/db/integrity.test.ts`](tests/db/integrity.test.ts) |

## Deferred — Phase 2 (ML)

These SRS requirements are deliberately not built in this phase. [`src/lib/ml/index.ts`](src/lib/ml/index.ts) exports one stub per requirement, each behind a flag in [`src/lib/ml/flags.ts`](src/lib/ml/flags.ts) (all `false` by default, read from the environment). Each stub returns `null` today, and its caller falls back to a simple rule. When a model exists, implementing the stub and turning on its flag is the only change. Every prediction type carries a confidence, a model version and an explanation, and is shown as an advisory, overridable suggestion (SRS §4.8).

| FR | Feature | Stub | Called from | Fallback in this phase |
|---|---|---|---|---|
| FR-3.6 | Photo → waste category | `classifyPhotoOnDevice` | Listing wizard, after the first photo upload | **Implemented** on the device when `ML_SUGGEST_CATEGORY=true`; otherwise (or if the model cannot load) the manual category picker |
| FR-3.7 | Quantity / resource-value estimation | `estimateQuantity` | Listing wizard, after the first photo upload | Provider enters the quantity |
| FR-3.8 | Freshness indicator | `freshnessIndicator` | Listing detail page | Availability window and time left |
| FR-4.5 | Personalised recommendations | `recommendListings` | `getMarketplacePage` | Available before reserved, then nearest first when a location is known, otherwise newest first |
| FR-4.6 | Supply/demand forecasting | `forecastSupplyDemand` | Provider dashboard | Not shown |
| FR-6.4 | Route clustering | `clusterRoutes` | Requests overview | Left out of the UI |
| FR-6.5 | Completion-likelihood score | `completionLikelihood` | Exchange workspace | Not shown |
| FR-7.4 | Fair price suggestion | `suggestPrice` | Listing wizard, step 3 (for sale) | `price_reference()`: median price per unit for the same stream and unit from paid sales in the last 180 days, shown only with 5 or more samples |
| FR-11.4 | Anomaly detection | `detectAnomalies` | Admin overview | Admin review of user reports |
| FR-11.5 | Content screening | `screenContent` | `createListingAction`, `updateListingAction` | Manual user reports only |

## Decisions

Choices made where the brief was ambiguous or the toolchain had changed.

1. **Next.js 16 `proxy.ts` instead of `middleware.ts`.** Next 16 renamed the middleware convention to Proxy. [`src/proxy.ts`](src/proxy.ts) delegates to [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), so the file layout in the brief still holds.
2. **Cache Components is off.** Nearly every route depends on the session cookie and the locale cookie (even `<html lang>`). Under Cache Components every such read must sit behind a Suspense boundary. Request-time rendering is simpler here and just as fast. Heavy pages still stream with Suspense.
3. **Tailwind v4: tokens mapped in CSS, not `tailwind.config.ts`.** Tailwind v4 configures the theme in CSS. The `wl` colours are declared in `@theme` in `globals.css`, which produces exactly the class names the brief asks for (`bg-wl-paper`, `text-wl-ink`, …). There is no `tailwind.config.ts`.
4. **shadcn/ui semantic tokens are aliases.** shadcn components use names like `bg-primary` and `border-border`. These are mapped onto `wl` tokens in `globals.css`, so the components follow the palette without forking every file. The secondary (outline) button uses `wl-grey-200` border and `wl-grey-700` text as specified, and a `money` variant exists for payment actions.
5. **Dark-mode greys and status colours.** The brief's `.dark` block does not redefine the grey scale, amber, red or success colours. On navy, `grey-700` text and amber/red states would be unreadable. The dark block remaps them to values already in the dark palette, or `color-mix()` blends of existing tokens. No new hues are introduced.
6. **Bold maps to weight 500.** Only weights 400 and 500 are loaded, so `font-bold` and `font-semibold` render at 500.
7. **No English fallbacks inside shadcn components.** The dialog and sheet close buttons take a required `closeLabel` prop, so an untranslated "Close" cannot reach Bangla screen readers.
8. **Locale lives in a cookie (`NEXT_LOCALE`), not the URL.** Bangla is the default. The switcher sets the cookie, and from milestone 3 also saves `profiles.locale`, which is restored on login.
9. **next-intl alias instead of its plugin.** `next.config.ts` sets the `next-intl/config` alias directly. For the features used here, that alias is all `createNextIntlPlugin` adds, but the plugin eagerly loads the native `@swc/core` binary, which Windows Application Control blocks on the development machine.
10. **Tests use `node:test` rather than Vitest.** Vitest 5 depends on the native `rolldown` binary (blocked by the same policy) and its WebAssembly fallback cannot read non-ASCII project paths. Node's built-in runner with native TypeScript type stripping needs no native code. [`tests/support/resolve-hooks.mjs`](tests/support/resolve-hooks.mjs) adds the `@/` alias. `tsconfig.json` sets `erasableSyntaxOnly` and `verbatimModuleSyntax` so that the compiler rejects TypeScript that Node cannot strip.
11. **Non-admins get a 404 from `/admin`, not a 403.** The `(admin)` layout calls `is_admin()` and returns "not found", so admin pages are not advertised.
12. **Public read models are owner-privileged views.** `listings_public` and `profiles_public` are intentionally not `security_invoker`. They must show safe columns of rows that RLS hides from the caller. Supabase's linter will flag them as "security definer views"; that is expected. They never select the exact address, exact point, phone or e-mail.
13. **A request has no `completed` status.** The `request_status` enum in the brief stops at `accepted`. An exchange is complete when its pickup reaches `completed` (both handover confirmations). The request stays `accepted`.
14. **Two reminder columns.** `pickups` has `reminder_24h_sent_at` and `reminder_2h_sent_at` instead of a single `reminder_sent_at`, because FR-6.2 sends reminders at both 24 h and 2 h.
15. **Admins cannot read private messages.** The brief says messages are visible only to the two parties, so admin access to message bodies is excluded. Admins still see requests, pickups and payments.
16. **FR-7.3 is declarative.** `transactions.offer_type` is pinned to `for_sale` by a CHECK constraint and tied to the listing by a composite foreign key on `(listing_id, offer_type)`. A charge on a free or donation listing cannot be stored at all, and a listing with a payment cannot be switched to free.
17. **`price_amount` is the price of the whole listing,** not a per-unit price. Transactions must equal it exactly.
18. **Supporting enums.** `quantity_unit`, `report_target`, `report_status` and `impact_side` are enums too, so the database rejects invalid values.
19. **One organisation per user,** submitted for verification by its owner. Editing an approved organisation's legal details sends it back to `pending`.
20. **Expired listings disappear immediately.** `listings_public` hides `available` listings whose window has passed, even before the hourly expiry cron flips them to `expired`.
21. **Writes deferred to their milestones, with the DB already locked down.** Clients have no write access to `transactions` (milestone 7), `impact_records` (milestone 6) or other users' `notifications` (milestone 9). Request and pickup *transition* guards (who may accept, withdraw, confirm) are added as triggers with the state machine in milestone 6.
22. **Database types are generated from the migrations.** No Supabase project or CLI is required: `npm run db:types` ([`scripts/gen-db-types.ts`](scripts/gen-db-types.ts)) introspects the migrated PGlite database and writes the same shape as `supabase gen types`. Table-function result fields are typed nullable, because `get_listing_detail()` deliberately returns `NULL` for withheld fields.
23. **Trusted-operation flag.** `SECURITY DEFINER` functions that must bypass the owner-facing listing guard (for example, the view counter) call `begin_trusted_op()`, which sets a transaction-local setting. Clients cannot execute it or set the flag through the API.
24. **`/auth/confirm` is a Route Handler.** The brief reserves Route Handlers for webhooks and cron. An e-mail confirmation or recovery link can only issue a GET, so this auth callback is the one exception. Every other auth step is a Server Action.
25. **Validation messages are codes, not text.** Zod schemas in `src/lib/validation/` report codes such as `emailInvalid`. The same schema runs in the browser and in the Server Action, and the UI renders `validation.<code>` in the active language. Server Actions likewise return `formErrors.<code>`, never raw Supabase messages, which are English-only and can leak details.
26. **No account enumeration.** Registration and "forgot password" show the same "check your inbox" result whether or not the e-mail address already has an account.
27. **Deactivation is reversible; erasure is not.** Deactivating pauses the user's live listings, withdraws their pending requests, hides their profile and signs them out. Logging in again reactivates the account (paused listings stay paused). Ticking "delete my data" also files a `data_removal_requests` row, which an admin actions in milestone 11 by deleting the auth user. That deletion cascades, and the request row survives with `user_id` set to `NULL` as the compliance record. Suspended users are signed straight back out at login.
28. **Typed confirmation for deactivation** accepts either `DEACTIVATE` or `নিষ্ক্রিয়`, so it works whatever keyboard the user has.
29. **Phone numbers** must be Bangladeshi mobiles (`01[3-9]XXXXXXXX`, with or without `+880`), and are stored normalised as `+8801XXXXXXXXX`.
30. **Theme preference is per browser.** The light / dark / system choice is stored by `next-themes` in the browser. Language follows the user across devices via `profiles.locale`, because it also controls the language of their notifications.
31. **Profile coordinates come with the map.** The settings page edits the text area name ("Mirpur, Dhaka"). Picking the coarse point on a map (`profiles.approx_point`) arrives with the Leaflet map in milestone 5.
32. **Theme changed to black and white.** The product owner replaced the original navy/paper palette with a mostly-white, black-button theme and supplied the logo. The rules from the original spec still apply: tokens only, stream colours for chips only, one primary action per view, never colour alone. Decision 5 (dark-mode greys) is superseded by the new dark palette.
33. **"Remember me" is real.** Unticked, Supabase's auth cookies are written without `Max-Age` / `Expires`, so they end when the browser closes. The choice is kept in a small `wl_remember` cookie that the proxy and server client both read ([`src/lib/supabase/cookie-policy.ts`](src/lib/supabase/cookie-policy.ts)).
34. **`/marketplace` is the browse page.** The original spec calls it `/browse`; that route now redirects to `/marketplace`, keeping any filters.
35. **Navigation never leads to a missing page.** [`src/lib/nav.ts`](src/lib/nav.ts) lists every app section with a `ready` flag. Sections arriving in later milestones (post a listing, requests, impact) stay hidden until their page exists. Notifications that link into such a section are shown without a link.
36. **Notifications inbox ahead of milestone 9.** The bell needed a destination before milestone 9, so a read-only inbox came first. Superseded: the inbox is now live, with mark-as-read and preferences (decisions 56–57).
37. **Requesting a listing arrived in milestone 6.** Until then the listing page showed a disabled "Request this" button. Superseded by the request flow (decision 54).
38. **Illustration licence.** The garbage-truck illustration matches Storyset's free style, which requires attribution, so the login page credits it. Replace it, or keep the credit, before publishing.
39. **Marketplace sort.** Until distance sorting arrives in milestone 5, listings show available before reserved, newest first. This is also the documented fallback for FR-4.5 recommendations.

40. **Login first, deny by default.** The product owner asked that nobody enters WasteLoop without logging in. [`src/lib/routes.ts`](src/lib/routes.ts) therefore lists the only public pages (login, register, forgot password, reset password, the auth e-mail callback); every other path, including ones added later, redirects to `/login?next=…`. This replaces the original spec's public landing page and public `/browse` and listing pages. The landing page's "connection platform only" notice moved under the auth card, and its live counters moved to the dashboard. The database-level privacy rules are unchanged, and they still matter: the anon key is public, so RLS remains the real protection.
41. **Light theme by default.** The original spec defaulted to the device setting. The product owner's "mostly white" direction makes light the default; dark mode stays available in settings.

42. **Date/time inputs are Dhaka time.** `<input type="datetime-local">` carries no time zone. Bangladesh has one zone and no daylight saving (UTC+06:00), so these values are read and written as Dhaka time on both the server and the browser. A server running in UTC would otherwise shift every window by six hours.
43. **The map picker arrived with listings, not browsing.** A listing needs an exact pickup point, so the Leaflet map (tap or drag the pin, address search, "use my location") is part of the wizard now. Milestone 5 reuses it for browsing.
44. **Price hint per unit, not per kilogram.** The FR-7.4 fallback compares listings of the same stream *and unit*, so no kilogram conversion is needed (that table arrives with impact tracking in milestone 10). `price_amount` is the price for the whole listing.
45. **Photos are resized in the browser** to at most 1600 px and re-encoded (WebP where supported) before upload. Photos uploaded and then removed in the same session are deleted from Storage at once. Photos uploaded in a wizard that is then abandoned stay in the user's own folder; a clean-up job is planned for milestone 9's cron.
46. **Nominatim User-Agent.** OpenStreetMap refuses generic or placeholder User-Agents with HTTP 403. The default identifies the app by its public repository URL. Set `NOMINATIM_USER_AGENT` to your own app name plus a URL or contact address for production.
47. **Expired listings are republished by editing.** "Publish" is offered for drafts. An expired listing first needs a new availability window, so its action is "Edit and republish".
48. **Delete only before any request.** A listing that has ever received a request cannot be deleted (foreign key RESTRICT); the provider pauses it instead, so the exchange history stays intact.

49. **Distance is measured from the coarse point.** Search, distance labels and map pins all use the ~500 m grid point, never the exact pickup point. Distances computed from exact points would let anyone work out a private address by searching from a few places (trilateration). Distances are therefore approximate to within a few hundred metres, which is enough to judge a trip.
50. **Search lives in the URL.** Every filter (category, offer, distance, can-collect-by, verified, sort, location, list or map) is a query parameter, and every control is a plain link. Results are server-rendered, shareable and work without JavaScript; only the location search and the map need it.
51. **Where "near" means.** The search centre is, in order: a location chosen on the marketplace page, the user's saved area (Settings → Your area, stored coarse), or none. Without a centre, sorting falls back to newest and the distance filter is disabled.
52. **Map view shows up to 200 listings** at once instead of paging. Listings that share a grid cell are spread in a small ring so each pin stays clickable.
53. **Interest alerts are wired at the database level now, delivered in milestone 9.** `interested_users_for_listing()` returns who should hear about a new listing (active interest, matching stream and offer, within radius, never the provider). Milestone 9's notification helper calls it when a listing is published. It is not callable by clients.

54. **Every exchange step is one database function.** Requests, acceptance, messages, pickups and handovers are `SECURITY DEFINER` RPCs in [`013_exchange.sql`](supabase/migrations/013_exchange.sql). Each locks the request row, checks who is calling and whether the step is allowed, changes every affected row (request, listing, pickup, impact records) and writes the notifications, all in one transaction. Clients lost direct INSERT/UPDATE on `requests` and `pickups` and INSERT on `messages`, so the state machine cannot be bypassed through the API. The same rules are mirrored in [`src/lib/exchange/transitions.ts`](src/lib/exchange/transitions.ts) to decide which buttons to show.
55. **Accepting one request reserves the listing.** Other pending requesters are told it was reserved elsewhere, and their requests stay pending: if the accepted exchange is cancelled, the listing returns to the marketplace and they can still be accepted.
56. **Notifications are stored as a type plus parameters** and rendered when read, in the reader's current language (`notificationTypes.*` in the message files). Switching language translates old notifications too. E-mail and SMS use the same text in the recipient's saved language.
57. **In-app is the only default channel.** E-mail and SMS are opt-in per group in Settings. A notification type the user has switched off in-app is stored already read, so it never shows on the badge. Only a console dispatcher exists; Resend (e-mail) and an SMS gateway plug into [`src/lib/notifications/dispatchers.ts`](src/lib/notifications/dispatchers.ts).
58. **The payment callback uses the service role.** The gateway's callback is not a signed-in user, so [`src/app/api/payments/callback/route.ts`](src/app/api/payments/callback/route.ts) verifies the provider's signature and then records the result with the server-only admin client. `payment_record_result()` is executable by the service role only and is idempotent, so a repeated callback changes nothing.
59. **Pay before handover.** For-sale listings cannot be completed until paid. Cancelling a paid exchange marks the transaction refunded; with a real gateway the refund call goes in the same place.
60. **Hourly jobs on a free plan.** Vercel's Hobby plan runs crons at most once a day, so [`vercel.json`](vercel.json) keeps a daily fallback and a free GitHub Actions workflow ([`.github/workflows/cron.yml`](.github/workflows/cron.yml)) calls both `/api/cron/*` routes every hour with the `CRON_SECRET` bearer token. On Vercel Pro, change the two schedules to `0 * * * *` and `30 * * * *` and the workflow can be disabled. Listings still disappear from search the moment they expire (decision 20); only the status flip and reminders depend on the schedule.
61. **Impact counts once per side.** A completed pickup writes one `impact_records` row for the provider (given) and one for the taker (collected). Community totals count each exchange once.
62. **Suspended users see only a notice.** The `(app)` layout shows a suspension screen with a sign-out button. The real enforcement is in the database (`is_active_user()` in RLS and every exchange RPC).
63. **Erasing a user deletes the auth user** with the service-role admin API, which cascades through their data. If that fails, the profile is anonymised and the account banned instead. Either way the removal request is closed and the action is audited.
64. **Admin actions always leave a trace.** Every admin Server Action re-checks `is_admin()`, writes `admin_audit_log`, and notifies the affected user with the reason the admin typed.
65. **Organisation dashboard and resource calculator.** Added at the product owner's request. Anyone whose profile has an organisation name, or who has submitted an organisation for verification, sees it on the Impact page. The estimates use typical published values, all listed in [`src/lib/impact/resources.ts`](src/lib/impact/resources.ts) and shown on the page: ≈120 m³ biogas per tonne of food waste (80 for other organics), 6 kWh per m³ at 35% generator efficiency, 1 m³ biogas ≈ 0.45 kg LPG (12 kg cylinders), compost 0.3–0.4 kg/kg, 0.85 kg recycled flakes per kg plastic, 1 L biodiesel per kg cooking oil at 3 kWh/L, and conservative CO₂e factors. Each pathway is an alternative use of the same waste, so the page never adds them together: electricity and cooking gas are shown as "or". They are planning figures, not measurements, and the page says so.
66. **Six waste streams.** Paper & cardboard and Glass & metal joined the original four at the product owner's request, after the TrashNet dataset showed these as common recyclables. "Plastic & recyclable" is now labelled "Plastic". The two new colours were chosen with the dataviz palette validator; six hues cannot all clear its all-pairs floor next to the existing brand orange and green, so every stream keeps an icon, a text label and a map-pin letter (P, G), and colour is never the only cue.
67. **Photo suggestions are free and run on the user's device.** The product owner ruled out a paid API. TrashNet (glass, paper, cardboard, plastic, metal, trash) has no food photos and ships no trained model, so it cannot be used to train WasteLoop's detector; it is used as the test set instead. The browser runs Apple's MobileCLIP-S0 image model with transformers.js (WebGPU where a GPU adapter exists, otherwise WebAssembly) and compares the photo with 57 written descriptions of the six streams and of things WasteLoop does not handle ([`src/lib/ml/clip/prompts.ts`](src/lib/ml/clip/prompts.ts)). The descriptions' text embeddings are computed once with `npm run ml:labels` and shipped as a 43 KB file, so phones never download the text model. The photo never leaves the device and nothing is billed. The first photo downloads the image model (37 MB, 4-bit) from the Hugging Face CDN and the ONNX Runtime WebAssembly file (27 MB, served by the app); both are cached afterwards. Measured with `npm run eval:vision`: the int8 export of the model is broken (2%); 4-bit scores 72% with the first descriptions, and 81% on the held-out half of TrashNet (1,194 photos never used for tuning) after the descriptions were refined on the other half. Cardboard 93%, glass 83%, metal 83%, paper 78%, plastic 73%; the main confusion is clear plastic vs glass bottles. Food streams are not covered by TrashNet and are untested beyond spot checks. In a real browser (headless Edge) the first photo took 15 s including the download, later photos 40–80 ms with WebGPU and 0.4–0.8 s with WebAssembly. Below 0.45 confidence the card says "we couldn't tell".
68. **Suggest, never decide.** The suggestion card shows what Claude saw and the suggested category, and the provider taps "Use this" to apply it. The earlier stub pre-selected the category; that was removed so a wrong guess can never be published unnoticed (SRS §4.8).
69. **Premium redesign (product owner's reference screens).** The palette moves to the references' lime `#B4E33F` with charcoal greys (`#2A2A2A` / `#343434` in dark mode) and soft green-tinted neutrals in light mode. Headlines use Plus Jakarta Sans at 600–800, and body text Inter up to 600; this supersedes decision 6 (two weights only). Muted text was darkened to meet 4.5:1 contrast in both modes (it was 3.5:1). Motion uses the `motion` library and CSS keyframes: page transitions, staggered entrances, numbers that count up, charts that draw in, cards that lift on hover, and a sliding lime pill for the active menu item. All of it is decorative, and every animation is switched off when the operating system asks for reduced motion. The login and register pages became a hero with a three-line headline, live public counters and an original animated SVG globe of the six streams. That replaces the Storyset truck illustration and its attribution, which supersedes decision 38. The theme deliberately clears Tailwind's default colours, so new code must use `wl-*` tokens: `text-white` silently does nothing, which hid the banner title in light mode until it was found in a screenshot check.
70. **Wallet with demo credit.** Added at the product owner's request: every member has a BDT wallet, starting with ৳5,000. The balance is the sum of an append-only ledger written only by triggers. A paid sale moves the price from buyer to seller, a refund moves it back, and `payment_start` refuses a purchase the buyer cannot afford. Because the platform notice says WasteLoop does not hold funds, the balance is labelled **demo balance** everywhere and no real money can enter or leave. "Add money" and "Withdraw" are disabled with a "coming soon" note. bKash, SSLCommerz and bank transfer appear as brand-coloured wordmark badges, not the providers' logo artwork: their official assets come with a merchant agreement. Making the wallet real needs a licensed payment partner (Bangladesh Bank rules for e-money and payment services), the providers' APIs behind the existing `PaymentProvider` interface, and a review of the platform notice.
71. **Accessibility is measured, not assumed.** Milestone 13 ran axe-core (WCAG 2.1 A/AA) in a real browser on every page: signed out and signed in, provider and admin, light and dark, desktop and phone width, English and Bangla. It found and fixed muted text at 3.5–4.5:1 (now 5:1 or better in both modes), a too-faint orange on the SSLCommerz badge, an unnamed draggable map pin, Latin digits on the bell badge where the label used Bangla digits, and grey status badges at 4.35:1. All audited pages now report no violations. Animations are disabled for reduced motion, and the audit runs with reduced motion so faded-in content is checked at full opacity.
72. **Only browser-side text is sent to the browser.** The root layout passes [`CLIENT_NAMESPACES`](src/i18n/client-namespaces.ts) to the client provider instead of the whole catalogue; server-only text (notification messages, receipts, impact rules, wallet history labels…) stays on the server. [`tests/client-namespaces.test.ts`](tests/client-namespaces.test.ts) derives the real set from every "use client" module and its imports, so a missing namespace fails the test suite rather than breaking a page. The saving is about 13%, because most text belongs to interactive forms; splitting further per route is possible but riskier.
73. **Admin mission control.** Added at the product owner's request. The admin entry now sits in the main navigation, not only in the account menu. The overview is one `admin_dashboard()` call (security definer, refuses non-admins) that refreshes every 30 seconds while the tab is visible. Admins can delete any account except their own and other admins', with a typed DELETE confirmation and a required reason. The audit entry is written before the account is erased, so the record still names it. Accounts with payment history are anonymised and locked instead of deleted, so the other party's records stay intact. Admins still cannot read private chats.
74. **Report centre with post IDs.** Added at the product owner's request, so moderators can verify a problem without asking back. Every listing has a short, permanent ID (`WL-` plus 6 characters), shown on the post, in My listings and on the exchange page with a copy button. It is random, so it doesn't reveal how many listings exist, and avoids 0/O and 1/I/L. A report needs a description (at least 10 characters) and can carry up to 3 screenshots. They are stored in a private bucket that only the reporter and admins can read, and admins see them through 15-minute signed links. Once a report is filed, neither the reporter nor an admin can change its evidence. The member can look up a post by ID only if they could already see it: a public post, their own exchange, or as an admin. When a moderator closes a report, the reporter gets a notification. It never says what happened to the other person.

## Payments

WasteLoop never holds money. A provider takes the payment and reports the outcome through a verified callback.

1. The taker presses **Pay** on the exchange page. `startPaymentAction` calls `payment_start()`, which creates (or reuses) a pending `transactions` row for the exact listing price, then asks the provider for a checkout URL.
2. The taker pays on the provider's page. Today that is the built-in demo gateway at `/payments/mock/[id]`, which can also simulate a failure.
3. The provider calls back to [`/api/payments/callback`](src/app/api/payments/callback/route.ts). The callback is verified by `PaymentProvider.verifyCallback` (the mock uses an HMAC signature with `PAYMENT_MOCK_SECRET`, valid for 10 minutes), then recorded by `payment_record_result()`, which notifies both sides.
4. Both sides can open and print the receipt at `/requests/[id]/receipt`.

**Adding SSLCommerz or bKash.** Implement the `PaymentProvider` interface in [`src/lib/payments/types.ts`](src/lib/payments/types.ts): `createCheckout` opens a session with the gateway's API and returns its redirect URL; `verifyCallback` validates the IPN (SSLCommerz: call the validation API with `val_id` and compare the amount; bKash: execute and query the payment with the `paymentID`). Register it in [`src/lib/payments/index.ts`](src/lib/payments/index.ts), add its credentials as server-only environment variables, and set `PAYMENT_PROVIDER`. Nothing else changes.

## Deployment (Vercel + Supabase)

WasteLoop runs on Vercel (the Next.js app) and Supabase (database, auth, storage, realtime). Both have free plans that are enough for a pilot.

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com) (region: Singapore is closest to Bangladesh).
2. **SQL Editor:** run every file in [`supabase/migrations/`](supabase/migrations/) **in numeric order**, `001` to `017`, one at a time. They create the tables, row-level security, storage buckets and functions.
3. Optional, for a demo: run [`supabase/seed.sql`](supabase/seed.sql) for the demo accounts and listings, then `npm run demo:listings` locally to refresh their pickup windows. Do **not** seed a production project.
4. **Project Settings → API:** copy the project URL, the `anon` key and the `service_role` key.
5. **Authentication → URL Configuration:** set **Site URL** to your Vercel address and add `https://<your-domain>/**` to **Redirect URLs** (see [Supabase Auth settings](#supabase-auth-settings)).
6. **Authentication → Emails:** Supabase's built-in mailer is limited to a few e-mails an hour. For real users, add your own SMTP server (for example Resend, Brevo or Amazon SES) under **SMTP Settings**.
7. **Make yourself an admin:** after signing up, run `insert into public.user_roles (user_id, role) values ('<your user id>', 'admin');` in the SQL Editor.

### 2. Vercel

1. At [vercel.com](https://vercel.com), sign in with GitHub and **Import** this repository. The framework is detected as Next.js; keep the default build settings.
2. **Environment Variables** (all environments), copied from your `.env.local` and explained in [`.env.example`](.env.example):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key (server only, never `NEXT_PUBLIC_`) |
   | `NEXT_PUBLIC_SITE_URL` | Your Vercel address, e.g. `https://wasteloop.vercel.app` |
   | `CRON_SECRET` | A long random string |
   | `PAYMENT_PROVIDER` | `mock` |
   | `PAYMENT_MOCK_SECRET` | Optional; another long random string |
   | `NOTIFICATION_DISPATCHER` | `console` |
   | `NOMINATIM_USER_AGENT` | `WasteLoop/1.0 (+https://<your-domain>)` |
   | `ML_SUGGEST_CATEGORY` | `true` to turn on photo suggestions; the other `ML_*` flags stay `false` |

3. **Deploy.** When it finishes, open the address, and if it differs from what you entered, update `NEXT_PUBLIC_SITE_URL` and the Supabase Site URL, then redeploy.

### 3. Scheduled jobs

`vercel.json` runs listing expiry and pickup reminders once a day, which is all the Hobby plan allows. For hourly runs, add two **GitHub → Settings → Secrets and variables → Actions** secrets: `WASTELOOP_URL` (your site address) and `CRON_SECRET` (same value as in Vercel). The workflow in [`.github/workflows/cron.yml`](.github/workflows/cron.yml) then calls both jobs every hour; run it once by hand from the **Actions** tab to check.

### 4. Check the live site

- Register a new account, confirm the e-mail and log in. The dashboard wallet should show ৳5,000.
- Post a listing with a photo. The category suggestion appears after the first photo; the first time it downloads the model to the browser.
- From a second account with a taker role, request it; accept, agree a time and confirm the handover from both sides. Check notifications and the Impact page.
- As admin, open `/admin`.

### Custom domain

In Vercel → **Settings → Domains**, add your domain and follow the DNS instructions. Then update `NEXT_PUBLIC_SITE_URL`, the Supabase Site URL and Redirect URLs, and the `WASTELOOP_URL` GitHub secret.
