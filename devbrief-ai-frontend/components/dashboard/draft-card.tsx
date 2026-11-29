'use client';

import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { mediaUrl } from '@/lib/media-url';
import type { Post, StillDuoSlide } from '@/lib/types';
import { cn } from '@/lib/utils';

function stillDuoSlides(post: Post): StillDuoSlide[] {
  const raw = post.carouselJson;
  if (!raw || typeof raw !== 'object' || !('slides' in raw) || !Array.isArray(raw.slides)) {
    return [];
  }
  const kind = 'kind' in raw ? String(raw.kind || '') : '';
  const slides = raw.slides as Array<Record<string, unknown>>;
  const duo = slides
    .map((slide) => {
      const role = String(slide.role || '');
      const imageUrl = String(slide.imageUrl || '').trim();
      if ((role !== 'hero' && role !== 'textFrame') || !imageUrl) return null;
      const page = Number(slide.page);
      return {
        role: role as StillDuoSlide['role'],
        imageUrl,
        ...(role === 'textFrame' && Number.isFinite(page) && page > 0 ? { page } : {}),
      };
    })
    .filter((slide): slide is StillDuoSlide => Boolean(slide));
  if (kind === 'STILL_DUO' || duo.length >= 2) return duo;
  return [];
}

function stillSlideLabel(slide: StillDuoSlide, slides: StillDuoSlide[]): string {
  if (slide.role === 'hero') return '1. Hero';
  const frames = slides.filter((s) => s.role === 'textFrame');
  const idx =
    slide.page ||
    Math.max(1, frames.findIndex((s) => s.imageUrl === slide.imageUrl) + 1);
  if (frames.length <= 1) return '2. Text frame';
  return `${idx + 1}. Text ${idx}/${frames.length}`;
}

type DraftCardProps = {
  post: Post;
  checked: boolean;
  busyAction: string;
  onToggleCheck: () => void;
  onChange: (patch: Partial<Post>) => void;
  onSave: () => void;
  onNewImage: () => void;
  onApprove: () => void;
  onUnapprove: () => void;
  onDelete: () => void;
};

function statusVariant(status: string) {
  if (status === 'APPROVED') return 'success' as const;
  if (status === 'PUBLISHED') return 'accent' as const;
  if (status === 'FAILED') return 'danger' as const;
  return 'default' as const;
}

function StableBusyButton({
  busy,
  disabled,
  className,
  variant,
  onClick,
  children,
}: {
  busy: boolean;
  disabled: boolean;
  className?: string;
  variant?: 'secondary' | 'destructive' | 'default';
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant={variant}
      className={cn('relative', className)}
      disabled={disabled}
      aria-busy={busy}
      onClick={onClick}
    >
      <span className={cn(busy && 'invisible')}>{children}</span>
      {busy && <Loader2 className="pointer-events-none absolute size-4 animate-spin" />}
    </Button>
  );
}

