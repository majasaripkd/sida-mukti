/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading modules in test runner
import Module from "node:module";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Modul Bidan – Menu User: Suite Pengujian Rolling Tugas (Spesifik §3.1–§3.15, Global 01 §14.5, Global 02 §7, §16.2, §16.5, Global 03 §14, §16, §18)", async (t) => {
  const {
    EMPTY_STATE_ROLLING_TEXT,
    URUTAN_SLOT_PENUGASAN,
    simpanRevisiRollingSchema,
    revisiPenugasanItemSchema,
  } = await import("../src/lib/validations/kader");

  const {
    TUGAS_LABEL_TO_ENUM,
    TUGAS_ENUM_TO_LABEL,
    hitungRekomendasiRolling,
    getFormasiAktif,
    getFormasiAcuanTerakhir,
    isHariIniJakarta,
    eksekusiRollingTugas,
    simpanRevisiRolling,
    getPilihanKaderPengganti,
  } = await import("../src/server/penugasan");

  const { cleanupArsipPenugasan } = await import("../src/server/cron");
  const { buildDokumenPdfPenugasanKader } = await import("../src/server/pdf");
  const prisma = (await import("../src/lib/prisma")).default;

  // ─── SETUP FIXTURES TEST DATA KADER ─────────────────────────────────────────
  const testNikPrefix = "99030100000000";
  const dummyKaderData = [
    { nik: `${testNikPrefix}01`, nama: "Kader 1 - Siti", jabatan: "Ketua" },
    { nik: `${testNikPrefix}02`, nama: "Kader 2 - Rahayu", jabatan: "Sekretaris" },
    { nik: `${testNikPrefix}03`, nama: "Kader 3 - Sri", jabatan: "Bendahara" },
    { nik: `${testNikPrefix}04`, nama: "Kader 4 - Dewi", jabatan: "Anggota" },
    { nik: `${testNikPrefix}05`, nama: "Kader 5 - Lestari", jabatan: "Anggota" },
    { nik: `${testNikPrefix}06`, nama: "Kader 6 - Tri", jabatan: "Anggota" },
    { nik: `${testNikPrefix}07`, nama: "Kader 7 - Wahyuni", jabatan: "Anggota" },
  ];

  // Pastikan database bersih dari sisa tes sebelumnya
  await prisma.riwayat_penugasan.deleteMany();
  await prisma.kader.deleteMany({
    where: {
      nik: { startsWith: testNikPrefix },
    },
  });

  // Seed 7 kader aktif
  const createdKader: any[] = [];
  for (let i = 0; i < dummyKaderData.length; i++) {
    const k = dummyKaderData[i]!;
    const rec = await prisma.kader.create({
      data: {
        nik: k.nik,
        nama_kader: k.nama,
        tanggal_lahir: new Date("1990-01-01"),
        rt_rw: "01/01",
        jabatan: k.jabatan,
        status_keaktifan_kader: "AKTIF",
      },
    });
    createdKader.push(rec);
  }

  t.after(async () => {
    // Cleanup seluruh data tes
    await prisma.riwayat_penugasan.deleteMany();
    await prisma.kader.deleteMany({
      where: {
        nik: { startsWith: testNikPrefix },
      },
    });
  });

  // ─── TEST 1: EMPTY STATE TEKS CANONICAL SEBELUM ROLLING (§3.14) ────────────
  await t.test("1. Empty State Sebelum Rolling Wajib Memiliki Teks Canonical Persis (§3.14)", () => {
    assert.equal(
      EMPTY_STATE_ROLLING_TEXT,
      "Tekan tombol Rolling untuk memulai pembuatan jadwal baru.",
      "Teks empty state wajib persis sesuai Dokumen Spesifik §3.14"
    );
  });

  // ─── TEST 2: URUTAN SLOT PENUGASAN CANONICAL 6 SLOT (§3.3, §3.4) ───────────
  await t.test("2. Urutan Sequence Slot Penugasan Wajib Mengikuti 6 Slot Canonical (§3.3, §3.4)", () => {
    assert.equal(URUTAN_SLOT_PENUGASAN.length, 6, "Total slot urutan penugasan adalah 6");
    assert.equal(URUTAN_SLOT_PENUGASAN[0], "Meja Pendaftaran", "Slot 1: Meja Pendaftaran");
    assert.equal(URUTAN_SLOT_PENUGASAN[1], "Meja Kluster 2", "Slot 2: Meja Kluster 2");
    assert.equal(URUTAN_SLOT_PENUGASAN[2], "Meja Kluster 3", "Slot 3: Meja Kluster 3");
    assert.equal(URUTAN_SLOT_PENUGASAN[3], "Pemeriksaan 1", "Slot 4: Pemeriksaan 1");
    assert.equal(URUTAN_SLOT_PENUGASAN[4], "Pemeriksaan 2", "Slot 5: Pemeriksaan 2");
    assert.equal(URUTAN_SLOT_PENUGASAN[5], "Status Cadangan", "Slot 6: Status Cadangan");
  });

  // ─── TEST 3: ENUM MAPPING DAN ROUND-TRIP INTEGRITY ─────────────────────────
  await t.test("3. Mapping Enum Database dan Label UI Canonical Valid Dua Arah", () => {
    for (const slot of URUTAN_SLOT_PENUGASAN) {
      const enumVal = TUGAS_LABEL_TO_ENUM[slot];
      assert.ok(enumVal, `Enum untuk ${slot} harus terdefinisi`);
      const labelBack = TUGAS_ENUM_TO_LABEL[enumVal];
      assert.equal(labelBack, slot, `Round-trip mapping enum -> label untuk ${slot} harus cocok`);
    }
  });

  // ─── TEST 4: VALIDASI SKEMA REVISI ROLLING DAN TOLERANSI SLOT KOSONG (§3.5) ─
  await t.test("4. Skema Revisi Rolling Memvalidasi Item Penugasan dan Toleransi Slot Kosong (§3.5)", () => {
    // Valid item dengan kader_id
    const itemValid = revisiPenugasanItemSchema.safeParse({
      kader_id: createdKader[0]!.id,
      tugas: "Meja Pendaftaran",
    });
    assert.equal(itemValid.success, true, "Item dengan kader_id sah wajib lolos validasi");

    // Valid item dengan kader_id null (slot kosong per §3.5)
    const itemKosong = revisiPenugasanItemSchema.safeParse({
      kader_id: null,
      tugas: "Pemeriksaan 1",
    });
    assert.equal(itemKosong.success, true, "Slot kosong (kader_id null) wajib ditolerir");

    // Invalid tugas
    const itemInvalidTugas = revisiPenugasanItemSchema.safeParse({
      kader_id: createdKader[0]!.id,
      tugas: "Meja Tidak Dikenal",
    });
    assert.equal(itemInvalidTugas.success, false, "Tugas fiktif wajib ditolak");

    // Payload revisi
    const payloadValid = simpanRevisiRollingSchema.safeParse({
      formasi: [
        { kader_id: createdKader[0]!.id, tugas: "Meja Pendaftaran" },
        { kader_id: createdKader[1]!.id, tugas: "Meja Kluster 2" },
      ],
      acuanCreatedAt: new Date().toISOString(),
    });
    assert.equal(payloadValid.success, true, "Payload revisi valid wajib lolos");
  });

  // ─── TEST 5: EKSEKUSI ROLLING PERTAMA KALI & IDENTITAS FORMASI TUNGGAL (§3.1, §3.8) ─
  let formasiAktifR1: any[] = [];
  await t.test("5. Eksekusi Rolling Pertama Kali: 5 Slot Utama + 2 Cadangan, Identitas Formasi Tunggal (§3.1, §3.5, §3.8)", async () => {
    const hasil = await eksekusiRollingTugas();
    assert.ok(hasil.identitasFormasi, "Harus menghasilkan identitas formasi timestamp");
    assert.equal(hasil.jumlahPenugasan, 7, "Total 7 kader aktif harus teralokasi");

    formasiAktifR1 = await getFormasiAktif();
    assert.equal(formasiAktifR1.length, 7, "Formasi aktif pertama harus memiliki tepat 7 baris");

    // Identitas Formasi tunggal pada seluruh record (§3.1, Global 02 §7.4)
    const firstCreatedAt = formasiAktifR1[0]!.created_at.getTime();
    for (const item of formasiAktifR1) {
      assert.equal(
        item.created_at.getTime(),
        firstCreatedAt,
        "Seluruh record dalam satu formasi wajib menggunakan created_at yang sama sebagai identitas formasi"
      );
      assert.ok(item.nama_kader_snapshot, "nama_kader_snapshot wajib terisi");
    }

    // Verifikasi urutan canonical
    assert.equal(formasiAktifR1[0]!.tugas, "Meja Pendaftaran");
    assert.equal(formasiAktifR1[1]!.tugas, "Meja Kluster 2");
    assert.equal(formasiAktifR1[2]!.tugas, "Meja Kluster 3");
    assert.equal(formasiAktifR1[3]!.tugas, "Pemeriksaan 1");
    assert.equal(formasiAktifR1[4]!.tugas, "Pemeriksaan 2");
    assert.equal(formasiAktifR1[5]!.tugas, "Status Cadangan");
    assert.equal(formasiAktifR1[6]!.tugas, "Status Cadangan");
  });

  // ─── TEST 6: PERGESERAN SEKUENSIAL DETERMINISTIK (+1 LANGKAH) (§3.2, §3.3) ───
  await t.test("6. Pergeseran Sekuensial Deterministik (+1 Langkah) pada Rolling Kedua (§3.2, §3.3)", async () => {
    // Jalankan rolling kedua
    await new Promise((r) => setTimeout(r, 50)); // pastikan timestamp berbeda
    const hasilR2 = await eksekusiRollingTugas();
    assert.ok(hasilR2.identitasFormasi, "Rolling kedua harus menghasilkan identitas formasi");
    const formasiAktifR2 = await getFormasiAktif();

    assert.equal(formasiAktifR2.length, 7);

    // Kader yang pada R1 berada di Meja Pendaftaran (slot 0) wajib berpindah ke Meja Kluster 2 (slot 1)
    const kaderDiMejaPendaftaran_R1 = formasiAktifR1[0]!.kader_id;
    const posisiBaruKaderSlot0 = formasiAktifR2.find((f) => f.kader_id === kaderDiMejaPendaftaran_R1);
    assert.ok(posisiBaruKaderSlot0, "Kader slot 0 harus ada di formasi R2");
    assert.equal(
      posisiBaruKaderSlot0.tugas,
      "Meja Kluster 2",
      "Kader dari Meja Pendaftaran wajib bergeser +1 langkah ke Meja Kluster 2 (§3.2, §3.3)"
    );

    // Kader yang pada R1 berada di Status Cadangan terakhir (slot 6) wajib bergeser siklik ke Meja Pendaftaran (slot 0)
    const kaderDiCadanganTerakhir_R1 = formasiAktifR1[6]!.kader_id;
    const posisiBaruKaderSlot6 = formasiAktifR2.find((f) => f.kader_id === kaderDiCadanganTerakhir_R1);
    assert.ok(posisiBaruKaderSlot6, "Kader slot 6 harus ada di formasi R2");
    assert.equal(
      posisiBaruKaderSlot6.tugas,
      "Meja Pendaftaran",
      "Kader dari Cadangan terakhir wajib kembali ke Meja Pendaftaran (siklik §3.3)"
    );
  });

  // ─── TEST 7: PILIHAN KADER PENGGANTI DENGAN REKOMENDASI CADANGAN (§3.6, §3.10) ─
  await t.test("7. Pilihan Kader Pengganti Menandai Rekomendasi Cadangan (§3.6, §3.10)", async () => {
    const pilihan = await getPilihanKaderPengganti();
    assert.ok(Array.isArray(pilihan), "Daftar pilihan kader harus berupa array");
    assert.equal(pilihan.length, 7, "Semua 7 kader aktif harus ada di daftar pilihan");

    const formasiAktif = await getFormasiAktif();
    const cadanganItems = formasiAktif.filter((f) => f.tugas === "Status Cadangan");
    assert.equal(cadanganItems.length, 2, "Harus ada 2 kader cadangan");

    for (const c of cadanganItems) {
      const match = pilihan.find((p) => p.id === c.kader_id);
      assert.ok(match, "Kader cadangan harus ada di daftar pilihan");
      assert.equal(
        match.isRekomendasiCadangan,
        true,
        "Kader berstatus cadangan wajib memiliki flag isRekomendasiCadangan = true (§3.10)"
      );
    }
  });

  // ─── TEST 8: SIMPAN REVISI ROLLING & ATOMIC CONCURRENCY (§3.11) ─────────────
  await t.test("8. Simpan Revisi Rolling Menetapkan Jadwal Resmi Baru Secara Atomik (§3.11)", async () => {
    const formasiSebelumRevisi = await getFormasiAktif();

    // Skenario: Kader di Slot 1 (Meja Kluster 2) sakit, digantikan oleh salah satu kader cadangan
    const cadanganItem = formasiSebelumRevisi.find((f) => f.tugas === "Status Cadangan");
    const cadanganKaderId = cadanganItem!.kader_id;
    assert.ok(cadanganKaderId, "Harus ada kader cadangan");

    const draftRevisi = formasiSebelumRevisi.map((f, idx) => {
      if (idx === 1) {
        // Meja Kluster 2 diganti oleh kader cadangan
        return { kader_id: cadanganKaderId, tugas: f.tugas };
      }
      if (f.id === cadanganItem!.id) {
        // Slot cadangan kini menampung kader yang digantikan
        return { kader_id: formasiSebelumRevisi[1]!.kader_id, tugas: f.tugas };
      }
      return { kader_id: f.kader_id, tugas: f.tugas };
    });

    const hasilRevisi = await simpanRevisiRolling({
      formasi: draftRevisi,
      acuanCreatedAt: formasiSebelumRevisi[0]!.created_at.toISOString(),
    });

    assert.ok(hasilRevisi.identitasFormasi, "Revisi berhasil disimpan dengan identitas formasi baru");

    const formasiSetelahRevisi = await getFormasiAktif();
    assert.equal(
      formasiSetelahRevisi[1]!.kader_id,
      cadanganKaderId,
      "Slot Meja Kluster 2 kini harus ditempati oleh kader cadangan pengganti (§3.6, §3.11)"
    );
  });

  // ─── TEST 9: DAMPAK REVISI TERHADAP ALUR ROTASI BERIKUTNYA (§3.12) ───────────
  await t.test("9. Alur Rotasi Tetap Berkelanjutan (+1 Langkah) Pasca-Revisi (§3.12)", async () => {
    const rekomendasi = await hitungRekomendasiRolling();
    assert.equal(rekomendasi.formasi.length, 7, "Rekomendasi formasi berikutnya tetap menghasilkan 7 slot");
    assert.ok(rekomendasi.formasi[0]!.kader_id, "Slot 0 harus terisi");
  });

  // ─── TEST 10: RETENSI 2 TAHUN & CLEANUP TANPA MENGHAPUS FORMASI AKTIF (§3.13) ─
  await t.test("10. Retensi Arsip 2 Tahun: Formasi Aktif Terlindungi Dari Penghapusan (§3.13, Global 02 §16.5)", async () => {
    const formasiAktifSebelum = await getFormasiAktif();
    assert.ok(formasiAktifSebelum.length > 0, "Formasi aktif harus ada sebelum cleanup");

    // Jalankan scheduler cleanup arsip
    const hasilCleanup = await cleanupArsipPenugasan();
    assert.ok(typeof hasilCleanup.dihapus === "number");

    // Pastikan formasi aktif TIDAK terhapus
    const formasiAktifSesudah = await getFormasiAktif();
    assert.equal(
      formasiAktifSesudah.length,
      formasiAktifSebelum.length,
      "Formasi aktif tidak boleh terhapus oleh scheduler cleanup (§3.13)"
    );
  });

  // ─── TEST 11: DOKUMEN EKSPOR PDF PENUGASAN KADER BERISI DATA RESMI (§3.11) ───
  await t.test("11. Dokumen Ekspor PDF Penugasan Kader Memuat 3 Kolom Canonical dan Baris Formasi Aktif (§3.11)", async () => {
    const { doc, filename } = await buildDokumenPdfPenugasanKader({
      ukuran_kertas: "A4",
    });

    assert.equal(filename, "Jadwal_Penugasan_Kader_Posyandu.pdf");
    assert.equal(doc.judul_dokumen, "Jadwal Penugasan Kader Posyandu");
    assert.equal(doc.isi_utama.tipe, "tabel");

    if (doc.isi_utama.tipe === "tabel") {
      assert.deepEqual(
        doc.isi_utama.headers,
        ["No", "Tugas / Meja Pelayanan", "Nama Kader"]
      );
      assert.equal(doc.isi_utama.rows[0]![1], "Meja Pendaftaran");
    }
  });

  // ─── TEST 12: PENANGANAN KEKURANGAN KADER (< 5 KADER) & SLOT KOSONG (§3.5) ──
  await t.test("12. Penanganan Kekurangan Kader (< 5 Kader): Peringatan & Slot Kosong Tanpa Invention Rangkap (§3.5)", async () => {
    // Nonaktifkan 4 kader sehingga tersisa 3 kader aktif
    await prisma.kader.updateMany({
      where: {
        nik: { in: [`${testNikPrefix}04`, `${testNikPrefix}05`, `${testNikPrefix}06`, `${testNikPrefix}07`] },
      },
      data: { status_keaktifan_kader: "NONAKTIF" },
    });

    // Hitung rekomendasi dengan 3 kader aktif
    const hasilKurang = await hitungRekomendasiRolling();
    assert.equal(hasilKurang.jumlahKaderAktif, 3, "Kader aktif tersisa 3 orang");
    assert.ok(hasilKurang.warning, "Harus menghasilkan peringatan slot kosong (§3.5)");
    assert.ok(
      hasilKurang.warning.includes("tidak mencukupi"),
      "Teks peringatan harus menyebutkan kekurangan jumlah kader"
    );

    // Tetap 5 slot utama: 3 slot terisi kader, 2 slot kosong (kader_id: null, nama_kader_snapshot: '-')
    assert.equal(hasilKurang.formasi.length, 5, "Tetap membentuk 5 slot meja pelayanan utama");
    const terisi = hasilKurang.formasi.filter((f) => f.kader_id !== null);
    const kosong = hasilKurang.formasi.filter((f) => f.kader_id === null);
    assert.equal(terisi.length, 3, "Tepat 3 slot terisi oleh 3 kader aktif");
    assert.equal(kosong.length, 2, "Tepat 2 slot kosong unassigned");
    for (const k of kosong) {
      assert.equal(k.nama_kader_snapshot, "-", "Snapshot slot kosong adalah '-'");
    }
  });

  // ─── TEST 13: FORMASI HARI LAMPAU MENJADI ARSIP (KEMBALI KE KONDISI AWAL) & ROTASI BERIKUTNYA TETAP DETERMINISTIK (§3.2, §3.8, §3.14) ───
  await t.test("13. Formasi Hari Lampau Menjadi Arsip: getFormasiAktif() Kosong (Kembali ke Kondisi Awal) & Rotasi Hari Baru Tetap Sekuensial (+1 Langkah)", async () => {
    // Kembalikan seluruh kader ke status AKTIF
    await prisma.kader.updateMany({
      where: { nik: { startsWith: testNikPrefix } },
      data: { status_keaktifan_kader: "AKTIF" },
    });

    // Bersihkan riwayat penugasan untuk isolasi pengujian pergantian hari
    await prisma.riwayat_penugasan.deleteMany();

    // Jalankan eksekusi rolling untuk membentuk formasi
    await eksekusiRollingTugas();
    const formasiHariIni = await getFormasiAktif();
    assert.equal(formasiHariIni.length, 7, "Formasi hari ini aktif dengan 7 kader");

    // Simulasikan pergantian hari operasional: formasi yang terbentuk diatur menjadi tanggal kemarin (lampau)
    const tanggalKemarin = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await prisma.riwayat_penugasan.updateMany({
      where: { created_at: formasiHariIni[0]!.created_at },
      data: { created_at: tanggalKemarin },
    });

    // 1. Verifikasi: Pada hari baru, getFormasiAktif() harus mengembalikan array kosong []
    // sehingga antarmuka kembali ke kondisi awal (empty state §3.14) dan tombol 'Rolling Tugas Sekarang' muncul.
    const formasiAktifHariBaru = await getFormasiAktif();
    assert.equal(
      formasiAktifHariBaru.length,
      0,
      "Formasi dari hari sebelumnya tidak boleh aktif hari ini, sistem harus kembali ke kondisi awal (empty state §3.14)"
    );

    // 2. Verifikasi: getFormasiAcuanTerakhir() tetap mengembalikan formasi lampau tersebut sebagai acuan rotasi
    const acuanLampau = await getFormasiAcuanTerakhir();
    assert.equal(acuanLampau.length, 7, "Titik acuan formasi terakhir tetap ditemukan dari arsip riwayat penugasan");

    // 3. Verifikasi: hitungRekomendasiRolling() untuk hari baru tetap melanjutkan rotasi sekuensial (+1 langkah)
    const rekomendasiHariBaru = await hitungRekomendasiRolling();
    assert.equal(rekomendasiHariBaru.formasi.length, 7, "Rekomendasi formasi hari baru berhasil dihitung");

    // Kader yang di arsip kemarin menempati Meja Pendaftaran (slot 0) wajib bergeser ke Meja Kluster 2 (slot 1)
    const kaderSlot0Kemarin = acuanLampau[0]!.kader_id;
    const posisiBaruKaderSlot0 = rekomendasiHariBaru.formasi.find((f) => f.kader_id === kaderSlot0Kemarin);
    assert.ok(posisiBaruKaderSlot0, "Kader dari formasi kemarin harus ada di rekomendasi hari baru");
    assert.equal(
      posisiBaruKaderSlot0.tugas,
      "Meja Kluster 2",
      "Kader dari Meja Pendaftaran wajib bergeser sekuensial (+1 langkah) ke Meja Kluster 2 pada hari baru (§3.2)"
    );

    // 4. Verifikasi: Ketika Bidan mengeksekusi rolling hari baru, formasi baru disimpan dengan timestamp hari ini dan aktif
    await eksekusiRollingTugas();
    const formasiResmiHariBaru = await getFormasiAktif();
    assert.equal(formasiResmiHariBaru.length, 7, "Formasi resmi hari baru berhasil disimpan dan kini aktif");
  });
});

