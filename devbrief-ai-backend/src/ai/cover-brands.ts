import { icons } from '@iconify-json/logos';

// Keep ambiguous words out of the automatic matches. Keys are local SVG Logos IDs.
// List product aliases explicitly so "Visual Studio Code" only gets the VS Code mark.
const aliases: Record<string, string[]> = {
  'google-icon': ['Google', 'Google Cloud', 'GCP', 'DeepMind', 'Google DeepMind'],
  'google-gemini-icon': ['Gemini'],
  'microsoft-icon': ['Microsoft'],
  'visual-studio-code': ['Visual Studio Code', 'VS Code', 'VSCode'],
  'visual-studio': ['Visual Studio'],
  'openai-icon': ['OpenAI', 'Open AI', 'ChatGPT', 'GPT-4', 'GPT-5', 'Codex'],
  'anthropic-icon': ['Anthropic'],
  'claude-icon': ['Claude', 'Claude Code'],
  'mistral-ai-icon': ['Mistral', 'Mistral AI'],
  'hugging-face-icon': ['Hugging Face', 'HuggingFace'],
  'x-ai': ['xAI'],
  'stability-ai-icon': ['Stability AI', 'Stable Diffusion'],
  'togetherai-icon': ['Together AI'],
  'meta-icon': ['Meta', 'Meta AI', 'Llama'],
  'apple': ['Apple', 'iPhone', 'iOS', 'macOS', 'iPad', 'MacBook'],
  'aws': ['AWS', 'Amazon', 'Amazon Web Services', 'SageMaker'],
  'nvidia': ['NVIDIA', 'CUDA'],
  'smashingmagazine': ['Smashing Magazine'],
  'microsoft-windows-icon': ['Windows 11', 'Windows 10', 'Microsoft Windows'],
  'nodejs-icon': ['Node.js', 'NodeJS'],
  'nextjs-icon': ['Next.js', 'NextJS'],
  'vue': ['Vue.js', 'VueJS', 'Vue'],
  'react': ['React.js', 'ReactJS', 'React Native'],
  'tailwindcss-icon': ['Tailwind CSS', 'TailwindCSS'],
  'postgresql': ['Postgres', 'PostgreSQL'],
  'linux-tux': ['Linux'],
  'digital-ocean-icon': ['DigitalOcean'],
  'raspberry-pi': ['Raspberry Pi'],
  'kubernetes': ['Kubernetes', 'K8s'],
  'go': ['Golang'],
};

const singleNames = [
  'android', 'cloudflare', 'github', 'gitlab', 'azure', 'adobe', 'docker', 'jetbrains',
  'deepseek', 'perplexity', 'grok', 'qwen', 'ollama', 'openrouter', 'langchain', 'cohere',
  'groq', 'pytorch', 'tensorflow', 'vercel', 'netlify', 'supabase', 'mongodb', 'mysql',
  'redis', 'oracle', 'snowflake', 'databricks', 'firebase', 'grafana', 'terraform',
  'sentry', 'datadog', 'replit', 'postman', 'atlassian', 'bitbucket', 'jira', 'notion',
  'figma', 'slack', 'stripe', 'shopify', 'discord', 'telegram', 'whatsapp', 'facebook',
  'instagram', 'linkedin', 'youtube', 'tiktok', 'spotify', 'reddit', 'bluesky', 'twitter',
  'intel', 'amd', 'qualcomm', 'samsung', 'ibm', 'salesforce', 'vmware', 'mozilla',
  'firefox', 'chrome', 'ubuntu', 'wordpress', 'flutter', 'kotlin', 'typescript',
  'javascript', 'python', 'java', 'npm', 'deno', 'vite', 'eslint', 'laravel',
];
for (const name of singleNames) {
  const key = icons.icons[name + '-icon'] ? name + '-icon' : name;
  aliases[key] = [name];
}

const exactCase = new Map(Object.entries({
  Cursor: 'cursor-icon', React: 'react', Rust: 'rust', Swift: 'swift', Angular: 'angular-icon',
  Bun: 'bun', Brave: 'brave', Unity: 'unity', ARM: 'arm', Arm: 'arm', Linear: 'linear-icon',
}));
const lookup = new Map(Object.entries(aliases).flatMap(([id, names]) =>
  names.map(name => [name.toLowerCase(), id] as const)));
const terms = [...lookup.keys(), ...exactCase.keys()].sort((a, b) => b.length - a.length)
  .map(term => term.replaceAll('.', '\\.')).join('|');
const mentions = new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${terms})(?![\p{L}\p{N}_])`, 'giu');
export const brandIds = new Set([...Object.keys(aliases), ...exactCase.values()]);

export function detectBrands(...parts: string[]) {
  const found = new Set<string>();
  for (const part of parts) {
    const text = part.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ');
    for (const [name] of text.matchAll(mentions)) {
      const id = lookup.get(name.toLowerCase()) ?? exactCase.get(name);
      if (id) found.add(id);
    }
  }
  return [...found];
}

// Fit all marks into a separate strip left of the mascot. Large collections
// gain columns instead of clipping the bottom of the cover or hiding logos.
export function brandPositions(count: number) {
  if (!count) return [];
  const columns = count <= 4 ? 1 : Math.ceil(Math.sqrt(count * 0.42));
  const rows = Math.ceil(count / columns);
  const step = Math.floor(Math.min(244, 284 / columns, 670 / rows));
  const size = Math.floor(step * 0.82);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const rowLength = Math.min(columns, count - row * columns);
    const drift = columns === 1 && count > 1 ? (row % 2 ? 25 : -20) : 0;
    return {
      x: Math.round(214 + drift + (index % columns - (rowLength - 1) / 2) * step - size / 2),
      y: Math.round(815 + (row - (rows - 1) / 2) * step - size / 2),
      size,
    };
  });
}

export function brandMarks(ids: string[]) {
  const keys = [...new Set(ids)].filter(id => brandIds.has(id) && icons.icons[id]);
  return brandPositions(keys.length).map(({ x, y, size }, index) => {
    const icon = icons.icons[keys[index]];
    const w = icon.width ?? icons.width ?? 256;
    const h = icon.height ?? icons.height ?? 256;
    const inset = Math.round(size * (w > h * 2 ? 0.09 : 0.17));
    const box = size - 2 * inset;
    const radius = Math.round(size * 0.29);
    return `<g transform="translate(${x} ${y})">
      <rect y="6" width="${size}" height="${size}" rx="${radius}" fill="#191335" opacity=".1"/>
      <rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/>
      <svg x="${inset}" y="${inset}" width="${box}" height="${box}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">${icon.body}</svg>
    </g>`;
  }).join('');
}