export function DraftCard({
  post,
  checked,
  busyAction,
  onToggleCheck,
  onChange,
  onSave,
  onNewImage,
  onApprove,
  onUnapprove,
  onDelete,
}: DraftCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const saveBusy = busyAction === 'save';
  const imageBusy = busyAction === 'image';
  const approveBusy = busyAction === 'approve';
  const rejectBusy = busyAction === 'reject';
  const deleteBusy = busyAction === 'delete-posts';
  const isApproved = post.status === 'APPROVED';

  return (
    <>
      <Card className={cn(checked && 'border-accent/40')}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[hsl(var(--accent))]"
              checked={checked}
              onChange={onToggleCheck}
              aria-label={`Select ${post.platform} draft`}
            />
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              <Badge variant="accent">{post.platform}</Badge>
              <Badge className="min-w-24 justify-center" variant={statusVariant(post.status)}>
                {post.status}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            className="min-h-40"
            value={post.content}
            onChange={(event) => onChange({ content: event.target.value })}
          />

          {post.platform !== 'TIKTOK' && (
            <div className="space-y-2">
              <Label htmlFor={`headline-${post.id}`}>On-image headline (lead with brand)</Label>
              <input
                id={`headline-${post.id}`}
                className="flex h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
                value={post.imageHeadline || ''}
                placeholder="e.g. Nvidia pauses SEA chip shipments"
                onChange={(event) => onChange({ imageHeadline: event.target.value })}
              />
            </div>
          )}

          {post.platform !== 'TIKTOK' && post.imagePrompt != null && (
            <div className="space-y-2">
              <Label htmlFor={`prompt-${post.id}`}>Image / design prompt</Label>
              <Textarea
                id={`prompt-${post.id}`}
                className="min-h-24"
                value={post.imagePrompt || ''}
                onChange={(event) => onChange({ imagePrompt: event.target.value })}
              />
            </div>
          )}

          {post.platform === 'TIKTOK' &&
          post.carouselJson &&
          'slides' in post.carouselJson &&
          !stillDuoSlides(post).length &&
          post.carouselJson.slides?.length ? (
            <div className="space-y-2">
              <Label>TikTok carousel (5 slides)</Label>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {post.carouselJson.slides.map((slide, index) => (
                  <div key={`${post.id}-slide-${index}`} className="w-36 shrink-0 space-y-1">
                    {'imageUrl' in slide && slide.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mediaUrl(slide.imageUrl)}
                        alt={`Slide ${index + 1}: ${'headline' in slide ? slide.headline : ''}`}
                        className="aspect-[9/16] w-full rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[9/16] w-full items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 text-xs text-muted-foreground">
                        Pending
                      </div>
                    )}
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {index + 1}. {'headline' in slide ? slide.headline : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : stillDuoSlides(post).length ? (
            <div className="space-y-2">
              <Label>Instagram slides (hero + text frame)</Label>
              <div className="flex flex-wrap gap-3">
                {stillDuoSlides(post).map((slide) => (
                  <div
                    key={`${post.id}-${slide.role}-${slide.page || 0}-${slide.imageUrl}`}
                    className="w-52 shrink-0 space-y-1"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaUrl(slide.imageUrl)}
                      alt={slide.role === 'hero' ? 'Hero still' : 'Text frame'}
                      className="aspect-square w-full rounded-xl border border-border object-cover bg-[#050c18]"
                    />
                    <p className="text-xs text-muted-foreground">
                      {stillSlideLabel(slide, stillDuoSlides(post))}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            post.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaUrl(post.imageUrl)}
                alt={`${post.platform} preview`}
                className="max-w-xs rounded-xl border border-border"
              />
            )
          )}

          {post.error && <p className="text-sm text-destructive">{post.error}</p>}
        </CardContent>
        <CardFooter className="flex flex-nowrap gap-2 overflow-x-auto">
          <StableBusyButton
            variant="secondary"
            busy={saveBusy}
            disabled={saveBusy}
            onClick={onSave}
          >
            Save edits
          </StableBusyButton>
          {(post.platform === 'INSTAGRAM' ||
            post.platform === 'TIKTOK' ||
            post.imagePrompt) && (
            <StableBusyButton
              variant="secondary"
              busy={imageBusy}
              disabled={imageBusy}
              onClick={onNewImage}
            >
              {post.platform === 'TIKTOK' ? 'New carousel' : 'New image'}
            </StableBusyButton>
          )}
          {isApproved ? (
            <StableBusyButton
              variant="secondary"
              busy={rejectBusy}
              disabled={rejectBusy}
              onClick={onUnapprove}
            >
              Unapprove
            </StableBusyButton>
          ) : (
            <StableBusyButton
              className="btn-cta"
              busy={approveBusy}
              disabled={approveBusy || post.status === 'PUBLISHED'}
              onClick={onApprove}
            >
              Approve for publish
            </StableBusyButton>
          )}
          <StableBusyButton
            variant="destructive"
            busy={deleteBusy}
            disabled={deleteBusy}
            onClick={() => setConfirmOpen(true)}
          >
            Delete
          </StableBusyButton>
        </CardFooter>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete draft?"
        description={`This ${post.platform} draft will be permanently removed.`}
        confirmLabel="Delete draft"
        busy={deleteBusy}
        onConfirm={onDelete}
      />
    </>
  );
}
