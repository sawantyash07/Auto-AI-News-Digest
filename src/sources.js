const Parser = require("rss-parser");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");
const { Readability } = require("@mozilla/readability");
const GoogleNewsDecoder = require("google-news-decoder");
const { clip, domainFromUrl, normalizeUrl, slugify, stripWhitespace, uniqueBy } = require("./utils");

const parser = new Parser({
  timeout: 15000,
  customFields: {
    item: ["media:content", "content:encoded", "description"],
  },
});
const googleNewsDecoder = new GoogleNewsDecoder();

const KEYWORDS = [
  "ai",
  "artificial intelligence",
  "llm",
  "agent",
  "openai",
  "anthropic",
  "deepmind",
  "gemini",
  "chatgpt",
  "claude",
  "copilot",
  "nvidia",
  "mistral",
  "meta ai",
  "machine learning",
  "generative ai",
  "inference",
  "model",
  "robotics",
];

const FEEDS = [
  {
    name: "Google News Search",
    type: "news",
    weight: 3,
    url: "https://news.google.com/rss/search?q=%28AI%20OR%20%22artificial%20intelligence%22%20OR%20%22generative%20AI%22%20OR%20LLM%20OR%20OpenAI%20OR%20Anthropic%20OR%20DeepMind%20OR%20ChatGPT%20OR%20Claude%20OR%20Gemini%29%20when%3A1d&hl=en-US&gl=US&ceid=US%3Aen",
  },
  {
    name: "TechCrunch AI",
    type: "news",
    weight: 2,
    url: "https://techcrunch.com/category/artificial-intelligence/feed/",
  },
  {
    name: "VentureBeat AI",
    type: "news",
    weight: 2,
    url: "https://venturebeat.com/ai/feed/",
  },
  {
    name: "The Verge AI",
    type: "news",
    weight: 2,
    url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
  },
  {
    name: "Reddit /r/artificial",
    type: "community",
    weight: 1,
    url: "https://www.reddit.com/r/artificial/new/.rss",
  },
  {
    name: "Reddit /r/MachineLearning",
    type: "community",
    weight: 1,
    url: "https://www.reddit.com/r/MachineLearning/new/.rss",
  },
];

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "daily-ai-news-digest/1.0",
        Accept: "application/json, text/html, application/rss+xml, application/xml;q=0.9, */*;q=0.8",
        ...(options.headers || {}),
      },
      redirect: "follow",
    });

    return response;
  } finally {
    clearTimeout(timer);
  }
}

function parsePublishedAt(item) {
  return item.isoDate || item.pubDate || item.published || new Date().toISOString();
}

function normalizeItem(feed, item) {
  const url = item.link || item.guid;
  if (!url) {
    return null;
  }

  const mediaContent = Array.isArray(item["media:content"])
    ? item["media:content"][0]
    : item["media:content"];
  const feedImageUrl = mediaContent?.$?.url || mediaContent?.url || null;

  return {
    title: stripWhitespace(item.title || "Untitled"),
    url,
    source: feed.name,
    sourceType: feed.type,
    sourceWeight: feed.weight,
    publishedAt: parsePublishedAt(item),
    summary: stripWhitespace(item.contentSnippet || item.content || item["content:encoded"] || item.description || ""),
    imageUrl: feedImageUrl,
  };
}

async function fetchFeed(feed, cutoffTime) {
  try {
    const response = await fetchWithTimeout(feed.url, {}, 10000);
    const xml = await response.text();
    const data = await parser.parseString(xml);
    return (data.items || [])
      .map((item) => normalizeItem(feed, item))
      .filter(Boolean)
      .filter((item) => new Date(item.publishedAt).getTime() >= cutoffTime);
  } catch (error) {
    return [{
      title: `Feed unavailable: ${feed.name}`,
      url: feed.url,
      source: feed.name,
      sourceType: "system",
      sourceWeight: 0,
      publishedAt: new Date().toISOString(),
      summary: `Feed fetch failed: ${error.message}`,
      unavailable: true,
    }];
  }
}

function preliminaryScore(story) {
  return scoreStory(story, story.summary || story.title);
}

function isGoogleNewsUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === "news.google.com";
  } catch {
    return false;
  }
}

async function resolveStoryUrl(story) {
  if (!isGoogleNewsUrl(story.url)) {
    return story.url;
  }

  try {
    const decoded = await googleNewsDecoder.decodeGoogleNewsUrl(story.url);
    if (decoded?.status && decoded.decodedUrl) {
      return decoded.decodedUrl;
    }
  } catch {
    // Fall back to the original wrapper URL.
  }

  return story.url;
}

async function fetchHackerNews(cutoffTime) {
  const url = "https://hn.algolia.com/api/v1/search_by_date?query=%28AI%20OR%20OpenAI%20OR%20Anthropic%20OR%20ChatGPT%20OR%20Claude%20OR%20Gemini%29&tags=story&hitsPerPage=40";

  try {
    const response = await fetchWithTimeout(url, {}, 15000);
    const data = await response.json();

    return (data.hits || [])
      .filter((hit) => hit.url && hit.created_at)
      .filter((hit) => new Date(hit.created_at).getTime() >= cutoffTime)
      .map((hit) => ({
        title: stripWhitespace(hit.title || "Untitled"),
        url: hit.url,
        source: "Hacker News",
        sourceType: "community",
        sourceWeight: 1,
        publishedAt: hit.created_at,
        summary: stripWhitespace(hit.story_text || ""),
      }));
  } catch {
    return [];
  }
}

function countKeywordHits(text) {
  const haystack = ` ${String(text || "").toLowerCase()} `;
  return KEYWORDS.reduce((count, keyword) => count + (haystack.includes(keyword.toLowerCase()) ? 1 : 0), 0);
}

function buildSummarySentences(story, extractedText) {
  const sourceText = stripWhitespace(extractedText || story.summary || story.title);
  const sentences = sourceText.split(/(?<=[.!?])\s+/).filter(Boolean);
  const picks = [];

  if (story.summary) {
    picks.push(clip(stripWhitespace(story.summary), 280));
  }

  for (const sentence of sentences) {
    if (picks.length >= 3) {
      break;
    }

    const trimmed = clip(stripWhitespace(sentence), 280);
    if (trimmed && !picks.includes(trimmed)) {
      picks.push(trimmed);
    }
  }

  return picks.slice(0, 3);
}

function scoreStory(story, extractedText) {
  const titleHits = countKeywordHits(story.title) * 1.5;
  const bodyHits = Math.min(countKeywordHits(extractedText), 6);
  const recencyHours = (Date.now() - new Date(story.publishedAt).getTime()) / (1000 * 60 * 60);
  const recencyBonus = recencyHours <= 6 ? 2 : recencyHours <= 12 ? 1 : 0;
  const depthBonus = extractedText.length > 1500 ? 1 : 0;
  const sourceTypeAdjustment = story.sourceType === "news" ? 3 : story.sourceType === "community" ? -4 : 0;

  return Number((story.sourceWeight + sourceTypeAdjustment + titleHits + bodyHits + recencyBonus + depthBonus).toFixed(2));
}

function resolveImageUrl(baseUrl, candidate) {
  if (!candidate) {
    return null;
  }

  try {
    return new URL(candidate, baseUrl).toString();
  } catch {
    return null;
  }
}

function firstContentImage(document, articleUrl) {
  const selectors = [
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
    'meta[property="og:image:url"]',
    "article img",
    "main img",
    "img",
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (!element) {
      continue;
    }

    const rawUrl = element.getAttribute("content")
      || element.getAttribute("src")
      || element.getAttribute("data-src")
      || element.getAttribute("data-lazy-src");
    const absoluteUrl = resolveImageUrl(articleUrl, rawUrl);
    if (absoluteUrl) {
      return absoluteUrl;
    }
  }

  return null;
}

