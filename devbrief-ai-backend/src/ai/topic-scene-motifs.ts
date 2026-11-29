import { extractFirstBrand } from './still-overlay';

/**
 * Topic-specific soft-3D scene motifs so Flux does not default to a generic desk.
 * Brand mark / logo props are requested in the prompt (Flux draws them - not composited assets).
 * Extra caption text / HUD letters stay forbidden; the brand mark itself is allowed.
 */

type Motif = { match: RegExp; scene: string };

const MOTIFS: Motif[] = [
  {
    match: /\bchrome\b|\bchromium\b|\bv8\b/i,
    scene:
      'Soft-3D Chrome/browser set: oversized official Chrome logo on the UPPER-LEFT or UPPER-RIGHT wall (not center), floating browser window frames with blank tabs, HTML angle-bracket sculptures, and Chrome multicolor accents',
  },
  {
    match: /\bnetflix\b/i,
    scene:
      'Soft-3D Netflix set: stacks of red shipping crates and boxes stamped with the Netflix logo, red studio wash, cables and server racks in the background',
  },
  {
    match: /\bhtml\b|\bcss\b|\bdom\b|\bweb\s*standards?\b/i,
    scene:
      'Soft-3D web-markup set: giant HTML angle brackets, nested tag-block sculptures, blank browser frames, cascading stylesheet ribbons, and a semantic-layout grid pedestal - crisp studio light, teal and coral accents',
  },
  {
    match: /\bnvidia\b|\bcuda\b|\bgpu\b|\brtx\b|\bh100\b|\ba100\b/i,
    scene:
      'Soft-3D Nvidia GPU lab: large Nvidia logo badge UPPER-LEFT or UPPER-RIGHT (not behind mascot), stacked green-accent graphics cards, silicon dies, cooling vapor chambers, and luminous Nvidia green studio accents',
  },
  {
    match: /\bopenai\b|\bchatgpt\b|\bgpt-?\d*\b|\bo1\b|\bsora\b/i,
    scene:
      'Soft-3D OpenAI / generative-AI set: large OpenAI blossom logo UPPER-LEFT or UPPER-RIGHT (fully visible), soft glowing neural-net orbs, translucent model-layer rings, soft white and teal studio',
  },
  {
    match: /\banthropic\b|\bclaude\b/i,
    scene:
      'Soft-3D Anthropic research set: Anthropic logo mark as a soft hero badge, stacked safety-layer glass plates, warm constellation nodes, calm parchment-white pedestals',
  },
  {
    match: /\bgoogle\b|\bgemini\b|\bdeepmind\b|\bandroid\b|\btensorflow\b/i,
    scene:
      'Soft-3D Google AI / cloud set: recognizable Google "G" / product logo UPPER-LEFT or UPPER-RIGHT (not center), colorful geometric badges, floating search-orb sculptures, clean cloud-rack props',
  },
  {
    match: /\bmicrosoft\b|\bazure\b|\bcopilot\b|\bvs\s*code\b|\bvisual studio\b|\bwindows\b/i,
    scene:
      'Soft-3D Microsoft / Azure developer set: Microsoft four-square logo and Azure marks as soft-3D props, window-pane tiles, soft blue cloud blocks, blank IDE panels',
  },
  {
    match: /\bapple\b|\bios\b|\bmacos\b|\bswift\b|\bsilicon\b/i,
    scene:
      'Soft-3D Apple product set: Apple logo as a frosted glass hero mark, aluminum device shells, soft white product pedestals, glowing silicon-wafer discs',
  },
  {
    match: /\bmeta\b|\breact\b|\breact native\b|\bllama\b|\binstagram\b|\bwhatsapp\b/i,
    scene:
      'Soft-3D Meta / React set: Meta infinity / React atom logo as hero props, connected node graphs, modular UI-block towers with blank faces',
  },
  {
    match: /\bcloudflare\b|\bcloudflare workers?\b/i,
    scene:
      'Soft-3D Cloudflare edge set: large Cloudflare cloud logo mounted UPPER-LEFT or UPPER-RIGHT on a server-room wall (not center), orange-glow network arcs, rack rows to the sides, empty lower-center floor',
  },
  {
    match: /\baws\b|\bamazon web services\b|\blambda\b|\bec2\b|\bkubernetes\b|\bdocker\b|\bk8s\b/i,
    scene:
      'Soft-3D cloud-infra set: AWS / Docker brand marks as soft-3D badges on the UPPER-LEFT or UPPER-RIGHT wall, shipping-container server blocks, glowing orange cloud arches, stacked microservice cubes',
  },
  {
    match: /\bnode\.?js\b|\bnpm\b|\bdeno\b|\bbun\b/i,
    scene:
      'Soft-3D Node.js runtime set: large Node.js hex logo, hexagonal green package blocks, event-loop ring sculptures, terminal-slab props with blank screens',
  },
  {
    match: /\bnext\.?js\b|\bvercel\b|\bnuxt\b|\bastro\b|\bremix\b/i,
    scene:
      'Soft-3D modern web-framework set: Next.js / Vercel logo marks as hero props, black-and-white triangular monoliths, edge-network arcs, blank browser frames',
  },
  {
    match: /\bpython\b|\bpytorch\b|\bjupyter\b|\bdjango\b/i,
    scene:
      'Soft-3D Python / ML toolkit set: Python logo badge as hero prop, notebook-slab stacks with blank pages, tensor-block towers, soft yellow-blue accents',
  },
  {
    match: /\brust\b|\bcargo\b|\bwebkit\b|\bfirefox\b|\bmozilla\b/i,
    scene:
      'Soft-3D systems-language set: Rust / Firefox brand marks as soft-3D props, gear-and-shield sculptures, orange industrial crates, brushed-metal pedestals',
  },
  {
    match: /\bgithub\b|\bgitlab\b|\bgit\b|\bci\b|\bactions\b/i,
    scene:
      'Soft-3D developer-collaboration set: GitHub / GitLab logo marks as hero props, branching path sculptures, merge-node geometry, blank commit-timeline slabs',
  },
  {
    match: /\blinux\b|\bubuntu\b|\bkernel\b|\bopen\s*source\b/i,
    scene:
      'Soft-3D Linux / open-source set: Ubuntu / Linux brand marks as soft-3D badges (no animal characters), terminal slabs with blank screens, package crates, kernel ring sculptures',
  },
  {
    match: /\bsecurity\b|\bcve\b|\bhack\b|\bvulnerability\b|\bzero[- ]day\b|\bmalware\b/i,
    scene:
      'Soft-3D cybersecurity set: padlock sculptures, cracked shield fragments, red alert beacons, firewall lattice walls, dark slate studio with cyan accents',
  },
  {
    match: /\bai\b|\bllm\b|\bmachine learning\b|\bneural\b|\bmodel\b/i,
    scene:
      'Soft-3D AI research set: glowing neural-net lattices, token-stream ribbons, layered model discs, quiet pedestal under cool teal studio light',
  },
];

