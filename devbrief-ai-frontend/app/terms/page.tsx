import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/legal-page';

export const metadata: Metadata = {
  title: 'Terms of Service · DevBrief AI',
  description: 'Terms of Service for the DevBrief AI publishing dashboard.',
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="December 20, 2026">
      <section className="space-y-3">
        <h2>1. Service</h2>
        <p>
          DevBrief AI is a private operator dashboard. It collects developer news from selected
          sources, prepares draft posts, and publishes approved drafts to connected channels,
          including Telegram, Threads, Instagram, and TikTok.
        </p>
      </section>
      <section className="space-y-3">
        <h2>2. Operator use</h2>
        <p>
          The dashboard is intended for the operator who runs this deployment. Access is limited to
          that operator. You are responsible for the sources you add, the drafts you approve, and
          the accounts you connect.
        </p>
      </section>
      <section className="space-y-3">
        <h2>3. Connected platforms</h2>
        <p>
          When you connect a TikTok account, DevBrief AI uses TikTok Login Kit to identify the
          authorized account and Content Posting API to publish a photo or video post only after
          you approve the draft. Publishing follows the rules of the connected platform.
        </p>
      </section>
      <section className="space-y-3">
        <h2>4. Content</h2>
        <p>
          Drafts are generated from the source article and your notes. You must review each draft
          before approval. Do not publish content you do not have the right to share, or content
          that violates platform rules.
        </p>
      </section>
      <section className="space-y-3">
        <h2>5. Availability</h2>
        <p>
          The service depends on third-party APIs, hosting, and news sources. Features may change
          or pause when a provider is unavailable. AI generation and publishing can incur provider
          costs for the operator.
        </p>
      </section>
      <section className="space-y-3">
        <h2>6. Contact</h2>
        <p>
          Questions about these terms can be sent to the operator of this DevBrief AI deployment
          through the support channel used to run the dashboard.
        </p>
      </section>
    </LegalPage>
  );
}
