'use client';

import { Loader2 } from 'lucide-react';

export function PageLoader({ label = 'Loading dashboard…' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <Loader2 className="size-8 animate-spin text-accent" aria-hidden />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
