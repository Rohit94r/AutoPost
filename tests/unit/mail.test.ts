import { describe, expect, it } from "vitest";
import { DEFAULT_MAIL_SETTINGS, mailSettingsPatchSchema, mailSettingsSchema, type MailSettings } from "@/lib/mail";
import { buildReplyMime, fromBase64Url, htmlToText, parseAddress, parseGmailMessage, replySubject, splitAddressList, stripQuoted, toBase64Url } from "@/server/mail/parse";
import { automatedReason, composeReply, decide, senderMatches, withinBusinessHours, zonedParts } from "@/server/mail/rules";
import { createMailState, readMailState } from "@/server/mail/service";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const settings = (over: Partial<MailSettings> = {}): MailSettings => mailSettingsSchema.parse({ ...over });

describe("address parsing", () => {
  it("reads names and addresses", () => {
    expect(parseAddress('"Doe, Jane" <Jane@Example.com>')).toEqual({ email: "jane@example.com", name: "Doe, Jane" });
    expect(parseAddress("bob@x.org")).toEqual({ email: "bob@x.org", name: null });
    expect(parseAddress("Not an address")).toBeNull();
    expect(parseAddress("")).toBeNull();
  });
  it("splits lists without breaking quoted commas", () => {
    expect(splitAddressList('"A, B" <a@x.com>, c@y.com')).toEqual(['"A, B" <a@x.com>', "c@y.com"]);
  });
});

describe("text extraction", () => {
  it("turns html into text and decodes entities", () => {
    expect(htmlToText("<style>p{}</style><p>Hello&nbsp;&amp; welcome</p><p>Line&#33;</p>")).toBe("Hello & welcome\nLine!");
  });
  it("drops quoted history and signatures", () => {
    const t = "Can you send pricing?\n\nThanks\n\nOn Mon, Dec 1, 2026 at 9:00 AM Sam <sam@x.com> wrote:\n> old\n> older";
    expect(stripQuoted(t)).toBe("Can you send pricing?\n\nThanks");
    expect(stripQuoted("Hi\n-- \nJane\nCEO")).toBe("Hi");
    expect(stripQuoted("Hi\n> quoted\nthere")).toBe("Hi\nthere");
  });
  it("prefixes Re: exactly once", () => {
    expect(replySubject("Question")).toBe("Re: Question");
    expect(replySubject("RE: Re: Question")).toBe("Re: Question");
    expect(replySubject("")).toBe("Re: (no subject)");
  });
});

describe("reply MIME", () => {
  it("builds threaded, auto-marked, injection-safe replies", () => {
    const raw = buildReplyMime({ to: "jane@x.com", subject: "Re: Hi\r\nBcc: evil@x.com", body: "Thanks!", inReplyTo: "<abc@x.com>", references: "<a@x.com>" }, { auto: true });
    const head = raw.split("\r\n\r\n")[0]!;
    expect(head).toContain("To: jane@x.com");
    expect(head).not.toMatch(/^Bcc:/m);
    expect(head).toContain("In-Reply-To: <abc@x.com>");
    expect(head).toContain("References: <a@x.com> <abc@x.com>");
    expect(head).toContain("Auto-Submitted: auto-replied");
    const body = Buffer.from(raw.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""), "base64").toString("utf8");
    expect(body).toBe("Thanks!");
  });
  it("encodes non-ASCII subjects and omits the auto header for human-approved replies", () => {
    const raw = buildReplyMime({ to: "a@b.co", subject: "Re: Café", body: "x" }, { auto: false });
    expect(raw).toContain("Subject: =?UTF-8?B?");
    expect(raw).not.toContain("Auto-Submitted");
  });
  it("rejects an invalid recipient", () => {
    expect(() => buildReplyMime({ to: "nope", subject: "x", body: "y" }, { auto: true })).toThrow();
  });
  it("round-trips base64url", () => {
    expect(fromBase64Url(toBase64Url("héllo ✓"))).toBe("héllo ✓");
  });
});

