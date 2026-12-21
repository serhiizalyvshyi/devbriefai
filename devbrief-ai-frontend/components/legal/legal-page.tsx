import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { APP_ICON } from '@/lib/brand';

type LegalPageProps = {
  title: string;
  updated: string;
  children: ReactNode;
};

export function LegalPage({ title, updated, children }: LegalPageProps) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/40">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/articles" className="flex items-center gap-3 text-base font-bold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={APP_ICON} alt="" width={48} height={48} className="shrink-0 rounded-lg" />
            DevBrief AI
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-accent">Legal</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: {updated}</p>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-foreground [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-muted-foreground [&_li]:text-muted-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
          {children}
        </div>
        <nav className="mt-10 flex flex-wrap gap-4 border-t border-border pt-6 text-sm">
          <Link href="/terms" className="text-accent hover:underline">
            Terms of Service
          </Link>
          <Link href="/privacy" className="text-accent hover:underline">
            Privacy Policy
          </Link>
          <Link href="/articles" className="text-muted-foreground hover:underline">
            Back to dashboard
          </Link>
        </nav>
      </main>
    </div>
  );
}
