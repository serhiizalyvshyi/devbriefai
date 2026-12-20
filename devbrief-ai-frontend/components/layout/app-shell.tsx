'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, Newspaper, PenLine, Rss, Settings, X } from 'lucide-react';
import { PageLoader } from '@/components/layout/page-loader';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDashboard } from '@/features/dashboard/dashboard-context';
import { cn } from '@/lib/utils';

const navItems = [
  {
    href: '/sources',
    label: 'Sources',
    description: 'Add & select feeds',
    icon: Rss,
  },
  {
    href: '/articles',
    label: 'Articles',
    description: 'Pick stories to draft',
    icon: Newspaper,
  },
  {
    href: '/drafts',
    label: 'Drafts',
    description: 'Edit, approve, publish',
    icon: PenLine,
  },
  {
    href: '/settings',
    label: 'Settings',
    description: 'AI providers',
    icon: Settings,
  },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { selectedSourceIds, articles, posts } = useDashboard();

  const counts: Record<string, number | undefined> = {
    '/sources': selectedSourceIds.length || undefined,
    '/articles': articles.length || undefined,
    '/drafts': posts.length || undefined,
  };

  return (
    <nav className="flex flex-col gap-1">
      {navItems.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        const count = counts[item.href];

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              'group flex items-start gap-3 rounded-xl px-3 py-3 transition-colors',
              active
                ? 'bg-accent/15 text-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border',
                active
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-border bg-background text-muted-foreground group-hover:text-foreground',
              )}
            >
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="text-sm font-semibold">{item.label}</span>
                {count != null && (
                  <Badge variant={active ? 'accent' : 'outline'} className="h-5 px-1.5">
                    {count}
                  </Badge>
                )}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{item.description}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

const BRAND_EMBLEM = '/images/Futuristic DevBriefAI Cyber Emblem.png';

function SidebarBrand() {
  return (
    <div className="flex items-start gap-3 px-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={BRAND_EMBLEM}
        alt="DevBrief AI"
        className="size-11 shrink-0 rounded-full object-cover"
      />
      <div className="min-w-0 space-y-1">
        <p className="text-lg font-bold tracking-tight">DevBrief AI</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Sources → articles → drafts → publish
        </p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { busy, booting } = useDashboard();

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex min-h-screen max-w-[1400px]">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card/40 px-4 py-6 md:flex">
          <SidebarBrand />
          <div className="mt-8 flex-1">
            <NavLinks />
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            {booting ? (
              <p className="px-1 text-xs text-muted-foreground">Loading…</p>
            ) : busy ? (
              <p className="px-1 text-xs text-muted-foreground">Running: {busy}…</p>
            ) : (
              <p className="px-1 text-xs text-muted-foreground">Ready</p>
            )}
            <ThemeToggle />
            <p className="px-1 text-xs text-muted-foreground">
              <Link href="/terms" className="hover:text-foreground">Terms</Link>
              {' · '}
              <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            </p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur md:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={BRAND_EMBLEM}
                alt="DevBrief AI"
                className="size-9 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0">
                <p className="text-base font-bold">DevBrief AI</p>
                {booting ? (
                  <p className="text-xs text-muted-foreground">Loading…</p>
                ) : (
                  busy && <p className="text-xs text-muted-foreground">Running: {busy}…</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Open menu"
                onClick={() => setMobileOpen(true)}
              >
                <Menu className="size-4" />
              </Button>
            </div>
          </header>

          {mobileOpen && (
            <div className="fixed inset-0 z-40 md:hidden">
              <button
                type="button"
                className="absolute inset-0 bg-black/50"
                aria-label="Close menu overlay"
                onClick={() => setMobileOpen(false)}
              />
              <aside className="absolute inset-y-0 left-0 flex w-[min(18rem,88vw)] flex-col bg-card px-4 py-6 shadow-xl">
                <div className="mb-6 flex items-start justify-between gap-3">
                  <SidebarBrand />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Close menu"
                    onClick={() => setMobileOpen(false)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
                <NavLinks onNavigate={() => setMobileOpen(false)} />
              </aside>
            </div>
          )}

          <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
            {booting ? <PageLoader /> : children}
          </main>
        </div>
      </div>
    </div>
  );
}
