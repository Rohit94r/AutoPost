/**
 * Client-safe types and defaults for Mail auto-reply (mailboxes connected through Gmail).
 * The zod schema is the single source of truth: the settings form, the API and the worker all use it.
 */
import { z } from "zod";

export const MAIL_TONES = ["friendly", "warm", "professional", "concise", "formal"] as const;
export type MailTone = (typeof MAIL_TONES)[number];

export const MAIL_TONE_LABEL: Record<MailTone, string> = {
  friendly: "Friendly",
  warm: "Warm and caring",
  professional: "Professional",
  concise: "Short and direct",
  formal: "Formal",
};

const list = (maxItems: number, maxLen: number) => z.array(z.string().trim().min(1).max(maxLen)).max(maxItems);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:00");

export const businessHoursSchema = z.object({
  /** When on, replies are only sent inside these hours; mail that arrives outside waits for opening time. */
  enabled: z.boolean().default(false),
  timezone: z.string().max(60).default("UTC"),
  /** 0 = Sunday … 6 = Saturday. */
  days: z.array(z.number().int().min(0).max(6)).max(7).default([1, 2, 3, 4, 5]),
  start: hhmm.default("09:00"),
  end: hhmm.default("18:00"),
});

export const mailSettingsSchema = z.object({
  /** Master switch. Mail that arrived before it was switched on is never answered. */
  enabled: z.boolean().default(false),
  /** draft: prepare the reply and wait for approval. auto: send it. */
  mode: z.enum(["draft", "auto"]).default("draft"),
  tone: z.enum(MAIL_TONES).default("friendly"),
  /** "match" answers in the language of the incoming email. */
  language: z.string().trim().min(2).max(40).default("match"),
  /** Facts the AI may use: what you do, prices, hours, policies, FAQs, links. It never invents beyond this. */
  businessContext: z.string().max(5000).default(""),
  /** Extra rules, e.g. "Always offer a call", "Never discuss pricing by email". */
  instructions: z.string().max(2000).default(""),
  /** `{name}` becomes the sender's first name (or "there"). */
  greeting: z.string().trim().max(120).default("Hi {name},"),
  signOff: z.string().trim().max(80).default("Best regards,"),
  signature: z.string().max(600).default(""),
  /** Wait this long before answering, so replies don't land a second after the email. */
  delayMinutes: z.number().int().min(0).max(1440).default(5),
  dailyLimit: z.number().int().min(1).max(500).default(50),
  /** Replies per sender per day (one per conversation is always the maximum). */
  perSenderPerDay: z.number().int().min(1).max(5).default(1),
  businessHours: businessHoursSchema.default(() => businessHoursSchema.parse({})),
  /** Only answer emails containing one of these words (empty = any). */
  onlyIfContains: list(30, 60).default([]),
  /** Never answer automatically when the email contains one of these. */
  neverIfContains: list(30, 60).default([]),
  /** These always go to a person to approve, even in automatic mode. */
  escalateKeywords: list(30, 60).default(["refund", "chargeback", "legal", "lawyer", "cancel", "complaint", "urgent", "invoice", "payment"]),
  /** Never answer these addresses or domains (e.g. `boss@x.com`, `@partner.com`). */
  blockedSenders: list(100, 120).default([]),
  /** When set, only these addresses or domains are answered. */
  allowedSenders: list(100, 120).default([]),
  /** Upset or negative emails are prepared for review instead of being sent. */
  skipNegative: z.boolean().default(true),
  brandProfileId: z.string().uuid().nullable().default(null),
  /** Copy every sent reply to this address (for example a shared support inbox). */
  ccEmail: z.string().trim().email().max(200).or(z.literal("")).default(""),
  /** Notify the team in FLOWT when a reply needs approval. */
  notifyOnReview: z.boolean().default(true),
});

export type MailSettings = z.infer<typeof mailSettingsSchema>;
export type MailSettingsInput = z.input<typeof mailSettingsSchema>;

export const DEFAULT_MAIL_SETTINGS: MailSettings = mailSettingsSchema.parse({});

