/**
 * Pure helpers for reading and writing email: address parsing, text extraction, quote stripping,
 * and building a safe RFC 5322 reply. No network, no database (unit-tested).
 */

export interface ParsedAddress {
  email: string;
  name: string | null;
}

/** `"Jane Doe" <jane@x.com>` → { email, name }. Returns null when there's no usable address. */
export function parseAddress(raw: string | null | undefined): ParsedAddress | null {
  if (!raw) return null;
  const first = splitAddressList(raw)[0] ?? "";
  const angle = first.match(/^(.*)<([^<>]+)>\s*$/);
  const email = (angle ? angle[2]! : first).trim().replace(/^mailto:/i, "").toLowerCase();
  if (!/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email) || email.length > 254) return null;
  const name = angle ? angle[1]!.trim().replace(/^"|"$/g, "").replace(/\\"/g, '"').trim() : "";
  return { email, name: name && !name.includes("@") ? name.slice(0, 120) : null };
}

/** Splits a header on commas that aren't inside quotes or angle brackets. */
export function splitAddressList(raw: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  let angle = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "<") angle = true;
    else if (!quoted && ch === ">") angle = false;
    if (ch === "," && !quoted && !angle) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export const firstName = (name: string | null | undefined) => {
  const n = (name ?? "").trim();
  if (n) {
    const word = n.replace(/[,]/g, " ").split(/\s+/)[0] ?? "";
    // "Smith, John" style names aren't reliable; only use plain first words made of letters.
    if (/^[\p{L}][\p{L}'’.-]{0,29}$/u.test(word) && !/^(info|support|team|admin|sales|hello|contact|office|help)$/i.test(word)) return word;
  }
  return "";
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };

/** Plain text from an HTML email body (scripts/styles dropped, block tags become line breaks). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Drops the quoted earlier conversation and the signature delimiter so the AI only sees what's new. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*>/.test(line)) continue;
    if (/^\s*On .{5,200}wrote:\s*$/i.test(line) || (/^\s*On .{5,200}$/i.test(line) && /wrote:\s*$/i.test(lines[i + 1] ?? ""))) break;
    if (/^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}\s*$/i.test(line)) break;
    if (/^\s*From:\s.+/.test(line) && /^\s*(Sent|Date):\s/.test(lines[i + 1] ?? "")) break;
    if (/^-- ?$/.test(line)) break;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const normalizeSubject = (subject: string) => subject.replace(/[\r\n]+/g, " ").trim().slice(0, 300);

/** `Re: …` exactly once, never `Re: Re: …`. */
export const replySubject = (subject: string) => {
  const s = normalizeSubject(subject).replace(/^((re|aw|sv|vs|ref)\s*:\s*)+/i, "").trim();
  return `Re: ${s || "(no subject)"}`;
};

/** Header values must never contain line breaks (header injection). */
export const headerSafe = (v: string) => v.replace(/[\r\n\u0000]+/g, " ").trim();

/** RFC 2047 encoded-word for non-ASCII header text. */
export function encodeHeaderText(v: string): string {
  const safe = headerSafe(v);
  return /^[\x20-\x7e]*$/.test(safe) ? safe : `=?UTF-8?B?${Buffer.from(safe, "utf8").toString("base64")}?=`;
}

const wrap76 = (s: string) => s.replace(/(.{76})/g, "$1\r\n");

export interface ReplyMime {
  to: string;
  cc?: string | null;
  subject: string;
  body: string;
  inReplyTo?: string | null;
  references?: string | null;
}

/** An RFC 5322 plain-text reply, marked as automatic so other autoresponders don't answer it back. */
export function buildReplyMime(m: ReplyMime, opts: { auto: boolean }): string {
  const to = parseAddress(m.to);
  if (!to) throw new Error("Invalid recipient address");
  const cc = m.cc ? parseAddress(m.cc) : null;
  const lines = [
    `To: ${to.email}`,
    ...(cc ? [`Cc: ${cc.email}`] : []),
    `Subject: ${encodeHeaderText(m.subject)}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${headerSafe(m.inReplyTo)}`] : []),
    ...(m.inReplyTo ? [`References: ${headerSafe([m.references, m.inReplyTo].filter(Boolean).join(" ")).slice(-900)}`] : []),
    ...(opts.auto ? ["Auto-Submitted: auto-replied", "X-Auto-Response-Suppress: All"] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
  ];
  const body = wrap76(Buffer.from(m.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64"));
  return `${lines.join("\r\n")}\r\n\r\n${body}`;
}

export const toBase64Url = (s: string) => Buffer.from(s, "utf8").toString("base64url");
export const fromBase64Url = (s: string) => Buffer.from(s, "base64url").toString("utf8");

/* ─────────────────────────── Gmail payload ─────────────────────────── */

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

export interface ParsedEmail {
  externalId: string;
  threadId: string;
  from: ParsedAddress | null;
  replyTo: ParsedAddress | null;
  to: string;
  subject: string;
  text: string;
  messageId: string | null;
  references: string | null;
  headers: Record<string, string>;
  labels: string[];
  occurredAt: Date;
}

const header = (headers: GmailPart["headers"], name: string) => headers?.find((h) => h.name.toLowerCase() === name)?.value?.trim();

function collect(part: GmailPart | undefined, kind: "text/plain" | "text/html", out: string[]) {
  if (!part) return;
  if (part.mimeType === kind && part.body?.data && !part.filename) out.push(fromBase64Url(part.body.data));
  for (const p of part.parts ?? []) collect(p, kind, out);
}

/** Normalises a Gmail API message into what the auto-reply needs. */
export function parseGmailMessage(m: GmailMessage): ParsedEmail {
  const h = m.payload?.headers;
  const plain: string[] = [];
  const html: string[] = [];
  collect(m.payload, "text/plain", plain);
  if (!plain.length) collect(m.payload, "text/html", html);
  const raw = plain.length ? plain.join("\n") : html.length ? htmlToText(html.join("\n")) : (m.snippet ?? "");
  const wanted = ["auto-submitted", "precedence", "list-id", "list-unsubscribe", "x-auto-response-suppress", "x-autoreply", "x-autorespond", "return-path", "x-failed-recipients", "feedback-id", "x-mailer", "content-type"];
  const headers: Record<string, string> = {};
  for (const name of wanted) {
    const v = header(h, name);
    if (v) headers[name] = v.slice(0, 300);
  }
  return {
    externalId: m.id,
    threadId: m.threadId,
    from: parseAddress(header(h, "from")),
    replyTo: parseAddress(header(h, "reply-to")),
    to: header(h, "to") ?? "",
    subject: normalizeSubject(header(h, "subject") ?? ""),
    text: stripQuoted(raw).slice(0, 12_000),
    messageId: header(h, "message-id") ?? null,
    references: header(h, "references") ?? null,
    headers,
    labels: m.labelIds ?? [],
    occurredAt: new Date(Number(m.internalDate) || Date.now()),
  };
}
