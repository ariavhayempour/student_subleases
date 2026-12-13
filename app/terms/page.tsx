import type { Metadata } from 'next';
import { AppLink } from '@/app/_components/app-link';
import { StaticPage } from '@/app/_components/static-page';
import { APP_NAME } from '@/lib/app-config';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: `The rules for using ${APP_NAME}.`,
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <StaticPage title="Terms of Use" lastUpdated="December 9, 2026">
      <p>
        These terms apply to everyone who uses {APP_NAME} (&quot;we&quot;, &quot;us&quot;). You
        agree to them when you create an account, and by using the site. If you do not agree, do not
        use the site.
      </p>

      <h2>Who can use {APP_NAME}</h2>
      <ul>
        <li>You must be at least 18 years old.</li>
        <li>You must be a current college or university student.</li>
        <li>
          {APP_NAME} is for students subleasing their own housing. Landlords, property managers,
          brokers, and anyone listing a place that is not their own may not post.
        </li>
        <li>
          One account per person. Keep your password private; you are responsible for your account.
        </li>
      </ul>

      <h2>Listings</h2>
      <ul>
        <li>
          Listings must be real, accurate, and for a place you currently live in or rent and have
          the right to sublease. Check your lease: many require the landlord&apos;s consent.
        </li>
        <li>
          New listings appear after a short review period. We may reject, hide, or remove any
          listing at our discretion, including after it has been approved.
        </li>
        <li>
          You keep ownership of what you post. You give us permission to store, display, and resize
          it on the site, and to show it in link previews, for as long as it is posted.
        </li>
      </ul>

      <h2>Fair housing</h2>
      <p>
        Listings and messages must follow federal, state, and local fair housing laws. Do not state
        a preference, limit, or requirement based on race, color, religion, sex, disability,
        familial status, national origin, or any other trait protected where the place is located
        (such as sexual orientation, gender identity, marital status, or source of income). The one
        exception is a gender preference for a place where the renter will share a kitchen,
        bathroom, or living space with you, which the law allows; the listing form offers it only
        then.
      </p>

      <h2>What is not allowed</h2>
      <ul>
        <li>Scams, fake listings, or listings for a place you cannot sublease.</li>
        <li>
          Asking for money, a deposit, or payment details before the renter has seen the place in
          person.
        </li>
        <li>Harassment, threats, hate speech, or spam, in listings or messages.</li>
        <li>Pretending to be someone else, or using someone else&apos;s account.</li>
        <li>
          Scraping the site, collecting other users&apos; information, or interfering with how the
          site works.
        </li>
      </ul>
      <p>
        We may suspend or ban accounts that break these rules. You can report listings, messages,
        and users from the site.
      </p>

      <h2>Copyright</h2>
      <p>
        Only post photos and text you own or have permission to use. If you believe something on{' '}
        {APP_NAME} infringes your copyright, send a notice through our{' '}
        <AppLink href="/contact">contact page</AppLink> that includes:
      </p>
      <ul>
        <li>
          your name, address, phone number, and email, and your physical or electronic signature;
        </li>
        <li>the work you believe was copied;</li>
        <li>a link to the listing or page where it appears;</li>
        <li>
          a statement that you believe in good faith the use is not authorized by the owner, its
          agent, or the law; and
        </li>
        <li>
          a statement, under penalty of perjury, that your notice is accurate and that you are the
          owner or authorized to act for the owner.
        </li>
      </ul>
      <p>
        We remove material named in a valid notice. If your material was removed and you believe it
        was a mistake, you can send a counter-notice through the same page. We end the accounts of
        users who repeatedly infringe.
      </p>

      <h2>Subleases are between you and the other student</h2>
      <p>
        {APP_NAME} is free and does not handle payments. We do not own, inspect, or manage any
        listed place, and we are not a party to any sublease or agreement you make. You are
        responsible for checking the place, the person, and your lease before you agree to anything.
        We are not affiliated with any university.
      </p>

      <h2>No warranty</h2>
      <p>
        The site is provided &quot;as is&quot;. We do not guarantee that listings are accurate, that
        the site will always be available, or that any sublease will work out. To the fullest extent
        the law allows, we are not liable for losses that come from using the site or from dealings
        between users. Some states do not allow certain warranties to be excluded or liability to be
        limited, so some of these limits may not apply to you.
      </p>

      <h2>Ending your account</h2>
      <p>
        You can delete your account at any time in your settings. We may suspend or end access for
        anyone who breaks these terms.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these terms. When we do, we will post the new version here and change the date
        at the top of this page. For a significant change, we will also tell you on the site or by
        email before it takes effect. Using the site after a change takes effect means you accept
        the new terms; if you do not, you can delete your account.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by the laws of the State of Wisconsin, except where the law of the
        state you live in gives you rights that cannot be waived.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? <AppLink href="/contact">Contact us</AppLink>. See also our{' '}
        <AppLink href="/privacy">Privacy Policy</AppLink>. {APP_NAME} is free: we charge no fees to
        post, browse, or message.
      </p>
      <p>
        California users: you may contact the Complaint Assistance Unit of the Division of Consumer
        Services of the California Department of Consumer Affairs in writing at 1625 North Market
        Blvd., Suite N 112, Sacramento, CA 95834, or by phone at (800) 952-5210.
      </p>
    </StaticPage>
  );
}
