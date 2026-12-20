import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/legal-page';

export const metadata: Metadata = {
  title: 'Privacy Policy · DevBrief AI',
  description: 'Privacy Policy for the DevBrief AI publishing dashboard.',
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 20, 2026">
      <section className="space-y-3">
        <h2>1. Who this policy covers</h2>
        <p>
          This policy describes how DevBrief AI handles data for the operator of this dashboard and
          for TikTok accounts that the operator connects.
        </p>
      </section>
      <section className="space-y-3">
        <h2>2. Data we process</h2>
        <ul>
          <li>News sources, article URLs, titles, and summaries used to prepare drafts.</li>
          <li>Draft text, generated images, and publish status for each selected platform.</li>
          <li>Operator settings, including selected AI providers. API keys stay on the server.</li>
          <li>
            TikTok account data needed to connect and publish: account identifier, display name,
            and authorization tokens after the operator approves Login Kit access.
          </li>
        </ul>
      </section>
      <section className="space-y-3">
        <h2>3. How TikTok data is used</h2>
        <p>
          TikTok Login Kit is used only to connect the operator&apos;s own TikTok account.
          Content Posting API is used only to publish a draft that the operator has reviewed and
          approved. DevBrief AI does not sell TikTok user data and does not post without that
          approval.
        </p>
      </section>
      <section className="space-y-3">
        <h2>4. Storage and sharing</h2>
        <p>
          Operational data is stored in the deployment database and on the API server. Publishing
          sends the approved post and media to the selected platform. AI providers receive only the
          article text and prompts needed to generate a draft.
        </p>
      </section>
      <section className="space-y-3">
        <h2>5. Retention and deletion</h2>
        <p>
          Sources, articles, and drafts remain until the operator deletes them. Disconnecting a
          TikTok account or removing stored tokens stops further publishing to that account.
        </p>
      </section>
      <section className="space-y-3">
        <h2>6. Contact</h2>
        <p>
          Privacy questions can be sent to the operator of this DevBrief AI deployment through the
          support channel used to run the dashboard.
        </p>
      </section>
    </LegalPage>
  );
}
