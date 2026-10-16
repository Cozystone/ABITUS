import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import sharp from "sharp";
import { fetchRemoteImage, isCacheableCoverUrl, isPrivateHost } from "./cover-cache";

let base = "";
let server: http.Server;
let png: Buffer;

beforeAll(async () => {
  png = await sharp({ create: { width: 64, height: 40, channels: 3, background: "#b5452b" } }).png().toBuffer();
  server = http.createServer((req, res) => {
    if (req.url === "/cover.png") return res.writeHead(200, { "content-type": "image/png" }).end(png);
    if (req.url === "/redirect") return res.writeHead(302, { location: "/cover.png" }).end();
    if (req.url === "/html") return res.writeHead(200, { "content-type": "text/html" }).end("<html>not an image</html>");
    if (req.url === "/huge") {
      res.writeHead(200, { "content-type": "image/png" });
      const chunk = Buffer.alloc(256 * 1024);
      let sent = 0;
      const push = () => {
        while (sent < 4 * 1024 * 1024 && res.write(chunk)) sent += chunk.length;
        if (sent < 4 * 1024 * 1024) res.once("drain", push);
        else res.end();
      };
      return push();
    }
    if (req.url === "/slow") return void setTimeout(() => res.writeHead(200, { "content-type": "image/png" }).end(png), 2_000);
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(() => server.close());

describe("cover cache policy", () => {
  it("accepts only public https urls that we do not already serve", () => {
    expect(isCacheableCoverUrl("https://coverartarchive.org/release-group/x/front-250")).toBe(true);
    expect(isCacheableCoverUrl("https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=600")).toBe(true);
    expect(isCacheableCoverUrl("http://example.com/a.png")).toBe(false);
    expect(isCacheableCoverUrl("https://localhost/a.png")).toBe(false);
    expect(isCacheableCoverUrl("https://10.0.0.5/a.png")).toBe(false);
    expect(isCacheableCoverUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isCacheableCoverUrl("/api/files/ws_1/img_1/display.webp")).toBe(false);
    expect(isCacheableCoverUrl(null)).toBe(false);
  });
  it("classifies private hosts", () => {
    for (const h of ["localhost", "app.localhost", "printer.local", "127.0.0.1", "192.168.1.4", "172.20.0.1", "100.70.1.1", "[::1]"]) expect(isPrivateHost(h), h).toBe(true);
    for (const h of ["upload.wikimedia.org", "image.tmdb.org", "archive.org"]) expect(isPrivateHost(h), h).toBe(false);
  });
});

describe("fetchRemoteImage", () => {
  it("downloads an image and reports its content type and final url after redirects", async () => {
    const r = await fetchRemoteImage(`${base}/redirect`, { allowPrivate: true });
    expect(r.contentType).toBe("image/png");
    expect(r.finalUrl).toBe(`${base}/cover.png`);
    expect(r.data.equals(png)).toBe(true);
    const meta = await sharp(r.data).metadata();
    expect([meta.width, meta.height]).toEqual([64, 40]);
  });
  it("rejects non-image responses", async () => {
    await expect(fetchRemoteImage(`${base}/html`, { allowPrivate: true })).rejects.toThrow(/not an image/);
  });
  it("stops reading once the size cap is exceeded", async () => {
    await expect(fetchRemoteImage(`${base}/huge`, { allowPrivate: true, maxBytes: 1024 * 1024 })).rejects.toThrow(/exceeds/);
  });
  it("times out", async () => {
    await expect(fetchRemoteImage(`${base}/slow`, { allowPrivate: true, timeoutMs: 300 })).rejects.toThrow();
  });
  it("refuses private hosts unless explicitly allowed", async () => {
    await expect(fetchRemoteImage(`${base}/cover.png`)).rejects.toThrow(/private host/);
  });
});
