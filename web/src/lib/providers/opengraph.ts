/**
 * URL metadata via OpenGraph / Twitter cards / oEmbed discovery. Public pages only, no scraping beyond the HTML head.
 * Defends against SSRF: only http(s), no private address ranges, size-capped reads.
 */
import { USER_AGENT } from "./types";
import type { EntityCandidate } from "./types";

export interface UrlMeta {
  url: string;
  finalUrl: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  type?: string;
  oembedUrl?: string;
  oembed?: Record<string, unknown>;
  provider: string;
}

const PRIVATE = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^\[?::1\]?$/, /^169\.254\./];

export function assertPublicUrl(raw: string): URL {
  const u = new URL(raw);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http(s) URLs are supported");
  if (PRIVATE.some((re) => re.test(u.hostname))) throw new Error("Private network addresses are not allowed");
  return u;
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function metaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /<meta\s+[^>]*?>/gi;
  for (const m of html.match(re) ?? []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(m)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(m)?.[1];
    if (key && content !== undefined && !(key in out)) out[key] = decode(content);
  }
  return out;
}

export async function fetchUrlMeta(raw: string): Promise<UrlMeta> {
  const u = assertPublicUrl(raw);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(u, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    });
    const ctype = res.headers.get("content-type") ?? "";
    const finalUrl = res.url || u.toString();
    const provider = new URL(finalUrl).hostname.replace(/^www\./, "");
    if (ctype.startsWith("image/")) {
      return { url: raw, finalUrl, image: finalUrl, type: "image", provider };
    }
    const reader = res.body?.getReader();
    let html = "";
    if (reader) {
      const dec = new TextDecoder();
      let total = 0;
      while (total < 512 * 1024) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        html += dec.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
    }
    const tags = metaTags(html);
    const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
    const oembedUrl = /<link[^>]+type=["']application\/json\+oembed["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1]
      ?? /<link[^>]+href=["']([^"']+)["'][^>]*type=["']application\/json\+oembed["']/i.exec(html)?.[1];
    let oembed: Record<string, unknown> | undefined;
    if (oembedUrl) {
      try {
        const ou = new URL(decode(oembedUrl), finalUrl);
        assertPublicUrl(ou.toString());
        const r = await fetch(ou, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) });
        if (r.ok) oembed = (await r.json()) as Record<string, unknown>;
      } catch {
        /* oEmbed is optional */
      }
    }
    const image = tags["og:image"] ?? tags["twitter:image"] ?? (oembed?.thumbnail_url as string | undefined);
    return {
      url: raw,
      finalUrl,
      title: tags["og:title"] ?? tags["twitter:title"] ?? (titleTag ? decode(titleTag.trim()) : undefined),
      description: tags["og:description"] ?? tags["description"] ?? tags["twitter:description"],
      image: image ? new URL(image, finalUrl).toString() : undefined,
      siteName: tags["og:site_name"],
      type: tags["og:type"],
      oembedUrl: oembedUrl ? decode(oembedUrl) : undefined,
      oembed,
      provider,
    };
  } finally {
    clearTimeout(t);
  }
}

export function urlMetaToCandidate(meta: UrlMeta): EntityCandidate {
  const host = meta.provider;
  const isVideo = meta.type?.startsWith("video") || /youtube\.com|youtu\.be|vimeo\.com/.test(host) || meta.oembed?.type === "video";
  const isImage = meta.type === "image";
  const kind = isImage ? "image" : isVideo ? "video" : "url";
  return {
    kind,
    title: meta.title ?? meta.finalUrl,
    subtitle: meta.siteName ?? host,
    description: meta.description,
    externalIds: { url: meta.finalUrl },
    attributes: {
      url: meta.finalUrl,
      siteName: meta.siteName,
      ogType: meta.type,
      oembed: meta.oembed ?? null,
      author: (meta.oembed?.author_name as string | undefined) ?? null,
    },
    coverUrl: meta.image,
    provider: "opengraph",
    providerUrl: meta.finalUrl,
    confidence: meta.title ? 0.9 : 0.5,
    tags: [host],
  };
}
