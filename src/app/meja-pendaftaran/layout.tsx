import type { ReactNode } from "react";

import { requireModuleLayoutOrRedirect } from "@/server/auth-guard";
import MejaPendaftaranLayoutClient from "./layout-client";

export default async function MejaPendaftaranLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireModuleLayoutOrRedirect("Meja Pendaftaran");
  return (
    <MejaPendaftaranLayoutClient>{children}</MejaPendaftaranLayoutClient>
  );
}
