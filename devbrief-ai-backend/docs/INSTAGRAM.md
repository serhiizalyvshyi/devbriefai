# Instagram publishing

The MVP includes the Instagram Graph API container -> publish flow.

For the first test, set `INSTAGRAM_DEFAULT_IMAGE_URL` to a public HTTPS image. The generated caption will be attached to that image.

## Illustrated carousels

Generating an Instagram draft or choosing **New carousel** creates a separate set of portrait JPEGs at 1080 × 1350 (4:5). The cover uses the editable headline and a local DevBriefAI mascot. Threads and Telegram keep their own shared still. Click a thumbnail to review the full slide before approval.

Write a one-line hook followed by one bullet per idea in the form `• Short heading - Explanation`. The renderer uses two to eight points that match distinct article images. The cover and closing card bring the total to four to ten slides. Unmatched points stay in the caption. Longer explanations are shortened on the card.

The cover places distinct brand marks next to the mascot. The renderer matches the article text, title, summary, edited copy and source against the aliases in `src/ai/cover-brands.ts`. It uses the local SVG Logos collection from `@iconify-json/logos` and skips unknown names. The draft stores article mentions for offline edits. Choose **New carousel** to scan the full article for an older draft.

The article title determines the palette. Light and dark slides alternate through the closing card. Set `TELEGRAM_CHAT_ID` to a public handle or supply `TELEGRAM_PUBLIC_URL` as a public t.me link to show the address beneath a folded paper plane. Without a valid handle, the slide invites readers to save and share the brief.

The [source audit](SOURCE-AUDIT.md) covers the three editorial topics and feed checks. In Sources, **Select visual feeds** restores the shortlist. With Instagram selected, **Reload articles** checks up to 24 pages in batches of three, rotating among feeds. Within each age group (last week, last month, older, undated), stories with six or more distinct images get priority. Use **Only load stories with 6+ article images** to exclude short candidates on the next reload. Without this filter, stories with two to five pictures can fill the queue. The image count is a technical check before semantic matching. Selecting only Threads or Telegram bypasses the visual checks.

The backend gives the caption writer figure descriptions and nearby passages from the article. A separate request matches screenshots, diagrams, charts and product images to specific points. OpenAI and Gemini receive up to eight small JPEG previews. DeepSeek uses text descriptions and excerpts. Even with the six-image filter, only relevant illustrations become slides. If fewer than two images match, the generation request stops before replacing drafts. The scheduler skips such stories and moves on.

The renderer preserves image proportions and places the brand, article source and page number in a compact footer. Check the original credits and reuse permissions before publishing. Only the finished slides go to Instagram.

### Animated export

New Instagram drafts automatically render as swipeable video carousels (70% target) or Reels (30% target). Both manual and scheduled generation use the same rule. The caption request classifies the story. Technical explainers favor carousels, major announcements favor Reels, and other posts follow the nearest 30% target. If the classification is missing, the title and types of illustrations guide the choice.

The mix counts existing Instagram posts in those two video formats, including drafts and published posts. Photos are excluded. Manual overrides and deletions affect subsequent choices. Regenerating an article preserves its selected format and soundtrack. The ratio applies to generated videos. What you approve and publish can change the final mix.

In **Drafts**, you can change the format before approval. Switching formats saves the text in the editor.

- **Photos** keeps the original JPEG carousel.
- **Video carousel** makes one silent 5-second MP4 per slide at 1080 × 1350. Readers can swipe between clips.
- **Reel 9:16** joins the same clips into a single 1080 × 1920 video. Extra space above and below preserves the whole chart.

Both video formats hold the complete cover still for five seconds, including the mascot and logos. Use **Save edits** on an older video draft to replace its animated cover and refresh the Reel.

The renderer uses local slides and FFmpeg with libx264. Docker includes FFmpeg. For a local installation, put it on PATH or set `FFMPEG_PATH` to the executable. Clips use H.264, 24 fps and yuv420p. Each animation settles on the original illustration. The chart effect progressively reveals original pixels and does not calculate new data points. The image matching step supplies the illustration type when available. Older drafts use the caption and alt text.

Switching formats reuses cached video files. Editing the headline or caption rebuilds the selected format. Keep `uploads/generated` on persistent storage. With localhost or ngrok, the backend uploads each generated MP4 directly to Meta using the [resumable upload API](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media) for Facebook Login for Business. No public tunnel is required. If you set `PUBLIC_API_URL` to a stable HTTPS origin, Meta downloads the MP4 files from that server. A video upload failure stops publishing without switching to photos.

### Music and post preview

Open **Preview post** in Drafts to review the media and caption together. For Reels, open **Music & preview**. If you changed the text, **Save & preview** saves the edits and refreshes the slides first. Review and approval are separate actions.

1. Browse **Minimal electronic**, **Ambient**, **Lo-fi**, **Synthwave** or **Downtempo**, or search for a title or artist. The picker shows music with an in-app preview and enough duration for the Reel. It skips creator sounds and tracks that only have a link to Instagram.
2. Select a track and play the Reel. Set the music volume from 1 to 100.
3. Choose **Save audio**. To remove a saved track, click the cross next to it and confirm **Remove audio**. Approved posts are read-only in the preview until you unapprove them.

The browser synchronizes the silent video with a temporary audio URL. Timing and loudness may differ from the published mix. The exported MP4 stays silent. The draft stores track metadata and volume. Switching to a photo or video carousel retains the choice for a later Reel and excludes it from carousel publishing.

Use the [Instagram Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api) with Facebook Login, a connected professional account and a token with `instagram_basic` and `instagram_content_publish`. Search and music-enabled Reels use `INSTAGRAM_AUDIO_GRAPH_VERSION` (default `v27.0`). Other posts keep using `META_GRAPH_VERSION`. The server passes the selected ID and volume when creating the Reel container. If Meta rejects the audio, the post fails without a silent retry.

Keep `uploads/generated` on persistent storage and set `PUBLIC_API_URL` to the HTTPS API origin. Caption edits reuse locally cached illustrations without calling the provider. Choose **New carousel** to fetch images again for an older draft. Existing published posts and older carousels are unchanged.

Run `npm run test:instagram` in the backend for offline tests.

Use an Instagram professional account and current Meta permissions.
