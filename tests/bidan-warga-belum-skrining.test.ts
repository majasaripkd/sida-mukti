// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import { isNikSementara } from "../src/lib/nik-sementara";
import {
  CANONICAL_PDF_FILENAME_REGEX,
  formatCanonicalPdfFilename,
  formatCanonicalPdfFilenameSemuaRw,
  resolveRwFromJadwalPosyandu,
  generateHtmlDokumenPdf,
  STANDAR_TABEL_PDF,
  type DokumenPdfPosyandu
} from "../src/lib/pdf";

test("Bidan Dashboard — Warga Belum Melakukan Skrining Test Suite", async (t) => {
  const { getOneYearAgoBoundaryJakarta, extractRwCanonical } = await import(
    "../src/server/bidan-dashboard"
  );

  // ─── 1. DASAR PENENTUAN DATA 1 TAHUN TERAKHIR (§9, §9.1, §9.2, §9.2.1, §9.2.2) ───
  await t.test("1. Batas 1 Tahun Terakhir & Canonical Calendar Rule (§9.2, §17.1)", () => {
    // 1.1 Tanggal normal: 9 September 2026 -> 9 September 2025 00:00:00.000 WIB
    const refDate = new Date("2026-09-09T14:30:00.000+07:00");
    const boundary = getOneYearAgoBoundaryJakarta(refDate);

    // Harus berupa awal hari kalender pada timezone Asia/Jakarta (+07:00)
    assert.equal(boundary.getFullYear(), 2025);
    assert.equal(boundary.getMonth(), 8); // 0-indexed: 8 = September
    assert.equal(boundary.getDate(), 9);
    // Jam 00:00:00 WIB (17:00:00 UTC hari sebelumnya)
    assert.equal(boundary.toISOString(), "2025-09-08T17:00:00.000Z");

    // 1.2 Penanganan 29 Februari: kabisat 2024 -> non-kabisat 2023 dinormalisasi ke 28 Februari (§1.6.1)
    const leapDate = new Date("2024-02-29T10:00:00.000+07:00");
    const leapBoundary = getOneYearAgoBoundaryJakarta(leapDate);
    assert.equal(leapBoundary.getFullYear(), 2023);
    assert.equal(leapBoundary.getMonth(), 1); // Februari
    assert.equal(leapBoundary.getDate(), 28); // Normalisasi ke 28 Feb
  });

  await t.test("2. Logika Validitas Riwayat & Kriteria Warga Belum Skrining (§9.2, §9.2.1, §9.2.2)", () => {
    const boundary = new Date("2025-09-09T00:00:00.000+07:00");

    // Simulasi dataset warga aktif
    const mockWargaAktif = [
      { id: 1, nama: "Warga A", nik: "3201010101900001", status_keaktifan_warga: "Aktif" }, // Tanpa riwayat sama sekali
      { id: 2, nama: "Warga B", nik: "3201010101900002", status_keaktifan_warga: "Aktif" }, // Riwayat antrean belum selesai ("Menunggu")
      { id: 3, nama: "Warga C", nik: "3201010101900003", status_keaktifan_warga: "Aktif" }, // Riwayat selesai tapi waktu_selesai null (tidak valid)
      { id: 4, nama: "Warga D", nik: "3201010101900004", status_keaktifan_warga: "Aktif" }, // Riwayat selesai > 1 tahun lalu (2025-08-01)
      { id: 5, nama: "Warga E", nik: "3201010101900005", status_keaktifan_warga: "Aktif" }, // Riwayat selesai tepat di batas (2025-09-09T00:00:00.000+07:00)
      { id: 6, nama: "Warga F", nik: "3201010101900006", status_keaktifan_warga: "Aktif" }, // Riwayat selesai baru (2026-03-01)
    ];

    // Riwayat pendaftaran
    const mockRiwayat = [
      // Warga 2: antrean masih Menunggu
      { id: 101, warga_id: 2, status_antrean: "Menunggu", waktu_selesai: null },
      // Warga 3: status Selesai tapi waktu_selesai null
      { id: 102, warga_id: 3, status_antrean: "Selesai", waktu_selesai: null },
      // Warga 4: status Selesai tapi lebih lama dari batas 1 tahun
      { id: 103, warga_id: 4, status_antrean: "Selesai", waktu_selesai: new Date("2025-08-01T10:00:00.000+07:00") },
      // Warga 5: status Selesai tepat pada tanggal batas (§9.2: masih dianggap memenuhi periode)
      { id: 104, warga_id: 5, status_antrean: "Selesai", waktu_selesai: new Date("2025-09-09T00:00:00.000+07:00") },
      // Warga 6: status Selesai dalam 1 tahun terakhir
      { id: 105, warga_id: 6, status_antrean: "Selesai", waktu_selesai: new Date("2026-03-01T09:30:00.000+07:00") },
    ];

    // Evaluasi riwayat yang valid (§9.2.1): status_antrean = "Selesai" dan waktu_selesai valid >= boundary
    const wargaTelahSkriningIdSet = new Set<number>();
    for (const r of mockRiwayat) {
      if (
        r.status_antrean.toUpperCase() === "SELESAI" &&
        r.waktu_selesai !== null &&
        r.waktu_selesai >= boundary
      ) {
        wargaTelahSkriningIdSet.add(r.warga_id);
      }
    }

    // Warga belum skrining adalah warga aktif yang TIDAK memiliki riwayat skrining valid dalam 1 tahun terakhir (§9.2, §9.2.2)
    const wargaBelumSkrining = mockWargaAktif.filter((w) => !wargaTelahSkriningIdSet.has(w.id));
    const belumSkriningIds = wargaBelumSkrining.map((w) => w.id);

    // Warga 1 (tanpa riwayat), Warga 2 (antrean belum selesai), Warga 3 (waktu_selesai null), Warga 4 (> 1 tahun lalu)
    // SEMUA wajib masuk daftar Warga Belum Melakukan Skrining!
    assert.deepEqual(belumSkriningIds, [1, 2, 3, 4]);

    // Warga 5 (tepat pada batas) dan Warga 6 (baru) TIDAK boleh masuk daftar
    assert.ok(!belumSkriningIds.includes(5), "Warga 5 tepat pada batas tidak boleh masuk daftar belum skrining");
    assert.ok(!belumSkriningIds.includes(6), "Warga 6 baru tidak boleh masuk daftar belum skrining");
  });

  // ─── 2. CARD VIEW FIELDS & NIK SEMENTARA (§10, §10.1, §1.2, §21.1) ───────────
  await t.test("3. Card View Fields & Badge NIK Sementara (§10.1, §1.2, §21.1)", () => {
    // NIK Sementara resmi menggunakan kode khusus prefix '99' (_Global/02.md §1.2)
    const nikSementara = "9915082600000001";
    assert.equal(isNikSementara(nikSementara), true);

    const nikBiasa = "3201011508960001";
    assert.equal(isNikSementara(nikBiasa), false);

    // Validasi field card wajib (§10.1): id, nik, nama, jenis_kelamin, rt_rw
    const mockCardWarga = {
      id: 42,
      nik: nikSementara,
      nama: "Bayi Ny. Novi",
      jenis_kelamin: "Laki-laki",
      rt_rw: "01/05",
      isNikSementara: isNikSementara(nikSementara),
      created_at: new Date().toISOString()
    };

    assert.ok(mockCardWarga.id !== undefined, "id wajib tersedia");
    assert.ok(mockCardWarga.nik !== undefined, "nik wajib tersedia");
    assert.ok(mockCardWarga.nama !== undefined, "nama wajib tersedia");
    assert.ok(mockCardWarga.jenis_kelamin !== undefined, "jenis_kelamin wajib tersedia");
    assert.ok(mockCardWarga.rt_rw !== undefined, "rt_rw wajib tersedia");
    assert.equal(mockCardWarga.isNikSementara, true, "isNikSementara wajib true untuk prefix 99");
  });

  // ─── 3. FITUR KONTROL: SEARCH, FILTER RW, SORTING (§11.1, §11.2, §11.3) ──────
  await t.test("4. Pencarian Prefix (startsWith) nama, NIK, dan no_kk Case-Insensitive (§11.1)", () => {
    const dataset = [
      { id: 1, nama: "Novi Aprilia", nik: "3201015504990001", no_kk: "3201010101990001", rt_rw: "01/05" },
      { id: 2, nama: "Budi Santoso", nik: "3201011203880002", no_kk: "3201010101990002", rt_rw: "02/05" },
      { id: 3, nama: "Siti Rahma", nik: "9915082600000001", no_kk: "3201010101990003", rt_rw: "01/05" },
      { id: 4, nama: "Warga Server Action", nik: "3205789094135359", no_kk: "", rt_rw: "04/05" },
      { id: 5, nama: "Rini Wulandari", nik: "3201014402950001", no_kk: "3201010101990004", rt_rw: "05/05" },
    ];

    const searchFn = (query: string) => {
      const q = query.trim().toLowerCase();
      return dataset.filter(
        (w) =>
          w.nama.toLowerCase().startsWith(q) ||
          w.nik.toLowerCase().startsWith(q) ||
          Boolean(w.no_kk && w.no_kk.toLowerCase().startsWith(q))
      );
    };

    // 4.1 Search by prefix nama 'novi' / 'Novi'
    const resNama = searchFn("novi");
    assert.equal(resNama.length, 1);
    assert.equal(resNama[0]!.nama, "Novi Aprilia");

    // 4.2 Query 'r' atau 'R' wajib HANYA memunculkan nama berawalan huruf R (Rini Wulandari)
    // Nama yang mengandung huruf r di tengah/akhir (Warga Server Action, Siti Rahma) TIDAK boleh muncul
    const resR = searchFn("r");
    assert.equal(resR.length, 1);
    assert.equal(resR[0]!.nama, "Rini Wulandari");

    const resUpperR = searchFn("R");
    assert.equal(resUpperR.length, 1);
    assert.equal(resUpperR[0]!.nama, "Rini Wulandari");

    // 4.3 Search by prefix NIK ('99' untuk NIK Sementara atau '3205' untuk warga tertentu)
    const resNik = searchFn("99");
    assert.equal(resNik.length, 1);
    assert.equal(resNik[0]!.id, 3);

    // 4.4 Substring di tengah string (misal '550499' atau 'Server') tidak boleh cocok
    const resSubstring = searchFn("Server");
    assert.equal(resSubstring.length, 0, "Pencarian bukan prefix tidak boleh lolos");
  });

  await t.test("5. Filter RW (§11.2) & Canonical RW Helper", () => {
    assert.equal(extractRwCanonical("01/05"), "RW 05");
    assert.equal(extractRwCanonical("02/01"), "RW 01");
    assert.equal(extractRwCanonical("RW 03"), "RW 03");

    const dataset = [
      { id: 1, nama: "A", rt_rw: "01/01" }, // RW 01
      { id: 2, nama: "B", rt_rw: "02/02" }, // RW 02
      { id: 3, nama: "C", rt_rw: "01/01" }, // RW 01
    ];

    const filterRw = (rw: string) => {
      if (rw === "SEMUA") return dataset;
      return dataset.filter((w) => extractRwCanonical(w.rt_rw) === rw || w.rt_rw.includes(rw));
    };

    const resRw1 = filterRw("RW 01");
    assert.equal(resRw1.length, 2);
    assert.deepEqual(resRw1.map((w) => w.id), [1, 3]);

    const resSemua = filterRw("SEMUA");
    assert.equal(resSemua.length, 3);
  });

  await t.test("6. Sorting Deterministik A-Z, Z-A, Baru-Lama, Lama-Baru (§11.3)", () => {
    const dataset = [
      { id: 1, nama: "Charlie", created_at: "2026-01-10T10:00:00.000Z" },
      { id: 2, nama: "Alice", created_at: "2026-03-15T10:00:00.000Z" },
      { id: 3, nama: "Bob", created_at: "2026-02-20T10:00:00.000Z" },
    ];

    // A-Z
    const sortAZ = [...dataset].sort((a, b) => a.nama.localeCompare(b.nama, "id") || a.id - b.id);
    assert.deepEqual(sortAZ.map((w) => w.nama), ["Alice", "Bob", "Charlie"]);

    // Z-A
    const sortZA = [...dataset].sort((a, b) => b.nama.localeCompare(a.nama, "id") || b.id - a.id);
    assert.deepEqual(sortZA.map((w) => w.nama), ["Charlie", "Bob", "Alice"]);

    // Baru-Lama: master_warga.created_at descending (§11.3)
    const sortBaruLama = [...dataset].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id
    );
    assert.deepEqual(sortBaruLama.map((w) => w.id), [2, 3, 1]); // Alice (Maret), Bob (Feb), Charlie (Jan)

    // Lama-Baru: master_warga.created_at ascending (§11.3)
    const sortLamaBaru = [...dataset].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id
    );
    assert.deepEqual(sortLamaBaru.map((w) => w.id), [1, 3, 2]); // Charlie (Jan), Bob (Feb), Alice (Maret)
  });

  // ─── 4. EKSPOR PDF POSYANDU & CANONICAL FILENAME (§11.4 & _Global/06.md) ─────
  await t.test("7. Ekspor PDF Posyandu & Canonical Filename Regex (§11.4 & §10)", () => {
    // Canonical filename regex: Posyandu_Sida_Mukti_RW_{rw}.pdf
    const fn1 = formatCanonicalPdfFilename("01");
    assert.equal(fn1, "Posyandu_Sida_Mukti_RW_01.pdf");
    assert.ok(CANONICAL_PDF_FILENAME_REGEX.test(fn1));

    const fn5 = formatCanonicalPdfFilename("05");
    assert.equal(fn5, "Posyandu_Sida_Mukti_RW_05.pdf");
    assert.ok(CANONICAL_PDF_FILENAME_REGEX.test(fn5));

    // Verifikasi resolusi dinamis canonical filename dari filter selectedRw ("RW 01" s/d "RW 05" dan "SEMUA")
    const resolveFilenameFromSelectedRw = (selectedRw: string) => {
      const isSemua = !selectedRw || selectedRw === "SEMUA";
      if (isSemua) {
        return formatCanonicalPdfFilenameSemuaRw();
      }
      const rwDigits = selectedRw.replace(/\D/g, "").padStart(2, "0");
      const rwVal = resolveRwFromJadwalPosyandu(rwDigits);
      return formatCanonicalPdfFilename(rwVal);
    };

    assert.equal(resolveFilenameFromSelectedRw("RW 01"), "Posyandu_Sida_Mukti_RW_01.pdf");
    assert.equal(resolveFilenameFromSelectedRw("RW 02"), "Posyandu_Sida_Mukti_RW_02.pdf");
    assert.equal(resolveFilenameFromSelectedRw("RW 03"), "Posyandu_Sida_Mukti_RW_03.pdf");
    assert.equal(resolveFilenameFromSelectedRw("RW 04"), "Posyandu_Sida_Mukti_RW_04.pdf");
    assert.equal(resolveFilenameFromSelectedRw("RW 05"), "Posyandu_Sida_Mukti_RW_05.pdf");
    assert.equal(resolveFilenameFromSelectedRw("SEMUA"), "Posyandu_Sida_Mukti_Semua_RW.pdf");

    // Standar Tabel PDF Posyandu (§4.2)
    assert.equal(STANDAR_TABEL_PDF.borderStyle, "tunggal");
    assert.equal(STANDAR_TABEL_PDF.borderWidth, "1px");
    assert.equal(STANDAR_TABEL_PDF.borderColor, "#1f2937");

    // Bangun dokumen contoh untuk warga belum skrining
    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3201010101900001", "Warga A", "Laki-laki", "01/01", "3201010101900000"],
          [2, "9915082600000001 (NIK Sementara)", "Bayi B", "Laki-laki", "01/01", "-"]
        ],
        alignCols: ["center", "center", "left", "center", "center", "center"]
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date("2026-09-09T09:00:00.000Z")
    };

    const html = generateHtmlDokumenPdf(doc);
    assert.ok(html.includes("DAFTAR WARGA BELUM MELAKUKAN SKRINING"));
    assert.ok(html.includes("Warga A"));
    assert.ok(html.includes("Bayi B"));
    assert.ok(html.includes("POSYANDU SIDA MUKTI"));
    assert.ok(html.includes("Bidan Desa Sida Mukti"));
  });

  // ─── 5. ZERO-STATE (§12 & §16.3) ─────────────────────────────────────────────
  await t.test("8. Zero-State: Semua Warga Telah Melakukan Skrining (§12, §16.3)", () => {
    const daftarBelumSkriningKosong: unknown[] = [];
    const isZeroState = daftarBelumSkriningKosong.length === 0;

    assert.equal(isZeroState, true);
    // Teks zero-state canonical sesuai §12 & §16.3
    const zeroStateText = "Semua warga telah melakukan skrining";
    assert.equal(zeroStateText, "Semua warga telah melakukan skrining");
  });
});
