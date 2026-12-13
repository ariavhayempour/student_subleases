import type { Metadata } from 'next';
import { AppLink } from '@/app/_components/app-link';
import { StaticPage } from '@/app/_components/static-page';
import { APP_NAME } from '@/lib/app-config';
import { DELETED_USER_LABEL } from '@/lib/messaging-options';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: `What ${APP_NAME} collects, who can see it, and how to delete it.`,
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <StaticPage title="Privacy Policy" lastUpdated="December 11, 2026">
      <p>
        This policy explains what {APP_NAME} collects, who can see it, and how you can delete it. We
        do not sell your information, show ads, or use advertising trackers.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account:</strong> your first and last name, email address, and password. New
          accounts must sign up with a school email at a school we serve; it sets your home school,
          and no one else sees it. Your password is handled by our sign-in provider; we never see
          it.
        </li>
        <li>
          <strong>School:</strong> the home school set by your school email (or chosen, for accounts
          made before school emails were required).
        </li>
        <li>
          <strong>Listings:</strong> what you post, including the address, dates, rent, details, and
          photos.
        </li>
        <li>
          <strong>Messages:</strong> the messages you send and receive on the site.
        </li>
        <li>
          <strong>Activity on the site:</strong> listings you save, users you block, and reports you
          make.
        </li>
        <li>
          <strong>Contact form:</strong> the name, email address, and message you send us.
        </li>
        <li>
          <strong>Technical:</strong> cookies that keep you signed in, error reports (with your
          account ID and the page you were on) when something breaks, and anonymous visit statistics
          (pages viewed, referrer, country, operating system, browser, and device type; no cookies).
        </li>
      </ul>

      <h2>Who can see what</h2>
      <ul>
        <li>
          Your display name (first name and last initial; never your full last name) and the month
          you joined appear on your listings only to signed-in students at the listing&apos;s
          school. People you message also see your display name. No one sees your email address.
        </li>
        <li>
          Public listings show the street address, map location, photos, and details to anyone,
          signed in or not. The unit number is shown only to a user the host chooses to share it
          with in their conversation, and the host can stop sharing it at any time.
        </li>
        <li>
          When you upload a photo, we remove its location data and other camera metadata before
          anyone can see it.
        </li>
        <li>
          Listing pages are excluded from search engines. When a listing link is shared, the preview
          shows its title, price, and cover photo, but never the unit number.
        </li>
        <li>
          Messages are visible to you and the other person in the conversation. Site staff may
          review messages to investigate reports and enforce our{' '}
          <AppLink href="/terms">Terms</AppLink>; every such review is logged.
        </li>
        <li>
          Site staff can see everything in your account to review listings and handle reports.
        </li>
      </ul>

      <h2>Who we share it with</h2>
      <p>We do not sell your information or share it for advertising. We share it only with:</p>
      <ul>
        <li>
          <strong>Other users and the public,</strong> as described above.
        </li>
        <li>
          <strong>Service providers</strong> that run the site for us: website hosting and visit
          statistics, sign-in and account management, database and photo storage, live message
          delivery, maps and address search, error reporting, contact form delivery, and spam
          protection on the contact form.
        </li>
        <li>
          <strong>Authorities or others when the law requires it,</strong> or when we need to
          protect someone&apos;s safety or enforce our <AppLink href="/terms">Terms</AppLink>.
        </li>
      </ul>

      <h2>Tracking across websites</h2>
      <p>
        We do not track you across other websites, and we do not allow advertising networks on the
        site. The maps, the address search, and the spam check on the contact form load from the
        companies that provide them. Those companies receive your IP address and browser details and
        may collect information about your activity under their own privacy policies. Because we do
        not track you across websites, the site works the same whether or not your browser sends a
        &quot;Do Not Track&quot; signal.
      </p>

      <h2>Updating your information</h2>
      <p>
        You can update your account details from Profile in your settings, and edit your listings at
        any time. To correct anything else, <AppLink href="/contact">contact us</AppLink>.
      </p>

      <h2>Deleting your account</h2>
      <p>
        You can delete your account at any time in your settings. Deleting it permanently removes
        your account, your listings and their photos, the listings you saved, and your blocks. We
        keep a one-way fingerprint of your school email to spot repeat sign-ups; we do not keep the
        address itself.
      </p>
      <ul>
        <li>
          Your messages stay visible to the other person in each conversation, shown as from &quot;
          {DELETED_USER_LABEL}&quot;.
        </li>
        <li>
          Reports you made, reports about you, and our moderation records are kept so we can keep
          the site safe.
        </li>
        <li>Copies may remain in backups for a limited time before they are overwritten.</li>
      </ul>

      <h2>Age</h2>
      <p>
        {APP_NAME} is for people 18 and older. We do not knowingly collect information from anyone
        younger.
      </p>

      <h2>Changes</h2>
      <p>We may update this policy. When we do, we will change the date at the top of this page.</p>

      <h2>Contact</h2>
      <p>
        Questions or requests about your information? <AppLink href="/contact">Contact us</AppLink>.
      </p>
    </StaticPage>
  );
}