describe("Gmail payload", () => {
  it("prefers text/plain, reads headers and strips quotes", () => {
    const e = parseGmailMessage({
      id: "m1",
      threadId: "t1",
      internalDate: "1790000000000",
      labelIds: ["INBOX"],
      payload: {
        headers: [
          { name: "From", value: "Jane <jane@x.com>" },
          { name: "Reply-To", value: "support-form@x.com" },
          { name: "Subject", value: "Opening hours?" },
          { name: "Message-ID", value: "<m1@x.com>" },
          { name: "List-Unsubscribe", value: "<mailto:u@x.com>" },
        ],
        parts: [
          { mimeType: "text/plain", body: { data: b64("When are you open?\n> old") } },
          { mimeType: "text/html", body: { data: b64("<p>ignored</p>") } },
        ],
      },
    });
    expect(e.from?.email).toBe("jane@x.com");
    expect(e.replyTo?.email).toBe("support-form@x.com");
    expect(e.text).toBe("When are you open?");
    expect(e.messageId).toBe("<m1@x.com>");
    expect(e.headers["list-unsubscribe"]).toBeTruthy();
    expect(e.occurredAt.getTime()).toBe(1790000000000);
  });
  it("falls back to html", () => {
    const e = parseGmailMessage({ id: "m", threadId: "t", payload: { headers: [], mimeType: "text/html", body: { data: b64("<div>Hi <b>there</b></div>") } } });
    expect(e.text).toBe("Hi there");
  });
});

describe("never replying to machines", () => {
  const base = { from: parseAddress("Jane <jane@x.com>"), headers: {}, labels: ["INBOX"], subject: "Hello" };
  it("allows a normal person", () => expect(automatedReason(base, "me@shop.com")).toBeNull());
  it.each([
    ["no-reply address", { ...base, from: parseAddress("no-reply@x.com") }],
    ["bounce", { ...base, from: parseAddress("mailer-daemon@x.com") }],
    ["own address", { ...base, from: parseAddress("me@shop.com") }],
    ["Auto-Submitted", { ...base, headers: { "auto-submitted": "auto-generated" } }],
    ["bulk precedence", { ...base, headers: { precedence: "bulk" } }],
    ["mailing list", { ...base, headers: { "list-id": "<l.x.com>" } }],
    ["promotions", { ...base, labels: ["INBOX", "CATEGORY_PROMOTIONS"] }],
    ["delivery report", { ...base, headers: { "content-type": "multipart/report; report-type=delivery-status" } }],
    ["out-of-office subject", { ...base, subject: "Automatic reply: away" }],
    ["no sender", { ...base, from: null }],
  ])("skips %s", (_n, email) => expect(automatedReason(email, "me@shop.com")).toBeTruthy());
  it("treats + addressing as the same sender", () => expect(automatedReason({ ...base, from: parseAddress("noreply+abc@x.com") }, "me@shop.com")).toBeTruthy());
});

describe("sender lists", () => {
  it("matches addresses and whole domains", () => {
    expect(senderMatches(["boss@x.com"], "BOSS@x.com")).toBe(true);
    expect(senderMatches(["boss@x.com"], "other@x.com")).toBe(false);
    expect(senderMatches(["@partner.com"], "a@partner.com")).toBe(true);
    expect(senderMatches(["partner.com"], "a@sub.partner.com")).toBe(false);
  });
});

