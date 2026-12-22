import type { Instrumentation } from "next";

/**
 * Optional error monitoring. With SENTRY_DSN set, unhandled server errors are forwarded to Sentry's
 * envelope endpoint using plain fetch (no SDK). Only the error type, message, route and a request id
 * are sent: never headers, cookies, bodies or tokens. Without a DSN this is a no-op and errors stay
 * in the structured pino logs.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace("/", "");
    const e = err as Error & { digest?: string };
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const event = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      environment: process.env.NODE_ENV,
      exception: { values: [{ type: e.name || "Error", value: String(e.message).slice(0, 500) }] },
      tags: { route: context.routePath, kind: context.routeType, method: request.method },
      extra: { digest: e.digest },
    };
    const envelope = [JSON.stringify({ event_id: eventId, dsn }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
    await fetch(`${u.protocol}//${u.host}/api/${projectId}/envelope/?sentry_version=7&sentry_key=${u.username}`, { method: "POST", body: envelope, signal: AbortSignal.timeout(3000) });
  } catch {
    // monitoring must never break a request
  }
};
