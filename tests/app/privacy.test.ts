import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PrivacyPage from '@/app/privacy/page';

describe('Privacy Policy', () => {
  it("lists every field Vercel Web Analytics records and makes no 'no analytics' claim", () => {
    const html = renderToString(PrivacyPage());
    expect(html).toContain(
      'pages viewed, referrer, country, operating system, browser, and device type; no cookies',
    );
    expect(html).not.toContain('third-party analytics');
  });
});
