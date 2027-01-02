import type { ReactNode } from "react";

import { requireModuleLayoutOrRedirect } from "@/server/auth-guard";
import MejaKluster2LayoutClient from "./layout-client";

export default async function MejaKluster2Layout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireModuleLayoutOrRedirect("Meja Kluster 2");
  return <MejaKluster2LayoutClient>{children}</MejaKluster2LayoutClient>;
}
