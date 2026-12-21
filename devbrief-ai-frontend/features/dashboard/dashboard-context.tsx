"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";
import { readArticleQueueIds, writeArticleQueueIds } from "@/lib/article-queue";
import {
  readSelectedPlatforms,
  writeSelectedPlatforms,
} from "@/lib/platform-prefs";
import {
  readSelectedSourceIds,
  writeSelectedSourceIds,
} from "@/lib/source-prefs";
import type { Article, AudioChoice, InstagramFormat, NewsSource, Post, PostPlatform } from "@/lib/types";

const ARTICLE_LIMIT = 5;
const DEFAULT_PLATFORMS: PostPlatform[] = ["TELEGRAM", "THREADS", "INSTAGRAM"];

type DashboardContextValue = {
  sources: NewsSource[];
  selectedSourceIds: string[];
  articles: Article[];
  posts: Post[];
  selectedArticleId: string | null;
  selectedPosts: Post[];
  selectedPlatforms: PostPlatform[];
  editorNotes: string;
  booting: boolean;
  busy: string;
  busyArticleId: string | null;
  busyPostId: string | null;
  hint: string;
  error: string;
  approvedCount: number;
  batchCount: number;
  updateTikTok: (id: string, patch: Partial<Post>, message?: string) => void;
  setSelectedArticleId: (id: string | null) => void;
  setEditorNotes: (value: string) => void;
  togglePlatform: (platform: PostPlatform) => void;
  clearMessages: () => void;
  reloadArticles: (longOnly?: boolean) => Promise<void>;
  createSource: (input: {
    name: string;
    url: string;
    rssUrl: string;
  }) => Promise<void>;
  toggleSelectSource: (id: string) => void;
  selectAllSources: () => void;
  selectVisualSources: () => void;
  selectNoSources: () => void;
  deleteSource: (id: string) => Promise<void>;
  deleteSources: (ids: string[]) => Promise<void>;
  deleteArticle: (id: string) => Promise<void>;
  deleteArticles: (ids: string[]) => Promise<void>;
  deletePost: (id: string) => Promise<void>;
  deletePosts: (ids: string[]) => Promise<void>;
  scoreArticle: (id: string) => Promise<void>;
  generateForArticle: (id: string) => Promise<boolean>;
  savePost: (post: Post, instagramFormat?: InstagramFormat, audio?: AudioChoice | null) => Promise<boolean>;
  regenerateImage: (postId: string, prompt?: string) => Promise<void>;
  approvePost: (id: string) => Promise<boolean>;
  approvePosts: (ids: string[]) => Promise<boolean>;
  rejectPost: (id: string) => Promise<boolean>;
  rejectPosts: (ids: string[]) => Promise<boolean>;
  publishApproved: () => Promise<void>;
  updateLocalPost: (id: string, patch: Partial<Post>) => void;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<NewsSource[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [allPosts, setPosts] = useState<Post[]>([]);
  const posts = useMemo(
    () => allPosts.filter((post) => post.status !== "PUBLISHED"),
    [allPosts],
  );
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(
    null,
  );
  const [selectedPlatforms, setSelectedPlatforms] =
    useState<PostPlatform[]>(DEFAULT_PLATFORMS);
  const [editorNotes, setEditorNotes] = useState("");
  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState("");
  const [busyArticleId, setBusyArticleId] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");

  const patchPost = useCallback((updated: Post) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === updated.id
          ? {
              ...post,
              ...updated,
              article: updated.article ?? post.article,
            }
          : post,
      ),
    );
  }, []);

  const persistArticles = useCallback((next: Article[]) => {
    const limited = next.slice(0, ARTICLE_LIMIT);
    setArticles(limited);
    writeArticleQueueIds(limited.map((article) => article.id));
  }, []);

  const loadPosts = useCallback(async () => {
    setPosts(await api.listPosts());
  }, []);

  useEffect(() => {
    async function boot() {
      setBooting(true);
      try {
        const platforms = readSelectedPlatforms(DEFAULT_PLATFORMS);
        setSelectedPlatforms(platforms);
        const [nextSources, nextPosts] = await Promise.all([
          api.listSources(),
          api.listPosts(),
        ]);
        setSources(nextSources);
        setPosts(nextPosts);
        const validIds = new Set(
          nextSources
            .filter((source) => source.rssUrl)
            .map((source) => source.id),
        );
        const visual = nextSources.filter(s => s.enabled && s.topic && s.rssUrl);
        const defaults = visual.map(s => s.id);
        const previous = visual.filter(s => !s.focus).map(s => s.id);
        const restored = readSelectedSourceIds(defaults, previous).filter((id) =>
          validIds.has(id),
        );
        setSelectedSourceIds(restored);
        writeSelectedSourceIds(restored);

        const savedIds = readArticleQueueIds();
        if (savedIds.length) {
          const loaded = await api.listArticlesByIds(savedIds, platforms.includes("INSTAGRAM"));
          const selected = new Set(nextSources.filter(s => restored.includes(s.id)).map(s => s.name));
          const available = loaded.filter(article => selected.has(article.source.name));
          persistArticles(available);
          if (!available.length) {
            setHint(
              "Reload articles to find stories from your selected sources.",
            );
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load dashboard",
        );
      } finally {
        setBooting(false);
      }
    }
    void boot();
  }, [persistArticles]);

  const selectedPosts = useMemo(
    () => posts.filter((post) => post.articleId === selectedArticleId),
    [posts, selectedArticleId],
  );

  const approvedCount = useMemo(
    () => posts.filter((post) => post.status === "APPROVED").length,
    [posts],
  );

  async function run<T>(
    label: string,
    fn: () => Promise<T>,
    options?: { articleId?: string; postId?: string },
  ): Promise<T | undefined> {
    setBusy(label);
    setBusyArticleId(options?.articleId ?? null);
    setBusyPostId(options?.postId ?? null);
    setError("");
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return undefined;
    } finally {
      setBusy("");
      setBusyArticleId(null);
      setBusyPostId(null);
    }
  }

  async function reloadArticles(longOnly = false) {
    await run("reload-articles", async () => {
      if (!selectedSourceIds.length) {
        setHint("Select at least one source on the Sources page, then reload.");
        return;
      }
      const excludeIds = articles.map((article) => article.id);
      const data = await api.reloadArticles(
        ARTICLE_LIMIT,
        excludeIds,
        selectedSourceIds,
        selectedPlatforms.includes("INSTAGRAM"),
        longOnly,
      );
      persistArticles(data.articles);
      setSelectedArticleId(null);
      if (data.message) {
        setHint(data.message);
        return;
      }
      const sameAsBefore =
        data.articles.length === excludeIds.length &&
        data.articles.every((article) => excludeIds.includes(article.id));
      setHint(
        !data.count
          ? "No unused articles found in the selected sources."
          : sameAsBefore
            ? `Still the same ${data.count} unused article(s) — no other unused stories yet.`
            : `Loaded ${data.count} unused article(s) from selected sources.`,
      );
      await loadPosts();
    });
  }

  async function createSource(input: {
    name: string;
    url: string;
    rssUrl: string;
  }) {
    await run("create-source", async () => {
      await api.createSource({
        name: input.name,
        url: input.url,
        rssUrl: input.rssUrl || null,
        enabled: true,
      });
      setSources(await api.listSources());
      // Added to catalog only — operator must tick the checkbox to search it.
      setHint(
        `Source "${input.name}" added. Tick its checkbox to include it in search.`,
      );
    });
  }

  function toggleSelectSource(id: string) {
    setSelectedSourceIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      writeSelectedSourceIds(next);
      return next;
    });
  }

  function selectAllSources() {
    const next = sources
      .filter((source) => source.rssUrl)
      .map((source) => source.id);
    writeSelectedSourceIds(next);
    setSelectedSourceIds(next);
  }

  function selectVisualSources() {
    const ids = sources.filter(s => s.topic && s.rssUrl).map(s => s.id);
    writeSelectedSourceIds(ids);
    setSelectedSourceIds(ids);
  }

  function selectNoSources() {
    writeSelectedSourceIds([]);
    setSelectedSourceIds([]);
  }

  async function deleteSource(id: string) {
    await deleteSources([id]);
  }

  async function deleteSources(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return;
    await run("delete-sources", async () => {
      await api.deleteSources(unique);
      setSources(await api.listSources());
      setSelectedSourceIds((prev) => {
        const next = prev.filter((item) => !unique.includes(item));
        writeSelectedSourceIds(next);
        return next;
      });
      const savedIds = readArticleQueueIds();
      if (savedIds.length) {
        persistArticles(await api.listArticlesByIds(savedIds));
      }
      setHint(
        unique.length === 1
          ? "Source deleted."
          : `Deleted ${unique.length} sources.`,
      );
    });
  }

  async function deleteArticle(id: string) {
    await deleteArticles([id]);
  }

  async function deleteArticles(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return;
    await run("delete-articles", async () => {
      await api.deleteArticles(unique);
      persistArticles(articles.filter((a) => !unique.includes(a.id)));
      if (selectedArticleId && unique.includes(selectedArticleId))
        setSelectedArticleId(null);
      await loadPosts();
      setHint(
        unique.length === 1
          ? "Article deleted."
          : `Deleted ${unique.length} articles.`,
      );
    });
  }

  async function deletePost(id: string) {
    await deletePosts([id]);
  }

  async function deletePosts(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return;
    await run(
      "delete-posts",
      async () => {
        await api.deletePosts(unique);
        setPosts((prev) => prev.filter((p) => !unique.includes(p.id)));
        setHint(
          unique.length === 1
            ? "Draft deleted."
            : `Deleted ${unique.length} drafts.`,
        );
      },
      unique.length === 1 ? { postId: unique[0] } : undefined,
    );
  }

  async function scoreArticle(id: string) {
    await run(
      "score",
      async () => {
        const updated = await api.scoreArticle(id);
        persistArticles(
          articles.map((article) => (article.id === id ? { ...article, ...updated } : article)),
        );
        setSelectedArticleId(id);
        if (updated.status === "REJECTED") {
          setHint(
            `AI score ${updated.relevanceScore ?? "—"}/100 — below threshold. Article kept; you can still generate posts or delete it.`,
          );
          return;
        }
        setHint(
          `AI score ${updated.relevanceScore ?? "—"}/100 — passed. Ready to generate posts.`,
        );
      },
      { articleId: id },
    );
  }

  function togglePlatform(platform: PostPlatform) {
    setSelectedPlatforms((prev) => {
      const next = prev.includes(platform)
        ? prev.filter((item) => item !== platform)
        : [...prev, platform];
      writeSelectedPlatforms(next);
      return next;
    });
  }

  async function generateForArticle(id: string) {
    if (!selectedPlatforms.length) {
      setError(
        "Select at least one platform to generate a draft.",
      );
      return false;
    }
    const platforms = [...selectedPlatforms];
    const result = await run(
      "generate",
      async () => {
        const created = await api.generateForArticle(
          id,
          editorNotes,
          platforms,
        );
        persistArticles(articles.filter((article) => article.id !== id));
        setSelectedArticleId(id);
        setPosts((prev) => {
          const keep = prev.filter(
            (post) =>
              !(
                post.articleId === id &&
                platforms.includes(post.platform as PostPlatform) &&
                post.status !== "PUBLISHED"
              ),
          );
          const createdIds = new Set(created.map((post) => post.id));
          const withoutDupes = keep.filter((post) => !createdIds.has(post.id));
          return [...created, ...withoutDupes];
        });
        await loadPosts();
        const failed = created.find(post => platforms.includes(post.platform as PostPlatform) && post.status === "FAILED");
        if (failed) {
          setHint("");
          setError(failed.error || "Some drafts need attention.");
        } else {
          setHint(`Drafts generated for ${platforms.join(", ")}. Open Drafts to edit, approve, and publish.`);
        }
        return true;
      },
      { articleId: id },
    );
    return Boolean(result);
  }

  async function savePost(post: Post, instagramFormat?: InstagramFormat, reelAudio?: AudioChoice | null) {
    const saved = await run(
      instagramFormat ?? "save",
      async () => {
        const updated = await api.savePost(post.id, {
          instagramFormat,
          reelAudio,
          content: post.content,
          imagePrompt: post.imagePrompt ?? undefined,
          imageHeadline: post.imageHeadline ?? undefined,
        });
        patchPost({ ...updated, hasLocalEdits: false });
        return true;
      },
      { postId: post.id },
    );
    return Boolean(saved);
  }

  async function regenerateImage(postId: string, prompt?: string) {
    await run(
      "image",
      async () => {
        const local = posts.find((post) => post.id === postId);
        if (local && local.platform !== "TIKTOK") {
          await api.savePost(postId, {
            ...(local.platform === "INSTAGRAM"
              ? { content: local.content }
              : { imagePrompt: prompt ?? local.imagePrompt ?? undefined }),
            imageHeadline: local.imageHeadline ?? undefined,
          });
        }
        await api.regenerateImage(postId, prompt);
        await loadPosts();
      },
      { postId },
    );
  }

  async function approvePost(id: string) {
    const draft = posts.find(post => post.id === id);
    if (draft?.platform === "TIKTOK" && draft.hasLocalEdits && !await savePost(draft)) return false;
    const result = await run(
      "approve",
      async () => {
        const updated = await api.approvePost(id);
        patchPost(updated);
        return true;
      },
      { postId: id },
    );
    return Boolean(result);
  }

  async function approvePosts(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return false;
    for (const draft of posts) {
      if (unique.includes(draft.id) && draft.platform === "TIKTOK" && draft.hasLocalEdits && !await savePost(draft)) return false;
    }
    const result = await run("approve", async () => {
      for (const id of unique) {
        const updated = await api.approvePost(id);
        patchPost(updated);
      }
      setHint(
        unique.length === 1
          ? "Draft approved."
          : `Approved ${unique.length} drafts. Ready to publish.`,
      );
      return true;
    });
    return Boolean(result);
  }

  async function rejectPost(id: string) {
    const result = await run(
      "reject",
      async () => {
        const updated = await api.rejectPost(id);
        patchPost(updated);
        setHint("Approval cancelled — draft is editable again.");
        return true;
      },
      { postId: id },
    );
    return Boolean(result);
  }

  async function rejectPosts(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return false;
    const result = await run("reject", async () => {
      for (const id of unique) {
        const updated = await api.rejectPost(id);
        patchPost(updated);
      }
      setHint(
        unique.length === 1
          ? "Approval cancelled — draft is editable again."
          : `Unapproved ${unique.length} drafts.`,
      );
      return true;
    });
    return Boolean(result);
  }

  async function publishApproved() {
    await run("publish", async () => {
      setHint("");
      const results = await api.publishApproved();
      await loadPosts();
      const failed = results.filter(result => !result.ok);
      if (failed.length) {
        const platforms = new Set(failed.map(result => posts.find(post => post.id === result.id)?.platform).filter(Boolean));
        const where = platforms.size ? ` on ${[...platforms].join(", ")}` : "";
        setError(`Published ${results.length - failed.length} of ${results.length}. Publishing failed${where}. Check the affected drafts for details.`);
      } else {
        setHint(results.length ? `Published ${results.length} of ${results.length}.` : "No approved posts to publish.");
      }
    });
  }

  function updateLocalPost(id: string, patch: Partial<Post>) {
    setPosts((prev) =>
      prev.map((post) => (post.id === id ? { ...post, ...patch, hasLocalEdits: true } : post)),
    );
  }

  function clearMessages() {
    setHint("");
    setError("");
  }

  const value: DashboardContextValue = {
    sources,
    selectedSourceIds,
    articles,
    posts,
    selectedArticleId,
    selectedPosts,
    selectedPlatforms,
    editorNotes,
    booting,
    busy,
    busyArticleId,
    busyPostId,
    hint,
    error,
    approvedCount,
    batchCount: posts.filter(post => post.status === "APPROVED" && post.platform !== "TIKTOK").length,
    updateTikTok(id, patch, message) {
      setPosts(prev => prev.map(post => post.id === id ? { ...post, ...patch } : post));
      if (message) { setHint(message); setError(""); }
    },
    setSelectedArticleId,
    setEditorNotes,
    togglePlatform,
    clearMessages,
    reloadArticles,
    createSource,
    toggleSelectSource,
    selectAllSources,
    selectVisualSources,
    selectNoSources,
    deleteSource,
    deleteSources,
    deleteArticle,
    deleteArticles,
    deletePost,
    deletePosts,
    scoreArticle,
    generateForArticle,
    savePost,
    regenerateImage,
    approvePost,
    approvePosts,
    rejectPost,
    rejectPosts,
    publishApproved,
    updateLocalPost,
  };

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error("useDashboard must be used within DashboardProvider");
  }
  return ctx;
}
