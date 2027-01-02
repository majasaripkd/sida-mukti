import type { ReactNode } from "react";

import { requireModuleLayoutOrRedirect } from "@/server/auth-guard";
import BidanLayoutClient from "./layout-client";

export default async function BidanLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireModuleLayoutOrRedirect("Bidan");
  return <BidanLayoutClient>{children}</BidanLayoutClient>;
}
