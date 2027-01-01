import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Arsip Pendaftaran ke Data Pendaftaran dengan filter periode MTD.
 */
export default function ArsipPendaftaranRedirectPage() {
  redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=MTD");
}
