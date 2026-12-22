import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { captcha, twoFactor } from "better-auth/plugins";
import { db } from "@/server/db";
import { authAccounts, sessions, twoFactors, users, verifications } from "@/server/db/schema";
import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { actionEmail, emailConfigured, sendMail } from "@/server/mailer";
import { ensurePersonalWorkspace } from "@/server/workspaces/service";

/** Emails the user when a sign-in comes from an IP + browser combination they haven't used before. */
async function notifyNewDevice(session: { id: string; userId: string; ipAddress?: string | null; userAgent?: string | null }) {
  if (!emailConfigured()) return;
  const earlier = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.userId, session.userId), ne(sessions.id, session.id)))
    .limit(200);
  // First-ever session is the sign-up itself; nothing to compare against.
  if (!earlier.length) return;
  const known = await db.select({ ip: sessions.ipAddress, ua: sessions.userAgent }).from(sessions).where(and(eq(sessions.userId, session.userId), ne(sessions.id, session.id)));
  if (known.some((k) => k.ip === (session.ipAddress ?? null) && k.ua === (session.userAgent ?? null))) return;
  const [user] = await db.select({ email: users.email, notify: users.emailNotifications }).from(users).where(eq(users.id, session.userId));
  if (!user || !user.notify) return;
  const m = actionEmail("New sign-in to FLOWT", `Someone signed in from a new device${session.ipAddress ? ` (${session.ipAddress})` : ""}. If this was you, no action is needed. If not, change your password and sign out other devices.`, `${env().APP_BASE_URL}/settings/security`, "Review sessions");
  await sendMail({ to: user.email, subject: "New sign-in to your FLOWT account", ...m });
}

function createAuth() {
  const e = env();
  // Only require verification when we can actually deliver the email; otherwise users would be locked out.
  const canEmail = emailConfigured();
  if (e.REQUIRE_EMAIL_VERIFICATION && !canEmail) {
    logger.warn("REQUIRE_EMAIL_VERIFICATION is on but RESEND_API_KEY is missing; verification is not enforced");
  }
  return betterAuth({
    appName: "FLOWT",
    baseURL: e.APP_BASE_URL,
    secret: e.BETTER_AUTH_SECRET,
    trustedOrigins: [e.APP_BASE_URL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: authAccounts, verification: verifications, twoFactor: twoFactors },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: e.REQUIRE_EMAIL_VERIFICATION && canEmail,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const m = actionEmail("Reset your password", "We received a request to reset your FLOWT password.", url, "Reset password");
        await sendMail({ to: user.email, subject: "Reset your FLOWT password", ...m });
      },
    },
    emailVerification: {
      sendOnSignUp: canEmail || e.NODE_ENV !== "production",
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        const m = actionEmail("Verify your email", "Confirm your email address to secure your FLOWT account.", url, "Verify email");
        await sendMail({ to: user.email, subject: "Verify your FLOWT email", ...m });
      },
    },
    socialProviders:
      e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET } }
        : {},
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 30,
      // Credential endpoints are throttled much harder than the global default (brute force / stuffing).
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 60, max: 5 },
        "/two-factor/verify-totp": { window: 60, max: 6 },
        "/two-factor/verify-backup-code": { window: 60, max: 6 },
        "/request-password-reset": { window: 300, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: e.NODE_ENV === "production",
      cookiePrefix: "flowt",
      database: { generateId: () => crypto.randomUUID() },
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session) => {
            await notifyNewDevice(session).catch((err) => logger.warn({ err }, "new-device check failed"));
          },
        },
      },
      user: {
        create: {
          after: async (user) => {
            await ensurePersonalWorkspace({ id: user.id, name: user.name, email: user.email });
          },
        },
      },
    },
    plugins: [
      twoFactor({ issuer: "FLOWT" }),
      ...(e.TURNSTILE_SECRET_KEY && e.TURNSTILE_SITE_KEY ? [captcha({ provider: "cloudflare-turnstile", secretKey: e.TURNSTILE_SECRET_KEY })] : []),
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
