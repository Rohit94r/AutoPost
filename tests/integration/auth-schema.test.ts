import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAuth } from "@/server/auth/auth";
import type { Database } from "@/server/db";
import { twoFactors } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());

/** Better Auth refuses every request when a table lacks a column one of its plugins needs. */
describe("auth against the real schema", () => {
  it("answers a signed-out session check", async () => {
    expect(await getAuth().api.getSession({ headers: new Headers() })).toBeNull();
  });

  it("signs up, signs in and starts two-factor setup", async () => {
    const auth = getAuth();
    const password = "correct-horse-battery";
    const res = await auth.api.signUpEmail({ body: { name: "Auth Test", email: "auth-schema@example.test", password }, asResponse: true });
    expect(res.status).toBe(200);
    const headers = new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
    const session = await auth.api.getSession({ headers });
    expect(session?.user.email).toBe("auth-schema@example.test");

    const setup = await auth.api.enableTwoFactor({ body: { password }, headers });
    expect(JSON.stringify(setup)).toContain("otpauth://");
    const [row] = await db.select().from(twoFactors).where(eq(twoFactors.userId, session!.user.id));
    expect(row).toMatchObject({ verified: false });
  });
});
