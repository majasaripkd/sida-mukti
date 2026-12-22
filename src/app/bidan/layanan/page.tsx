import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Layanan otomatis diarahkan ke submenu default "Layanan Kesehatan".
 */
export default function LayananPage() {
  redirect("/bidan/layanan/layanan-kesehatan");
}
