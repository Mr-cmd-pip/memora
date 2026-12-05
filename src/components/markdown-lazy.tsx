"use client";

import dynamic from "next/dynamic";

/**
 * Markdown for client components that only sometimes show it (the editor's preview, a finished AI
 * summary). The renderer and its plugins are about 45 kB compressed, so they load when first needed
 * rather than with the page. Server pages import ./markdown directly: it costs the browser nothing there.
 */
export const LazyMarkdown = dynamic(() => import("./markdown").then((m) => m.Markdown), {
  ssr: false,
  loading: () => (
    <p className="text-sm text-muted" role="status">
      Loading preview…
    </p>
  ),
});
