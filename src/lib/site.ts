import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

/** One product description for metadata, so the landing page, social cards and search results agree. */
export const SITE_DESCRIPTION = BRAND.description;

/** Shared Open Graph block. A page that sets its own `openGraph` replaces the layout's whole object, so pages spread this. */
export const OPEN_GRAPH: NonNullable<Metadata["openGraph"]> = {
  type: "website",
  siteName: BRAND.name,
  title: BRAND.title,
  description: SITE_DESCRIPTION,
  images: [{ url: BRAND.logo.ogImage, width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` }],
};
