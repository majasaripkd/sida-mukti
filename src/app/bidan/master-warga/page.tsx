import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Master Warga otomatis diarahkan ke submenu default "Warga Belum Skrining".
 */
export default function MasterWargaPage() {
  redirect("/bidan/master-warga/warga-belum-skrining");
}
