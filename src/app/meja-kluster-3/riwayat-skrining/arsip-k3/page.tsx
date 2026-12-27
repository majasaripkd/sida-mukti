import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Arsip K3 ke Data Riwayat K3 dengan filter periode Bulan Ini (MTD).
 */
export default function ArsipK3RedirectPage() {
  redirect("/meja-kluster-3/riwayat-skrining/data-riwayat?periode=MTD");
}
