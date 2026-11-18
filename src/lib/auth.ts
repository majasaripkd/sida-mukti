import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import bcrypt from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { authConfig, isModuleName, type ModuleName } from "@/lib/auth.config";
import prisma from "@/lib/prisma";
import { loginCredentialsSchema } from "@/lib/validations/schema";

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
      async authorize(credentials) {
        const rawEmail =
          typeof credentials?.email_modul === "string"
            ? credentials.email_modul
            : "";
        const rawPassword =
          typeof credentials?.password === "string"
            ? credentials.password
            : "";

        const parsedCredentials = loginCredentialsSchema.safeParse({
          email_modul: rawEmail,
          password: rawPassword
        });

        if (!parsedCredentials.success) {
          return null;
        }

        const account = await prisma.akun_modul.findUnique({
          where: { email_modul: parsedCredentials.data.email_modul },
          select: {
            nama_modul: true,
            email_modul: true,
            password: true
          }
        });

        if (!account || !isModuleName(account.nama_modul)) {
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
