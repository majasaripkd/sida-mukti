import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Riwayat Skrining Kluster 2 otomatis diarahkan ke submenu default "Riwayat Hari Ini".
 */
export default function RiwayatSkriningKluster2Page() {
  redirect("/meja-kluster-2/riwayat-skrining/riwayat-hari-ini");
}
