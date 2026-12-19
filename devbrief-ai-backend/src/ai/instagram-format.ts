import type { StillDuo } from './still-duo';
import { illustrationMotion } from './slide-motion';

type Story = 'announcement' | 'explainer' | 'other';
type Mix = { videos: number; reels: number };

function storyType(label: unknown, title: string, carousel: StillDuo): Story {
  if (label === 'announcement' || label === 'explainer') return label;

  // A provider may omit the editorial label. Prefer the actual article and
  // matched figures over hashtags, the call to action or the publisher name.
  if (/\b(how to|tutorial|guide|deep dive|walkthrough|benchmark[s]?|postmortem|step.by.step)\b/i.test(title)) {
    return 'explainer';
  }
  if (/\b(announc(?:e|es|ing|ed)|introduc(?:e|es|ing|ed)|launch(?:es|ed|ing)?|unveils?|new (?:AI |language )?model|trending (?:project|repo)|now available)\b/i.test(title)) {
    return 'announcement';
  }
  const figures = carousel.slides.flatMap(slide => slide.illustration ?? []);
  const detailed = figures.filter(fig => (fig.motion ?? illustrationMotion(fig.description, fig.anchor)) !== 'screen');
  return detailed.length && detailed.length * 2 >= figures.length ? 'explainer' : 'other';
}

export function chooseInstagramFormat(mix: Mix, label: unknown, title: string, carousel: StillDuo): 'videos' | 'reel' {
  const nextTotal = mix.videos + mix.reels + 1;
  const target = nextTotal * 3 / 10;
  const story = storyType(label, title, carousel);
  // Within one Reel of the 30% target, let the subject decide. At multiples
  // of ten the lower and upper bounds coincide, regardless of the story mix.
  const desiredReels = story === 'announcement' ? Math.ceil(target)
    : story === 'explainer' ? Math.floor(target) : Math.round(target);
  return mix.reels < desiredReels ? 'reel' : 'videos';
}
