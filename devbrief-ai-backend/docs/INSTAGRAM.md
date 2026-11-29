# Instagram publishing

The MVP includes the Instagram Graph API container -> publish flow.

For the first test, set `INSTAGRAM_DEFAULT_IMAGE_URL` to a public HTTPS image. The generated caption will be attached to that image.

Production upgrade:
1. Generate a unique editorial card from each post's `imagePrompt`.
2. Store it in Cloudinary, S3 or Supabase Storage.
3. Pass that public URL to the publisher instead of the fallback image.
4. Optionally add carousel and Reel adapters.

Use an Instagram professional account and current Meta permissions.
