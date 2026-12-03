import type { Instrumentation } from "next";

/** Runs once when the server starts: check configuration early and loudly. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkStartup } = await import("./instrumentation-node");
    await checkStartup();
  }
}

/** Log every uncaught server error (render, route handler, server action, proxy) as one JSON line. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const { log } = await import("./lib/logger");
  const digest = typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined;
  log.error(
    "request.error",
    {
      method: request.method,
      // Path only: query strings can carry search terms.
      path: request.path.split("?")[0],
      routePath: context.routePath,
      routeType: context.routeType,
      digest,
    },
    err,
  );
};