type DefaultedShape = Record<string, z.ZodTypeAny>;

/** Same fields, all optional, and without defaults: a patch only contains what the caller actually sent. */
function patchOf(schema: z.ZodObject<DefaultedShape>) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? (v.unwrap() as z.ZodTypeAny) : v).optional()]),
  );
  return z.object(shape);
}

export type MailSettingsPatch = Partial<Omit<MailSettings, "businessHours">> & { businessHours?: Partial<MailSettings["businessHours"]> };

/** Partial update. Missing fields keep their stored value (never reset to defaults). */
export const mailSettingsPatchSchema = patchOf(mailSettingsSchema as unknown as z.ZodObject<DefaultedShape>).extend({
  businessHours: patchOf(businessHoursSchema as unknown as z.ZodObject<DefaultedShape>).optional(),
}) as unknown as z.ZodType<MailSettingsPatch>;

export type MailStatus = "connected" | "paused" | "needs_reconnect";

/** `processing` is internal (claimed by a worker); the UI shows it as "Sending". */
export type MailMessageStatus = "received" | "processing" | "draft" | "replied" | "skipped" | "failed" | "ignored";

export const MAIL_STATUS_LABEL: Record<MailMessageStatus, string> = {
  received: "Waiting",
  processing: "Sending",
  draft: "Needs approval",
  replied: "Replied",
  skipped: "Skipped",
  failed: "Failed",
  ignored: "Dismissed",
};

/** One-click starting points for the settings form. */
export const MAIL_PRESETS: { id: string; label: string; description: string; settings: Partial<MailSettings> }[] = [
  {
    id: "support",
    label: "Customer support",
    description: "Answers questions from your business info, escalates refunds and complaints to you.",
    settings: {
      tone: "friendly",
      mode: "draft",
      instructions: "Answer only from the business info. If the answer isn't there, say a team member will follow up within one business day.",
      delayMinutes: 5,
    },
  },
  {
    id: "sales",
    label: "Sales enquiries",
    description: "Thanks people for their interest, answers basics and offers a call.",
    settings: {
      tone: "professional",
      mode: "draft",
      instructions: "Thank them for their interest, answer basic questions from the business info, and offer a short call. Never quote prices that aren't in the business info.",
      delayMinutes: 10,
    },
  },
  {
    id: "away",
    label: "Away / out of office",
    description: "Sends a short, polite reply that you'll answer soon.",
    settings: {
      tone: "warm",
      mode: "auto",
      instructions: "Say you received the email, that the owner is away and will reply personally soon. Do not answer the question itself.",
      delayMinutes: 2,
    },
  },
  {
    id: "quick",
    label: "Quick replies, full auto",
    description: "Short answers sent automatically within business hours. Only for simple inboxes.",
    settings: {
      tone: "concise",
      mode: "auto",
      instructions: "Keep it under 80 words. Answer only what is clearly covered in the business info; otherwise say you'll get back to them.",
      businessHours: { enabled: true, timezone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" },
      delayMinutes: 5,
    },
  },
];

/** Never reply to these, whatever the settings say (bots, bounces, newsletters). */
export const AUTOMATED_LOCAL_PARTS = [
  "noreply",
  "no-reply",
  "no_reply",
  "donotreply",
  "do-not-reply",
  "do_not_reply",
  "mailer-daemon",
  "postmaster",
  "bounce",
  "bounces",
  "notifications",
  "notification",
  "newsletter",
  "alerts",
  "automated",
];

export interface MailboxView {
  id: string;
  provider: "gmail";
  email: string;
  displayName: string;
  status: MailStatus;
  lastError: string | null;
  lastSyncedAt: string | null;
  settings: MailSettings;
  stats: { replied30d: number; needsApproval: number; waiting: number; repliedToday: number };
}

export interface MailMessageView {
  id: string;
  mailboxId: string;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  bodyText: string;
  status: MailMessageStatus;
  reason: string | null;
  category: string | null;
  sentiment: string | null;
  draftBody: string | null;
  replyBody: string | null;
  repliedAt: string | null;
  repliedBy: string | null;
  occurredAt: string;
}
