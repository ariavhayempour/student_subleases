import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocalTime } from '@/app/_components/local-time';

describe('LocalTime', () => {
  it('server-renders a non-breaking space so the line keeps its height before hydration', () => {
    const html = renderToString(createElement(LocalTime, { iso: '2026-12-09T15:00:00.000Z' }));
    expect(html).toBe('<time dateTime="2026-12-09T15:00:00.000Z">\u00a0</time>');
  });
});
