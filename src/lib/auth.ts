import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import bcrypt from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { authConfig, isModuleName, type ModuleName } from "@/lib/auth.config";
import prisma from "@/lib/prisma";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/security";
import { loginCredentialsSchema } from "@/lib/validations/schema";

let dummyHashPromise: Promise<string> | null = null;
function getDummyBcryptHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash("invalid-timing-guard-placeholder", 12);
  }
  return dummyHashPromise;
}

export type AuthenticatedModuleContext = {
  account?: {
    nama_modul: ModuleName;
    email_modul: string;
  };
};

export const authModuleStorage = new AsyncLocalStorage<AuthenticatedModuleContext>();

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "credentials",
      name: "Credentials",
      credentials: {
        email_modul: { label: "Email Modul", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials, request) {
        const clientKey = getClientRateLimitKey(request?.headers);
        const rawEmail =
          typeof credentials?.email_modul === "string"
            ? credentials.email_modul
            : "";
        const rawPassword =
          typeof credentials?.password === "string"
            ? credentials.password
            : "";

        const ipLimit = checkRateLimit(clientKey, {
          namespace: "auth-authorize-ip",
          limit: 20,
          windowMs: 15 * 60 * 1000,
        });
        if (!ipLimit.allowed) {
          return null;
        }

        const parsedCredentials = loginCredentialsSchema.safeParse({
          email_modul: rawEmail,
          password: rawPassword
        });

        if (!parsedCredentials.success) {
          return null;
        }

        const normalizedEmail = normalizeEmail(parsedCredentials.data.email_modul);
        const emailLimit = checkRateLimit(`${clientKey}:${normalizedEmail}`, {
          namespace: "auth-authorize-account",
          limit: 10,
          windowMs: 15 * 60 * 1000,
        });
        if (!emailLimit.allowed) {
          return null;
        }

        const account = await prisma.akun_modul.findUnique({
          where: { email_modul: normalizedEmail },
          select: {
            nama_modul: true,
            email_modul: true,
            password: true
          }
        });

        if (!account || !isModuleName(account.nama_modul)) {
          // Constant-time mitigation to prevent email enumeration via timing side-channel
          const dummyHash = await getDummyBcryptHash();
          await bcrypt.compare(parsedCredentials.data.password, dummyHash);
          return null;
        }

        const passwordMatches = await bcrypt.compare(
          parsedCredentials.data.password,
          account.password
        );

        if (!passwordMatches) {
          return null;
        }

        const store = authModuleStorage.getStore();
        if (store) {
          store.account = {
            nama_modul: account.nama_modul,
            email_modul: account.email_modul,
          };
        }

        return {
          id: account.email_modul,
          name: account.nama_modul,
          email: account.email_modul,
          module: account.nama_modul
        };
      }
    })
  ]
});
