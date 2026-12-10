import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TermsPage from '@/app/terms/page';

describe('Terms of Use', () => {
  it('has the fair housing, copyright, governing law, and change-notice sections', () => {
    const html = renderToString(TermsPage());
    for (const heading of ['Fair housing', 'Copyright', 'Changes', 'Governing law']) {
      expect(html).toContain(`<h2>${heading}</h2>`);
    }
    expect(html).toContain('repeatedly infringe');
    expect(html).toContain('before it takes effect');
    expect(html).toContain('may not apply to you');
  });

  it('gives California users the Department of Consumer Affairs complaint contact', () => {
    const html = renderToString(TermsPage());
    expect(html).toContain('Complaint Assistance Unit');
    expect(html).toContain('(800) 952-5210');
  });
});
