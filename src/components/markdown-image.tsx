"use client";

import { useState } from "react";
import { ImageIcon } from "lucide-react";

/**
 * An image in a Markdown note. Pictures hosted elsewhere don't load until the reader asks: loading
 * one tells that site the reader's IP address and browser, and (in AI output) a crafted address can
 * carry private text out in the URL. Images on this site load normally.
 */
export function MarkdownImage({ src, alt }: { src?: string | Blob; alt?: string }) {
  const [shown, setShown] = useState(false);
  if (typeof src !== "string" || !src) return null;

  const external = /^https?:\/\//i.test(src);
  if (!external || shown) {
    // eslint-disable-next-line @next/next/no-img-element -- user-supplied address, so next/image can't optimise it
    return <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" />;
  }

  let host = "another site";
  try {
    host = new URL(src).hostname;
  } catch {}
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="my-1 inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-left text-sm text-ink-soft hover:border-accent hover:text-accent"
    >
      <ImageIcon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">
        Load image from {host}
        {alt ? <span className="text-muted"> ({alt})</span> : null}
      </span>
    </button>
  );
}
