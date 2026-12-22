import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk User otomatis diarahkan ke submenu default "Data Kader".
 */
export default function UserPage() {
  redirect("/bidan/user/data-kader");
}
