'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useDashboard } from '@/features/dashboard/dashboard-context';
import { tiktok, type Review } from '@/lib/tiktok';
import type { Post } from '@/lib/types';

const visibility: Record<string, string> = {
  SELF_ONLY: 'Only me', PUBLIC_TO_EVERYONE: 'Everyone',
  FOLLOWER_OF_CREATOR: 'Followers', MUTUAL_FOLLOW_FRIENDS: 'Friends',
};

export function TikTokDirectPost({ post }: { post: Post }) {
  const { updateTikTok } = useDashboard();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const update = useRef(updateTikTok);
  update.current = updateTikTok;

  useEffect(() => {
    if (post.status !== 'PUBLISHING' || !post.externalId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      try {
        const result = await tiktok<{ status: string; error?: string }>('status', { id: post.id });
        if (cancelled) return;
        if (result.status === 'PUBLISHING') {
          if (++attempts < 30) timer = setTimeout(check, 10000);
          else setError('Processing continues. Check the status again in a few minutes.');
          return;
        }
        update.current(post.id, result, result.status === 'PUBLISHED'
          ? 'Published on TikTok · publish_id ' + post.externalId : 'TikTok processing failed. Review the draft before retrying.');
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to check publication.');
      }
    };
    timer = setTimeout(check, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [post.id, post.status, post.externalId, retry]);

  if (post.status === 'PUBLISHING') return (
    <div className="space-y-2 text-sm" role="status">
      <p className="break-all">{post.externalId ? 'Sent to TikTok · publish_id ' + post.externalId : 'Sending to TikTok…'}</p>
      <p>Processing may take a few minutes before the post appears on your profile.</p>
      {error && <><p>{error}</p><Button variant="outline" onClick={() => { setError(''); setRetry(n => n + 1); }}>Check status</Button></>}
    </div>
  );

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button className="btn-cta" onClick={() => setOpen(true)}>Review & post to TikTok</Button>
      <span className="text-xs text-muted-foreground">Unapprove to edit your caption or slides.</span>
      {open && <ReviewDialog id={post.id} close={() => setOpen(false)} sent={publishId => {
        setOpen(false);
        setError('');
        updateTikTok(post.id, { status: 'PUBLISHING', externalId: publishId, error: null },
          'Sent to TikTok for processing · publish_id ' + publishId);
      }} />}
    </div>
  );
}

function ReviewDialog({ id, close, sent }: { id: string; close: () => void; sent: (publishId: string) => void }) {
  const [review, setReview] = useState<Review>();
  const [title, setTitle] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [comments, setComments] = useState(false);
  const [disclose, setDisclose] = useState(false);
  const [ownBrand, setOwnBrand] = useState(false);
  const [branded, setBranded] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<Promise<Review> | null>(null);

  useEffect(() => {
    request.current ??= tiktok<Review>('review', { id });
    void request.current.then(setReview).catch(err => setError(err.message));
  }, [id]);

  const needsLabel = disclose && !ownBrand && !branded;
  const ready = review && loaded === 5 && privacy && confirmed && !needsLabel && !busy;
  async function submit() {
    if (!ready || !review) return;
    setBusy(true);
    setError('');
    try {
      const result = await tiktok<{ publish_id: string }>('publish', {
        id, revision: review.revision, openId: review.openId, privacy, comments, confirmed, ownBrand, branded, title,
      });
      sent(result.publish_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TikTok submission failed.');
      setConfirmed(false);
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={value => { if (!value && !busy) close(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/65" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[94dvh] w-[95vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl">
          <header className="border-b border-border p-4">
            <Dialog.Title className="font-semibold">Post to TikTok</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              {review ? review.displayName + (review.username ? ' · @' + review.username : '') + ' · 5 photos' : 'Review your account and post.'}
            </Dialog.Description>
          </header>
          <div className="min-h-0 overflow-y-auto p-4 text-sm">
            {!review && !error && <p>Checking TikTok account settings…</p>}
            {!review && error && <Link className="underline" href="/settings">Open Settings</Link>}
            {review && <fieldset disabled={busy} className="min-w-0 space-y-4" onChange={() => setConfirmed(false)}>
              <div className="flex gap-2 overflow-x-auto">
                {review.slides.map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" className="min-w-24 flex-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={'Slide ' + (i + 1)} className="aspect-[9/16] w-full rounded-lg object-contain"
                      onLoad={() => setLoaded(n => n + 1)} onError={() => setError('A slide could not load. Check the public HTTPS media URL.')} />
                  </a>
                ))}
              </div>
              <label className="block">Title (optional)
                <input className="mt-1 w-full rounded-lg border border-border bg-background p-2" maxLength={90}
                  value={title} onChange={e => setTitle(e.target.value)} />
              </label>
              <div><p className="mb-1 font-medium">Approved caption</p>
                <p className="whitespace-pre-wrap break-words rounded-lg bg-secondary/50 p-3">{review.caption}</p>
                <p className="mt-1 text-xs text-muted-foreground">AI-generated label enabled. Cancel and unapprove to edit the caption.</p>
              </div>
              <label className="block">Who can view this post?
                <select value={privacy} onChange={e => setPrivacy(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-border bg-background p-2">
                  <option value="">Select visibility</option>
                  {review.options.map(option => <option key={option} value={option}
                    disabled={(branded && option === 'SELF_ONLY') || (review.privateOnly && option !== 'SELF_ONLY')}>
                    {visibility[option] ?? option} ({option})
                  </option>)}
                </select>
              </label>
              {review.privateOnly && <p className="text-xs text-muted-foreground">App review mode requires a private TikTok account and Only me visibility.</p>}
              <label className={'block ' + (review.commentsDisabled ? 'opacity-50' : '')}>
                <input type="checkbox" disabled={review.commentsDisabled} checked={comments} onChange={e => setComments(e.target.checked)} /> Allow comments
                {review.commentsDisabled && ' (disabled by creator)'}
              </label>
              <label className="block"><input type="checkbox" checked={disclose} onChange={e => {
                setDisclose(e.target.checked); setOwnBrand(false); setBranded(false);
              }} /> Disclose commercial content</label>
              {disclose && <div className="space-y-2 rounded-lg border border-border p-3">
                <label className="block"><input type="checkbox" checked={ownBrand} onChange={e => setOwnBrand(e.target.checked)} /> Your brand</label>
                <label className="block"><input type="checkbox" disabled={privacy === 'SELF_ONLY' || review.privateOnly}
                  checked={branded} onChange={e => setBranded(e.target.checked)} /> Branded content</label>
                <p>Branded content cannot be private.</p>
                <p>{needsLabel ? 'Choose your brand, a third party, or both.' : branded ? 'Your post will be labeled as Paid partnership.' : 'Your post will be labeled as Promotional content.'}</p>
              </div>}
            </fieldset>}
          </div>
          <footer className="space-y-3 border-t border-border p-4 text-sm">
            {error && <p role="alert" className="text-destructive">{error}</p>}
            {review && <>
              <p>By posting, you agree to TikTok’s {branded && <><a href="https://www.tiktok.com/legal/page/global/bc-policy/en" className="underline" target="_blank" rel="noreferrer">Branded Content Policy</a> and </>}
                <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" className="underline" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</p>
              <label className="block"><input type="checkbox" disabled={busy || !privacy || loaded !== 5 || needsLabel}
                checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I confirm sharing these five photos and caption to {review.displayName}.</label>
            </>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
              <Button className="btn-cta" disabled={!ready} onClick={() => void submit()}>{busy ? 'Sending…' : 'Post to TikTok'}</Button>
            </div>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
