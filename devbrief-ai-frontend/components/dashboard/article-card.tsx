'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import type { Article } from '@/lib/types';
import { cn } from '@/lib/utils';

type ArticleCardProps = {
  article: Article;
  selected: boolean;
  checked: boolean;
  busy: string;
  generating: boolean;
  platformsSelected: boolean;
  onSelect: () => void;
  onToggleCheck: () => void;
  onScore: () => void;
  onGenerate: () => void;
  onDelete: () => void;
};

function statusVariant(status: string) {
  if (status === 'SELECTED') return 'accent' as const;
  if (status === 'REJECTED') return 'danger' as const;
  return 'default' as const;
}

export function ArticleCard({
  article,
  selected,
  checked,
  busy,
  generating,
  platformsSelected,
  onSelect,
  onToggleCheck,
  onScore,
  onGenerate,
  onDelete,
}: ArticleCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const generateDisabled = Boolean(busy) || !checked || !platformsSelected;
  const generateHint = !platformsSelected
    ? 'Select at least one platform above'
    : !checked
      ? 'Select the checkbox on this article to enable Generate posts'
      : undefined;

  return (
    <>
      <Card
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          'cursor-pointer transition-colors hover:border-accent/50',
          selected && 'border-accent ring-1 ring-accent',
          checked && 'border-accent/40',
        )}
      >
        <CardHeader>
          <div className="mb-2 flex flex-wrap items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-[hsl(var(--accent))]"
              checked={checked}
              disabled={Boolean(busy)}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                event.stopPropagation();
                onToggleCheck();
              }}
              aria-label={`Select ${article.title}`}
            />
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              <Badge variant="secondary">{article.source.name}</Badge>
              {article.publishedAt && (
                <time className="self-center text-xs text-muted-foreground" dateTime={article.publishedAt}>
                  {new Date(article.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </time>
              )}
              {article.imageCount != null && (
                <Badge variant={article.imageCount >= 6 ? 'success' : 'accent'}>{article.imageCount} article images</Badge>
              )}
              <Badge variant={statusVariant(article.status)}>{article.status}</Badge>
              {article.relevanceScore != null && (
                <Badge variant="outline">Score {article.relevanceScore}</Badge>
              )}
            </div>
          </div>
          <CardTitle className="text-lg">{article.title}</CardTitle>
          {article.summary && (
            <CardDescription className="line-clamp-3">{article.summary.slice(0, 180)}</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <a
            href={article.url}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="text-sm text-accent hover:underline"
          >
            Original ↗
          </a>
        </CardContent>
        <CardFooter onClick={(event) => event.stopPropagation()} className="flex-wrap gap-2">
          <Button variant="secondary" disabled={Boolean(busy)} onClick={onScore}>
            AI score
          </Button>
          <span
            className="inline-flex"
            title={generateHint}
            onClick={(event) => event.stopPropagation()}
          >
            <Button className="btn-cta" disabled={generateDisabled} onClick={onGenerate}>
              {generating ? (
                <>
                  <Loader2 className="animate-spin" />
                  Generating…
                </>
              ) : (
                'Generate posts'
              )}
            </Button>
          </span>
          <Button variant="destructive" disabled={Boolean(busy)} onClick={() => setConfirmOpen(true)}>
            Delete
          </Button>
        </CardFooter>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete article?"
        description={`“${article.title}” will be removed from the queue. This cannot be undone.`}
        confirmLabel="Delete article"
        busy={Boolean(busy)}
        onConfirm={onDelete}
      />
    </>
  );
}
