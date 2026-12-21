'use client';

import { useState, type ReactNode } from 'react';
import { Images, Clapperboard, GalleryHorizontalEnd, Loader2, Eye, Music2 } from 'lucide-react';
import { PostPreview } from './post-preview';
import { TikTokDirectPost } from './tiktok-direct-post';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { mediaUrl } from '@/lib/media-url';
import type { AudioChoice, InstagramFormat, Post, StillDuoSlide } from '@/lib/types';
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
      if (!['hero', 'textFrame', 'cta'].includes(role) || !imageUrl) return null;
      const page = Number(slide.page);
      const illustration = slide.illustration as { description?: unknown } | undefined;
      return {
        role: role as StillDuoSlide['role'],
        imageUrl,
        ...(typeof slide.videoUrl === 'string' ? { videoUrl: slide.videoUrl } : {}),
        ...(typeof illustration?.description === 'string'
          ? { illustration: { description: illustration.description } }
          : {}),
        ...(role === 'textFrame' && Number.isFinite(page) && page > 0 ? { page } : {}),
      };
    })
    .filter((slide): slide is StillDuoSlide => Boolean(slide));
  if (kind === 'STILL_DUO' || duo.length >= 2) return duo;
  return [];
}

function stillSlideLabel(slide: StillDuoSlide, slides: StillDuoSlide[]): string {
  if (slide.role === 'hero') return '1. Cover';
  if (slide.role === 'cta') return `${slides.length}. Closing slide`;
  const frames = slides.filter((s) => s.role === 'textFrame');
  const idx =
    slide.page ||
    Math.max(1, frames.findIndex((s) => s.imageUrl === slide.imageUrl) + 1);
  return `${idx + 1}. ${slide.illustration ? 'Article image + text' : 'Text'}`;
}

