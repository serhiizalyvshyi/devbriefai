'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Music2, Search, Volume2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import type { AudioTrack, ReelAudio } from '@/lib/types';
import { cn } from '@/lib/utils';

const message = (error: unknown) => error instanceof Error ? error.message : 'Unable to load audio.';

const styles = [
  ['minimal electronic', 'Minimal electronic'],
  ['ambient', 'Ambient'],
  ['lofi', 'Lo-fi'],
  ['synthwave', 'Synthwave'],
  ['downtempo', 'Downtempo'],
] as const;

function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Meta attaches the soundtrack only at publication. Use its short-lived preview
// alongside the silent export and keep the video as the playback clock.
export function ReelPlayer({ src, track }: { src: string; track: ReelAudio | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const url = track ? api.previewAudio(track.id) : null;
  const volume = (track?.volume ?? 100) / 100;

  useEffect(() => {
    const player = video.current;
    const sound = audio.current;
    return () => {
      player?.pause();
      sound?.pause();
    };
  }, [url]);

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume, url]);

  function sync(playing: boolean) {
    const player = video.current;
    const sound = audio.current;
    if (!player || !sound || !url || error) return;
    if (player.currentTime >= sound.duration) {
      sound.pause();
      return;
    }
    if (Math.abs(player.currentTime - sound.currentTime) > 0.18) sound.currentTime = player.currentTime;
    sound.playbackRate = player.playbackRate;
    sound.muted = player.muted;
    if (playing && !player.paused && sound.paused) {
      sound.play().catch(err => {
        if (err.name === 'AbortError' || !sound.isConnected) return;
        player.pause();
        setError('Audio playback failed. Retry or choose another track.');
      });
    }
  }

  return (
    <div className="space-y-2">
      <video ref={video} src={src} controls playsInline preload="metadata" aria-label="Reel preview"
        className="mx-auto max-h-[55dvh] w-full rounded-2xl bg-black object-contain sm:max-h-[69dvh]"
        onPlay={() => sync(true)} onPlaying={() => sync(true)}
        onWaiting={() => audio.current?.pause()} onPause={() => audio.current?.pause()}
        onEnded={() => audio.current?.pause()} onSeeking={() => audio.current?.pause()}
        onSeeked={() => sync(true)} onTimeUpdate={() => sync(false)}
        onRateChange={() => sync(false)} onVolumeChange={() => sync(false)}
      />
      {url && <audio ref={audio} src={url} preload="auto" onCanPlay={() => { setLoaded(true); sync(true); }}
        onError={() => { video.current?.pause(); setError('Audio preview unavailable. Try another track.'); }} />}
      {url && !loaded && !error && <p role="status" className="text-xs text-muted-foreground">Loading audio…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}{' '}
        <button className="underline" onClick={() => { setError(''); setLoaded(false); audio.current?.load(); }}>Retry</button></p>}
    </div>
  );
}

export function AudioPicker({ track, onChange, seconds, readOnly }: {
  track: ReelAudio | null;
  onChange: (value: ReelAudio | null) => void;
  seconds: number;
  readOnly: boolean;
}) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{ q: string }>({ q: styles[0][0] });
  const [results, setResults] = useState<AudioTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    setError('');
    setLoading(true);
    setResults([]);
    api.searchAudio(search.q, controller.signal).then(items => {
      if (!controller.signal.aborted) {
        setResults(items.filter(item => item.type === 'music' && item.durationMs >= seconds * 1000));
      }
    }).catch(err => {
      if (!controller.signal.aborted) setError(message(err));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [search, seconds, readOnly]);

  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Music2 size={17} /> Background music</h3>
      {track ? (
        <div className="space-y-2 rounded-xl bg-secondary p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 break-words">
              <p className="text-sm font-semibold">{track.title}</p>
              <p className="text-xs text-muted-foreground">{track.artist} · {duration(track.durationMs)}</p>
            </div>
            {!readOnly && <Button size="icon" variant="ghost" aria-label="Remove audio" onClick={() => onChange(null)}><X /></Button>}
          </div>
          <label className="flex items-center gap-3 text-xs">
            <Volume2 size={16} /><span className="sr-only">Music volume</span>
            <input type="range" min={1} max={100} value={track.volume} disabled={readOnly}
              className="min-w-0 flex-1 accent-accent"
              onChange={e => onChange({ ...track, volume: Number(e.target.value) })} />
            <span className="w-9 text-right tabular-nums">{track.volume}%</span>
          </label>
          {track.durationMs > 0 && track.durationMs < seconds * 1000 &&
            <p className="text-xs">This track is shorter than the Reel. The preview will finish in silence.</p>}
        </div>
      ) : <p className="text-sm text-muted-foreground">No music selected</p>}
      {!readOnly && <>
        <div role="group" aria-label="Music style" className="flex flex-wrap gap-1.5">
          {styles.map(([value, label]) => (
            <Button key={value} size="sm" className="px-2.5 py-1.5 text-xs"
              variant={search.q === value ? 'default' : 'outline'}
              aria-pressed={search.q === value} onClick={() => { setQuery(''); setSearch({ q: value }); }}>
              {label}
            </Button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setSearch({ q: query.trim() || styles[0][0] }); }}>
          <input type="search" value={query} maxLength={120} aria-label="Search Instagram music"
            placeholder="Search tracks or artists" className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm"
            onChange={e => { setQuery(e.target.value); if (!e.target.value) setSearch({ q: styles[0][0] }); }} />
          <Button type="submit" size="icon" aria-label="Search"><Search /></Button>
        </form>
        <p className="text-xs text-muted-foreground" role="status">Select a track, then play the Reel to hear it.</p>
        <div className="max-h-48 overflow-y-auto rounded-xl border border-border" aria-busy={loading}>
          {loading ? <Loader2 className="mx-auto my-5 size-5 animate-spin" /> :
            error ? <p className="p-3 text-sm text-destructive" role="alert">{error}</p> :
            !results.length ? <p className="p-3 text-sm">No music with a preview for this {seconds}s Reel. Try a style above or another search.</p> :
            results.map(item => (
              <button key={item.id} type="button" aria-pressed={track?.id === item.id}
                onClick={() => onChange({ ...item, volume: track?.volume ?? 50 })}
                className={cn('flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-secondary',
                  item.id === track?.id && 'bg-secondary text-accent')}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.artist}</span>
                </span>
                {track?.id === item.id && <Check size={15} />}
                <span className="text-xs tabular-nums">{duration(item.durationMs)}</span>
              </button>
            ))}
        </div>
      </>}
      {track && <p className="text-xs text-muted-foreground">Local preview. Instagram mixes the audio when you publish. The timing and volume may vary.</p>}
    </section>
  );
}
