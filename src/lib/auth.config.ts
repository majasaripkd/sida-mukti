import type { NextAuthConfig } from "next-auth";

export const moduleNames = [
  "Bidan",
  "Meja Pendaftaran",
  "Meja Kluster 2",
  "Meja Kluster 3"
] as const;

export type ModuleName = (typeof moduleNames)[number];

export function isModuleName(value: unknown): value is ModuleName {
  return typeof value === "string" && moduleNames.includes(value as ModuleName);
}

/**
 * Matriks Account -> Modul Tujuan (§12.1, §12.3, §15)
 * Menentukan otorisasi dan rute dashboard tujuan secara otomatis setelah autentikasi.
 */
export function getDestinationForModule(module: ModuleName): string {
  switch (module) {
    case "Bidan":
      return "/bidan/dashboard";
    case "Meja Pendaftaran":
      return "/meja-pendaftaran/dashboard";
    case "Meja Kluster 2":
      return "/meja-kluster-2/dashboard";
    case "Meja Kluster 3":
      return "/meja-kluster-3/dashboard";
  }
}

const DEFAULT_FALLBACK_SECRET = "posyandu-sida-mukti-jwt-secret-canonical";
const EXAMPLE_PLACEHOLDER_SECRET =
  "generate-kunci-rahasia-acak-minimal-32-karakter";

function getResolvedAuthSecret(): string {
  const configuredSecret = (
    process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  )?.trim();

  const isStrictEnv =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "preview" ||
    process.env.VERCEL_ENV === "production";

  if (isStrictEnv) {
    if (
      !configuredSecret ||
      configuredSecret === DEFAULT_FALLBACK_SECRET ||
      configuredSecret === EXAMPLE_PLACEHOLDER_SECRET ||
      configuredSecret.length < 32
    ) {
      throw new Error(
        "Kunci rahasia sesi (AUTH_SECRET atau NEXTAUTH_SECRET) wajib disetel minimal 32 karakter dan tidak boleh menggunakan kunci fallback/contoh di lingkungan produksi atau preview.",
      );
    }
    return configuredSecret;
  }

  return configuredSecret || DEFAULT_FALLBACK_SECRET;
}

export const authConfig = {
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60, // 12 jam (selaras 1 hari pelayanan Posyandu)
  },
  pages: {
    signIn: "/login",
  },
  secret: getResolvedAuthSecret(),
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        if (isModuleName(user.module)) {
          token.module = user.module;
        }
        // Timestamp penerbitan token (ms) untuk verifikasi pencabutan terhadap akun_modul.updated_at
        token.authIssuedAt = Date.now();
      }

      return token;
    },
    session({ session, token }) {
      if (session.user && typeof token.sub === "string") {
        session.user.id = token.sub;
      }

      if (session.user && isModuleName(token.module)) {
        session.user.module = token.module;
      }

      if (session.user && typeof token.authIssuedAt === "number") {
        (session.user as { authIssuedAt?: number }).authIssuedAt =
          token.authIssuedAt;
      }

      return session;
    },
  },
} satisfies NextAuthConfig;
