'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArticleCard } from '@/components/dashboard/article-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { Article } from '@/lib/types';

type ArticleListProps = {
  articles: Article[];
  selectedArticleId: string | null;
  busy: string;
  busyArticleId: string | null;
  platformsSelected: boolean;
  onSelect: (id: string) => void;
  onScore: (id: string) => void;
  onGenerate: (id: string) => void;
  onDelete: (id: string) => void;
  onDeleteMany: (ids: string[]) => void;
};

export function ArticleList({
  articles,
  selectedArticleId,
  busy,
  busyArticleId,
  platformsSelected,
  onSelect,
  onScore,
  onGenerate,
  onDelete,
  onDeleteMany,
}: ArticleListProps) {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  const articleIds = useMemo(() => articles.map((article) => article.id), [articles]);

  useEffect(() => {
    setCheckedIds((prev) => prev.filter((id) => articleIds.includes(id)));
  }, [articleIds]);

  const allChecked = articles.length > 0 && checkedIds.length === articles.length;

  function toggleCheck(id: string) {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAll() {
    setCheckedIds(allChecked ? [] : articles.map((article) => article.id));
  }

  return (
    <section className="min-w-0 space-y-4">
      {articles.length === 0 ? (
        <Card>
          <CardContent className="p-5 text-sm text-muted-foreground">
            Select sources, then Reload articles — up to 5 unused stories. Refresh keeps the same queue.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {checkedIds.length} selected · tick articles to delete several at once
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={Boolean(busy)} onClick={toggleAll}>
                {allChecked ? 'Clear' : 'Select all'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={Boolean(busy) || checkedIds.length === 0}
                onClick={() => setBulkConfirmOpen(true)}
              >
                Delete selected ({checkedIds.length})
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {articles.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                selected={selectedArticleId === article.id}
                checked={checkedIds.includes(article.id)}
                busy={busy}
                generating={busy === 'generate' && busyArticleId === article.id}
                platformsSelected={platformsSelected}
                onSelect={() => onSelect(article.id)}
                onToggleCheck={() => toggleCheck(article.id)}
                onScore={() => onScore(article.id)}
                onGenerate={() => onGenerate(article.id)}
                onDelete={() => onDelete(article.id)}
              />
            ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={setBulkConfirmOpen}
        title="Delete selected articles?"
        description={`${checkedIds.length} article(s) will be permanently removed from the queue.`}
        confirmLabel={`Delete ${checkedIds.length}`}
        busy={Boolean(busy)}
        onConfirm={() => {
          const ids = [...checkedIds];
          setCheckedIds([]);
          onDeleteMany(ids);
        }}
      />
    </section>
  );
}
