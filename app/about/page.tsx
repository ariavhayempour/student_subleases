import type { Metadata } from 'next';
import { AppLink } from '@/app/_components/app-link';
import { StaticPage } from '@/app/_components/static-page';
import { APP_NAME } from '@/lib/app-config';
import { SAFETY_NOTICE } from '@/lib/messaging-options';

export const metadata: Metadata = {
  title: 'About',
  description: `How ${APP_NAME} works: students sublease their own place to other students, for free.`,
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  return (
    <StaticPage title={`About ${APP_NAME}`}>
      <p>
        {APP_NAME} is a free place for college students to sublease their own apartment, house, or
        room to other students, and to find a sublease near campus. It is for students only: not
        landlords or property managers.
      </p>

      <h2>How it works</h2>
      <ul>
        <li>
          Hosts post their place with photos, dates, and rent. New listings go live after a short
          review period.
        </li>
        <li>
          Renters browse by school, filter by price, dates, and more, and see listings on a map.
        </li>
        <li>
          Renters message hosts on the site. The host decides whether to share the exact unit number
          with each person, and can take it back.
        </li>
        <li>When the place is taken, the host marks the listing taken and it comes down.</li>
      </ul>

      <h2>Staying safe</h2>
      <ul>
        <li>{SAFETY_NOTICE}</li>
        <li>
          Check that your lease allows subleasing. Many leases need the landlord&apos;s written
          consent.
        </li>
        <li>Put the sublease in writing before you move in or hand over keys.</li>
        <li>Report listings, messages, or users that seem wrong.</li>
      </ul>

      <h2>The fine print</h2>
      <p>
        {APP_NAME} is free and has no ads. We are not affiliated with any university, and we are not
        a party to any sublease made through the site. Read our{' '}
        <AppLink href="/terms">Terms</AppLink> and <AppLink href="/privacy">Privacy Policy</AppLink>
        , or <AppLink href="/contact">contact us</AppLink>.
      </p>
    </StaticPage>
  );
}
