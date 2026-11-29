'use client';

import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';

type StatusBannersProps = {
  busy: string;
  hint: string;
  error: string;
};

function busyLabel(busy: string) {
  if (busy === 'generate') return 'Generating posts';
  if (busy === 'score') return 'Scoring article';
  if (busy === 'reload-articles') return 'Reloading articles';
  if (busy === 'image') return 'Generating image';
  if (busy === 'publish') return 'Publishing';
  return busy.replace(/-/g, ' ');
}

export function StatusBanners({ busy, hint, error }: StatusBannersProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!busy) {
      setProgress(0);
      return;
    }

    setProgress(6);
    const timer = window.setInterval(() => {
      setProgress((current) => {
        if (current >= 94) return current;
        const step = Math.max(0.4, (95 - current) * 0.07);
        return Math.min(94, current + step);
      });
    }, 350);

    return () => window.clearInterval(timer);
  }, [busy]);

  if (!busy && !hint && !error) return null;

  const percent = Math.round(progress);

  return (
    <div className="mb-6 space-y-3">
      {busy && (
        <Alert>
          <AlertDescription>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span>Running: {busyLabel(busy)}…</span>
                <span className="tabular-nums font-semibold text-accent">{percent}%</span>
              </div>
              <div
                className="h-2.5 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label={`${busyLabel(busy)} progress`}
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          </AlertDescription>
        </Alert>
      )}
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
  );
}
