/**
 * The product's name and public identity, in one place. Change the brand here (and in public/brand/).
 * Internal identifiers (cookie names, storage keys, the database file, the export format tag) are
 * deliberately NOT derived from this: renaming them would sign users out and orphan their data.
 */
export const BRAND = {
  name: "Memora",
  tagline: "Make knowledge last.",
  /** Meta description, search results and social previews. */
  description:
    "Transform your notes into knowledge with Memora. Create AI-powered flashcards, organize study materials, and remember more with spaced repetition.",
  /** Page title when there is no page-specific one. */
  title: "Memora — Your AI-Powered Learning Workspace",
  /** Fallback only: production sets APP_URL. A new domain is configured there, not here. */
  url: "https://memora-knowledge.vercel.app",
  logo: {
    icon: "/brand/memora-icon.svg",
    full: "/brand/memora-logo.svg",
    ogImage: "/brand/og-image.png",
  },
} as const;
