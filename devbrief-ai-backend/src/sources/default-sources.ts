type DefaultSource = {
  name: string;
  url: string;
  rssUrl: string;
  priority: number;
  topic: string;
  focus: string;
};

export const DEFAULT_SOURCES: DefaultSource[] = [
  { name: 'OpenAI', url: 'https://openai.com/news', rssUrl: 'https://openai.com/news/rss.xml', priority: 86, topic: 'AI', focus: 'Model releases, coding tools and agent APIs' },
  { name: 'Google Gemini', url: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/', rssUrl: 'https://blog.google/products/gemini/rss/',
    priority: 95, topic: 'AI', focus: 'First-party Gemini launches, evaluations and product changes' },
  { name: 'Interconnects', url: 'https://www.interconnects.ai', rssUrl: 'https://www.interconnects.ai/feed',
    priority: 92, topic: 'AI', focus: 'First reports on open models, training and research labs' },
  { name: 'LangChain Blog', url: 'https://www.langchain.com/blog', rssUrl: 'https://www.langchain.com/blog/rss.xml',
    priority: 96, topic: 'Coding', focus: 'Agent frameworks, deployment patterns and traces' },
  { name: 'Roboflow', url: 'https://roboflow.com/blog', rssUrl: 'https://blog.roboflow.com/rss/',
    priority: 97, topic: 'AI', focus: 'Vision model releases, image comparisons and working demos' },
  { name: 'VS Code', url: 'https://code.visualstudio.com', rssUrl: 'https://code.visualstudio.com/feed.xml', priority: 95, topic: 'Coding', focus: 'Editor releases, coding agents and developer workflows' },
  { name: 'GitHub Blog', url: 'https://github.blog', rssUrl: 'https://github.blog/feed/', priority: 82, topic: 'Coding', focus: 'GitHub releases, Copilot and open source' },
  { name: 'The Pragmatic Engineer', url: 'https://newsletter.pragmaticengineer.com', rssUrl: 'https://newsletter.pragmaticengineer.com/feed',
    priority: 90, topic: 'Coding', focus: 'First-hand engineering reports and production incidents' },
];

// Keep historical articles and drafts linked to the catalog entries they came from.
export const RETIRED_SOURCE_NAMES = [
  'Ahead of AI', 'Latent Space', 'AI Tidbits', "It's FOSS Apps",
  'Hamel Husain', 'ClickHouse', 'Tailscale', 'Chips and Cheese',
  'Windows Latest', 'ServeTheHome', 'Visual Studio Blog', 'Android Developers',
  'Google Cloud', 'Anthropic News', 'TechCrunch', 'The Verge',
  'Ars Technica', 'Hacker News', 'Dev.to', 'CSS-Tricks',
  'Smashing Magazine', 'freeCodeCamp News', 'Stack Overflow Blog', 'Vercel',
  'Cloudflare Blog', 'React Blog', 'Node.js Blog', 'Chrome Developers',
  'Kubernetes Blog', 'Docker Blog', 'AWS News Blog', 'Microsoft DevBlogs',
  'Google Developers Blog', 'InfoQ', 'The New Stack', 'Netflix TechBlog',
  'Engineering at Meta', 'Phoronix', 'Lobsters', 'JavaScript Weekly',
  'Python Insider', 'Rust Blog', 'Simon Willison', 'Hugging Face Blog',
  'Google DeepMind', 'Google AI Blog', 'NVIDIA Developer Blog', 'Ollama Blog',
  'Mistral AI News', 'TLDR AI', "Ben's Bites", 'The Rundown AI',
  'web.dev', 'GitHub Engineering', 'Apple ML Research', 'AWS Machine Learning Blog',
  'Google Research Blog',
];

export const searchableSource = { name: { notIn: RETIRED_SOURCE_NAMES } };
