export type DefaultSource = {
  name: string;
  url: string;
  rssUrl: string;
  priority: number;
};

/**
 * Catalog of popular tech / programming feeds.
 * Seeded as available sources; UI checkboxes stay off until the operator selects them.
 */
export const DEFAULT_SOURCES: DefaultSource[] = [
  { name: 'TechCrunch', url: 'https://techcrunch.com', rssUrl: 'https://techcrunch.com/feed/', priority: 90 },
  { name: 'The Verge', url: 'https://www.theverge.com', rssUrl: 'https://www.theverge.com/rss/index.xml', priority: 85 },
  { name: 'Ars Technica', url: 'https://arstechnica.com', rssUrl: 'https://feeds.arstechnica.com/arstechnica/index', priority: 85 },
  { name: 'Hacker News', url: 'https://news.ycombinator.com', rssUrl: 'https://hnrss.org/frontpage', priority: 88 },
  { name: 'Dev.to', url: 'https://dev.to', rssUrl: 'https://dev.to/feed', priority: 80 },
  { name: 'CSS-Tricks', url: 'https://css-tricks.com', rssUrl: 'https://css-tricks.com/feed/', priority: 75 },
  { name: 'Smashing Magazine', url: 'https://www.smashingmagazine.com', rssUrl: 'https://www.smashingmagazine.com/feed/', priority: 75 },
  { name: 'freeCodeCamp News', url: 'https://www.freecodecamp.org/news', rssUrl: 'https://www.freecodecamp.org/news/rss/', priority: 78 },
  { name: 'GitHub Blog', url: 'https://github.blog', rssUrl: 'https://github.blog/feed/', priority: 82 },
  { name: 'Stack Overflow Blog', url: 'https://stackoverflow.blog', rssUrl: 'https://stackoverflow.blog/feed/', priority: 80 },
  { name: 'OpenAI', url: 'https://openai.com/news', rssUrl: 'https://openai.com/news/rss.xml', priority: 86 },
  { name: 'Vercel', url: 'https://vercel.com/blog', rssUrl: 'https://vercel.com/atom', priority: 80 },
  { name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com', rssUrl: 'https://blog.cloudflare.com/rss/', priority: 84 },
  { name: 'React Blog', url: 'https://react.dev/blog', rssUrl: 'https://react.dev/rss.xml', priority: 83 },
  { name: 'Node.js Blog', url: 'https://nodejs.org/en/blog', rssUrl: 'https://nodejs.org/en/feed/blog.xml', priority: 82 },
  { name: 'Chrome Developers', url: 'https://developer.chrome.com/blog', rssUrl: 'https://developer.chrome.com/static/blog/feed.xml', priority: 80 },
  { name: 'Kubernetes Blog', url: 'https://kubernetes.io/blog', rssUrl: 'https://kubernetes.io/feed.xml', priority: 78 },
  { name: 'Docker Blog', url: 'https://www.docker.com/blog', rssUrl: 'https://www.docker.com/blog/feed/', priority: 76 },
  { name: 'AWS News Blog', url: 'https://aws.amazon.com/blogs/aws', rssUrl: 'https://aws.amazon.com/blogs/aws/feed/', priority: 82 },
  { name: 'Microsoft DevBlogs', url: 'https://devblogs.microsoft.com', rssUrl: 'https://devblogs.microsoft.com/feed/', priority: 80 },
  { name: 'Google Developers Blog', url: 'https://developers.googleblog.com', rssUrl: 'https://developers.googleblog.com/feeds/posts/default', priority: 80 },
  { name: 'InfoQ', url: 'https://www.infoq.com', rssUrl: 'https://feed.infoq.com', priority: 77 },
  { name: 'The New Stack', url: 'https://thenewstack.io', rssUrl: 'https://thenewstack.io/feed/', priority: 76 },
  { name: 'Netflix TechBlog', url: 'https://netflixtechblog.com', rssUrl: 'https://netflixtechblog.com/feed', priority: 74 },
  { name: 'Engineering at Meta', url: 'https://engineering.fb.com', rssUrl: 'https://engineering.fb.com/feed/', priority: 74 },
  { name: 'Phoronix', url: 'https://www.phoronix.com', rssUrl: 'https://www.phoronix.com/rss.php', priority: 70 },
  { name: 'Lobsters', url: 'https://lobste.rs', rssUrl: 'https://lobste.rs/rss', priority: 72 },
  { name: 'JavaScript Weekly', url: 'https://javascriptweekly.com', rssUrl: 'https://javascriptweekly.com/rss', priority: 73 },
  { name: 'Python Insider', url: 'https://blog.python.org', rssUrl: 'https://blog.python.org/feeds/posts/default', priority: 72 },
  { name: 'Rust Blog', url: 'https://blog.rust-lang.org', rssUrl: 'https://blog.rust-lang.org/feed.xml', priority: 74 },

  // High-signal AI / coding-agent / platform feeds (catalog only; UI stays unchecked until selected)
  { name: 'Simon Willison', url: 'https://simonwillison.net', rssUrl: 'https://simonwillison.net/atom/everything/', priority: 92 },
  { name: 'Hugging Face Blog', url: 'https://huggingface.co/blog', rssUrl: 'https://huggingface.co/blog/feed.xml', priority: 90 },
  { name: 'Google DeepMind', url: 'https://deepmind.google/blog', rssUrl: 'https://deepmind.google/blog/rss.xml', priority: 89 },
  { name: 'Google AI Blog', url: 'https://blog.google/technology/ai', rssUrl: 'https://blog.google/technology/ai/rss/', priority: 88 },
  { name: 'NVIDIA Developer Blog', url: 'https://developer.nvidia.com/blog', rssUrl: 'https://developer.nvidia.com/blog/feed/', priority: 87 },
  { name: 'Ollama Blog', url: 'https://ollama.com/blog', rssUrl: 'https://ollama.com/blog/rss.xml', priority: 86 },
  { name: 'Mistral AI News', url: 'https://mistral.ai/news', rssUrl: 'https://mistral.ai/news/rss', priority: 85 },
  { name: 'TLDR AI', url: 'https://tldr.tech/ai', rssUrl: 'https://tldr.tech/api/rss/ai', priority: 88 },
  { name: "Ben's Bites", url: 'https://www.bensbites.com', rssUrl: 'https://www.bensbites.com/feed', priority: 84 },
  { name: 'The Rundown AI', url: 'https://www.therundown.ai', rssUrl: 'https://rss.beehiiv.com/feeds/2R3C6Bt5wj.xml', priority: 85 },
  { name: 'web.dev', url: 'https://web.dev', rssUrl: 'https://web.dev/feed.xml', priority: 82 },
  { name: 'GitHub Engineering', url: 'https://github.blog/category/engineering', rssUrl: 'https://github.blog/engineering/feed/', priority: 83 },
  { name: 'Apple ML Research', url: 'https://machinelearning.apple.com', rssUrl: 'https://machinelearning.apple.com/rss.xml', priority: 80 },
  { name: 'AWS Machine Learning Blog', url: 'https://aws.amazon.com/blogs/machine-learning', rssUrl: 'https://aws.amazon.com/blogs/machine-learning/feed/', priority: 81 },
  { name: 'Google Research Blog', url: 'https://research.google/blog', rssUrl: 'https://research.google/blog/rss/', priority: 84 },
];
