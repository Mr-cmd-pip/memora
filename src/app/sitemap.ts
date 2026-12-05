import type { MetadataRoute } from "next";

// Only pages anyone can open. Signed-in pages, and notes or decks, are not listed.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "") || "https://cardio-gilt.vercel.app";
  return [{ url: `${base}/` }, { url: `${base}/explore` }, { url: `${base}/terms` }, { url: `${base}/privacy` }, { url: `${base}/guidelines` }];
}
