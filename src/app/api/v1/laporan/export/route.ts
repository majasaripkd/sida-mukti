/**
 * API Route — Ekspor Laporan Excel (.xlsx)
 * GET /api/v1/laporan/export
 *
 * Mengimplementasikan §8 dan §17 Dokumen Sumber 05.md:
 *   - §8.1: Mengunduh file otomatis dengan nama format baku:
 *           <Jenis_File_Laporan>_<Sasaran>_RW_<NomorRW>_<Bulan>_<Tahun>.xlsx
 *   - §8.2: Identitas dokumen lengkap dengan logo kiri-kanan simetris
 *   - §8.3: Header bertingkat (tier) dengan auto-merge dinamis & styling light grey
 *   - §17:  Dukungan penuh auto-merge berbasis depth backend, cell blank untuk masa depan,
 *           cell 0 untuk numerik nihil, cell - untuk keterangan kosong.
 *
 * Parameter Query:
 *   - jenis_file: 'Tabel_Rekapitulasi' | 'Data_Register' (wajib)
 *   - kategori  : 'K2' | 'K3' (wajib)
 *   - output    : Nama output laporan (wajib, mis. 'Ibu Hamil/Nifas/Menyusui', 'Dewasa/Lansia', ...)
 *   - rw        : Nomor RW (wajib, mis. '01', '02', '03')
 *   - tahun     : Tahun YYYY (wajib)
 *   - bulan     : Bulan 1–12 (opsional, jika tidak ada maka tahunan Januari–Desember)
 */

import { NextRequest, NextResponse } from "next/server";
import {
  buildDataRegister,
  buildLaporanPeriode,
  buildLaporanTahunan,
  resolveActiveRwContext,
  isSemuaRw,
  NAMA_OUTPUT_LAPORAN,
  type KategoriLaporan,
  type NamaOutputLaporan,
  type ParameterLaporan,
  type ParameterLaporanTahunan,
  type HasilEngineLaporan,
  type HasilEngineLaporanTahunan,
} from "@/server/laporan";
import {
  formatNamaFileExcel,
  generateExcelBuffer,
  resolveNamaFileSasaran,
  NAMA_BULAN_INDONESIA,
  type JenisFileLaporan,
} from "@/server/excel";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { requireAllowedModules } from "@/app/api/_authorization";
import {
  parseStrictPositiveInt,
  sanitizeHeaderFilename,
} from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const VALID_OUTPUT_LAPORAN = new Set<string>(
  Object.values(NAMA_OUTPUT_LAPORAN),
);