describe("business hours", () => {
  const hours = { enabled: true, timezone: "Asia/Kolkata", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" };
  it("is always open when off", () => expect(withinBusinessHours({ ...hours, enabled: false }, new Date())).toBe(true));
  it("respects weekday and local time", () => {
    // Mon 2026-12-21 05:00 UTC = 10:30 IST
    expect(withinBusinessHours(hours, new Date("2026-12-21T05:00:00Z"))).toBe(true);
    // 14:00 UTC = 19:30 IST → closed
    expect(withinBusinessHours(hours, new Date("2026-12-21T14:00:00Z"))).toBe(false);
    // Sunday 2026-12-20 05:00 UTC
    expect(withinBusinessHours(hours, new Date("2026-12-20T05:00:00Z"))).toBe(false);
  });
  it("supports overnight windows and unknown zones", () => {
    expect(withinBusinessHours({ ...hours, timezone: "UTC", days: [0, 1, 2, 3, 4, 5, 6], start: "22:00", end: "06:00" }, new Date("2026-12-21T23:00:00Z"))).toBe(true);
    expect(zonedParts(new Date("2026-12-21T05:00:00Z"), "Not/AZone").day).toBe(1);
  });
});

describe("decide()", () => {
  const email = { from: parseAddress("Jane <jane@x.com>"), subject: "Pricing", text: "How much is the standard plan?" };
  const ctx = { now: new Date(), sentToday: 0, sentToSenderToday: 0, threadAnswered: false };
  it("answers a normal question", () => expect(decide(settings(), email, ctx)).toEqual({ action: "answer" }));
  it("honours block and allow lists", () => {
    expect(decide(settings({ blockedSenders: ["@x.com"] }), email, ctx).action).toBe("skip");
    expect(decide(settings({ allowedSenders: ["vip@y.com"] }), email, ctx).action).toBe("skip");
    expect(decide(settings({ allowedSenders: ["jane@x.com"] }), email, ctx).action).toBe("answer");
  });
  it("never answers a conversation twice or a sender over the cap", () => {
    expect(decide(settings(), email, { ...ctx, threadAnswered: true }).action).toBe("skip");
    expect(decide(settings({ perSenderPerDay: 1 }), email, { ...ctx, sentToSenderToday: 1 }).action).toBe("skip");
  });
  it("applies trigger and exclusion words", () => {
    expect(decide(settings({ onlyIfContains: ["quote"] }), email, ctx).action).toBe("skip");
    expect(decide(settings({ onlyIfContains: ["pricing"] }), email, ctx).action).toBe("answer");
    expect(decide(settings({ neverIfContains: ["pricing"] }), email, ctx).action).toBe("skip");
  });
  it("sends risky topics and over-limit mail to a person", () => {
    expect(decide(settings(), { ...email, text: "I want a REFUND now" }, ctx)).toMatchObject({ action: "answer", forceReview: expect.any(String) });
    expect(decide(settings({ dailyLimit: 5 }), email, { ...ctx, sentToday: 5 })).toMatchObject({ forceReview: "Daily auto-reply limit reached." });
  });
  it("skips mail with no sender", () => expect(decide(settings(), { ...email, from: null }, ctx).action).toBe("skip"));
});

describe("composeReply()", () => {
  const s = { greeting: "Hi {name},", signOff: "Best regards,", signature: "Sam\nAcme Co" };
  it("adds greeting, sign-off and signature", () => {
    expect(composeReply(s, { fromName: "Jane Doe", body: "We open at 9." })).toBe("Hi Jane,\n\nWe open at 9.\n\nBest regards,\nSam\nAcme Co");
  });
  it("drops the name cleanly when unknown or generic", () => {
    expect(composeReply(s, { fromName: null, body: "x" }).startsWith("Hi,\n\n")).toBe(true);
    expect(composeReply(s, { fromName: "Support Team", body: "x" }).startsWith("Hi,\n\n")).toBe(true);
  });
  it("doesn't double a greeting or sign-off the model added", () => {
    const out = composeReply(s, { fromName: "Jane", body: "Hi Jane,\n\nWe open at 9.\n\nBest regards,\nSam" });
    expect(out).toBe("Hi Jane,\n\nWe open at 9.\n\nBest regards,\nSam\nAcme Co");
  });
});

describe("settings schema", () => {
  it("fills safe defaults: off, approve first", () => {
    expect(DEFAULT_MAIL_SETTINGS.enabled).toBe(false);
    expect(DEFAULT_MAIL_SETTINGS.mode).toBe("draft");
    expect(DEFAULT_MAIL_SETTINGS.skipNegative).toBe(true);
    expect(DEFAULT_MAIL_SETTINGS.escalateKeywords).toContain("refund");
  });
  it("validates ranges and formats", () => {
    expect(() => mailSettingsSchema.parse({ dailyLimit: 0 })).toThrow();
    expect(() => mailSettingsSchema.parse({ businessHours: { start: "9am" } })).toThrow();
    expect(() => mailSettingsSchema.parse({ ccEmail: "nope" })).toThrow();
    expect(mailSettingsSchema.parse({ ccEmail: "" }).ccEmail).toBe("");
  });
  it("accepts partial patches", () => {
    expect(mailSettingsPatchSchema.parse({ tone: "formal", businessHours: { enabled: true } })).toEqual({ tone: "formal", businessHours: { enabled: true } });
  });
});

describe("OAuth state", () => {
  it("round-trips and binds user and workspace", () => {
    const s = createMailState("ws-1", "user-1");
    expect(readMailState(s)).toEqual({ workspaceId: "ws-1", userId: "user-1" });
  });
  it("rejects tampering and expiry", () => {
    const s = createMailState("ws-1", "user-1");
    const [p, sig] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ w: "ws-2", u: "user-1", e: Date.now() + 1e6, n: "x" })).toString("base64url");
    expect(readMailState(`${forged}.${sig}`)).toBeNull();
    expect(readMailState(`${p}.bad`)).toBeNull();
    expect(readMailState(s, Date.now() + 11 * 60_000)).toBeNull();
    expect(readMailState("garbage")).toBeNull();
  });
});
