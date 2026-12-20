"use client";

import type { PostPlatform } from "@/lib/types";
import { cn } from "@/lib/utils";

const OPTIONS: {
  id: PostPlatform;
  label: string;
  icon: string;
}[] = [
  { id: "TELEGRAM", label: "Telegram", icon: "/icons/telegram-icon.svg" },
  { id: "THREADS", label: "Threads", icon: "/icons/threads-icon.svg" },
  { id: "INSTAGRAM", label: "Instagram", icon: "/icons/instagram-icon.svg" },
  { id: "TIKTOK", label: "TikTok", icon: "/icons/tiktok-icon.svg" },
];

type PlatformPickerProps = {
  selected: PostPlatform[];
  disabled?: boolean;
  onToggle: (platform: PostPlatform) => void;
  className?: string;
};

export function PlatformPicker({
  selected,
  disabled,
  onToggle,
  className,
}: PlatformPickerProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <p className="text-sm text-muted-foreground">Generate for:</p>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((option) => {
          const checked = selected.includes(option.id);
          return (
            <label
              key={option.id}
              className={cn(
                "inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 text-sm font-medium transition-colors",
                checked
                  ? "border-accent/50 bg-accent/10 text-foreground"
                  : "border-border bg-secondary/40 text-muted-foreground",
                disabled
                  ? "cursor-not-allowed opacity-45"
                  : "cursor-pointer",
              )}
            >
              <input
                type="checkbox"
                className="size-4 accent-[hsl(var(--accent))]"
                checked={checked}
                disabled={disabled}
                onChange={() => onToggle(option.id)}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={option.icon}
                alt=""
                aria-hidden
                className="size-6 shrink-0 object-contain"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
