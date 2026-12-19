'use client';

import Link from 'next/link';
import { SourcesPanel } from '@/components/dashboard/sources-panel';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBanners } from '@/components/layout/status-banners';
import { buttonVariants } from '@/components/ui/button';
import { useDashboard } from '@/features/dashboard/dashboard-context';
import { cn } from '@/lib/utils';

export default function SourcesPage() {
  const dashboard = useDashboard();

  return (
    <div>
      <PageHeader
        eyebrow="Step 1"
        title="Sources"
        description="Start with feeds that publish screenshots, diagrams and charts, or choose your own. Reload Articles to apply your selection."
        actions={
          <Link href="/articles" className={cn(buttonVariants(), 'btn-cta')}>
            Continue to Articles
          </Link>
        }
      />
      <StatusBanners busy={dashboard.busy} hint={dashboard.hint} error={dashboard.error} />
      <SourcesPanel
        sources={dashboard.sources}
        selectedSourceIds={dashboard.selectedSourceIds}
        busy={dashboard.busy}
        onCreate={dashboard.createSource}
        onToggleSelect={dashboard.toggleSelectSource}
        onSelectAll={dashboard.selectAllSources}
        onSelectVisual={dashboard.selectVisualSources}
          onSelectNone={dashboard.selectNoSources}
          onDelete={dashboard.deleteSource}
          onDeleteMany={dashboard.deleteSources}
        />
    </div>
  );
}
