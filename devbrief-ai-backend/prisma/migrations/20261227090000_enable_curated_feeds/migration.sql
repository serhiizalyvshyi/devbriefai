UPDATE "Source"
SET "enabled" = true, "updatedAt" = CURRENT_TIMESTAMP
WHERE "enabled" = false
  AND (
    ("name" = 'OpenAI' AND "rssUrl" = 'https://openai.com/news/rss.xml')
    OR ("name" = 'GitHub Blog' AND "rssUrl" = 'https://github.blog/feed/')
  );
