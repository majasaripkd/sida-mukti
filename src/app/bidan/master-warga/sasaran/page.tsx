import { getJumlahSasaranIndividu, listWargaPaginated } from "@/server/data";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { SasaranContainer } from "@/components/bidan/master-warga/sasaran-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DOWNLOAD_SASARAN_PAGE_SIZE = 20;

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

interface SasaranPageProps {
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

export default async function SasaranPage({
  searchParams,
}: Readonly<SasaranPageProps>) {
  const sp = await searchParams;
  const rawSasaran = pickSingleParam(sp.sasaran) ?? "";
  const rawStatus = pickSingleParam(sp.status) ?? "Aktif";
  const rawDomisili = pickSingleParam(sp.domisili) ?? "Semua Domisili";
  const rawRw = pickSingleParam(sp.rw) ?? "";
  const rawRt = pickSingleParam(sp.rt) ?? "";

  const initialSasaranFilter = VALID_SASARAN_VALUES.has(rawSasaran)
    ? rawSasaran
    : "";
  const initialStatus = VALID_STATUS_VALUES.has(rawStatus)
    ? rawStatus
    : "Aktif";
  const initialDomisili = VALID_DOMISILI_VALUES.has(rawDomisili)
    ? rawDomisili
    : "Semua Domisili";
  const initialRw = /^\d{2}$/.test(rawRw) ? rawRw : "";
  const initialRt = /^\d{2}$/.test(rawRt) ? rawRt : "";

  const domisiliQuery =
    initialDomisili !== "Semua Domisili" ? initialDomisili : undefined;

  const [initialSasaran, initialWargaResult, initialAturanStatusUsia] =
    await Promise.all([
      getJumlahSasaranIndividu({
        rw: initialRw || undefined,
        rt: initialRt || undefined,
        domisili: domisiliQuery,
        status_keaktifan_warga: initialStatus,
      }),
      listWargaPaginated({
        sasaran_individu: initialSasaranFilter || undefined,
        status_keaktifan_warga: initialStatus,
        domisili: domisiliQuery,
        rw: initialRw || undefined,
        rt: initialRt || undefined,
        sort: "a-z",
        offset: 0,
        limit: DOWNLOAD_SASARAN_PAGE_SIZE,
      }),
      getAturanStatusUsiaAktif(),
    ]);

  return (
    <SasaranContainer
      title="Laporan Sasaran"
      pageSize={DOWNLOAD_SASARAN_PAGE_SIZE}
      initialSasaran={initialSasaran}
      initialWargaResult={initialWargaResult}
      initialAturanStatusUsia={initialAturanStatusUsia}
      initialSasaranFilter={initialSasaranFilter}
      initialStatus={initialStatus}
      initialDomisili={initialDomisili}
      initialRw={initialRw}
      initialRt={initialRt}
    />
  );
}
