/**
 * Minimal structured logger: one JSON object per line on stdout/stderr, which any
 * log collector (Docker, journald, a hosting platform) can ingest and search.
 * Never pass user content (note text, emails, passwords, AI source text) as context.
 */
type Level = "info" | "warn" | "error";
type Context = Record<string, string | number | boolean | null | undefined>;

function errorFields(err: unknown) {
  if (err instanceof Error) {
    return {
      error: err.name,
      message: err.message.slice(0, 500),
      ...(process.env.NODE_ENV !== "production" && err.stack ? { stack: err.stack.split("\n").slice(0, 6).join("\n") } : {}),
    };
  }
  return err === undefined ? {} : { error: String(err).slice(0, 500) };
}

function write(level: Level, event: string, context?: Context, err?: unknown) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...context, ...errorFields(err) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, context?: Context) => write("info", event, context),
  warn: (event: string, context?: Context, err?: unknown) => write("warn", event, context, err),
  error: (event: string, context?: Context, err?: unknown) => write("error", event, context, err),
};
