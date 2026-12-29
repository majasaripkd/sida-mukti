import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID_SASARAN_VALUES = new Set([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
]);

const VALID_STATUS_VALUES = new Set(["Aktif", "Meninggal", "Pindah", "Semua"]);
const VALID_DOMISILI_VALUES = new Set([
  "Semua Domisili",
  "Warga Asli",
  "Warga Luar",
]);

type SearchParamsRecord = Record<string, string | string[] | undefined>;

interface DownloadSasaranPageProps {
  searchParams: Promise<SearchParamsRecord>;
}

function pickSingleParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0].trim() : undefined;
  }
  return typeof value === "string" ? value.trim() : undefined;
}

/**
 * Rute lama Download Sasaran dialihkan ke halaman terpadu "Laporan Sasaran"
 * sambil meneruskan seluruh parameter query filter yang valid agar tautan dan
 * bookmark lama tetap berfungsi tanpa error 404.
 */
export default async function DownloadSasaranPage({
  searchParams,
}: Readonly<DownloadSasaranPageProps>) {
  const sp = await searchParams;
  const params = new URLSearchParams();

  const rawSasaran = pickSingleParam(sp.sasaran) ?? "";
  const rawStatus = pickSingleParam(sp.status) ?? "";
  const rawDomisili = pickSingleParam(sp.domisili) ?? "";
  const rawRw = pickSingleParam(sp.rw) ?? "";
  const rawRt = pickSingleParam(sp.rt) ?? "";

  if (VALID_SASARAN_VALUES.has(rawSasaran)) {
    params.set("sasaran", rawSasaran);
  }
  if (VALID_STATUS_VALUES.has(rawStatus)) {
    params.set("status", rawStatus);
  }
  if (VALID_DOMISILI_VALUES.has(rawDomisili)) {
    params.set("domisili", rawDomisili);
  }
  if (/^\d{2}$/.test(rawRw)) {
    params.set("rw", rawRw);
  }
  if (/^\d{2}$/.test(rawRt)) {
    params.set("rt", rawRt);
  }

  const queryString = params.toString();
  if (queryString) {
    redirect(`/bidan/master-warga/sasaran?${queryString}`);
  }
  redirect("/bidan/master-warga/sasaran");
}
