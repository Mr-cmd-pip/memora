"use client";

// Last-resort error UI when the root layout itself fails. It replaces the root layout,
// so it must render <html> and <body> and can't rely on the app's components or stylesheet.
// Colours repeat the canvas, ink, muted and accent tokens from globals.css, in both schemes.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" style={{ colorScheme: "light dark" }}>
      <body style={{ fontFamily: "system-ui, sans-serif", background: "light-dark(#f4f6f9, #10141d)", color: "light-dark(#1a2238, #e8ebf2)", margin: 0 }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>Card.io couldn&apos;t load this page</h1>
            <p style={{ color: "light-dark(#586179, #9ea7b9)", fontSize: 15 }}>An unexpected error stopped the page. Your saved notes and decks are not affected. Try again, or reload if it keeps happening.</p>
            {error.digest && <p style={{ color: "light-dark(#586179, #9ea7b9)", fontSize: 12, fontFamily: "monospace" }}>Ref: {error.digest}</p>}
            <button
              onClick={reset}
              style={{ marginTop: 12, background: "light-dark(#2348c4, #86a0f6)", color: "light-dark(#ffffff, #0c1430)", border: 0, borderRadius: 8, padding: "10px 16px", fontSize: 14, minHeight: 40, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
