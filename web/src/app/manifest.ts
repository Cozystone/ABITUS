import type { MetadataRoute } from "next";

/** PWA manifest. `share_target` follows the pattern observed in research/rea/pwa-share-target. */
export default function manifest(): MetadataRoute.Manifest & { share_target: unknown } {
  return {
    name: "ABITUS",
    short_name: "ABITUS",
    description: "Discover what moves you. A personal taste operating system.",
    start_url: "/m/capture?source=pwa",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f1ea",
    theme_color: "#16150f",
    lang: "en",
    categories: ["lifestyle", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/capture/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url", files: [{ name: "files", accept: ["image/*"] }] },
    },
  };
}
