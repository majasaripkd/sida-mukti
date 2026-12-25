import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Master Warga otomatis diarahkan ke submenu default "Data Warga".
 */
export default function MasterWargaPage() {
  redirect("/bidan/master-warga/data-warga");
}