async function downloadImage(imageUrl, imagesDir, title) {
  if (!imageUrl) {
    return null;
  }

  try {
    const response = await fetchWithTimeout(imageUrl, {}, 8000);
    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    const extension = contentType.includes("png")
      ? "png"
      : contentType.includes("jpeg") || contentType.includes("jpg")
        ? "jpg"
        : null;

    if (!extension) {
      return null;
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const filename = `${slugify(title) || "story-image"}.${extension}`;
    const imagePath = path.join(imagesDir, filename);
    fs.writeFileSync(imagePath, bytes);

    return {
      imagePath,
      imageMimeType: contentType,
    };
  } catch {
    return null;
  }
}

async function enrichArticle(story, imagesDir) {
  if (story.unavailable) {
    return {
      ...story,
      extractedText: "",
      summarySentences: [],
      score: 0,
      domain: domainFromUrl(story.url),
      tags: [],
      imagePath: null,
    };
  }

  try {
    const resolvedUrl = await resolveStoryUrl(story);
    const response = await fetchWithTimeout(resolvedUrl, {}, 7000);
    const html = await response.text();
    const dom = new JSDOM(html, { url: resolvedUrl });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();
    const extractedText = stripWhitespace(article?.textContent || story.summary);
    const discoveredImageUrl = firstContentImage(dom.window.document, resolvedUrl) || story.imageUrl;
    const downloadedImage = await downloadImage(discoveredImageUrl, imagesDir, story.title);
    const tags = KEYWORDS.filter((keyword) =>
      extractedText.toLowerCase().includes(keyword.toLowerCase()) ||
      story.title.toLowerCase().includes(keyword.toLowerCase())
    );

    return {
      ...story,
      resolvedUrl,
      extractedText,
      summarySentences: buildSummarySentences(story, extractedText),
      score: scoreStory(story, extractedText),
      domain: domainFromUrl(resolvedUrl),
      tags: tags.slice(0, 6),
      imageUrl: discoveredImageUrl,
      imagePath: downloadedImage?.imagePath || null,
    };
  } catch {
    const fallbackText = stripWhitespace(story.summary);
    const downloadedImage = await downloadImage(story.imageUrl, imagesDir, story.title);

    return {
      ...story,
      resolvedUrl: story.url,
      extractedText: fallbackText,
      summarySentences: buildSummarySentences(story, fallbackText),
      score: scoreStory(story, fallbackText),
      domain: domainFromUrl(story.url),
      tags: KEYWORDS.filter((keyword) => story.title.toLowerCase().includes(keyword.toLowerCase())).slice(0, 6),
      imagePath: downloadedImage?.imagePath || null,
    };
  }
}

async function collectStories(lookbackHours, imagesDir) {
  const cutoffTime = Date.now() - lookbackHours * 60 * 60 * 1000;
  const feedResults = await Promise.all(FEEDS.map((feed) => fetchFeed(feed, cutoffTime)));
  const hackerNews = await fetchHackerNews(cutoffTime);
  const flattened = uniqueBy(
    [...feedResults.flat(), ...hackerNews].filter((story) => story && story.url),
    (story) => `${normalizeUrl(story.url)}|${story.title.toLowerCase()}`
  );
  const candidates = uniqueBy(
    flattened,
    (story) => story.title.toLowerCase()
  )
    .map((story) => ({
      ...story,
      resolvedUrl: story.url,
      score: preliminaryScore(story),
      domain: domainFromUrl(story.url),
      summarySentences: buildSummarySentences(story, story.summary),
      tags: KEYWORDS.filter((keyword) =>
        `${story.title} ${story.summary}`.toLowerCase().includes(keyword.toLowerCase())
      ).slice(0, 6),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);

  const topForDeepRead = candidates.slice(0, 10);
  const remainder = candidates.slice(10);
  const enrichedTop = await Promise.all(topForDeepRead.map((story) => enrichArticle(story, imagesDir)));
  const enriched = [...enrichedTop, ...remainder]
    .sort((a, b) => b.score - a.score)
    .filter((story, index, stories) => {
      if (story.sourceType !== "community") {
        return true;
      }

      const communityBefore = stories
        .slice(0, index + 1)
        .filter((candidate) => candidate.sourceType === "community").length;
      return communityBefore <= 5;
    });

  return enriched.sort((a, b) => b.score - a.score);
}

module.exports = {
  collectStories,
};