const GENERIC_DESK =
  /\b(?:developer desktop|drafting table|desk(?:top)?(?: environment)?|keyboard|usb-?c hub|graphics tablet|matte white|empty glass canvas|office desk|computer monitor on (?:a )?desk)\b/i;

const LOGO_CLEAR =
  'Place the brand logo UPPER-LEFT or UPPER-RIGHT (fully visible, never centered behind the lower-center mascot stage)';

/** Fallback when brand is known but no curated motif exists. */
export function brandLogoSceneCue(brand: string): string {
  const name = brand.trim();
  return [
    `Soft-3D branded tech-news set for ${name}:`,
    `make the official ${name} logo / brand mark a large clear soft-3D hero prop`,
    `(wall badge or floating emblem - clearly recognizable ${name} branding).`,
    `${LOGO_CLEAR}.`,
    `Plus topic-related props that match ${name}, premium studio light, empty lower-center stage for a mascot`,
  ].join(' ');
}

export function resolveTopicSceneMotif(...parts: Array<string | null | undefined>): string | null {
  const corpus = parts.filter(Boolean).join(' \n ');
  if (!corpus.trim()) return null;
  for (const motif of MOTIFS) {
    if (motif.match.test(corpus)) return motif.scene;
  }
  const brand = extractFirstBrand(...parts);
  if (brand) return brandLogoSceneCue(brand);
  return null;
}

export function isGenericDeskScene(prompt: string): boolean {
  const p = (prompt || '').trim();
  if (!p) return true;
  return GENERIC_DESK.test(p) && !/\b(?:browser|gpu|chip|neural|chrome|nvidia|openai|html|css|logo|brand)\b/i.test(p);
}

/**
 * Prefer a topic-true scene with brand logo cues in the Flux prompt.
 * If the saved prompt is a generic desk, replace it with a motif / brand logo set.
 */
export function enrichSceneWithTopicMotif(
  scenePrompt: string,
  topicParts: Array<string | null | undefined>,
): string {
  const scene = (scenePrompt || '').trim();
  const brand = extractFirstBrand(...topicParts, scene);
  const motif = resolveTopicSceneMotif(...topicParts, scene);
  const stage =
    `Leave empty lower-center floor for a standing mascot and clear top 20% for HUD text. ${LOGO_CLEAR}`;

  if (!motif) {
    return (
      scene ||
      `Soft-3D tech-news set with concrete topic props matching the article. ${stage}`
    );
  }

  const logoNudge = brand
    ? ` Clearly show the ${brand} logo/brand mark as a large soft-3D prop on the UPPER-LEFT or UPPER-RIGHT - fully visible, never behind the mascot.`
    : '';

  if (!scene || isGenericDeskScene(scene)) {
    return `${motif}.${logoNudge} ${stage}`.replace(/\s+/g, ' ').trim();
  }
  if (scene.toLowerCase().includes(motif.slice(0, 40).toLowerCase())) {
    return brand && !new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(scene)
      ? `${scene}.${logoNudge}`.replace(/\s+/g, ' ').trim()
      : scene;
  }
  return `${motif}.${logoNudge} ${scene}`.replace(/\s+/g, ' ').trim();
}
