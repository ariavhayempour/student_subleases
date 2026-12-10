# Site pages, footer, and search-engine files

Public static pages, the site footer, the contact form, and `robots.txt` / `sitemap.xml`.

## Pages

| Route      | File                   | Notes                                                         |
| ---------- | ---------------------- | ------------------------------------------------------------- |
| `/schools` | `app/schools/page.tsx` | Every active school as a colored block linking to `/{school}` |
| `/about`   | `app/about/page.tsx`   | How the site works, safety tips, non-affiliation              |
| `/terms`   | `app/terms/page.tsx`   | Terms of Use; dated "Last updated"                            |
| `/privacy` | `app/privacy/page.tsx` | Privacy Policy; dated "Last updated"                          |
| `/contact` | `app/contact/page.tsx` | Web3Forms contact form (`contact-form.tsx`)                   |

All five are public and indexable. `/schools` reads `listActiveSchools()`; the signed-out header's
**Browse schools**, the footer's **Schools**, and the signed-out "All schools" link in a school
page's band point to it. They render per request, because the root layout reads the
request path to pick the school colors (see `design-system.md`). `/about`, `/terms`, and `/privacy` share
`app/_components/static-page.tsx` (title, a "Last updated" line on Terms and Privacy, and prose
styling for `h2`, `p`, `ul`, `a`); `/schools` and `/contact` compose `BoardBand` and `BoardWork`
directly. The slugs are already
in `lib/reserved-slugs.ts`, so no school can take them.

**Policy copy** covers what the spec requires the Terms and Privacy Policy to disclose, and the
owner chose an 18+ minimum age. The copy is a plain-language draft, not legal advice: have it
reviewed before launch, and update the "Last updated" date with every change. When behaviour changes
(what is stored, who sees it, who it is shared with, what deletion removes), update
`app/privacy/page.tsx` in the same PR. The safety tip and the "Deleted user" label are read from
`lib/messaging-options.ts` so they match the messaging UI.

**Required privacy-policy disclosures.** California's CalOPPA (Bus. & Prof. Code § 22575) and
Delaware's DOPPA (6 Del. C. § 1205C) require the policy to list the categories of information
collected and the categories of third parties it is shared with (categories, not vendor names),
describe how users update their information, describe how policy changes are announced, give an
effective date, say how the site responds to Do Not Track, and say whether other parties may collect
information across websites. `tests/app/privacy.test.ts` checks that each section is present.

**Required Terms of Use content.** `tests/app/terms.test.ts` checks each of these sections:

- _Fair housing:_ the Fair Housing Act (42 USC 3604(c)) bars stating a preference based on a
  protected class in a housing ad. The one exception, a gender preference for shared living, is
  the only one the listing form offers (`listings.md`).
- _Copyright:_ how to send a copyright (DMCA, 17 USC 512) notice and counter-notice, and the
  repeat-infringer policy. Notices go to `/contact` until a designated agent is registered with
  the U.S. Copyright Office; the agent's contact details then go on this page. The safe harbor
  needs that registration (tracked in the GitHub issue labeled `legal compliance`).
- _Changes:_ a significant change needs advance notice on the site or by email. Silently
  updating the date doesn't bind existing users (Douglas v. U.S. District Court, 9th Cir. 2007).
