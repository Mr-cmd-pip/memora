"use client";

// Last-resort error UI when the root layout itself fails. It replaces the root layout,
// so it must render <html> and <body> and can't rely on the app's components.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f4f6f9", color: "#1a2238", margin: 0 }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>Something went wrong</h1>
            <p style={{ color: "#586179", fontSize: 15 }}>Card.io hit an unexpected error. Please try again.</p>
            {error.digest && <p style={{ color: "#586179", fontSize: 12, fontFamily: "monospace" }}>Ref: {error.digest}</p>}
            <button
              onClick={reset}
              style={{ marginTop: 12, background: "#2348c4", color: "white", border: 0, borderRadius: 8, padding: "10px 16px", fontSize: 14, minHeight: 40, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
