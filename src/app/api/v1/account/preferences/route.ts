import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { apiRoute, parseJson } from "@/server/http/handler";

export const PATCH = apiRoute({ role: "viewer" }, async ({ req, user }) => {
  const { emailNotifications } = await parseJson(req, z.object({ emailNotifications: z.boolean() }));
  await db.update(users).set({ emailNotifications }).where(eq(users.id, user.id));
  return { ok: true };
});
