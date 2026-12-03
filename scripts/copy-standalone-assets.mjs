// After `next build`, copy static assets into the standalone server folder so
// `npm start` (node .next/standalone/server.js) serves them. Docker does the same copy itself.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";

if (existsSync(".next/standalone")) {
  cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
  if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });
}

// Next copies .env files into the standalone folder as runtime defaults. They may hold
// real secrets (API keys), so remove them: production gets secrets from its environment.
if (existsSync(".next/standalone")) {
  for (const f of readdirSync(".next/standalone")) if (f.startsWith(".env")) rmSync(`.next/standalone/${f}`);
}
