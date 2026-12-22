import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Riwayat Skrining Kluster 3 otomatis diarahkan ke submenu default "Riwayat Hari Ini".
 */
export default function RiwayatSkriningKluster3Page() {
  redirect("/meja-kluster-3/riwayat-skrining/riwayat-hari-ini");
}
