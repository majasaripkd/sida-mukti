import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Operasional otomatis diarahkan ke submenu default "Printer Portabel".
 */
export default function OperasionalPage() {
  redirect("/meja-pendaftaran/operasional/printer");
}
