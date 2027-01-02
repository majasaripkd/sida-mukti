import type { ReactNode } from "react";

import { requireModuleLayoutOrRedirect } from "@/server/auth-guard";
import MejaKluster3LayoutClient from "./layout-client";

export default async function MejaKluster3Layout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireModuleLayoutOrRedirect("Meja Kluster 3");
  return <MejaKluster3LayoutClient>{children}</MejaKluster3LayoutClient>;
}
