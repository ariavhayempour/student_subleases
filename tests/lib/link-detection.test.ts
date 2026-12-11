import { describe, expect, it } from 'vitest';

import { findLinks } from '@/lib/link-detection';

const OWN = 'studentsubleases.com';

describe('findLinks', () => {
  it.each([
    ['see https://promo.example.com/deal', ['https://promo.example.com/deal']],
    ['http://bit.ly/x', ['http://bit.ly/x']],
    ['go to www.cheapstays.net now', ['www.cheapstays.net']],
    ['visit mysite.com/rooms', ['mysite.com/rooms']],
    ['MYSITE.COM', ['MYSITE.COM']],
    ['Mysite.Com', ['Mysite.Com']],
    ['book at CheapStays.Com', ['CheapStays.Com']],
    ['foo.Io', ['foo.Io']],
    ['https://evil.com\\@studentsubleases.com', ['https://evil.com\\@studentsubleases.com']],
    ['(cheap.io)', ['cheap.io']],
    ['see a.com and b.net', ['a.com', 'b.net']],
    ['mysite.com or mysite.com', ['mysite.com']],
    ['Sentence ending mysite.com.', ['mysite.com']],
    ['visit https://x.org/a?b=1, ok', ['https://x.org/a?b=1']],
    ['text me at mysite.com/a@b', ['mysite.com/a@b']],
    ['https://studentsubleases.com.evil.com/x', ['https://studentsubleases.com.evil.com/x']],
    ['notstudentsubleases.com', ['notstudentsubleases.com']],
    ['linktr.ee/cheapstays', ['linktr.ee/cheapstays']],
    ['forms.gle/abc123', ['forms.gle/abc123']],
    ['goo.gl/xyz', ['goo.gl/xyz']],
    ['cheap.ru', ['cheap.ru']],
    ['rooms.ca', ['rooms.ca']],
    ['cheap.ai', ['cheap.ai']],
    ['cheap.Shop/deal', ['cheap.Shop/deal']],
    ['evil.Site/path', ['evil.Site/path']],
    ['https://studentsubleases.com/,cheapstays.com', ['cheapstays.com']],
    ['https://studentsubleases.com/x?u=https://evil.com', ['https://evil.com']],
    ['www.studentsubleases.com/,cheapstays.com', ['cheapstays.com']],
    ['studentsubleases.com/,cheapstays.com', ['cheapstays.com']],
  ])('flags %j', (body, expected) => {
    expect(findLinks(body, OWN)).toEqual(expected);
  });

  it.each([
    'Awww.thanks so much',
    'awww.ty!',
    'Thanks.Me',
    'May.To',
    'bath.Top',
    'Langdon.Live',
    'yes.Info',
    'great.Shop',
    'reach me at jo@gmail.com',
    'jo.smith@mail.gmail.com',
    '3.5 miles away',
    'e.g. the kitchen',
    'at 10 a.m.',
    'near St.Paul ave',
    'U.S. citizen',
    'rent is $1,200.00',
    'Hi! Is this still available?',
    'https://studentsubleases.com/listings/abc',
    'https://app.studentsubleases.com/x',
    'www.studentsubleases.com',
    'STUDENTSUBLEASES.COM/x',
    'studentsubleases.com/uw-madison',
    'https://studentsubleases.com/sign-in?redirect_url=https%3A%2F%2Fstudentsubleases.com%2Fmessages',
    'www.studentsubleases.com/uw-madison/listings/abc',
    'call 608.555.1234',
    'open Mon.-Fri. only',
    'Mon.-Fri.',
    'i.e. a 3 br',
    'a.m.-p.m.',
    'Apt.4B',
    '',
  ])('ignores %j', (body) => {
    expect(findLinks(body, OWN)).toEqual([]);
  });

  it('stays fast on adversarial input', () => {
    const start = Date.now();
    findLinks(`${'a.'.repeat(1000)}`, OWN);
    findLinks('a'.repeat(2000), OWN);
    findLinks(`${'https://studentsubleases.com/'.repeat(70)}x`, OWN);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('treats ownHost as a localhost host too', () => {
    expect(findLinks('http://localhost:3000/x and a.com', 'localhost')).toEqual(['a.com']);
  });
});
