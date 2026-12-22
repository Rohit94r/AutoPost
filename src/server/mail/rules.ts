import { AUTOMATED_LOCAL_PARTS, type MailSettings } from "@/lib/mail";
import { firstName, type ParsedEmail } from "./parse";

/**
 * Pure decision logic for auto-reply (unit-tested). Everything that decides *whether* an email
 * is answered lives here, so the rules are in one place and the worker only carries them out.
 */

/** True when the email is from a machine: newsletters, bounces, receipts, other autoresponders. */
export function automatedReason(email: Pick<ParsedEmail, "from" | "headers" | "labels" | "subject">, ownAddress: string): string | null {
  const from = email.from?.email;
  if (!from) return "No valid sender address.";
  if (from === ownAddress.toLowerCase()) return "Sent from this mailbox itself.";
  const [local = "", domain = ""] = from.split("@");
  const localNorm = local.replace(/[+].*$/, "");
  if (AUTOMATED_LOCAL_PARTS.includes(localNorm)) return "Automated sender (no-reply address).";
  if (/^(mailer-daemon|postmaster)$/i.test(local) || /\b(bounce|mailer-daemon)\b/i.test(domain)) return "Bounce or system message.";
  const h = email.headers;
  const auto = h["auto-submitted"]?.toLowerCase();
  if (auto && auto !== "no") return "Automatic message (Auto-Submitted).";
  if (/^(bulk|list|junk|auto_reply)$/i.test(h.precedence ?? "")) return "Bulk or list mail.";
  if (h["list-id"] || h["list-unsubscribe"]) return "Newsletter or mailing list.";
  if (h["x-auto-response-suppress"] || h["x-autoreply"] || h["x-autorespond"] || h["x-failed-recipients"]) return "Automatic message.";
  if (/^multipart\/report/i.test(h["content-type"] ?? "")) return "Delivery report.";
  if (email.labels.some((l) => ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS", "SPAM", "TRASH", "DRAFT", "SENT"].includes(l))) return "Promotional, social or non-inbox mail.";
  if (/^(out of office|automatic reply|auto(matic)?[- ]?reply|undeliverable|delivery status|mail delivery)/i.test(email.subject.trim())) return "Looks like an automatic reply.";
  return null;
}

/** `boss@x.com` matches that address; `@x.com` or `x.com` matches the whole domain. */
export function senderMatches(list: string[], email: string): boolean {
  const e = email.toLowerCase();
  const domain = e.split("@")[1] ?? "";
  return list.some((raw) => {
    const x = raw.trim().toLowerCase();
    if (!x) return false;
    if (x.includes("@") && !x.startsWith("@")) return x === e;
    return domain === x.replace(/^@/, "");
  });
}

const containsAny = (text: string, words: string[]) => {
  const t = text.normalize("NFKC").toLowerCase();
  return words.some((w) => w.trim() && t.includes(w.normalize("NFKC").toLowerCase().trim()));
};

/** Local wall-clock parts of `now` in an IANA time zone (falls back to UTC for unknown zones). */
export function zonedParts(now: Date, timeZone: string) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMinutes = (hhmm: string) => {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
};

/** Whether replies may go out right now under the business-hours setting. */
export function withinBusinessHours(hours: MailSettings["businessHours"], now: Date): boolean {
  if (!hours.enabled) return true;
  const { day, minutes } = zonedParts(now, hours.timezone);
  if (!hours.days.includes(day)) return false;
  const start = toMinutes(hours.start);
  const end = toMinutes(hours.end);
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end; // overnight windows
}

export type Decision =
  | { action: "skip"; reason: string }
  | { action: "review"; reason: string }
  | { action: "answer"; forceReview?: string };

export interface DecisionContext {
  now: Date;
  /** Auto-replies already sent from this mailbox in the last 24 hours. */
  sentToday: number;
  /** Auto-replies already sent to this sender in the last 24 hours. */
  sentToSenderToday: number;
  /** A reply (by FLOWT or by you) already went out in this conversation. */
  threadAnswered: boolean;
}

/**
 * Decides what to do with a received email *before* any AI is used:
 * skip it (with a reason), hold it for a person, or let the AI try to answer it.
 */
export function decide(settings: MailSettings, email: Pick<ParsedEmail, "from" | "subject" | "text">, ctx: DecisionContext): Decision {
  const from = email.from?.email;
  if (!from) return { action: "skip", reason: "No valid sender address." };
  if (settings.blockedSenders.length && senderMatches(settings.blockedSenders, from)) return { action: "skip", reason: "Sender is on your blocked list." };
  if (settings.allowedSenders.length && !senderMatches(settings.allowedSenders, from)) return { action: "skip", reason: "Sender isn't on your allowed list." };
  if (ctx.threadAnswered) return { action: "skip", reason: "This conversation was already answered." };
  const haystack = `${email.subject}\n${email.text}`;
  if (settings.neverIfContains.length && containsAny(haystack, settings.neverIfContains)) return { action: "skip", reason: "Contains a word you said never to auto-answer." };
  if (settings.onlyIfContains.length && !containsAny(haystack, settings.onlyIfContains)) return { action: "skip", reason: "Doesn't contain any of your trigger words." };
  if (ctx.sentToSenderToday >= settings.perSenderPerDay) return { action: "skip", reason: "Already replied to this sender today." };
  if (settings.escalateKeywords.length && containsAny(haystack, settings.escalateKeywords)) {
    return { action: "answer", forceReview: "Mentions a word you flagged for a person to check." };
  }
  if (ctx.sentToday >= settings.dailyLimit) return { action: "answer", forceReview: "Daily auto-reply limit reached." };
  return { action: "answer" };
}

/** Builds the final email: greeting, the AI's body, then sign-off and signature. */
export function composeReply(settings: Pick<MailSettings, "greeting" | "signOff" | "signature">, input: { fromName: string | null; body: string }): string {
  const name = firstName(input.fromName);
  // "Hi {name}," → "Hi Jane," or, when the name is unknown, "Hi,".
  const greeting = settings.greeting.replaceAll("{name}", name).replace(/\s+([,!.:])/g, "$1").replace(/\s{2,}/g, " ").trim();
  const body = input.body.trim();
  // The model is told not to greet or sign, but never double up if it did anyway.
  const cleaned = body
    .replace(/^(hi|hello|hey|dear)\b[^\n]{0,40}[,!]?[ \t]*\n+/i, "")
    .replace(/\n+[ \t]*(best( regards)?|kind regards|warm regards|regards|sincerely|thanks|thank you|cheers)[,!]?[ \t]*(\n[^\n]{0,60}){0,2}$/i, "")
    .trim();
  const closing = [settings.signOff.trim(), settings.signature.trim()].filter(Boolean).join("\n");
  return [greeting, cleaned || body, closing].filter(Boolean).join("\n\n").trim();
}
