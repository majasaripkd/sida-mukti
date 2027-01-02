import { redirect } from "next/navigation";

import { getDestinationForModule } from "@/lib/auth.config";
import { verifyActiveSession } from "@/server/auth-guard";
import LoginClient from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const activeSession = await verifyActiveSession();
  if (activeSession) {
    redirect(getDestinationForModule(activeSession.module));
  }

  return <LoginClient />;
}
