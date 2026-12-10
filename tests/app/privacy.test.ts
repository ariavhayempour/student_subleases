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

  it('covers the disclosures California and Delaware privacy-policy laws require', () => {
    const html = renderToString(PrivacyPage());
    for (const heading of [
      'What we collect',
      'Who we share it with',
      'Tracking across websites',
      'Updating your information',
      'Changes',
    ]) {
      expect(html).toContain(`<h2>${heading}</h2>`);
    }
    expect(html).toContain('Do Not Track');
  });
});