const OUTPUT_PER_KATEGORI: Record<KategoriLaporan, NamaOutputLaporan[]> = {
  K2: [
    NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
    NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
  ],
  K3: [NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA],
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const url = request.nextUrl ?? new URL(request.url);
  const searchParams = url.searchParams;

  const jenisFileRaw = searchParams.get("jenis_file");
  const kategoriRaw = searchParams.get("kategori");
  const outputRaw = searchParams.get("output");
  const rwRaw = searchParams.get("rw");
  const rtRaw = searchParams.get("rt")?.trim() || undefined;
  const tahunRaw = searchParams.get("tahun");
  const bulanRaw = searchParams.get("bulan");

  // §18.2: Parameter wajib minimal: jenis_file, kategori, output.
  // Jika rw atau tahun tidak dikirim (mis. dari Tab Riwayat Hari Ini),
  // rw diambil dari RW aktif pada context kegiatan dan tahun menggunakan tahun berjalan.
  if (!jenisFileRaw || !kategoriRaw || !outputRaw) {
    return NextResponse.json(
      {
        error:
          "Parameter wajib: jenis_file, kategori, output. (rw, tahun, dan bulan bersifat opsional jika bersumber dari context kegiatan).",
      },
      { status: 400 },
    );
  }

  // Validasi jenis_file
  if (
    jenisFileRaw !== "Tabel_Rekapitulasi" &&
    jenisFileRaw !== "Data_Register"
  ) {
    return NextResponse.json(
      {
        error:
          "Parameter 'jenis_file' harus bernilai 'Tabel_Rekapitulasi' atau 'Data_Register'.",
      },
      { status: 400 },
    );
  }
  const jenis_file = jenisFileRaw as JenisFileLaporan;

  // Validasi kategori
  if (kategoriRaw !== "K2" && kategoriRaw !== "K3") {
    return NextResponse.json(
      {
        error: "Parameter 'kategori' harus bernilai 'K2' atau 'K3'.",
      },
      { status: 400 },
    );
  }
  const kategori = kategoriRaw as KategoriLaporan;

  if (
    (authorization.module === "Meja Kluster 2" && kategori !== "K2") ||
    (authorization.module === "Meja Kluster 3" && kategori !== "K3")
  ) {
    return NextResponse.json(
      { code: "FORBIDDEN", error: "Akses ditolak untuk kategori laporan ini." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  // Validasi output laporan
  if (!VALID_OUTPUT_LAPORAN.has(outputRaw)) {
    return NextResponse.json(
      {
        error: `Parameter 'output' tidak valid. Nilai yang diizinkan: ${[...VALID_OUTPUT_LAPORAN].join(", ")}.`,
      },
      { status: 400 },
    );
  }
  const output = outputRaw as NamaOutputLaporan;

  // Validasi konsistensi kategori dengan output
  const outputYangDiizinkan = OUTPUT_PER_KATEGORI[kategori];
  if (!outputYangDiizinkan.includes(output)) {
    return NextResponse.json(
      {
        error: `Output '${output}' tidak sesuai dengan kategori '${kategori}'.`,
        output_yang_diizinkan: outputYangDiizinkan,
      },
      { status: 400 },
    );
  }

  // §18.2: Resolusi RW
  // Jika kader memilih RW secara manual (flow Arsip), gunakan rw tersebut.
  // Jika tidak disediakan (flow Tab Riwayat Hari Ini), ambil dari RW aktif context kegiatan.
  let rw = rwRaw ? rwRaw.trim() : "";
  if (!rw) {
    rw = await resolveActiveRwContext();
  } else if (isSemuaRw(rw)) {
    rw = "SEMUA";
  }

  // Resolusi tahun (jika tidak disediakan, gunakan tahun kalender Asia/Jakarta berjalan)
  let tahun: number;
  if (!tahunRaw) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
    }).formatToParts(new Date());
    tahun = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  } else {
    const parsedTahun = parseStrictPositiveInt(tahunRaw, 2100);
    if (parsedTahun === null || parsedTahun < 2000) {
      return NextResponse.json(
        {
          error: "Parameter 'tahun' harus berupa angka tahun yang valid (2000–2100).",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    tahun = parsedTahun;
  }

  // Validasi bulan (opsional)
  let bulan: number | undefined = undefined;
  if (bulanRaw) {
    const bulanParsed = parseStrictPositiveInt(bulanRaw, 12);
    if (bulanParsed === null) {
      return NextResponse.json(
        {
          error: "Parameter 'bulan' harus berupa angka 1–12.",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    bulan = bulanParsed;
  }

  try {
    let laporanResult: HasilEngineLaporan | HasilEngineLaporanTahunan;

    if (jenis_file === "Data_Register") {
      // Ambil data register tahunan langsung tanpa komputasi agregasi bulanan yang tidak dipakai
      const paramTahunan: ParameterLaporanTahunan = {
        kategori,
        output,
        rw,
        ...(rtRaw ? { rt: rtRaw } : {}),
        tahun,
      };
      const dataRegister = await buildDataRegister(paramTahunan);
      laporanResult = {
        parameter: paramTahunan,
        hasil_per_bulan: [],
        data_register: dataRegister ?? undefined,
      };
    } else if (!bulan) {
      // Ambil laporan tahunan (Januari–Desember)
      const paramTahunan: ParameterLaporanTahunan = {
        kategori,
        output,
        rw,
        ...(rtRaw ? { rt: rtRaw } : {}),
        tahun,
      };
      // Lapis 2 — Optimasi beban server:
      // Tabel_Rekapitulasi tidak menggunakan Data Register sama sekali.
      // Lewati _buildDataRegisterInTx agar tidak ada beban kueri ganda yang sia-sia.
      laporanResult = await buildLaporanTahunan(paramTahunan, {
        includeDataRegister: false,
      });
    } else {
      // Ambil laporan bulanan spesifik
      const paramBulanan: ParameterLaporan = {
        kategori,
        output,
        rw,
        ...(rtRaw ? { rt: rtRaw } : {}),
        bulan,
        tahun,
      };
      laporanResult = await buildLaporanPeriode(paramBulanan);

      if ("snapshot_tersedia" in laporanResult && !laporanResult.snapshot_tersedia) {
        return NextResponse.json(
          {
            error:
              laporanResult.alasan ||
              `Snapshot periode ${bulan}/${tahun} belum tersedia. Engine laporan tidak dapat menggunakan data master_warga saat ini sebagai pengganti (§4.2 poin 6).`,
            snapshot_tersedia: false,
            bulan,
            tahun,
          },
          { status: 400 },
        );
      }
    }

    // Nama file baku (§8.1)
    const namaSasaranFile = resolveNamaFileSasaran(output);
    const bulanNama =
      (bulan && NAMA_BULAN_INDONESIA[bulan])
        ? NAMA_BULAN_INDONESIA[bulan]!
        : "Tahunan";

    const namaFileRaw = formatNamaFileExcel({
      jenis_file,
      sasaran: namaSasaranFile,
      rw,
      ...(rtRaw ? { rt: rtRaw } : {}),
      bulan: bulanNama,
      tahun,
    });
    const namaFile = `${sanitizeHeaderFilename(namaFileRaw.replace(/\.xlsx$/i, ""), "Laporan_Posyandu", 140)}.xlsx`;

    // Generate Excel Buffer dengan header rentang usia dinamis dari aturan aktif
    const aturanAktif = await getAturanStatusUsiaAktif();
    const buffer = await generateExcelBuffer(laporanResult, {
      jenis_file,
      output,
      rw,
      ...(rtRaw ? { rt: rtRaw } : {}),
      tahun,
      bulan,
      aturan: aturanAktif,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${namaFile}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error: unknown) {
    console.error("[GET /api/v1/laporan/export] Error:", error);
    return NextResponse.json(
      {
        error: "Terjadi kesalahan internal server saat membentuk file Excel.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
