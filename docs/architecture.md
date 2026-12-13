# Architecture

Student sublease platform: Next.js (App Router) on Vercel; Supabase Postgres + PostGIS (via
Drizzle), Supabase Storage and Realtime; Clerk auth; Mapbox; Sentry. This folder is the
technical reference; design specs and plans are local-only planning artifacts and are not in the
repository.

## Layers

```
app/                 routes, UI, server actions, /api/webhooks/clerk, /api/cron/cleanup
                     (daily storage sweep and rate-limit purge; see storage.md)
  admin/             admin pages (listings, reports, users, conversations, stats, audit);
                     desktop-only
  _components/       shared app components (site header and footer, MessagingProvider: the one
                     Realtime subscription and unread count, SchoolThemeProvider: per-school
                     colors; all mounted in the root layout; see design-system.md)
  _lib/              app glue: action results, guards, the
                     browser Realtime subscription (realtime-client.ts), the theme context
proxy.ts             Clerk middleware; also passes the request path to the root layout. Its
                     matcher skips only real static assets (_next/, _vercel/, landing/,
                     favicon.ico, apple-icon), so a missing path like /x.png still renders the
                     404 with Clerk context (tests/app/proxy-matcher.test.ts)
server/auth/         Clerk session → Actor (calls services only)
server/clerk/        Clerk Backend API wrapper (users.ts); only services call it
server/services/     all business rules; the only importers of server/db
server/db/           Drizzle schema, migrations, client
server/storage/      Supabase Storage wrapper
server/realtime/     Supabase Realtime wrapper (server-side broadcast)
lib/validation/      Zod schemas shared by forms and services
lib/                 framework-free helpers and constants (APP_NAME, reserved slugs, env)
components/ui/       shadcn/ui components (generated; edit freely)
scripts/             migrate.ts (pnpm db:migrate), approve-listing.ts (pnpm dev:approve-listing)
instrumentation*.ts, sentry.*.config.ts   Sentry init (server, edge, client)
types/globals.d.ts   Clerk session-claims type (metadata.role)
supabase/config.toml local Supabase stack and Storage buckets
public/landing/      landing-page photos (WebP + metadata JSON)
```

## Rules

- `app/` calls services; never `server/db`.
- The browser never queries Postgres; RLS denies all direct access.
- Services are `(actor, input) → result`: validate, check permissions, throw typed errors
  (see `services.md`).
- UI is desktop-first and responsive; admin pages are desktop-only.
- Dependencies are limited to the stack below; adding one needs owner approval.

## Links

Every page is rendered per request, because the root layout reads auth to pick the school theme.
Vercel bills every `next/link` prefetch as a function invocation plus a proxy (Clerk) run, both
counted as Fluid Active CPU. One home-page view used to trigger about a dozen of them, for header,
footer and school-strip links nobody clicked.

Those prefetches bought no speed, either. With no `loading.tsx` and Partial Prefetching off, a
prefetch of a dynamic route returns only the route tree (about 200 bytes), so the click still
waits for a full server render.

- Use `AppLink` (`app/_components/app-link.tsx`) for every link. It is `next/link` with
  prefetching always off, and it takes no `prefetch` prop.
- Lint (`no-restricted-imports`) rejects `next/link` everywhere else; type-only imports are allowed.
- Revisit this if routes gain `loading.tsx` or the app adopts Partial Prefetching: then a prefetch
  carries real content and an intent (hover) prefetch may be worth its cost.
- Prefetching runs only in production builds, so check link behavior with `pnpm build && pnpm start`.

## Tech stack

- TypeScript (strict), Next.js App Router on Vercel (incl. Vercel Cron), Node >= 22.18, pnpm 12
- Auth: Clerk. Database: Supabase Postgres + PostGIS through Drizzle ORM (drizzle-kit migrations)
- Storage and live chat: Supabase Storage and Realtime Broadcast (private channels)
- Maps and geocoding: Mapbox (`react-map-gl`, `mapbox-gl`, `@mapbox/search-js-react`)
- UI: Tailwind CSS + shadcn/ui; images processed with `sharp`; forms with `react-hook-form`;
  drag-to-reorder photos with `@dnd-kit`
- Validation: Zod. Monitoring: Sentry and Vercel Web Analytics (`<Analytics />` in the root layout).
  Tests: Vitest (real local Postgres) and Playwright

See also: `listings.md`, `search.md`, `messaging.md`, `storage.md`, `database.md`, `services.md`,
`auth.md`, `testing.md`, `environment.md`, `site-pages.md`, `moderation.md`, `admin.md`,
`rate-limits.md`.
