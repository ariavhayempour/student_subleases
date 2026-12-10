import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { APP_NAME } from '@/lib/app-config';
import { NotFound } from '@/server/services/errors';
import { getActiveSchoolBySlug, schoolBrand, type School } from '@/server/services/schools';

// Reads the school from the database, so it renders per request and the build needs no database.
export const dynamic = 'force-dynamic';

export const alt = `${APP_NAME}: student subleases near campus`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const INK = '#1a1410';
const PAPER = '#F4F1EC';
const TAPE_REPEATS = 12;

// Read once per server instance, not on every request.
const fonts = Promise.all([
  readFile(join(process.cwd(), 'assets/fonts/BricolageGrotesque-ExtraBold.ttf')),
  readFile(join(process.cwd(), 'assets/fonts/HankenGrotesk-SemiBold.ttf')),
]);

// Long names (a school without a short name) step down so the text stays between the chip and tape.
function headingSize(text: string): number {
  if (text.length <= 26) return 112;
  if (text.length <= 40) return 88;
  if (text.length <= 56) return 72;
  return 60;
}

export default async function Image({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Response> {
  const { school: slug } = await params;
  let school: School;
  try {
    school = await getActiveSchoolBySlug(slug);
  } catch (error) {
    if (!(error instanceof NotFound)) throw error;
    return new Response('Not found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const { shortName, city, campusName, theme } = schoolBrand(school);
  const heading = `Subleases near ${shortName}`;
  const headingPx = headingSize(heading);
  const subline = city ? `${campusName} · ${city}` : campusName;
  const [display, sans] = await fonts;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px 0',
        overflow: 'hidden',
        background: theme.primary,
        color: theme.onPrimary,
        fontFamily: 'Bricolage Grotesque',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 16,
          padding: '14px 24px 14px 18px',
          borderRadius: 6,
          background: PAPER,
          color: INK,
          boxShadow: '0 2px 4px rgba(40, 20, 5, 0.25)',
          fontSize: 34,
          lineHeight: 1.5,
          // Extra tracking: the font is cut at display size (opsz 96), which sets narrower at 32-34px.
          letterSpacing: 1,
        }}
      >
        <svg width={44} height={44} viewBox="0 0 48 48">
          <path d="M24 33 24 46" stroke="#6b6058" strokeWidth={3.5} strokeLinecap="round" />
          <circle cx={24} cy={18.5} r={16} fill="#d23a2e" />
          <circle
            cx={24}
            cy={18.5}
            r={15.25}
            fill="none"
            stroke="#9e2219"
            strokeOpacity={0.6}
            strokeWidth={1.5}
          />
          <circle cx={18} cy={12.5} r={4.25} fill="#fff" fillOpacity={0.85} />
        </svg>
        {APP_NAME}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'block',
            fontSize: headingPx,
            lineHeight: 0.95,
            letterSpacing: headingPx * -0.03,
            lineClamp: 3,
          }}
        >
          {heading}
        </div>
        <div
          style={{
            display: 'block',
            marginTop: 22,
            fontFamily: 'Hanken Grotesk',
            fontSize: subline.length <= 40 ? 38 : 30,
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {subline}
        </div>
      </div>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 40,
          height: 92,
          margin: '0 -80px',
          padding: '0 60px',
          overflow: 'hidden',
          background: theme.secondary,
          color: theme.onSecondary,
          boxShadow: '0 4px 8px rgba(0, 0, 0, 0.25)',
          transform: 'rotate(-1.4deg) translateY(-26px)',
          fontSize: 32,
          letterSpacing: 3.6,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        {Array.from({ length: TAPE_REPEATS }, (_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22, flexShrink: 0 }}>
            {shortName}
            <div
              style={{ width: 10, height: 10, borderRadius: 5, background: theme.onSecondary }}
            />
          </div>
        ))}
        {/* The packing-tape gloss: a white sheen fading out down the strip. */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.1) 16%, rgba(255,255,255,0) 38%)',
          }}
        />
      </div>
    </div>,
    {
      ...size,
      // Lets the CDN cache the card for a day; the next/og default disables caching.
      headers: {
        'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      },
      fonts: [
        { name: 'Bricolage Grotesque', data: display, weight: 800, style: 'normal' },
        { name: 'Hanken Grotesk', data: sans, weight: 600, style: 'normal' },
      ],
    },
  );
}
