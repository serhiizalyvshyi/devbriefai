'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { TikTokAccount } from '@/components/dashboard/tiktok-account';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import type { AiProviders, ImageProvider, TextProvider } from '@/lib/types';
import { cn } from '@/lib/utils';

const DEFAULT_TEXT: TextProvider = 'openai';
const DEFAULT_IMAGE: ImageProvider = 'flux';

const textOptions: { id: TextProvider; title: string; blurb: string; key: keyof AiProviders['keys'] }[] = [
  { id: 'gemini', title: 'Google Gemini (Free)', blurb: 'Free tier via Google AI Studio (gemini-3.5-flash)', key: 'gemini' },
  { id: 'deepseek', title: 'DeepSeek', blurb: 'Cheap strong text (deepseek-chat)', key: 'deepseek' },
  { id: 'openai', title: 'OpenAI', blurb: 'gpt-6-luna (or your OPENAI_MODEL)', key: 'openai' },
];

const imageOptions: { id: ImageProvider; title: string; blurb: string; key: keyof AiProviders['keys'] }[] = [
  { id: 'flux', title: 'Flux (fal.ai)', blurb: 'Cheap FLUX.1 schnell via FAL_KEY (~$0.003/image)', key: 'fal' },
  { id: 'openai', title: 'OpenAI Images', blurb: 'gpt-image-2.6-flare via OPENAI_API_KEY', key: 'openai' },
];

function labelText(id: TextProvider) {
  return textOptions.find((o) => o.id === id)?.title || id;
}

function labelImage(id: ImageProvider) {
  return imageOptions.find((o) => o.id === id)?.title || id;
}

export default function SettingsPage() {
  const [providers, setProviders] = useState<AiProviders | null>(null);
  const [draftText, setDraftText] = useState<TextProvider>(DEFAULT_TEXT);
  const [draftImage, setDraftImage] = useState<ImageProvider>(DEFAULT_IMAGE);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');

  useEffect(() => {
    void api
      .getAiProviders()
      .then((next) => {
        setProviders(next);
        setDraftText(next.textProvider || DEFAULT_TEXT);
        setDraftImage(next.imageProvider || DEFAULT_IMAGE);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const dirty =
    Boolean(providers) &&
    (draftText !== providers!.textProvider || draftImage !== providers!.imageProvider);

  async function saveConfirmed() {
    setBusy(true);
    setError('');
    try {
      const next = await api.setAiProviders({
        textProvider: draftText,
        imageProvider: draftImage,
      });
      setProviders(next);
      setDraftText(next.textProvider);
      setDraftImage(next.imageProvider);
      setHint('Providers updated. Next score / generate / image uses the new stack.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function resetDraft() {
    if (!providers) return;
    setDraftText(providers.textProvider);
    setDraftImage(providers.imageProvider);
    setHint('');
  }

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="Accounts & AI providers"
        description="Default stack is OpenAI text + Flux images. Change selection, then Save and confirm."
      />

      <TikTokAccount />
      <div className="mb-6 space-y-3">
        {hint && (
          <Alert>
            <AlertDescription>{hint}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>

      {!providers ? (
        <Card>
          <CardContent className="p-5 text-sm text-muted-foreground">Loading providers…</CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Text</CardTitle>
              <p className="text-sm text-muted-foreground">
                Active model: {providers.textModel}
                {dirty && draftText !== providers.textProvider ? (
                  <span className="text-foreground"> · pending: {labelText(draftText)}</span>
                ) : null}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {textOptions.map((option) => {
                const selected = draftText === option.id;
                const active = providers.textProvider === option.id;
                const hasKey = providers.keys[option.key];
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setDraftText(option.id)}
                    className={cn(
                      'w-full rounded-xl border px-4 py-3 text-left transition-colors',
                      selected ? 'border-accent bg-accent/10' : 'border-border hover:border-accent/40',
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Label className="cursor-pointer text-sm font-semibold">{option.title}</Label>
                      {active && <Badge variant="accent">active</Badge>}
                      {selected && !active && <Badge>selected</Badge>}
                      <Badge variant={hasKey ? 'success' : 'warning'}>
                        {hasKey ? 'key ok' : 'no key'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{option.blurb}</p>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Images</CardTitle>
              <p className="text-sm text-muted-foreground">
                Active model: {providers.imageModel}
                {dirty && draftImage !== providers.imageProvider ? (
                  <span className="text-foreground"> · pending: {labelImage(draftImage)}</span>
                ) : null}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {imageOptions.map((option) => {
                const selected = draftImage === option.id;
                const active = providers.imageProvider === option.id;
                const hasKey = providers.keys[option.key];
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setDraftImage(option.id)}
                    className={cn(
                      'w-full rounded-xl border px-4 py-3 text-left transition-colors',
                      selected ? 'border-accent bg-accent/10' : 'border-border hover:border-accent/40',
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Label className="cursor-pointer text-sm font-semibold">{option.title}</Label>
                      {active && <Badge variant="accent">active</Badge>}
                      {selected && !active && <Badge>selected</Badge>}
                      <Badge variant={hasKey ? 'success' : 'warning'}>
                        {hasKey ? 'key ok' : 'no key'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{option.blurb}</p>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Defaults: OpenAI text + Flux images. Put keys in backend <code className="text-foreground">.env</code>:{' '}
                <code>OPENAI_API_KEY</code>, <code>FAL_KEY</code> (plus Gemini/DeepSeek if you switch).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void api
                      .getAiProviders()
                      .then((next) => {
                        setProviders(next);
                        if (!dirty) {
                          setDraftText(next.textProvider);
                          setDraftImage(next.imageProvider);
                        }
                      })
                      .catch((err) => setError(String(err)))
                  }
                >
                  Refresh status
                </Button>
                <Button variant="secondary" disabled={busy || !dirty} onClick={resetDraft}>
                  Reset
                </Button>
                <Button disabled={busy || !dirty} onClick={() => setConfirmOpen(true)}>
                  Save
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Apply AI provider changes?"
        description={`Switch to ${labelText(draftText)} for text and ${labelImage(draftImage)} for images. Next score / generate / image will use this stack.`}
        confirmLabel="Save changes"
        confirmVariant="default"
        busy={busy}
        onConfirm={() => void saveConfirmed()}
      />
    </div>
  );
}