- _Liability:_ the "may not apply to you" carve-out for states that limit disclaimers.
- _Governing law:_ Wisconsin (the owner's choice, 2026-12-09).
- _California:_ the Department of Consumer Affairs complaint contact (Civ. Code 1789.3). The
  operator's name and address are still to be added (same issue).

The CCPA does not apply at current scale (its thresholds are about $26.6M revenue, or buying, selling, or
sharing data on 100,000+ California consumers); revisit if either changes.

## Canonical URLs

The root layout sets `metadataBase` from `siteUrl()`, so relative metadata URLs
(such as canonical) resolve to absolute ones, and Next does not warn at build about a missing
`metadataBase`. `/`, the five static pages, and
`/{school}` each set `alternates.canonical` to their own path; `/{school}` drops the query string,
so filtered views do not compete with the bare browse page. Tested in `tests/app/canonical.test.ts`
and `e2e/public.spec.ts`.

## Footer

`app/_components/site-footer.tsx` is mounted in the root layout after the page and pinned to the
bottom with `mt-auto` (the body is a flex column). From `sm` up it is one row: "Not affiliated
with any university." on the left and the page links (Schools first) on the right. Below `sm` the
two stack, left-aligned. The footer does not link to the source repo.

The footer renders nothing on `/messages` and `/messages/*`: that screen fills the viewport below
the 64px header and its 1px border (`h-[calc(100dvh-4rem-1px)]`, `messages-shell.tsx`), so a
footer would make the whole page scroll. That is
why the footer is a client component (`usePathname`).

## Header

Signed out (`site-header.tsx`): Home, Browse schools, and How it works from `md` up; FAQ always;
Sign in from `sm` up; and the ink **Create free account** button, which reads **Sign up** on
phones. The brand always links to `/` for signed-out visitors, even on a school page; signed in,
it links to the current school (`header-brand.tsx`, via Clerk `useAuth`).

## Root layout extras

- Page titles use the template `%s · APP_NAME`; the landing sets an absolute title.
- Vercel Web Analytics (`<Analytics />` from `@vercel/analytics/next`) is mounted in the root
  layout. The Privacy Policy lists its fields under "Technical"; keep them in step with Vercel's analytics
  docs (`tests/app/privacy.test.ts`).
- `app/icon.svg`, `app/favicon.ico`, and `app/apple-icon.png` (Apple touch icon) are
  file-convention icons (see "Site icon" under Search and sharing); the proxy matcher skips them
  (see `auth.md`).
- `app/not-found.tsx`, `app/error.tsx` (reports to Sentry), and `app/global-error.tsx` render the
  cork-and-pinned-paper look.

## Contact form (Web3Forms)

The spec planned a `mailto:` link because a form "would need email sending". The owner chose
[Web3Forms](https://docs.web3forms.com) instead: the browser posts JSON to
`https://api.web3forms.com/submit`, and Web3Forms emails the message to the address tied to the
access key. No server code, dependency, or environment variable is involved.

- **Browser-only.** Web3Forms' free plan rejects server-side submissions, so `submitContactMessage`
  (`lib/contact.ts`) runs in the client component. The access key is therefore public by design;
  it is the `WEB3FORMS_ACCESS_KEY` constant in `lib/contact.ts`, the same in every environment
  (so local and preview submissions also reach the owner's inbox). Messages go to the email the key
  was created with; change that in the Web3Forms dashboard, or swap the key. With an empty key the
  form refuses to send and says it is not set up.
- **Topics:** a required choice from `CONTACT_TOPICS` in `lib/validation/contact.ts`: General
  question (`general`, preselected), Report a bug (`bug`), Account or sign-in help (`account`), and
  Add my school (`add-school`). Add my school shows a required **School name** field (1–120). A
  link can preselect a topic with `/contact?topic=<value>`; the landing page's and `/schools`'
  "Tell us" links use `?topic=add-school`. Unknown values fall back to General question
  (`parseContactTopic`). Reports about a specific listing, message, or user still belong in the
  Report option on that item, and the page says so.
- **Validation:** `lib/validation/contact.ts` (topic, school name when adding a school, name 1–100,
  email, message at least 10 characters and at most 150 words, with a 5,000-character backstop;
  all trimmed), used by the form through `zodResolver`. Words are whitespace-separated runs
  (`countWords`); the counter under the message shows `n / 150 words` and turns red past the
  limit. Over the limit: "Messages can be up to 150 words".
- **Payload:** `access_key`, `h-captcha-response`, a `subject` that starts with the topic label
  (`Report a bug: new message from the … contact form`), `from_name` naming `APP_NAME`, the `topic`
  label, `school` (only for Add my school), and the visitor's `name`, `email` (Web3Forms uses it as
  reply-to), and `message`. Web3Forms emails every field, so the topic shows in the inbox.
- **Spam:**
  - **hCaptcha** (`app/contact/hcaptcha-widget.tsx`): loaded from `js.hcaptcha.com` with
    `render=explicit&onload=onHCaptchaLoad` (no npm package) and rendered with Web3Forms' free
    sitekey (`HCAPTCHA_SITEKEY`). Web3Forms verifies the token only once hCaptcha is enabled for
    the form in its dashboard (see `launch-checklist.md`). Tokens are single-use: the widget resets
    after every send attempt. Sending without a token shows "Complete the check above to send your
    message."
  - **Cooldown** (`lib/contact-cooldown.ts`): after a successful send, another send within 60
    seconds shows "Please wait a minute before sending another message." It lives in
    `localStorage`, so it only deters casual resubmits; with storage unavailable there is none.
  - **Honeypot:** a hidden `botcheck` checkbox. If it is ticked, the form shows success without
    sending.
- **Local development:** hCaptcha refuses `localhost`. To try the real form, open
  `http://127.0.0.1:3000/contact` (`next.config.ts` allows that dev origin). E2E stubs the
  hCaptcha script instead.
- **Failures:** network errors, HTTP 429, non-JSON responses, and `success: false` all show an
  inline error; the form keeps what was typed.
- **Privacy:** the Privacy Policy lists what the contact form collects (name, email, message).
- **Abuse reports** go through the in-app Report options, not this form; the page says so.

## robots.txt and sitemap.xml

`app/robots.ts` and `app/sitemap.ts` (Next.js metadata routes). Absolute URLs come from
`NEXT_PUBLIC_SITE_URL` through `siteUrl()` (`lib/site-url.ts`), which strips a trailing slash and
falls back to `http://localhost:3000` when unset.

- **robots.txt** allows everything except signed-in and admin routes: `/admin`, `/messages`,
  `/onboarding`, `/settings` (each as an exact `$` match plus a `/` subtree, so a future school slug
  such as `/messages-university` is not blocked), and the prefixes `/api/`, `/listings/` (create
  and edit), and `/me/`.
- **Listing pages are not disallowed.** They are kept out of search results by their `noindex` meta
  tag, and a crawler can only read that tag if it may fetch the page. Disallowing them could still
  let their bare URLs be indexed from outside links.
- **sitemap.xml** lists `/`, every active school's browse page, and the five static pages. It has
  no listing URLs. It reads schools from the database, so it is `force-dynamic` (rendered
  per request) to keep `next build` free of a database dependency. The school list comes from the
  10-minute school cache (`database.md`), and the proxy skips `/sitemap.xml` and `/robots.txt`,
  so a crawler fetch costs no query and no middleware run. Next's metadata route always sends
  `max-age=0, must-revalidate`, so a CDN cache would need a hand-written route handler instead;
  not worth it for a handful of crawler fetches a day.

Vercel adds `X-Robots-Tag: noindex` to every preview deployment, so the same robots file is safe in
every environment. Exception: if a custom domain (e.g. a staging subdomain) is ever assigned to a
non-production branch, Vercel omits that header and staging must add its own `noindex`.

## Search and sharing

### Share images

Link previews (`og:image`) come from two Next.js file conventions; the designs are the ones the
owner approved in the search-and-sharing mockup (2026-12-09).

**Default card** (`/` and every page without a closer image): `app/opengraph-image.jpg`, a static
1200×630 JPEG of the home hero's board: cork, a white sheet tilted -1deg with a red pin,
**SUBLET NEAR CAMPUS.** in the flyer caps, "Students only, always free.", the `APP_NAME` chip, and
an ink packing-tape strip. Its alt text is `app/opengraph-image.alt.txt` (a `.txt` can't read
`APP_NAME`, so the name is written out; keep the file free of a trailing newline, because Next uses
it verbatim). The card is a static file, not generated, because Satori can't draw the cork noise or
the `wdth` axis of the flyer caps, and the card never varies.

Its source is `assets/og/default-card.html`, a standalone page that copies `.cork`, `.paper`,
`.pin`, `.flyer-caps`, and `.packing-tape` from `app/globals.css` and loads Bricolage Grotesque and
Hanken Grotesk from Google Fonts. To regenerate after a change to the card or to those materials:

1. Edit `assets/og/default-card.html` (copy any changed material rules from `app/globals.css`).
2. Capture it at 1200×630, device scale 1, with Playwright (needs network for the fonts), and encode
   it with sharp as a mozjpeg JPEG with full-resolution color (4:4:4, so the red pin and tape edges
   stay crisp). Save this as `capture.mjs` outside the repo and run
   `node capture.mjs <repo> <repo>/app/opengraph-image.jpg 90`:

   ```js
   import { createRequire } from 'node:module';
   const [repo, out, quality] = process.argv.slice(2);
   const require = createRequire(`${repo}/package.json`);
   const { chromium } = require('@playwright/test');
   const sharp = require('sharp');
   const browser = await chromium.launch();
   const page = await browser.newPage({ deviceScaleFactor: 1 });
   await page.setViewportSize({ width: 1200, height: 630 });
   await page.goto(`file://${repo}/assets/og/default-card.html`);
   await page.waitForLoadState('networkidle');
   await page.evaluate(() => document.fonts.ready);
   const png = await page.screenshot();
   await browser.close();
   await sharp(png)
     .jpeg({ quality: Number(quality), mozjpeg: true, chromaSubsampling: '4:4:4' })
     .toFile(out);
   ```

3. Keep it under 300 KB, because some messaging apps skip larger preview images. Use the highest
   quality of 90, 85, or 80 that fits (it is quality 90 at about 140 KB). Keep exactly one
   `app/opengraph-image.*` image file.
4. Update the alt text if the words on the card change.

**School card** (`/{school}` and the pages under it): `app/[school]/opengraph-image.tsx` draws it
per request with `ImageResponse` (`next/og`, Satori): the school's `primary` background with
`onPrimary` text, the `APP_NAME` chip (the pin from the site icon, drawn as inline SVG, and the name
on `#F4F1EC`), **Subleases near {shortName}** (112px), the subline `{campusName} · {city}` (just
`campusName` when the school has no city), and a packing-tape strip rotated -1.4deg in
`secondary`/`onSecondary` repeating the short name. Branding comes from `schoolBrand()`, so a school
without a theme gets the neutral ink card. An unknown or inactive slug returns a plain-text 404.
Long names (a school with no short name falls back to its full name) step the heading down by the
length of `Subleases near {shortName}`: 112px up to 26 characters (every seeded school), 88px up to
40, 72px up to 56, then 60px, clamped to three lines. The subline stays on one line: 38px up to 40
characters, 30px beyond, with an ellipsis if it still overflows.

- **Fonts:** Satori needs static TTF/OTF files (no WOFF2, no variable fonts), so two static
  instances live in `assets/fonts/` and are read with `readFile(join(process.cwd(), …))`, which
  output file tracing picks up for the deployed function:
  `BricolageGrotesque-ExtraBold.ttf` (wght 800, opsz 96, wdth 100, for the chip, heading, and tape)
  and `HankenGrotesk-SemiBold.ttf` (wght 600, for the subline, as in the mockup). Both are SIL Open
  Font License fonts from `github.com/google/fonts`, instanced from the variable fonts with
  `fonttools varLib.instancer --static`; the licenses are `OFL.txt` (Bricolage Grotesque) and
  `OFL-HankenGrotesk.txt`.
- **Tracking:** the Bricolage instance is cut at the display optical size (opsz 96), which sets
  narrower than the browser's automatic optical size at 32–34px. The chip and tape therefore use
  looser letter-spacing than the mockup's CSS so their widths match it.
- **`force-dynamic`:** the route reads the school from the database, so (like `app/sitemap.ts`) it
  renders per request and `next build` never needs a database.
- **Caching:** the card renders per request, and the route sends
  `cache-control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` (the
  `next/og` default is `max-age=0, must-revalidate`, so every scrape would hit the database and
  re-render). The CDN caches a card for a day, so a theme change shows within about a day.
- **Static `alt`:** `${APP_NAME}: student subleases near campus` for every school. An `alt` export
  can't vary by params without changing the image URL.

**Precedence:** a page's own `openGraph.images` overrides both cards. Listing pages set it to the
cover photo, or to an empty list when the listing has no photos (no `og:image` then), so a listing
never shows the school card.

Tested in `tests/app/share-images.test.ts` (a PNG with the caching header for an active school with
no theme, 404 for an inactive one) and `e2e/public.spec.ts` (the home page's image and alt text, `/ucla/opengraph-image`,
a 404 for an unknown slug, and `/umich` pointing at its card).

### Titles, descriptions, and structured data

Helpers live in `lib/seo.ts`; pages call them from `generateMetadata`.

- **Home (`/`):** the title is `HOME_TITLE` (`{APP_NAME}: find or post a sublet near campus`, set as
  an absolute title so the layout's ` · {APP_NAME}` template is skipped). The description comes from
  `homeDescription()`, which lists the short names of the active schools (up to four by name,
  otherwise the first three and "and more"), so a new school appears without code changes.
- **School pages (`/{school}`):** the title is `Subleases near {name}` (the layout template adds the
  app name). The description comes from `schoolDescription()`, filled from the `schools` columns
  `shortName` (falls back to `name`), `campusName` (falls back to "campus"), and `city`. Schools are
  data, so descriptions are never hand-written per school.
- **No visible intro.** School pages have no intro paragraph under the heading; the owner decided
  the short band line stays for every school. The description is meta only.
- **`BASE_OPEN_GRAPH`** (`siteName`, `type`, `locale`) is spread into every page's `openGraph`.
  Next.js merges metadata shallowly: a page that sets `openGraph` replaces the layout's whole
  `openGraph` object instead of merging into it, so each page must spread `BASE_OPEN_GRAPH` itself
  and set its own `title`, `description`, and `url`, or those fields are lost.
- **Structured data** is rendered by `app/_components/json-ld.tsx` as
  `<script type="application/ld+json">`:
  - `/`: `homeJsonLd()`, one `@graph` with an `Organization` (name, url, `logo` = `/apple-icon.png`)
    and a `WebSite` (name, url) that points at the organization as `publisher`.
  - `/{school}`: `breadcrumbJsonLd()`, a `BreadcrumbList` of Home (position 1, `/`), Schools
    (position 2, `/schools`), and the school (position 3, `/{slug}`), all with absolute URLs from
    `siteUrl()`.
  - **`serializeJsonLd()`** is `JSON.stringify` with every `<` escaped to `\u003c`, so a value
    (such as a school name) can never close the surrounding `<script>` tag. Always render JSON-LD
    through it.

### Pages kept out of search

These carry `robots: { index: false, follow: false }`: listing pages (`/{school}/listings/{id}`),
`/messages`, `/settings`, `/onboarding`, `/sign-in`, `/sign-up`, plus the signed-in and admin pages
(`/listings/new`, `/listings/{id}/edit`, `/me/favorites`, `/me/listings`, `/admin`).

`/sign-in` and `/sign-up` are deliberately **not** in `robots.txt`: a crawler blocked there never
fetches the page, so it can't see the `noindex` tag, and the bare URLs could still be indexed from
outside links. The same reasoning applies to listing pages (see `robots.txt` above). `/messages`,
`/settings`, and `/onboarding` are in both, which is harmless: the tag still covers them if the rule is ever removed.

### Site icon

The icon is the owner-approved red push pin with its needle (2026-12-09), replacing the Next.js
starter triangle. `app/icon.svg` is the source of truth; Next links it as
`<link rel="icon" type="image/svg+xml">`, and `app/favicon.ico` and `app/apple-icon.png` are
rasters of it. To regenerate after changing the SVG, save this as `make-icons.mjs` outside the repo
then set `repo` at the top to the repo path and run `node make-icons.mjs` (the script takes no argument):

- **`app/favicon.ico`:** 16, 32, and 48px PNG frames rendered from `app/icon.svg` with `sharp`, packed
  as an ICO: a 6-byte `ICONDIR` (reserved 0, type 1, frame count), then one 16-byte `ICONDIRENTRY`
  per frame (width and height bytes, 0 colors, 1 plane, 32 bpp, data size, data offset), then the
  PNG bytes in the same order.
- **`app/apple-icon.png`:** 180x180 on a solid `#F4F1EC` background, the pin (needle included)
  centered at 70% of the square (126px).
- **Google's requirements:** the icon must be square with a size that is a multiple of 48px (SVG
  qualifies, and the ICO carries a 48px frame), crawlable (not blocked by `robots.txt`; the proxy
  skips it), and linked from `/` (Next adds the tags to the root layout's head).

```js
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const repo = '/path/to/student_subleases';
const sharp = createRequire(`${repo}/package.json`)('sharp');
const svg = `${repo}/app/icon.svg`;
const sizes = [16, 32, 48];
const render = (s) =>
  sharp(svg, { density: 72 * Math.ceil(512 / 48) })
    .resize(s, s)
    .png()
    .toBuffer();
const pngs = await Promise.all(sizes.map(render));
const head = Buffer.alloc(6);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e[0] = s;
  e[1] = s;
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(pngs[i].length, 8);
  e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
});
writeFileSync(`${repo}/app/favicon.ico`, Buffer.concat([head, ...entries, ...pngs]));
const pin = await render(Math.round(180 * 0.7));
await sharp({ create: { width: 180, height: 180, channels: 3, background: '#F4F1EC' } })
  .composite([{ input: pin, gravity: 'center' }])
  .png()
  .toFile(`${repo}/app/apple-icon.png`);
```

## Tests

- `tests/lib/contact.test.ts`: schema (topics, the school name rule, the 150-word cap), `parseContactTopic`, payload,
  and every failure path of `submitContactMessage` with a fake `fetch`.
- `tests/lib/terms.test.ts`: the landing search's term list (`upcomingTerms`).
- `tests/lib/site-url.test.ts`: `siteUrl()`.
- `tests/lib/seo.test.ts`: the home and school descriptions, the JSON-LD builders, and `serializeJsonLd`
  escaping.
- `tests/app/seo-metadata.test.ts`: the pages' metadata (titles, descriptions, canonicals, open graph).
- `tests/app/share-images.test.ts`: the per-school share card (PNG, caching header, 404).
- `tests/app/robots-sitemap.test.ts`: blocked and allowed paths (with a small robots matcher) and
  the sitemap against the seeded schools.
- `e2e/static-pages.spec.ts`: pages and footer links, robots/sitemap over HTTP, and the contact
  form with the Web3Forms request intercepted (no real email is sent) and the hCaptcha script
  stubbed: token and topic in the payload, a fresh token after a failed send, the cooldown, the
  unsolved check, and `?topic=add-school` preselecting the topic and requiring a school name.
- `e2e/public.spec.ts`: the landing headline, the tape linking to a school, and the landing search
  opening a school filtered to a term (or unfiltered for Any dates); the home and school JSON-LD,
  school-page share metadata, the icon link and the favicon, the share images, and the 404 for an
  unknown slug's card.
- `tests/lib/contact-cooldown.test.ts`: the cooldown countdown and unavailable storage.

## Landing page (`/`)

`app/page.tsx` is the signed-out landing page, drawn as the **Union Board**: a corkboard with
pinned paper (see `docs/design-system.md`). Signed-in users never see it: students who still need
onboarding go to `/onboarding`, everyone else with a home school goes to `/{school}`.

Sections, top to bottom:

1. **Hero** (cork): the main flyer with **Sublet near campus.**, the lede, and the search
   (`LandingSearch`), beside a pinned sample listing print. Under them runs the school tape.
2. **Every term, someone leaves and someone arrives.** A pinned sheet with the term chart
   (`TermMatch`): Jan–Apr / May–Aug / Sep–Dec, a solid bar for a host away May–Aug and a hatched
   bar for a student who needs those months, and a **Same months** mark, under the title **How the
   dates line up**. It is one fixed color, Term Green (`--term-chart`), with no school buttons, so it
   stays the same as schools are added.
3. **Like the board, but online.** A pinned printout of one school's browse page with sample
   listings, a sample conversation with the real safety notice, and an index card on filter, map,
   and message (`LandingPreview`). It uses UW–Madison (`uw-madison`) when that school exists,
   otherwise the first school.
4. **Board rules.** On a painted cinderblock wall: the posting policy (students only, a short review
   period, free with no payments, unit number kept private).
5. **Questions, answered.** (`#faq`, linked from the header's **FAQ**): native `<details>`.
6. **Find a place, or fill yours.** The closing flyer with **Create your free account** (`/sign-up`)
   and "Don't see your school? Tell us" (`/contact?topic=add-school`).

Copy states only product facts; there are no counts or testimonials, and every sample listing or
person is labeled as a sample. Listings are never described as reviewed by a person or by a
deadline; the wording is "new listings go live after a short review period".

**Search** (`app/_components/landing-search.tsx`): a required school select (every active school,
starting on a disabled **Select school** placeholder) and a
**When** select listing the current term and the two after it from `upcomingTerms()` in
`lib/terms.ts` (Spring Jan 1–Apr 30, Summer May 1–Aug 31, Fall Sep 1–Dec 31), plus **Any dates**.
It defaults to the next term. **Post or find a place** opens `/{school}?from=…&to=…`; the browse
page's date filter matches any listing whose dates overlap that range. Any dates opens `/{school}`.

**School tape** (`app/_components/school-tape.tsx`) lists every active school from
`listActiveSchools()`, so new schools appear without code changes. Each segment is a link to the
school's browse page in that school's primary color, with the name in its secondary color and the
city in its on-primary color (names are 19px+ bold so maize and gold pass AA as large text). The
list repeats until half the row covers a 2560px screen; the row then scrolls itself sideways at
100px/s and wraps at the halfway point, which makes the loop seamless. Only the first copy is in the
accessibility tree and tab order (repeats are `aria-hidden` with `tabIndex={-1}`, but stay
clickable). Motion stops while the pointer is over the tape, while anything in it has focus, during
a touch, and when the tab is hidden. The owner chose no Pause button (2026-11-07). Under
`prefers-reduced-motion` the tape shows one wrapping copy and never moves. The tape unrolls once on
load (`tape-unroll` in `app/globals.css`). It moves `scrollLeft` rather than a transform, so focus
and manual scrolling bring any segment into view.

**Reveals.** `LandingReveal` (`app/_components/landing-reveal.tsx`) finds every `[data-reveal]` block
after hydration and, for blocks still below the fold, sets `data-reveal="armed"` (sheets wait
slightly above their spot, transparent, in `app/globals.css`), then `"in"` when the block scrolls
into view, so each sheet settles onto the board. The term chart's bars draw in and the **Same
months** mark lands last. Blocks already on screen are left alone, nothing is armed under
`prefers-reduced-motion`, and without JavaScript every block renders finished.

**Images**: the sample photos are Unsplash photos saved as WebP in `public/landing/`, each with a
`.json` sidecar recording its source.
