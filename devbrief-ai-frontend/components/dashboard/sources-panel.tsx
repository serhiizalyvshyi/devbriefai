'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Label } from '@/components/ui/label';
import type { NewsSource } from '@/lib/types';

const PAGE_SIZE = 6;

type SourcesPanelProps = {
  sources: NewsSource[];
  selectedSourceIds: string[];
  busy: string;
  onCreate: (input: { name: string; url: string; rssUrl: string }) => Promise<void> | void;
  onToggleSelect: (id: string) => void;
  onSelectAll: () => void;
  onSelectVisual: () => void;
  onSelectNone: () => void;
  onDelete: (id: string) => Promise<void> | void;
  onDeleteMany: (ids: string[]) => Promise<void> | void;
};

export function SourcesPanel({
  sources,
  selectedSourceIds,
  busy,
  onCreate,
  onToggleSelect,
  onSelectAll,
  onSelectVisual,
  onSelectNone,
  onDelete,
  onDeleteMany,
}: SourcesPanelProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [rssUrl, setRssUrl] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState<NewsSource | null>(null);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onCreate({ name: name.trim(), url: url.trim(), rssUrl: rssUrl.trim() });
    setName('');
    setUrl('');
    setRssUrl('');
  }

  const locked = Boolean(busy);
  const selected = new Set(selectedSourceIds);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter((source) => {
      const haystack = `${source.name} ${source.topic || ''} ${source.focus || ''} ${source.url} ${source.rssUrl || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [sources, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <section className="min-w-0 space-y-4">
      {sources.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {selectedSourceIds.length} selected · tick feeds for search or bulk delete
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={locked} onClick={onSelectVisual}>
              Select curated feeds ({sources.filter(source => source.topic).length})
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={locked} onClick={onSelectAll}>
              Select all
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={locked} onClick={onSelectNone}>
              Clear
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={locked || selectedSourceIds.length === 0}
              onClick={() => setBulkConfirmOpen(true)}
            >
              Delete selected ({selectedSourceIds.length})
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add source</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="source-name">Name</Label>
              <input
                id="source-name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="TechCrunch"
                className="h-10 w-full rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-url">Site URL</Label>
              <input
                id="source-url"
                required
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://techcrunch.com"
                className="h-10 w-full rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-rss">RSS URL</Label>
              <input
                id="source-rss"
                required
                type="url"
                value={rssUrl}
                onChange={(event) => setRssUrl(event.target.value)}
                placeholder="https://techcrunch.com/feed/"
                className="h-10 w-full rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="md:col-span-3">
              <Button type="submit" className="btn-cta" disabled={locked}>
                Add source
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {sources.length === 0 ? (
        <Card>
          <CardContent className="p-5 text-sm text-muted-foreground">
            No sources yet. Add an RSS feed to start.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="source-search">Search sources</Label>
              <input
                id="source-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="AI, Coding, Tech news, name or URL…"
                className="h-10 w-full max-w-md rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {filtered.length === 0
                ? 'No matches'
                : `Showing ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, filtered.length)} of ${filtered.length}`}
            </p>
          </div>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="p-5 text-sm text-muted-foreground">
                No sources match “{query.trim()}”.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                {pageItems.map((source) => {
                  const isSelected = selected.has(source.id);
                  const canSearch = Boolean(source.rssUrl);
                  return (
                    <Card
                      key={source.id}
                      className={source.enabled
                        ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/50'
                        : undefined}
                    >
                      <CardHeader>
                        <label className="flex cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-1 size-4 shrink-0 accent-accent"
                            checked={isSelected}
                            disabled={locked || !canSearch}
                            onChange={() => onToggleSelect(source.id)}
                          />
                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <CardTitle className="text-base">{source.name}</CardTitle>
                              {source.enabled && (
                                <Badge variant="success" className="gap-1.5 text-emerald-800">
                                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                                  Active
                                </Badge>
                              )}
                              {source.topic && <Badge variant="secondary">{source.topic}</Badge>}
                              {source.focus && <Badge variant="outline">Long reads</Badge>}
                              <Badge variant={isSelected ? 'secondary' : 'outline'}>
                                {isSelected ? 'selected' : 'skipped'}
                              </Badge>
                              {!canSearch && <Badge variant="warning">no RSS</Badge>}
                            </div>
                            {source.focus && <p className="text-sm">{source.focus}</p>}
                            <div className="space-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                              <p>
                                Site:{' '}
                                <a
                                  href={source.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-accent hover:underline"
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  {source.url}
                                </a>
                              </p>
                              {source.rssUrl && (
                                <p>
                                  RSS:{' '}
                                  <a
                                    href={source.rssUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-accent hover:underline"
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                    {source.rssUrl}
                                  </a>
                                </p>
                              )}
                            </div>
                          </div>
                        </label>
                      </CardHeader>
                      <CardFooter>
                        <Button
                          variant="destructive"
                          disabled={locked}
                          onClick={() => setPendingDelete(source)}
                        >
                          Delete
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-sm text-muted-foreground">
                    Page {currentPage} of {totalPages}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={locked || currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((n) => {
                        if (totalPages <= 7) return true;
                        return (
                          n === 1 ||
                          n === totalPages ||
                          Math.abs(n - currentPage) <= 1
                        );
                      })
                      .reduce<number[]>((acc, n, index, arr) => {
                        if (index > 0 && n - arr[index - 1] > 1) acc.push(-arr[index - 1]);
                        acc.push(n);
                        return acc;
                      }, [])
                      .map((n) =>
                        n < 0 ? (
                          <span key={`gap-${n}`} className="px-1 text-sm text-muted-foreground">
                            …
                          </span>
                        ) : (
                          <Button
                            key={n}
                            type="button"
                            variant={n === currentPage ? 'default' : 'secondary'}
                            size="sm"
                            className={n === currentPage ? 'btn-cta' : undefined}
                            disabled={locked}
                            onClick={() => setPage(n)}
                          >
                            {n}
                          </Button>
                        ),
                      )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={locked || currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete source?"
        description={
          pendingDelete
            ? `“${pendingDelete.name}” and its related articles will be permanently removed.`
            : ''
        }
        confirmLabel="Delete source"
        busy={locked}
        onConfirm={() => {
          if (pendingDelete) void onDelete(pendingDelete.id);
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={setBulkConfirmOpen}
        title="Delete selected sources?"
        description={`${selectedSourceIds.length} source(s) and their related articles will be permanently removed.`}
        confirmLabel={`Delete ${selectedSourceIds.length}`}
        busy={locked}
        onConfirm={() => {
          void onDeleteMany(selectedSourceIds);
        }}
      />
    </section>
  );
}
