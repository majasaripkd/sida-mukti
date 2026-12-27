import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Arsip K2 ke Data Riwayat K2 dengan filter periode Bulan Ini (MTD).
 */
export default function ArsipK2RedirectPage() {
  redirect("/meja-kluster-2/riwayat-skrining/data-riwayat?periode=MTD");
}
