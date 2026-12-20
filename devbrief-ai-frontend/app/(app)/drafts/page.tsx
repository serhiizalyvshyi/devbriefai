'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { DraftCard } from '@/components/dashboard/draft-card';
import { PlatformPicker } from '@/components/dashboard/platform-picker';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBanners } from '@/components/layout/status-banners';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useDashboard } from '@/features/dashboard/dashboard-context';
import type { Post } from '@/lib/types';
import { cn } from '@/lib/utils';

function groupPosts(posts: Post[]) {
  const map = new Map<string, { title: string; posts: Post[] }>();
  for (const post of posts) {
    const key = post.articleId;
    const existing = map.get(key);
    if (existing) {
      existing.posts.push(post);
    } else {
      map.set(key, { title: post.article.title, posts: [post] });
    }
  }
  return Array.from(map.entries());
}

export default function DraftsPage() {
  const dashboard = useDashboard();
  const groups = groupPosts(dashboard.posts);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  const postIds = useMemo(() => dashboard.posts.filter(post => post.status !== 'PUBLISHING').map(post => post.id), [dashboard.posts]);

  useEffect(() => {
    setCheckedIds((prev) => prev.filter((id) => postIds.includes(id)));
  }, [postIds]);

  const allChecked = postIds.length > 0 && checkedIds.length === postIds.length;

  const checkedApproveIds = useMemo(
    () =>
      dashboard.posts
        .filter(
          (post) =>
            checkedIds.includes(post.id) &&
            (post.status === 'DRAFT' || post.status === 'FAILED'),
        )
        .map((post) => post.id),
    [checkedIds, dashboard.posts],
  );

  const checkedUnapproveIds = useMemo(
    () =>
      dashboard.posts
        .filter((post) => checkedIds.includes(post.id) && post.status === 'APPROVED')
        .map((post) => post.id),
    [checkedIds, dashboard.posts],
  );

  function toggleCheck(id: string) {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAll() {
    setCheckedIds(allChecked ? [] : postIds);
  }

  function scrollToPublish() {
    document
      .getElementById('publish-approved')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 3"
        title="Drafts"
        description="Publish approved drafts together. TikTok requires a separate review and confirmation on each card."
        actions={
          <>
            <Link href="/articles" className={cn(buttonVariants({ variant: 'secondary' }))}>
              Back to Articles
            </Link>
            <Button
              id="publish-approved"
              className="btn-cta"
              disabled={
                (Boolean(dashboard.busy) && !dashboard.busyPostId) || dashboard.batchCount === 0
              }
              onClick={() => void dashboard.publishApproved()}
            >
              Publish approved
              {dashboard.batchCount > 0 ? ` (${dashboard.batchCount})` : ''}
            </Button>
          </>
        }
      />

      <StatusBanners
        busy={dashboard.busyPostId ? '' : dashboard.busy}
        hint={dashboard.hint}
        error={dashboard.error}
      />

      {groups.length > 0 && (
        <Card id="regenerate-settings" className="mb-6">
          <CardHeader>
            <CardTitle className="text-base">Regenerate settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <PlatformPicker
              selected={dashboard.selectedPlatforms}
              disabled={Boolean(dashboard.busy) && !dashboard.busyPostId}
              onToggle={dashboard.togglePlatform}
            />
            <div className="space-y-2">
              <Label htmlFor="editor-notes">Tone, layout, audience</Label>
              <Textarea
                id="editor-notes"
                value={dashboard.editorNotes}
                onChange={(event) => dashboard.setEditorNotes(event.target.value)}
                placeholder="e.g. Shorter Telegram version, bolder headline"
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Choose platforms and notes here, then press Regenerate on the article below.
            </p>
          </CardContent>
        </Card>
      )}

      {groups.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              No pending drafts. Open Articles to create more.
            </p>
            <Link href="/articles" className={cn(buttonVariants(), 'btn-cta')}>
              Open Articles
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {checkedIds.length} selected · tick drafts to approve or delete several at once
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={Boolean(dashboard.busy) && !dashboard.busyPostId}
                onClick={toggleAll}
              >
                {allChecked ? 'Clear' : 'Select all'}
              </Button>
              <Button
                type="button"
                className="btn-cta"
                size="sm"
                disabled={
                  (Boolean(dashboard.busy) && !dashboard.busyPostId) ||
                  checkedApproveIds.length === 0
                }
                onClick={() => {
                  void (async () => {
                    const ok = await dashboard.approvePosts(checkedApproveIds);
                    if (!ok) return;
                    setCheckedIds((prev) => prev.filter((id) => !checkedApproveIds.includes(id)));
                    scrollToPublish();
                  })();
                }}
              >
                Approve selected ({checkedApproveIds.length})
              </Button>
              <Button
                type="button"
                className="btn-cta"
                size="sm"
                disabled={
                  (Boolean(dashboard.busy) && !dashboard.busyPostId) ||
                  dashboard.posts.filter(
                    (post) => post.status === 'DRAFT' || post.status === 'FAILED',
                  ).length === 0
                }
                onClick={() => {
                  const ids = dashboard.posts
                    .filter((post) => post.status === 'DRAFT' || post.status === 'FAILED')
                    .map((post) => post.id);
                  void (async () => {
                    const ok = await dashboard.approvePosts(ids);
                    if (!ok) return;
                    scrollToPublish();
                  })();
                }}
              >
                Approve all
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={
                  (Boolean(dashboard.busy) && !dashboard.busyPostId) ||
                  checkedUnapproveIds.length === 0
                }
                onClick={() => {
                  void (async () => {
                    const ok = await dashboard.rejectPosts(checkedUnapproveIds);
                    if (!ok) return;
                    setCheckedIds((prev) => prev.filter((id) => !checkedUnapproveIds.includes(id)));
                  })();
                }}
              >
                Unapprove selected ({checkedUnapproveIds.length})
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={
                  (Boolean(dashboard.busy) && !dashboard.busyPostId) ||
                  dashboard.approvedCount === 0
                }
                onClick={() => {
                  const ids = dashboard.posts
                    .filter((post) => post.status === 'APPROVED')
                    .map((post) => post.id);
                  void dashboard.rejectPosts(ids);
                }}
              >
                Unapprove all
                {dashboard.approvedCount > 0 ? ` (${dashboard.approvedCount})` : ''}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={
                  (Boolean(dashboard.busy) && !dashboard.busyPostId) || checkedIds.length === 0
                }
                onClick={() => setBulkConfirmOpen(true)}
              >
                Delete selected ({checkedIds.length})
              </Button>
            </div>
          </div>

          {groups.map(([articleId, group]) => (
            <section key={articleId} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{group.title}</h2>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={
                    (Boolean(dashboard.busy) && !dashboard.busyPostId) ||
                    dashboard.selectedPlatforms.length === 0
                  }
                  title={
                    dashboard.selectedPlatforms.length === 0
                      ? 'Select at least one platform in Regenerate settings'
                      : undefined
                  }
                  onClick={() => {
                    dashboard.setSelectedArticleId(articleId);
                    void dashboard.generateForArticle(articleId);
                  }}
                >
                  Regenerate
                </Button>
              </div>
              <div className="flex flex-col gap-3">
                {group.posts.map((post) => (
                  <DraftCard
                    key={post.id}
                    post={post}
                    checked={checkedIds.includes(post.id)}
                    busyAction={dashboard.busyPostId === post.id ? dashboard.busy : ''}
                    onToggleCheck={() => toggleCheck(post.id)}
                    onChange={(patch) => dashboard.updateLocalPost(post.id, patch)}
                    onSave={(audio) => dashboard.savePost(post, undefined, audio)}
                    saveError={dashboard.error}
                    onFormat={(format) => void dashboard.savePost(post, format)}
                    onNewImage={() =>
                      void dashboard.regenerateImage(post.id, post.imagePrompt || undefined)
                    }
                    onApprove={() => {
                      void (async () => {
                        const ok = await dashboard.approvePost(post.id);
                        if (!ok || post.platform === 'TIKTOK') return;
                        document
                          .getElementById('publish-approved')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      })();
                    }}
                    onUnapprove={() => void dashboard.rejectPost(post.id)}
                    onDelete={() => void dashboard.deletePost(post.id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={setBulkConfirmOpen}
        title="Delete selected drafts?"
        description={`${checkedIds.length} draft(s) will be permanently removed.`}
        confirmLabel={`Delete ${checkedIds.length}`}
        busy={Boolean(dashboard.busy) && !dashboard.busyPostId}
        onConfirm={() => {
          const ids = [...checkedIds];
          setCheckedIds([]);
          void dashboard.deletePosts(ids);
        }}
      />
    </div>
  );
}
