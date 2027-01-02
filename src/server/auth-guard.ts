import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  getDestinationForModule,
  isModuleName,
  type ModuleName,
} from "@/lib/auth.config";
import prisma from "@/lib/prisma";

/** Toleransi perbedaan jam server saat membandingkan updated_at vs authIssuedAt. */
const CLOCK_SKEW_TOLERANCE_MS = 1000;

const SESSION_COOKIE_NAME_RE =
  /^(?:__Secure-)?(?:authjs|next-auth)\.session-token(?:\.\d+)?$/;

export interface ActiveSessionVerification {
  id: number;
  email: string;
  module: ModuleName;
  name: string;
  authIssuedAt: number;
}

async function hasAnySessionCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  return cookieStore
    .getAll()
    .some((cookie) => SESSION_COOKIE_NAME_RE.test(cookie.name));
}

async function evaluateActiveSession(
  expectedModules?: ModuleName | readonly ModuleName[],
): Promise<{
  session: ActiveSessionVerification | null;
  hasSessionObject: boolean;
}> {
  const session = await auth();
  const user = session?.user;

  if (!user || !isModuleName(user.module)) {
    return { session: null, hasSessionObject: Boolean(session) };
  }

  const userEmail =
    typeof user.email === "string" && user.email.trim().length > 0
      ? user.email.trim().toLowerCase()
      : typeof user.id === "string"
        ? user.id.trim().toLowerCase()
        : "";

  const authIssuedAt =
    typeof (user as unknown as { authIssuedAt?: unknown }).authIssuedAt === "number" &&
    Number.isFinite((user as unknown as { authIssuedAt?: number }).authIssuedAt)
      ? (user as unknown as { authIssuedAt: number }).authIssuedAt
      : null;

  const account = await prisma.akun_modul.findUnique({
    where: { nama_modul: user.module },
    select: {
      id: true,
      nama_modul: true,
      email_modul: true,
      updated_at: true,
    },
  });

  if (!account || !isModuleName(account.nama_modul)) {
    return { session: null, hasSessionObject: true };
  }

  // Tolak sesi jika email akun telah berubah (mis. serah terima bidan)
  if (userEmail && account.email_modul.trim().toLowerCase() !== userEmail) {
    return { session: null, hasSessionObject: true };
  }

  // Tolak sesi jika token tidak memiliki timestamp penerbitan valid atau
  // akun telah diperbarui (ganti sandi / serah terima) setelah token diterbitkan.
  if (authIssuedAt === null) {
    return { session: null, hasSessionObject: true };
  }

  if (account.updated_at) {
    const updatedAtMs = account.updated_at.getTime();
    if (updatedAtMs > authIssuedAt + CLOCK_SKEW_TOLERANCE_MS) {
      return { session: null, hasSessionObject: true };
    }
  }

  if (expectedModules) {
    const allowedList = Array.isArray(expectedModules)
      ? expectedModules
      : [expectedModules];
    if (!allowedList.includes(account.nama_modul)) {
      return { session: null, hasSessionObject: true };
    }
  }

  return {
    session: {
      id: account.id,
      email: account.email_modul,
      module: account.nama_modul,
      name: account.nama_modul,
      authIssuedAt,
    },
    hasSessionObject: true,
  };
}

/**
 * Verifies the current Auth.js JWT session AND checks revocation against
 * `akun_modul.updated_at` in PostgreSQL (Node.js runtime only — never import
 * this file in `middleware.ts` or `auth.config.ts`).
 *
 * Returns `null` when unauthenticated, malformed, account missing, or revoked.
 */
export async function verifyActiveSession(
  expectedModules?: ModuleName | readonly ModuleName[],
): Promise<ActiveSessionVerification | null> {
  const { session } = await evaluateActiveSession(expectedModules);
  return session;
}

/**
 * Checks whether an active session exists and returns its status:
 * - `"unauthenticated"` -> no valid session or JWT revoked
 * - `"forbidden"` -> valid active session, but wrong module
 * - `"ok"` -> authorized
 */
export async function checkModuleLayoutAccess(
  expectedModule: ModuleName,
): Promise<
  | { status: "ok"; session: ActiveSessionVerification }
  | { status: "unauthenticated"; hasStaleSession: boolean }
  | { status: "forbidden"; actualModule: ModuleName }
> {
  const { session: activeSession, hasSessionObject } =
    await evaluateActiveSession();
  if (!activeSession) {
    const hasStaleSession = hasSessionObject || (await hasAnySessionCookie());
    return { status: "unauthenticated", hasStaleSession };
  }
  if (activeSession.module !== expectedModule) {
    return { status: "forbidden", actualModule: activeSession.module };
  }
  return { status: "ok", session: activeSession };
}

/**
 * Server Component layout guard: redirects unauthenticated users to `/login`,
 * clears stale/revoked session cookies via `/api/auth/clear-session`, and sends
 * authenticated users from another module back to their own module dashboard.
 */
export async function requireModuleLayoutOrRedirect(
  expectedModule: ModuleName,
): Promise<ActiveSessionVerification> {
  const result = await checkModuleLayoutAccess(expectedModule);
  if (result.status === "unauthenticated") {
    const targetPath = getDestinationForModule(expectedModule);
    const encodedCallback = encodeURIComponent(targetPath);
    if (result.hasStaleSession) {
      redirect(`/api/auth/clear-session?callbackUrl=${encodedCallback}`);
    }
    redirect(`/login?callbackUrl=${encodedCallback}`);
  }
  if (result.status === "forbidden") {
    redirect(getDestinationForModule(result.actualModule));
  }
  return result.session;
}
