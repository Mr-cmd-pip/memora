import type { NextConfig } from "next";

// Cache Components is left off: nearly every route here is per-user and
// reads the session cookie, so there is little to prerender.
const TESSERACT_FILES = [
  "./node_modules/tesseract.js/**/*",
  "./node_modules/tesseract.js-core/*.{js,wasm,json}",
  "./node_modules/@tesseract.js-data/eng/**/*",
  "./node_modules/{bmp-js,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,zlibjs,whatwg-url,tr46,webidl-conversions}/**/*",
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for deployment (see DEPLOYMENT.md).
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@prisma/client", ".prisma/client", "@prisma/adapter-libsql", "@libsql/client", "libsql", "unpdf", "tesseract.js", "@tesseract.js-data/eng", "mammoth", "word-extractor"],
  // Text recognition loads a worker, WASM and language data at runtime, which file tracing misses.
  // Only the routes that read images (uploads and camera scans) carry them.
  outputFileTracingIncludes: {
    "/api/documents": TESSERACT_FILES,
    "/api/scan/ocr": TESSERACT_FILES,
  },
  experimental: {
    serverActions: {
      // A full deck (500 cards at the maximum question/answer length) is ~3.5 MB of text.
      bodySizeLimit: "6mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Browsers only honour this over HTTPS, so it does nothing on localhost.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
