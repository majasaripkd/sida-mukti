import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Antrean Hari Ini ke Data Pendaftaran dengan filter periode Hari Ini.
 */
export default function AntreanHariIniRedirectPage() {
  redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=HARI_INI");
}
