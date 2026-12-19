'use client';

import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AudioPicker, ReelPlayer } from './reel-audio';
import { mediaUrl } from '@/lib/media-url';
import type { AudioChoice, Post, ReelAudio } from '@/lib/types';
import { cn } from '@/lib/utils';

export function PostPreview({ post, onClose, onSave, saving, saveError }: {
  post: Post;
  onClose: () => void;
  onSave: (choice: AudioChoice | null) => Promise<boolean>;
  saving: boolean;
  saveError: string;
}) {
  const carousel = post.carouselJson;
  const duo = carousel && 'kind' in carousel ? carousel : null;
  const reel = duo?.format === 'reel' ? duo.reelUrl : null;
  const saved = duo?.reelAudio;
  const [track, setTrack] = useState<ReelAudio | null>(saved ?? null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const editable = ['DRAFT', 'FAILED'].includes(post.status);
  const changed = track?.id !== saved?.id || track?.volume !== saved?.volume;
  const slides = carousel?.slides ?? [];
  const slide = slides[index];
  const clip = duo?.format === 'videos' && slide && 'videoUrl' in slide ? slide.videoUrl : null;
  const image = slide?.imageUrl || post.imageUrl;
  const hasMedia = Boolean(reel || image || clip);

  async function save() {
    setFailed(false);
    const ok = await onSave(track ? { id: track.id, volume: track.volume } : null);
    if (ok) onClose();
    else setFailed(true);
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Popup className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[94dvh] w-[95vw] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl outline-none',
          hasMedia ? 'max-w-4xl' : 'max-w-lg',
        )}>
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div>
              <Dialog.Title className="font-semibold">Post preview</Dialog.Title>
              <Dialog.Description className="text-xs text-muted-foreground">
                {post.platform}{reel ? ' · Reel · 9:16' : slides.length > 1 ? ' · Carousel' : ''} · {post.status}
              </Dialog.Description>
            </div>
            <Dialog.Close render={<Button variant="ghost" size="icon" aria-label="Close preview" disabled={saving} />}><X /></Dialog.Close>
          </div>
          <div className={cn('min-h-0 overflow-y-auto', hasMedia && 'grid sm:grid-cols-2')}>
            {hasMedia && (
              <div className="flex min-w-0 flex-col justify-center gap-3 bg-secondary/40 p-3 sm:p-5">
                {reel ? <ReelPlayer key={track?.id ?? 'silent'} src={mediaUrl(reel)} track={track} /> :
                  clip ? <video key={clip} src={mediaUrl(clip)} poster={mediaUrl(image)} playsInline controls
                    aria-label={'Slide ' + (index + 1)} className="max-h-[60dvh] w-full rounded-xl bg-black object-contain" /> :
                    <img src={mediaUrl(image)} alt={'Post preview, slide ' + (index + 1)}
                      className="max-h-[60dvh] w-full rounded-xl object-contain" />}
                {!reel && slides.length > 1 && (
                  <div className="flex items-center justify-center gap-4">
                    <Button variant="outline" size="icon" aria-label="Previous slide" disabled={index === 0}
                      onClick={() => setIndex(i => i - 1)}><ChevronLeft /></Button>
                    <span className="text-sm tabular-nums" aria-live="polite">{index + 1} / {slides.length}</span>
                    <Button variant="outline" size="icon" aria-label="Next slide" disabled={index >= slides.length - 1}
                      onClick={() => setIndex(i => i + 1)}><ChevronRight /></Button>
                  </div>
                )}
              </div>
            )}
            <div className="min-w-0 space-y-5 p-4 sm:overflow-y-auto sm:p-5">
              {reel && <AudioPicker track={track} onChange={setTrack} seconds={slides.length * 5} readOnly={!editable || saving} />}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{hasMedia ? 'Caption' : 'Post text'}</h3>
                <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{post.content}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
            {failed && <p role="alert" className="mr-auto text-sm text-destructive">{saveError || 'Could not save audio.'}</p>}
            <Button variant="secondary" disabled={saving} onClick={onClose}>{changed ? 'Discard changes' : 'Close'}</Button>
            {reel && editable && <Button className="btn-cta" disabled={!changed || saving} onClick={() => void save()}>
              {saving ? 'Saving…' : track ? 'Save audio' : 'Remove audio'}
            </Button>}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
