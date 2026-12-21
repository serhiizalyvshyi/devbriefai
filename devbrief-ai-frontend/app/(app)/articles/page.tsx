'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArticleList } from '@/components/dashboard/article-list';
import { PlatformPicker } from '@/components/dashboard/platform-picker';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBanners } from '@/components/layout/status-banners';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useDashboard } from '@/features/dashboard/dashboard-context';
import { cn } from '@/lib/utils';

export default function ArticlesPage() {
  const dashboard = useDashboard();
  const router = useRouter();
  const selectedCount = dashboard.selectedSourceIds.length;
  const [longOnly, setLongOnly] = useState(false);

  async function handleGenerate(id: string) {
    const ok = await dashboard.generateForArticle(id);
    if (ok) router.push('/drafts');
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 2"
        title="Articles"
        description="Reload unused stories from selected sources, score them, then generate drafts."
        actions={
          <>
            <Link
              href="/sources"
              className={cn(buttonVariants({ variant: 'secondary' }), 'whitespace-nowrap')}
            >
              Sources
              {selectedCount > 0 && (
                <Badge variant="outline" className="ml-1.5">
                  {selectedCount}
                </Badge>
              )}
            </Link>
            <Button
              className="btn-cta whitespace-nowrap"
              disabled={Boolean(dashboard.busy)}
              onClick={() => void dashboard.reloadArticles(longOnly && dashboard.selectedPlatforms.includes('INSTAGRAM'))}
            >
              Reload articles
            </Button>
          </>
        }
      />

      <StatusBanners busy={dashboard.busy} hint={dashboard.hint} error={dashboard.error} />

      {selectedCount === 0 && (
        <Card className="mb-6">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              No sources selected. Pick at least one feed before reloading.
            </p>
            <Link href="/sources" className={cn(buttonVariants(), 'btn-cta')}>
              Open Sources
            </Link>
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardContent className="p-5">
          <PlatformPicker
            selected={dashboard.selectedPlatforms}
            disabled={Boolean(dashboard.busy)}
            onToggle={dashboard.togglePlatform}
          />
          {dashboard.selectedPlatforms.includes('INSTAGRAM') && (
            <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-accent" checked={longOnly}
                disabled={Boolean(dashboard.busy)} onChange={event => setLongOnly(event.target.checked)} />
              <span>Only load stories with 6+ article images
                <span className="mt-1 block text-xs text-muted-foreground">
                  Reload articles to apply. Instagram uses up to 8 distinct images that match the story.
                </span>
              </span>
            </label>
          )}
          {dashboard.selectedPlatforms.includes('INSTAGRAM') && (
            <p className="mt-3 text-sm text-muted-foreground">
              Instagram targets 70% swipeable video carousels and 30% Reels.
              Technical guides favor carousels and major announcements favor Reels. Change the format in Drafts.
            </p>
          )}
          {dashboard.selectedPlatforms.length === 0 && (
            <p className="mt-3 text-sm text-destructive">
              Select at least one platform before generating drafts.
            </p>
          )}
        </CardContent>
      </Card>

      <ArticleList
        articles={dashboard.articles}
        selectedArticleId={dashboard.selectedArticleId}
        busy={dashboard.busy}
        busyArticleId={dashboard.busyArticleId}
        platformsSelected={dashboard.selectedPlatforms.length > 0}
        onSelect={dashboard.setSelectedArticleId}
        onScore={dashboard.scoreArticle}
        onGenerate={handleGenerate}
        onDelete={dashboard.deleteArticle}
        onDeleteMany={dashboard.deleteArticles}
      />
    </div>
  );
}
