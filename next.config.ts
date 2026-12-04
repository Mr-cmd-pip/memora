import type { NextConfig } from "next";

// Cache Components is left off: nearly every route here is per-user and
// reads the session cookie, so there is little to prerender.
const nextConfig: NextConfig = {
  // Self-contained server bundle for deployment (see DEPLOYMENT.md).
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@prisma/client", ".prisma/client", "@prisma/adapter-libsql", "@libsql/client", "libsql", "unpdf", "7z-wasm", "tesseract.js", "@tesseract.js-data/eng", "@napi-rs/canvas", "xlsx", "mammoth", "word-extractor"],
  // Packages that load workers, WASM or data files at runtime, which file tracing misses.
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/*.{js,wasm,json}",
      "./node_modules/@tesseract.js-data/eng/**/*",
      "./node_modules/{bmp-js,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,zlibjs,whatwg-url,tr46,webidl-conversions}/**/*",
      "./node_modules/7z-wasm/*.{js,wasm,json}",
    ],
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
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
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
