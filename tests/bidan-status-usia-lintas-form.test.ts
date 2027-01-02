/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  domisili,
  jenis_kelamin,
  kategori_pelayanan_skrining,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function getJakartaToday(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)!.value, 10);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function makeYearsAgoDate(yearsAgo: number): Date {
  const today = getJakartaToday();
  return new Date(Date.UTC(today.year - yearsAgo, 0, 1));
}

test("Bidan Status Usia Tahap 2 — Lintas-Form, Kelayakan & Status Medis (sida_mukti_test)", async (t) => {
  const {
    applyBatasAtasDraft,
    buildStatusUsiaLabels,
    cloneDefaultAturanStatusUsia,
    detectPerubahanLintasForm,
    getAmbangUsia,
    getBatasAtasAllowedRange,
    validateAturanStatusUsia,
    validateAturanStatusUsiaTahap1,
  } = await import("../src/lib/status-usia-config");
  const { updateStatusUsiaSchema } = await import("../src/lib/validations/status-usia");
  const {
    canUseStatusMedis,
    getFormEligible,
    getFormYangDiizinkanUntukMeja,
    isEligibleSharedFormKesehatanJiwa,
  } = await import("../src/lib/skrining");
  const { createStatusMedisRefinedSchema } = await import("../src/lib/validations/warga");
  const { hitungSasaranIndividu, hitungStatusUsia } = await import("../src/lib/usia");
  const { getTreeRekapitulasiDewasaLansia } = await import("../src/server/excel");
  const { hitungRekapitulasiDewasaLansia } = await import("../src/server/laporan");
  const { resolveStatusMedisDisabledReason } = await import("../src/server/warga");
  const { getIndividualFormAvailability } = await import("../src/server/hasil-skrining");
  const {
    cekKewajibanSkriningTahunanK2,
    cekKewajibanSkriningTahunanK3,
  } = await import("../src/server/skrining");
  const {
    AturanStatusUsiaCrossFormConfirmationError,
    AturanStatusUsiaLockedError,
    getAturanStatusUsiaAktif,
    invalidateAturanStatusUsiaCache,
    previewDampakAturanStatusUsia,
    simpanAturanStatusUsia,
  } = await import("../src/server/status-usia");
  const prisma = (await import("../src/lib/prisma")).default;

  // ── 1. Apras ↔ Anak: kelipatan 12 bulan dikurangi 1 ──
  await t.test("1. Transisi Apras ↔ Anak wajib kelipatan 12 bulan dikurangi 1", () => {
    const def = cloneDefaultAturanStatusUsia();

    // Apras 59 <-> Anak 5 valid setelah Balita diperkecil (mis. Balita 12–47 -> Apras 48–59)
    // (Menggeser Apras langsung ke 59 tanpa menurunkan Balita ditolak karena batas_atas < batas_bawah)
    const apras59Blocked = applyBatasAtasDraft(def, "Apras", 59);
    assert.equal(validateAturanStatusUsia(apras59Blocked).valid, false);

    const balita47 = applyBatasAtasDraft(def, "Balita", 47);
    const apras59 = applyBatasAtasDraft(balita47, "Apras", 59);
    assert.equal(apras59[1]?.batas_atas, 47);
    assert.equal(apras59[2]?.batas_bawah, 48);
    assert.equal(apras59[2]?.batas_atas, 59);
    assert.equal(apras59[3]?.batas_bawah, 5);
    assert.equal(validateAturanStatusUsia(apras59).valid, true);
    assert.equal(validateAturanStatusUsiaTahap1(apras59).valid, false);
    assert.equal(detectPerubahanLintasForm(def, apras59).apras_ke_anak, true);

    // Apras 83 <-> Anak 7 valid
    const apras83 = applyBatasAtasDraft(def, "Apras", 83);
    assert.equal(apras83[2]?.batas_atas, 83);
    assert.equal(apras83[3]?.batas_bawah, 7);
    assert.equal(validateAturanStatusUsia(apras83).valid, true);

    // Rentang step Apras adalah 12
    const aprasRange = getBatasAtasAllowedRange(def, "Apras");
    assert.equal(aprasRange?.step, 12);

    // Nilai tidak kelipatan 12 - 1 (65, 70, 72) wajib DITOLAK di config & Zod
    for (const bad of [65, 70, 72]) {
      const invalidDraft = applyBatasAtasDraft(def, "Apras", bad);
      assert.equal(
        validateAturanStatusUsia(invalidDraft).valid,
        false,
        `Apras=${bad} seharusnya tidak valid`,
      );
      const parsed = updateStatusUsiaSchema.safeParse({
        aturan: invalidDraft.map((r) => ({
          kode: r.kode,
          batas_bawah: r.batas_bawah,
          batas_atas: r.batas_atas,
        })),
      });
      assert.equal(parsed.success, false, `Zod seharusnya menolak Apras=${bad}`);
    }

    // Cek perpindahan status usia warga 65 bulan (5 tahun):
    // Default (Apras max 71) => Apras; bila Apras max 59 => Anak
    assert.equal(hitungStatusUsia(65, 5, def), "Apras");
    assert.equal(hitungStatusUsia(65, 5, apras59), "Anak");
  });

  // ── 2. Remaja ↔ Dewasa (18 → 20): eligibility form, KJ, laporan & Excel ──
  await t.test("2. Transisi Remaja ↔ Dewasa (18→20) menggeser Form Dewasa/Lansia & KJ", () => {
    const def = cloneDefaultAturanStatusUsia();
    const dewasa20 = applyBatasAtasDraft(def, "Remaja", 19);
    assert.equal(dewasa20[4]?.batas_atas, 19);
    assert.equal(dewasa20[5]?.batas_bawah, 20);
    assert.equal(validateAturanStatusUsia(dewasa20).valid, true);
    assert.equal(detectPerubahanLintasForm(def, dewasa20).remaja_ke_dewasa, true);

    const ambang = getAmbangUsia(dewasa20);
    assert.equal(ambang.dewasaMinTahun, 20);
    assert.equal(ambang.statusMedisMinTahun, 10);

    // Warga 18 tahun: default = K3 Dewasa/Lansia + KJ; aturan dewasa20 = K2 Anak/Remaja tanpa KJ
    const statusUsia18Def = hitungStatusUsia(216, 18, def);
    const statusUsia18Custom = hitungStatusUsia(216, 18, dewasa20);
    const defForms18 = getFormEligible(
      {
        usia: 18,
        status_usia: statusUsia18Def,
        sasaran_individu: statusUsia18Def,
        jenis_kelamin: "Laki-laki",
        status_medis: null,
      },
      def,
    ).map((f) => f.jenis_form);
    const customForms18 = getFormEligible(
      {
        usia: 18,
        status_usia: statusUsia18Custom,
        sasaran_individu: statusUsia18Custom,
        jenis_kelamin: "Laki-laki",
        status_medis: null,
      },
      dewasa20,
    ).map((f) => f.jenis_form);
    assert.ok(defForms18.includes("Form Dewasa/Lansia"));
    assert.ok(defForms18.includes("Form Kesehatan Jiwa"));
    assert.ok(customForms18.includes("Form Anak/Remaja"));
    assert.ok(!customForms18.includes("Form Dewasa/Lansia"));
    assert.ok(!customForms18.includes("Form Kesehatan Jiwa"));

    // Ibu Hamil usia 19 tahun di Meja K2: default mendapat shared KJ, aturan dewasa20 TIDAK
    assert.equal(
      isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 19, true, def),
      true,
    );
    assert.equal(
      isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 19, true, dewasa20),
      false,
    );
    const k2FormsBumil19 = getFormYangDiizinkanUntukMeja(
      "KLUSTER_2",
      {
        usia: 19,
        status_usia: hitungStatusUsia(228, 19, dewasa20),
        sasaran_individu: "Ibu Hamil",
        jenis_kelamin: "Perempuan",
        status_medis: "Ibu Hamil",
      },
      dewasa20,
    ).map((f) => f.jenis_form);
    assert.ok(k2FormsBumil19.includes("Form Ibu Hamil"));
    assert.ok(!k2FormsBumil19.includes("Form Kesehatan Jiwa"));

    // Header Excel KJ dinamis
    const treeK3Default = getTreeRekapitulasiDewasaLansia(def);
    const treeK3Custom = getTreeRekapitulasiDewasaLansia(dewasa20);
    const findHeader = (nodes: any[], prefix: string): string | null => {
      for (const n of nodes) {
        if (typeof n.header === "string" && n.header.startsWith(prefix)) return n.header;
        if (n.children) {
          const hit = findHeader(n.children, prefix);
          if (hit) return hit;
        }
      }
      return null;
    };
    assert.equal(
      findHeader(treeK3Default, "Skrining kesehatan Jiwa"),
      "Skrining kesehatan Jiwa (Usia >=18 tahun)",
    );
    assert.equal(
      findHeader(treeK3Custom, "Skrining kesehatan Jiwa"),
      "Skrining kesehatan Jiwa (Usia >=20 tahun)",
    );
  });

  // ── 3. Dewasa ↔ Lansia (60 → 65 & 60 → 55): Status Medis, SKILAS, AKS & Excel ──
  await t.test("3. Transisi Dewasa ↔ Lansia menggeser Status Medis atas, SKILAS & AKS", () => {
    const def = cloneDefaultAturanStatusUsia();
    const lansia65 = applyBatasAtasDraft(def, "Dewasa", 64);
    assert.equal(lansia65[5]?.batas_atas, 64);
    assert.equal(lansia65[6]?.batas_bawah, 65);
    assert.equal(validateAturanStatusUsia(lansia65).valid, true);
    assert.equal(detectPerubahanLintasForm(def, lansia65).dewasa_ke_lansia, true);

    const ambang65 = getAmbangUsia(lansia65);
    assert.equal(ambang65.statusMedisMinTahun, 10);
    assert.equal(ambang65.statusMedisMaxTahun, 64);
    assert.equal(ambang65.lansiaMinTahun, 65);

    // Perempuan 62 tahun: default TIDAK boleh Status Medis & wajib SKILAS/AKS;
    // pada lansia65 BOLEH Status Medis & TIDAK wajib SKILAS/AKS
    assert.equal(canUseStatusMedis("Perempuan", 62, def), false);
    assert.equal(canUseStatusMedis("Perempuan", 62, lansia65), true);
    assert.equal(
      resolveStatusMedisDisabledReason(
        { status_keaktifan_warga: "Aktif", usia: 62 },
        false,
        def,
      ),
      "Lansia ≥ 60 thn",
    );
    assert.equal(
      resolveStatusMedisDisabledReason(
        { status_keaktifan_warga: "Aktif", usia: 62 },
        false,
        lansia65,
      ),
      null,
    );
    assert.equal(
      createStatusMedisRefinedSchema("Perempuan", 62, def).safeParse({
        status_medis: "Ibu Menyusui",
      }).success,
      false,
    );
    assert.equal(
      createStatusMedisRefinedSchema("Perempuan", 62, lansia65).safeParse({
        status_medis: "Ibu Menyusui",
      }).success,
      true,
    );
    assert.equal(
      hitungSasaranIndividu(744, 62, "Ibu Menyusui", "Perempuan", def),
      "Lansia",
    );
    assert.equal(
      hitungSasaranIndividu(744, 62, "Ibu Menyusui", "Perempuan", lansia65),
      "Ibu Menyusui",
    );

    const status62Def = hitungStatusUsia(744, 62, def);
    const status62L65 = hitungStatusUsia(744, 62, lansia65);
    const forms62Def = getFormEligible(
      {
        usia: 62,
        status_usia: status62Def,
        sasaran_individu: status62Def,
        jenis_kelamin: "Laki-laki",
        status_medis: null,
      },
      def,
    ).map((f) => f.jenis_form);
    const forms62L65 = getFormEligible(
      {
        usia: 62,
        status_usia: status62L65,
        sasaran_individu: status62L65,
        jenis_kelamin: "Laki-laki",
        status_medis: null,
      },
      lansia65,
    ).map((f) => f.jenis_form);
    assert.ok(forms62Def.includes("Form SKILAS"));
    assert.ok(forms62Def.includes("Form AKS"));
    assert.ok(!forms62L65.includes("Form SKILAS"));
    assert.ok(!forms62L65.includes("Form AKS"));

    // Label dinamis Deskripsi Dewasa/Lansia
    const labels65 = buildStatusUsiaLabels(lansia65);
    assert.ok(labels65.dewasaLansiaDesc.includes("18–64 thn"));
    assert.ok(labels65.dewasaLansiaDesc.includes("≥ 65 thn"));

    // Header Excel Lansia dinamis
    const treeL65 = getTreeRekapitulasiDewasaLansia(lansia65);
    const findHeader = (nodes: any[], prefix: string): string | null => {
      for (const n of nodes) {
        if (typeof n.header === "string" && n.header.startsWith(prefix)) return n.header;
        if (n.children) {
          const hit = findHeader(n.children, prefix);
          if (hit) return hit;
        }
      }
      return null;
    };
    assert.equal(findHeader(treeL65, "Lansia ("), "Lansia (>=65 tahun)");

    // Dewasa 55 -> Lansia 55: perempuan 57 tahun keluar dari Status Medis
    const lansia55 = applyBatasAtasDraft(def, "Dewasa", 54);
    assert.equal(canUseStatusMedis("Perempuan", 57, lansia55), false);
    assert.equal(
      resolveStatusMedisDisabledReason(
        { status_keaktifan_warga: "Aktif", usia: 57 },
        false,
        lansia55,
      ),
      "Lansia ≥ 55 thn",
    );
  });

  // ── 4. Batas bawah Status Medis: minimal 10 atau Remaja.min jika > 10 ──
  await t.test("4. Batas bawah Status Medis mengikuti max(10, Remaja.min)", () => {
    const def = cloneDefaultAturanStatusUsia();

    const anakMax7 = applyBatasAtasDraft(def, "Anak", 7); // Remaja.min = 8
    assert.equal(getAmbangUsia(anakMax7).remajaMinTahun, 8);
    assert.equal(getAmbangUsia(anakMax7).statusMedisMinTahun, 10);

    const anakMax11 = applyBatasAtasDraft(def, "Anak", 11); // Remaja.min = 12
    assert.equal(getAmbangUsia(anakMax11).remajaMinTahun, 12);
    assert.equal(getAmbangUsia(anakMax11).statusMedisMinTahun, 12);
    assert.equal(canUseStatusMedis("Perempuan", 11, anakMax11), false);
    assert.equal(canUseStatusMedis("Perempuan", 12, anakMax11), true);
    assert.equal(
      resolveStatusMedisDisabledReason(
        { status_keaktifan_warga: "Aktif", usia: 11 },
        false,
        anakMax11,
      ),
      "Usia < 12 thn",
    );
  });

  // ── 5. Integrasi DB terisolasi: preview, konfirmasi ganda, kewajiban tahunan, laporan, arsip, kunci antrean ──
  await t.test("5. Integrasi DB sida_mukti_test (dengan pembersihan penuh)", async () => {
    const originalRows = await prisma.aturan_status_usia.findMany({
      orderBy: { urutan: "asc" },
    });
    const today = getJakartaToday();
    const todayOpDate = new Date(Date.UTC(today.year, today.month - 1, today.day));
    const suffix = `${Date.now().toString().slice(-6)}`;
    const testNiks = [
      `9988201${suffix}001`.slice(0, 16), // 19 thn Ibu Hamil (K2->K3 boundary test)
      `9988201${suffix}002`.slice(0, 16), // 62 thn Perempuan Ibu Menyusui (SM upper bound test)
      `9988201${suffix}003`.slice(0, 16), // 57 thn Laki-laki (SKILAS/AKS test)
    ];

    const createdWargaIds: number[] = [];
    let createdRiwayatIds: number[] = [];
    let createdLogIds: bigint[] = [];
    let createdRpId: number | null = null;
    let createdAntreanId: string | null = null;
    const beforeMaxRiwayat = await prisma.riwayat_aturan_status_usia.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });
    const beforeMaxLog = await prisma.log_aktivitas.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });

    const pastMonthDate = new Date(Date.UTC(today.year, today.month - 2, 1));
    let createdPastSnapshotId: number | null = null;

    try {
      const w1 = await prisma.master_warga.create({
        data: {
          nik: testNiks[0]!,
          nama: `TEST LINTAS FORM BUMIL 19 ${suffix}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: makeYearsAgoDate(19),
          no_kk: "3201010000009988",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          rt_rw: "001/001",
          domisili: domisili.WARGA_ASLI,
          status_medis: status_medis.IBU_HAMIL,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      const w2 = await prisma.master_warga.create({
        data: {
          nik: testNiks[1]!,
          nama: `TEST LINTAS FORM IBU 62 ${suffix}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: makeYearsAgoDate(62),
          no_kk: "3201010000009989",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          rt_rw: "001/001",
          domisili: domisili.WARGA_ASLI,
          status_medis: status_medis.IBU_MENYUSUI,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      const w3 = await prisma.master_warga.create({
        data: {
          nik: testNiks[2]!,
          nama: `TEST LINTAS FORM PRIA 57 ${suffix}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: makeYearsAgoDate(57),
          no_kk: "3201010000009990",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          rt_rw: "001/001",
          domisili: domisili.WARGA_ASLI,
          status_medis: null,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      createdWargaIds.push(w1.id, w2.id, w3.id);

      // Snapshot bulan lampau (immutable guard)
      const pastSnap = await prisma.snapshot_sasaran_bulanan.create({
        data: {
          warga_id: w3.id,
          bulan_tahun: pastMonthDate,
          nama_snapshot: w3.nama,
          jenis_kelamin_snapshot: w3.jenis_kelamin,
          tanggal_lahir_snapshot: w3.tanggal_lahir,
          no_kk_snapshot: w3.no_kk,
          rt_rw_snapshot: w3.rt_rw,
          status_keaktifan_snapshot: w3.status_keaktifan_warga,
          sasaran_individu_snapshot: "Dewasa",
        },
      });
      createdPastSnapshotId = pastSnap.id;

      // Pastikan default aktif dulu
      const def = cloneDefaultAturanStatusUsia();
      await simpanAturanStatusUsia(def, {
        actorModule: "Test",
        namaAktorSnapshot: "Suite Tahap 2",
        konfirmasiLintasForm: true,
        requireCrossFormConfirmation: false,
      });

      // Ubah Remaja max 17->19 (Dewasa mulai 20) & Dewasa max 59->54 (Lansia mulai 55)
      let custom = applyBatasAtasDraft(def, "Remaja", 19);
      custom = applyBatasAtasDraft(custom, "Dewasa", 54);

      // Preview dampak lintas-form
      const preview = await previewDampakAturanStatusUsia(custom);
      assert.equal(preview.dampak_lintas_form.ada_perubahan_lintas_form, true);
      assert.equal(preview.dampak_lintas_form.remaja_ke_dewasa, true);
      assert.equal(preview.dampak_lintas_form.dewasa_ke_lansia, true);
      assert.ok(preview.dampak_lintas_form.kesehatan_jiwa_terdampak.kehilangan_kelayakan >= 1);
      assert.ok(preview.dampak_lintas_form.skilas_aks_terdampak.mendapat_kelayakan >= 1);

      // Tolak bila requireCrossFormConfirmation=true namun konfirmasiLintasForm=false
      await assert.rejects(
        () =>
          simpanAturanStatusUsia(custom, {
            actorModule: "Bidan",
            namaAktorSnapshot: "Tester",
            konfirmasiLintasForm: false,
            requireCrossFormConfirmation: true,
          }),
        (err: unknown) => err instanceof AturanStatusUsiaCrossFormConfirmationError,
      );

      // Simpan dengan konfirmasi ganda = true
      const saved = await simpanAturanStatusUsia(custom, {
        actorModule: "Bidan",
        namaAktorSnapshot: "Tester",
        konfirmasiLintasForm: true,
        requireCrossFormConfirmation: true,
      });
      assert.equal(saved.changed, true);
      assert.ok(
        saved.riwayat_entry?.ringkasan_perubahan.includes("[Lintas-Form]"),
        "Riwayat harus mencatat tag [Lintas-Form]",
      );

      const activeRules = await getAturanStatusUsiaAktif();
      assert.equal(getAmbangUsia(activeRules).dewasaMinTahun, 20);
      assert.equal(getAmbangUsia(activeRules).lansiaMinTahun, 55);

      // Verifikasi kewajiban tahunan K2 (w1 Ibu Hamil 19 thn => KJ TIDAK wajib saat Dewasa >= 20)
      const k2W1 = await cekKewajibanSkriningTahunanK2(w1.id, {
        tahunBerjalan: today.year,
      });
      assert.equal(k2W1.hasPendingAnnualScreening, false);
      assert.ok(!k2W1.pendingForms.includes("Form Kesehatan Jiwa"));

      // Verifikasi kewajiban tahunan K3 (w3 Pria 57 thn => SKILAS & AKS wajib saat Lansia >= 55)
      const k3W3 = await cekKewajibanSkriningTahunanK3(w3.id, {
        tahunBerjalan: today.year,
      });
      assert.equal(k3W3.hasPendingAnnualScreening, true);
      assert.ok(k3W3.pendingForms.includes("Form SKILAS"));
      assert.ok(k3W3.pendingForms.includes("Form AKS"));

      // Verifikasi pesan ketersediaan form ekspor individu dinamis
      const availW1 = await getIndividualFormAvailability(w1.id);
      assert.ok(availW1);
      const kjFormW1 = availW1.forms.find((f) => f.canonical === "Form Kesehatan Jiwa");
      assert.ok(kjFormW1?.disabledReason?.includes("20 tahun"));

      const availW2 = await getIndividualFormAvailability(w2.id);
      assert.ok(availW2);
      const menyusuiFormW2 = availW2.forms.find(
        (f) => f.canonical === "Form Ibu Nifas/Menyusui",
      );
      assert.ok(
        menyusuiFormW2?.disabledReason?.includes("10–54") ||
          menyusuiFormW2?.disabledReason?.includes("10-54") ||
          menyusuiFormW2?.disabledReason?.includes("55"),
      );

      // Verifikasi snapshot bulan lampau tetap immutable ("Dewasa")
      const pastSnapAfter = await prisma.snapshot_sasaran_bulanan.findUnique({
        where: { id: createdPastSnapshotId },
      });
      assert.equal(pastSnapAfter?.sasaran_individu_snapshot, "Dewasa");

      // Verifikasi hitungRekapitulasiDewasaLansia memakai aturan aktif bila diteruskan
      const rekapRows = [
        {
          id: 1,
          warga_id: w3.id,
          bulan: today.month,
          tahun: today.year,
          nik_snapshot: w3.nik,
          nama_snapshot: w3.nama,
          jenis_kelamin_snapshot: w3.jenis_kelamin,
          tanggal_lahir_snapshot: w3.tanggal_lahir,
          rt_rw_snapshot: w3.rt_rw,
          domisili_snapshot: w3.domisili,
          status_keaktifan_snapshot: w3.status_keaktifan_warga,
          sasaran_individu_snapshot: "Dewasa",
        },
      ];
      const rekapCustom = hitungRekapitulasiDewasaLansia(
        rekapRows as any,
        [
          {
            id: 999999,
            warga_id: w3.id,
            riwayat_pendaftaran_id: 1,
            tanggal_kunjungan: todayOpDate,
            kategori_form_skrining: "Form SKILAS",
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        ],
        today.month,
        today.year,
        undefined,
        custom,
      );
      assert.ok(rekapCustom);

      // Verifikasi kunci antrean aktif tetap memblokir perubahan lintas-form
      const rp = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: w3.id,
          rt_rw_saat_daftar: "001/001",
          nomor_antrean: `B-9${suffix.slice(-3)}`,
          sasaran_saat_daftar: "Lansia",
          status_antrean: status_antrean.MENUNGGU,
          tanggal_pendaftaran: todayOpDate,
        },
      });
      createdRpId = rp.id;

      const maxNumAgg = await prisma.antrean.aggregate({
        where: {
          tanggal_operasional: todayOpDate,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
        },
        _max: { nomor_antrean: true },
      });
      const activeQueue = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: rp.id,
          nomor_antrean: (maxNumAgg._max.nomor_antrean ?? 900) + 1,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
          status: status_antrean.MENUNGGU,
          tanggal_operasional: todayOpDate,
        },
      });
      createdAntreanId = activeQueue.id;

      await assert.rejects(
        () =>
          simpanAturanStatusUsia(def, {
            actorModule: "Bidan",
            namaAktorSnapshot: "Tester",
            konfirmasiLintasForm: true,
            requireCrossFormConfirmation: true,
          }),
        (err: unknown) => err instanceof AturanStatusUsiaLockedError,
      );
    } finally {
      if (createdAntreanId !== null) {
        await prisma.antrean.deleteMany({ where: { id: createdAntreanId } });
      }
      if (createdRpId !== null) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: createdRpId } });
      }
      if (createdPastSnapshotId !== null) {
        await prisma.snapshot_sasaran_bulanan.deleteMany({
          where: { id: createdPastSnapshotId },
        });
      }
      if (createdWargaIds.length > 0) {
        await prisma.snapshot_sasaran_bulanan.deleteMany({
          where: { warga_id: { in: createdWargaIds } },
        });
        await prisma.master_warga.deleteMany({
          where: { id: { in: createdWargaIds } },
        });
      }

      // Kembalikan aturan_status_usia ke kondisi semula
      for (const row of originalRows) {
        await prisma.aturan_status_usia.upsert({
          where: { kode: row.kode },
          update: {
            urutan: row.urutan,
            nama: row.nama,
            satuan: row.satuan,
            batas_bawah: row.batas_bawah,
            batas_atas: row.batas_atas,
            kelompok_form: row.kelompok_form,
            kluster: row.kluster,
          },
          create: {
            kode: row.kode,
            urutan: row.urutan,
            nama: row.nama,
            satuan: row.satuan,
            batas_bawah: row.batas_bawah,
            batas_atas: row.batas_atas,
            kelompok_form: row.kelompok_form,
            kluster: row.kluster,
          },
        });
      }
      invalidateAturanStatusUsiaCache();

      // Bersihkan riwayat & log yang dihasilkan test ini
      const addedRiwayat = await prisma.riwayat_aturan_status_usia.findMany({
        where: { id: { gt: beforeMaxRiwayat?.id ?? 0 } },
        select: { id: true },
      });
      createdRiwayatIds = addedRiwayat.map((r) => r.id);
      if (createdRiwayatIds.length > 0) {
        await prisma.riwayat_aturan_status_usia.deleteMany({
          where: { id: { in: createdRiwayatIds } },
        });
      }

      const addedLogs = await prisma.log_aktivitas.findMany({
        where: { id: { gt: beforeMaxLog?.id ?? 0 } },
        select: { id: true },
      });
      createdLogIds = addedLogs.map((l) => l.id);
      if (createdLogIds.length > 0) {
        await prisma.log_aktivitas.deleteMany({
          where: { id: { in: createdLogIds } },
        });
      }
    }
  });

  // ── 6. Pemeriksaan statis komponen modal agar tidak tersisa angka hardcoded kelayakan ──
  await t.test("6. Pemeriksaan statis komponen modal UI bebas angka batas hardcoded", () => {
    const filesToCheck = [
      "src/components/bidan/master-warga/status-medis-modal.tsx",
      "src/components/bidan/master-warga/modal-detail-skrining-bidan.tsx",
      "src/components/bidan/master-warga/modal-edit-skrining-bidan.tsx",
      "src/components/bidan/master-warga/modal-ekspor-individu-skrining.tsx",
      "src/components/kluster-2/modal-detail-skrining.tsx",
      "src/components/kluster-2/modal-edit-skrining.tsx",
      "src/components/pendaftaran/konfirmasi-identitas-modal.tsx",
      "src/components/pendaftaran/tambah-warga-modal.tsx",
    ];
    for (const rel of filesToCheck) {
      const content = readRepoFile(rel);
      assert.ok(
        content.includes("getAmbangUsia"),
        `${rel} harus membaca getAmbangUsia(aturanStatusUsia)`,
      );
      const codeOnly = content
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      assert.ok(
        !/\b(usia|estimatedAge)\s*(<|>=|<=|>)\s*(6|10|18|60)\b/.test(codeOnly),
        `${rel} masih memuat perbandingan usia hardcoded`,
      );
    }

    const uiContent = readRepoFile(
      "src/components/bidan/master-warga/status-usia-container.tsx",
    );
    assert.ok(uiContent.includes("checkbox-konfirmasi-lintas-form"));
    assert.ok(uiContent.includes("konfirmasi_lintas_form"));
    assert.ok(uiContent.includes("btn-lanjut-konfirmasi-lintas-form"));
    assert.ok(uiContent.includes("snapAprasToMultiple12"));
  });
});
