import type { DefaultSession } from "next-auth";

type ModuleName =
  | "Bidan"
  | "Meja Pendaftaran"
  | "Meja Kluster 2"
  | "Meja Kluster 3";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      module: ModuleName;
    } & DefaultSession["user"];
  }

  interface User {
    module: ModuleName;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    module?: ModuleName;
  }
}
