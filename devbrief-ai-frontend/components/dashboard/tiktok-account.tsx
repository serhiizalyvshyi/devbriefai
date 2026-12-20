'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { connectUrl, tiktok, type TikTokAccountInfo } from '@/lib/tiktok';

const errors: Record<string, string> = {
  config: 'Set the TikTok client key, secret and registered HTTPS redirect URI on the backend.',
  denied: 'TikTok authorization was cancelled or denied.',
  missing: 'TikTok did not return an authorization code. Start again with Connect TikTok.',
  state: 'The TikTok login session expired or could not be verified. Start again in the same browser.',
  failed: 'Connection failed. Check the redirect URI, both permissions and the TikTok app credentials.',
};

export function TikTokAccount() {
  const [account, setAccount] = useState<TikTokAccountInfo>({ connected: false });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    const ticket = new URLSearchParams(url.hash.slice(1)).get('tiktok');
    const failure = url.searchParams.get('tiktok');
    if (failure || ticket) window.history.replaceState(null, '', '/settings');
    if (failure) setError(errors[failure] || 'TikTok connection failed.');
    void tiktok<TikTokAccountInfo>(ticket ? 'claim' : 'account', ticket ? { ticket } : {})
      .then(result => {
        setAccount(result);
        if (ticket && result.connected) setNote('TikTok connected successfully.');
      })
      .catch(err => setError(err.message))
      .finally(() => setBusy(false));
  }, []);

  async function disconnect() {
    setBusy(true);
    setNote('');
    setError('');
    try {
      const result = await tiktok<{ revoked: boolean }>('disconnect');
      setAccount({ connected: false });
      if (result.revoked) setNote('TikTok disconnected.');
      else setError('Local connection removed. Revoke access in TikTok settings as well.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect. Please reload.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0 space-y-1">
          <h2 className="font-semibold">TikTok</h2>
          <p className="text-sm">{busy ? 'Checking connection…' : account.connected ? 'Connected · ' + account.displayName : 'Not connected'}</p>
          {account.openId && <p className="break-all text-xs text-muted-foreground">open_id · {account.openId}</p>}
          <p className="text-sm text-muted-foreground">Allow basic profile access and manual posting of approved photo carousels.</p>
          {note && <p role="status" className="text-sm text-accent">{note}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        {account.connected ? (
          <Button variant="outline" disabled={busy} onClick={() => void disconnect()}>Disconnect TikTok</Button>
        ) : !busy && <a href={connectUrl} className={buttonVariants()}>Connect TikTok</a>}
      </CardContent>
    </Card>
  );
}