type DraftCardProps = {
  post: Post;
  checked: boolean;
  busyAction: string;
  onToggleCheck: () => void;
  onChange: (patch: Partial<Post>) => void;
  onSave: (audio?: AudioChoice | null) => Promise<boolean>;
  saveError: string;
  onFormat: (format: InstagramFormat) => void;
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
  saveError,
  onFormat,
  onNewImage,
  onApprove,
  onUnapprove,
  onDelete,
}: DraftCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const saveBusy = busyAction === 'save';
  const imageBusy = busyAction === 'image';
  const approveBusy = busyAction === 'approve';
  const rejectBusy = busyAction === 'reject';
  const deleteBusy = busyAction === 'delete-posts';
  const isApproved = post.status === 'APPROVED';
  const sending = post.platform === 'TIKTOK' && post.status === 'PUBLISHING';
  const locked = post.platform === 'TIKTOK' && (isApproved || sending);
  const stillSlides = stillDuoSlides(post);
  const carousel = post.carouselJson && 'kind' in post.carouselJson ? post.carouselJson : null;
  const format = carousel?.format ?? 'photos';
  const canAnimate = post.platform === 'INSTAGRAM' && stillSlides.some(s => s.role === 'cta') &&
    stillSlides.filter(s => s.illustration).length >= 2;
  const rendering = ['videos', 'reel', 'photos'].includes(busyAction) ||
    (format !== 'photos' && (saveBusy || imageBusy));
  const editable = ['DRAFT', 'FAILED'].includes(post.status);
  const audio = format === 'reel' ? carousel?.reelAudio : undefined;

  async function openPreview() {
    if (post.hasLocalEdits && editable && !await onSave()) return;
    setPreviewOpen(true);
  }

  return (
    <>
      <Card className={cn(checked && 'border-accent/40')}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[hsl(var(--accent))]"
              checked={checked}
              disabled={sending}
              onChange={onToggleCheck}
              aria-label={`Select ${post.platform} draft`}
            />
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              <Badge variant="accent">{post.platform}</Badge>
              <Badge className="min-w-24 justify-center" variant={statusVariant(post.status)}>
                {post.status}
              </Badge>
            </div>
            <Button variant="outline" size="sm" disabled={Boolean(busyAction)} onClick={() => void openPreview()}>
              {format === 'reel' ? <Music2 /> : <Eye />}
              {post.hasLocalEdits && editable ? 'Save & preview' : format === 'reel' && editable ? 'Music & preview' : 'Preview post'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            disabled={rendering || locked}
            className="min-h-40"
            value={post.content}
            onChange={(event) => onChange({ content: event.target.value })}
          />
          {post.platform === 'INSTAGRAM' && (
            <p className="text-xs text-muted-foreground">
              Put the hook first, then write each point on a new line as
              {' '}<span className="font-medium">• Short heading - Explanation</span>.
              Use 2–8 points with distinct article images. The cover and closing card are added separately.
            </p>
          )}

          {post.platform !== 'TIKTOK' && (
            <div className="space-y-2">
              <Label htmlFor={`headline-${post.id}`}>On-image headline (lead with brand)</Label>
              <input
                id={`headline-${post.id}`}
                disabled={rendering}
                className="flex h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
                value={post.imageHeadline || ''}
                placeholder="e.g. Nvidia pauses SEA chip shipments"
                onChange={(event) => onChange({ imageHeadline: event.target.value })}
              />
            </div>
          )}

          {post.platform !== 'TIKTOK' && post.platform !== 'INSTAGRAM' && post.imagePrompt != null && (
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
          !stillSlides.length &&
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
          ) : stillSlides.length ? (
            <div className="space-y-2">
              <Label>{format === 'reel' ? 'Instagram Reel · 9:16' :
                format === 'videos' ? 'Video carousel · 4:5' : canAnimate ? 'Photo carousel · 4:5' : 'Instagram carousel'}</Label>
              {canAnimate && (
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Instagram publishing format">
                    {([
                      ['photos', 'Photos', Images],
                      ['videos', 'Video carousel', GalleryHorizontalEnd],
                      ['reel', 'Reel 9:16', Clapperboard],
                    ] as const).map(([value, label, Icon]) => (
                      <Button
                        key={value}
                        size="sm"
                        variant={format === value ? 'default' : 'outline'}
                        aria-pressed={format === value}
                        disabled={Boolean(busyAction) || !['DRAFT', 'FAILED'].includes(post.status)}
                        onClick={() => { if (value !== format) onFormat(value); }}
                      >
                        {busyAction === value ? <Loader2 className="animate-spin" /> : <Icon />}
                        {label}
                      </Button>
                    ))}
                  </div>
                  <p role="status" className="text-xs text-muted-foreground">
                    {rendering ? 'Preparing your slides…' : isApproved ? 'Unapprove to change the format.' :
                      'Changing the format saves your edits. Each slide lasts 5 seconds. Music is available for Reels.'}
                  </p>
                </div>
              )}
              {format === 'reel' && carousel?.reelUrl ? (
                <div className="max-w-xs space-y-2">
                  {audio ? (
                    <button className="flex w-full items-center gap-3 rounded-xl bg-secondary p-3 text-left"
                      disabled={Boolean(busyAction)} onClick={() => void openPreview()}>
                      <img src={mediaUrl(stillSlides[0].imageUrl)} className="w-20 rounded-lg" alt="Reel cover" />
                      <span className="min-w-0 text-sm">
                        <span className="block truncate font-semibold">{audio.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{audio.artist} · {audio.volume}%</span>
                        <span className="mt-2 block text-accent">Preview with audio</span>
                      </span>
                    </button>
                  ) : !previewOpen && <video controls playsInline preload="metadata" src={mediaUrl(carousel.reelUrl)}
                    aria-label="Instagram Reel" className="aspect-[9/16] w-full rounded-xl bg-black" />}
                  <a className="text-xs text-accent hover:underline" href={mediaUrl(carousel.reelUrl)}
                    target="_blank" rel="noopener noreferrer">Open silent MP4 · {stillSlides.length * 5}s</a>
                </div>
              ) : (
              <div className="flex flex-wrap gap-3">
                {stillSlides.map((slide) => format === 'videos' && slide.videoUrl ? (
                  <div key={slide.videoUrl} className="w-60 max-w-full space-y-1">
                    <video controls playsInline preload="none" poster={mediaUrl(slide.imageUrl)}
                      src={mediaUrl(slide.videoUrl)} aria-label={stillSlideLabel(slide, stillSlides)}
                      className="aspect-[4/5] w-full rounded-xl border border-border bg-black" />
                    <a className="text-xs text-accent hover:underline" href={mediaUrl(slide.videoUrl)}
                      target="_blank" rel="noopener noreferrer">{stillSlideLabel(slide, stillSlides)} · MP4</a>
                  </div>
                ) : (
                  <a
                    key={`${post.id}-${slide.role}-${slide.page || 0}-${slide.imageUrl}`}
                    href={mediaUrl(slide.imageUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open full-size slide"
                    className="w-52 shrink-0 cursor-zoom-in space-y-1"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaUrl(slide.imageUrl)}
                      alt={slide.illustration?.description || stillSlideLabel(slide, stillSlides)}
                      className="h-auto w-full rounded-xl border border-border bg-[#050c18]"
                    />
                    <p className="text-xs text-muted-foreground">
                      {stillSlideLabel(slide, stillSlides)}
                    </p>
                  </a>
                ))}
              </div>
              )}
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
          {locked && <TikTokDirectPost post={post} />}
        </CardContent>
        {!sending && <CardFooter className="flex flex-nowrap gap-2 overflow-x-auto">
          <StableBusyButton
            variant="secondary"
            busy={saveBusy}
            disabled={saveBusy || rendering || locked}
            onClick={() => void onSave()}
          >
            Save edits
          </StableBusyButton>
          {(post.platform === 'INSTAGRAM' ||
            post.platform === 'TIKTOK' ||
            post.imagePrompt) && (
            <StableBusyButton
              variant="secondary"
              busy={imageBusy}
              disabled={imageBusy || rendering || locked}
              onClick={onNewImage}
            >
              {post.platform === 'TIKTOK' || post.platform === 'INSTAGRAM' ? 'New carousel' : 'New image'}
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
              disabled={rendering || approveBusy || post.status === 'PUBLISHED'}
              onClick={onApprove}
            >
              Approve for publish
            </StableBusyButton>
          )}
          <StableBusyButton
            variant="destructive"
            busy={deleteBusy}
            disabled={deleteBusy || rendering}
            onClick={() => setConfirmOpen(true)}
          >
            Delete
          </StableBusyButton>
        </CardFooter>}
      </Card>

      {previewOpen && <PostPreview post={post} onClose={() => setPreviewOpen(false)} onSave={onSave}
        saving={saveBusy} saveError={saveError} />}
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
