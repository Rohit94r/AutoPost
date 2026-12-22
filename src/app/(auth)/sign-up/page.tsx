import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { env, integrationStatus } from "@/server/env";

export const metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense>
      <AuthForm mode="sign-up" googleEnabled={integrationStatus().google} turnstileSiteKey={env().TURNSTILE_SECRET_KEY ? env().TURNSTILE_SITE_KEY : undefined} />
    </Suspense>
  );
}
