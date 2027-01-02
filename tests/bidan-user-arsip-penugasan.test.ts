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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertNoSensitiveKeys(value: unknown, path = "root"): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoSensitiveKeys(item, `${path}[${idx}]`));
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    assert.notEqual(key, "nik", `Field sensitif 'nik' ditemukan di ${path}.${key}`);
    assert.notEqual(key, "no_hp", `Field sensitif 'no_hp' ditemukan di ${path}.${key}`);
    assertNoSensitiveKeys(nested, `${path}.${key}`);
  }
}

test("Modul Bidan – Arsip Formasi Penugasan (Metadata, Grouping, Filter, WIB, Keamanan)", async (t) => {
  const {
    eksekusiRollingTugas,
    simpanRevisiRolling,
    getFormasiAktif,
    getArsipFormasiGrouped,
  } = await import("../src/server/penugasan");
  const { URUTAN_SLOT_PENUGASAN } = await import("../src/lib/validations/kader");
  const prisma = (await import("../src/lib/prisma")).default;

  const testNikPrefix = "998802000000";

  // Bersihkan sisa data test sebelumnya (hanya di sida_mukti_test)
  await prisma.riwayat_penugasan.deleteMany();
  await prisma.kader.deleteMany({
    where: { nik: { startsWith: testNikPrefix } },
  });

  // Seed 6 kader aktif RW 01 + 1 kader aktif RW 02 + 1 kader nonaktif RW 01
  const rw01Kaders: any[] = [];
  for (let i = 1; i <= 6; i++) {
    const padded = String(i).padStart(2, "0");
    const rec = await prisma.kader.create({
      data: {
        nik: `${testNikPrefix}01${padded}`,
        nama_kader: `Kader Arsip RW01 #${padded}`,
        tanggal_lahir: new Date("1991-02-01"),
        rt_rw: "01/01",
        no_hp: `0812000001${padded}`,
        jabatan: i === 1 ? "Ketua" : "Anggota",
        status_keaktifan_kader: "AKTIF",
      },
    });
    rw01Kaders.push(rec);
  }

  const rw02Kader = await prisma.kader.create({
    data: {
      nik: `${testNikPrefix}0201`,
      nama_kader: "Kader Lintas RW02",
      tanggal_lahir: new Date("1993-03-01"),
      rt_rw: "02/02",
      no_hp: "081200000201",
      jabatan: "Anggota",
      status_keaktifan_kader: "AKTIF",
    },
  });

  const nonaktifKader = await prisma.kader.create({
    data: {
      nik: `${testNikPrefix}0199`,
      nama_kader: "Kader Sudah Nonaktif",
      tanggal_lahir: new Date("1989-04-01"),
      rt_rw: "03/01",
      no_hp: "081200000199",
      jabatan: "Anggota",
      status_keaktifan_kader: "NONAKTIF",
    },
  });

  t.after(async () => {
    await prisma.riwayat_penugasan.deleteMany();
    await prisma.kader.deleteMany({
      where: { nik: { startsWith: testNikPrefix } },
    });
  });

  // ─── 1. Penyimpanan metadata formasi_id, rw_snapshot, sumber_formasi ──────
  await t.test("1. Metadata tersimpan pada ROLLING (dengan/tanpa RW) dan REVISI (warisi/null)", async () => {
    const activeRw01Count = await prisma.kader.count({
      where: {
        status_keaktifan_kader: "AKTIF",
        OR: [
          { rt_rw: { endsWith: "/01" } },
          { rt_rw: { endsWith: "/1" } },
        ],
      },
    });

    // Rolling dengan RW 01
    const r1 = await eksekusiRollingTugas("RW 01");
    assert.match(r1.formasiId, UUID_REGEX, "formasiId ROLLING wajib UUID valid");

    const rowsR1 = await prisma.riwayat_penugasan.findMany({
      where: { formasi_id: r1.formasiId },
    });
    assert.equal(rowsR1.length, activeRw01Count);
    assert.ok(rowsR1.length >= 6);
    for (const row of rowsR1) {
      assert.equal(row.formasi_id, r1.formasiId);
      assert.equal(row.rw_snapshot, "RW 01");
      assert.equal(row.sumber_formasi, "ROLLING");
    }

    // Revisi dengan acuanCreatedAt yang sama -> mewarisi rw_snapshot "RW 01"
    await new Promise((r) => setTimeout(r, 30));
    const revWithRef = await simpanRevisiRolling({
      acuanCreatedAt: r1.identitasFormasi.toISOString(),
      formasi: [
        { kader_id: rw01Kaders[0]!.id, tugas: "Meja Pendaftaran" },
        { kader_id: rw01Kaders[1]!.id, tugas: "Meja Kluster 2" },
        { kader_id: rw01Kaders[2]!.id, tugas: "Meja Kluster 3" },
        { kader_id: rw01Kaders[3]!.id, tugas: "Pemeriksaan 1" },
        { kader_id: rw02Kader.id, tugas: "Pemeriksaan 2" },
      ],
    });
    assert.match(revWithRef.formasiId, UUID_REGEX, "formasiId REVISI wajib UUID valid");
    assert.notEqual(revWithRef.formasiId, r1.formasiId, "REVISI wajib membuat formasi_id baru");

    const rowsRev = await prisma.riwayat_penugasan.findMany({
      where: { formasi_id: revWithRef.formasiId },
    });
    assert.equal(rowsRev.length, 5);
    for (const row of rowsRev) {
      assert.equal(row.rw_snapshot, "RW 01", "REVISI dengan acuan cocok wajib mewarisi rw_snapshot");
      assert.equal(row.sumber_formasi, "REVISI");
    }

    // Revisi tanpa acuanCreatedAt -> rw_snapshot wajib null
    await new Promise((r) => setTimeout(r, 30));
    const revNoRef = await simpanRevisiRolling({
      formasi: [
        { kader_id: rw01Kaders[0]!.id, tugas: "Meja Pendaftaran" },
        { kader_id: null, tugas: "Meja Kluster 2" },
      ],
    });
    const rowsRevNoRef = await prisma.riwayat_penugasan.findMany({
      where: { formasi_id: revNoRef.formasiId },
    });
    assert.equal(rowsRevNoRef[0]!.rw_snapshot, null, "REVISI tanpa acuan wajib rw_snapshot = null");
    assert.equal(rowsRevNoRef[0]!.sumber_formasi, "REVISI");

    // Rolling tanpa parameter RW -> rw_snapshot wajib null
    await new Promise((r) => setTimeout(r, 30));
    const rNoRw = await eksekusiRollingTugas();
    const rowsNoRw = await prisma.riwayat_penugasan.findMany({
      where: { formasi_id: rNoRw.formasiId },
    });
    assert.ok(rowsNoRw.length > 0);
    assert.equal(rowsNoRw[0]!.rw_snapshot, null, "ROLLING tanpa RW wajib rw_snapshot = null");
    assert.equal(rowsNoRw[0]!.sumber_formasi, "ROLLING");
  });

  // ─── 2. Grouping, fallback legacy NULL, urutan slot, WIB, multi-batch, status ─
  await t.test("2. Pengelompokan formasi_id & fallback created_at, WIB lintas hari, urutan kanonikal, status kader, campuranRw", async () => {
    await prisma.riwayat_penugasan.deleteMany();

    // Formasi A (Legacy NULL metadata): 2026-12-19T18:30:00.000Z => 2026-12-20 01:30 WIB
    // Sengaja disisipkan dalam urutan slot acak + status NONAKTIF, TERHAPUS, KOSONG
    const legacyTs = new Date("2026-12-19T18:30:00.000Z");
    await prisma.riwayat_penugasan.createMany({
      data: [
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: rw01Kaders[0]!.id,
          nama_kader_snapshot: "Nama Lama Snapshot",
          tugas: "STATUS_CADANGAN",
          created_at: legacyTs,
        },
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: null,
          nama_kader_snapshot: "Kader Dihapus Permanen",
          tugas: "PEMERIKSAAN_2",
          created_at: legacyTs,
        },
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: null,
          nama_kader_snapshot: "-",
          tugas: "PEMERIKSAAN_1",
          created_at: legacyTs,
        },
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: nonaktifKader.id,
          nama_kader_snapshot: nonaktifKader.nama_kader,
          tugas: "MEJA_KLUSTER_3",
          created_at: legacyTs,
        },
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: rw01Kaders[1]!.id,
          nama_kader_snapshot: rw01Kaders[1]!.nama_kader,
          tugas: "MEJA_KLUSTER_2",
          created_at: legacyTs,
        },
        {
          formasi_id: null,
          rw_snapshot: null,
          sumber_formasi: null,
          kader_id: rw01Kaders[2]!.id,
          nama_kader_snapshot: rw01Kaders[2]!.nama_kader,
          tugas: "MEJA_PENDAFTARAN",
          created_at: legacyTs,
        },
      ],
    });

    // Formasi B (Batch 1 di tanggal lampau 2026-12-20 08:00 WIB -> ROLLING RW 01)
    const pastBatch1Ts = new Date("2026-12-20T01:00:00.000Z"); // 08:00 WIB
    const pastBatch1Id = "11111111-1111-4111-8111-111111111111";
    await prisma.riwayat_penugasan.createMany({
      data: [
        {
          formasi_id: pastBatch1Id,
          rw_snapshot: "RW 01",
          sumber_formasi: "ROLLING",
          kader_id: rw01Kaders[0]!.id,
          nama_kader_snapshot: rw01Kaders[0]!.nama_kader,
          tugas: "MEJA_PENDAFTARAN",
          created_at: pastBatch1Ts,
        },
        {
          formasi_id: pastBatch1Id,
          rw_snapshot: "RW 01",
          sumber_formasi: "ROLLING",
          kader_id: rw01Kaders[1]!.id,
          nama_kader_snapshot: rw01Kaders[1]!.nama_kader,
          tugas: "MEJA_KLUSTER_2",
          created_at: pastBatch1Ts,
        },
      ],
    });

    // Formasi C (Batch 2 di tanggal lampau 2026-12-20 09:30 WIB -> REVISI RW 01 + lintas RW 02!)
    const pastBatch2Ts = new Date("2026-12-20T02:30:00.000Z"); // 09:30 WIB
    const pastBatch2Id = "22222222-2222-4222-8222-222222222222";
    await prisma.riwayat_penugasan.createMany({
      data: [
        {
          formasi_id: pastBatch2Id,
          rw_snapshot: "RW 01",
          sumber_formasi: "REVISI",
          kader_id: rw01Kaders[0]!.id,
          nama_kader_snapshot: rw01Kaders[0]!.nama_kader,
          tugas: "MEJA_PENDAFTARAN",
          created_at: pastBatch2Ts,
        },
        {
          formasi_id: pastBatch2Id,
          rw_snapshot: "RW 01",
          sumber_formasi: "REVISI",
          kader_id: rw02Kader.id,
          nama_kader_snapshot: rw02Kader.nama_kader,
          tugas: "MEJA_KLUSTER_2",
          created_at: pastBatch2Ts,
        },
      ],
    });

    // Sebelum ada formasi hari ini: getFormasiAktif() WAJIB kosong []
    const aktifSaatLampau = await getFormasiAktif();
    assert.equal(aktifSaatLampau.length, 0, "getFormasiAktif() wajib [] untuk formasi hari lampau");

    // Ambil seluruh arsip (3 formasi)
    const allArchive = await getArsipFormasiGrouped({ limit: 10, offset: 0 });
    assert.equal(allArchive.hasActiveToday, false);
    assert.equal(allArchive.total, 3, "Harus ada tepat 3 grup formasi");
    assert.equal(allArchive.items.length, 3);
    assertNoSensitiveKeys(allArchive);

    // Cek urutan terbaru -> terlama: C (09:30), B (08:00), A (01:30 legacy)
    const [groupC, groupB, groupA] = allArchive.items;
    assert.equal(groupC!.formasi_id, pastBatch2Id);
    assert.equal(groupC!.tanggalWib, "2026-12-20");
    assert.equal(groupC!.jamWib, "09:30 WIB");
    assert.equal(groupC!.sumber_formasi, "REVISI");
    assert.equal(groupC!.rw_snapshot, "RW 01");
    assert.equal(groupC!.campuranRw, true, "Revisi RW 01 yang memuat kader RW 02 wajib campuranRw = true");
    assert.equal(groupC!.slots[1]!.is_lintas_rw, true);
    assert.equal(groupC!.isVersiAkhirHari, true);
    assert.equal(groupC!.urutanPadaHari, 3);
    assert.equal(groupC!.totalFormasiHari, 3);

    assert.equal(groupB!.formasi_id, pastBatch1Id);
    assert.equal(groupB!.jamWib, "08:00 WIB");
    assert.equal(groupB!.campuranRw, false);
    assert.equal(groupB!.isVersiAkhirHari, false);
    assert.equal(groupB!.urutanPadaHari, 2);

    // Verifikasi legacy NULL fallback
    assert.equal(groupA!.formasi_id, null);
    assert.equal(groupA!.groupKey, legacyTs.toISOString());
    assert.equal(groupA!.tanggalWib, "2026-12-20", "18:30Z wajib dikonversi ke 2026-12-20 WIB");
    assert.equal(groupA!.jamWib, "01:30 WIB");
    assert.equal(groupA!.sumber_formasi, null);
    assert.equal(groupA!.rw_snapshot, null);
    assert.equal(groupA!.urutanPadaHari, 1);

    // Verifikasi urutan slot kanonikal
    assert.deepEqual(
      groupA!.slots.map((s) => s.tugas),
      [...URUTAN_SLOT_PENUGASAN]
    );

    // Verifikasi status ringkas kader: AKTIF, NONAKTIF, TERHAPUS, KOSONG
    assert.equal(groupA!.slots[0]!.status_kader, "AKTIF"); // Meja Pendaftaran
    assert.equal(groupA!.slots[2]!.status_kader, "NONAKTIF"); // Meja Kluster 3
    assert.equal(groupA!.slots[3]!.status_kader, "KOSONG"); // Pemeriksaan 1 ("-")
    assert.equal(groupA!.slots[4]!.status_kader, "TERHAPUS"); // Pemeriksaan 2 (kader_id null, snapshot ada)
    assert.equal(groupA!.slots[5]!.status_kader, "AKTIF"); // Status Cadangan
    assert.equal(groupA!.jumlahTerisi, 5);
    assert.equal(groupA!.jumlahKosong, 1);
    assert.equal(groupA!.jumlahNonaktif, 1);
    assert.equal(groupA!.jumlahTerhapus, 1);

    // Verifikasi pencarian q mencakup nama_kader_snapshot historis & nama terkini
    const bySnapshot = await getArsipFormasiGrouped({ q: "Nama Lama Snapshot" });
    assert.equal(bySnapshot.total, 1);
    assert.equal(bySnapshot.items[0]!.groupKey, legacyTs.toISOString());

    const byCurrentName = await getArsipFormasiGrouped({ q: rw01Kaders[0]!.nama_kader });
    assert.equal(byCurrentName.total, 3);

    // Verifikasi filter RW memakai rw_snapshot dan fallback jujur untuk legacy NULL
    const byRw01 = await getArsipFormasiGrouped({ rw: "RW 01" });
    assert.equal(byRw01.total, 3, "Semua 3 formasi RW 01 (2 via snapshot + 1 via fallback RW 01)");
    assert.equal(byRw01.items[0]!.rw_filter_fallback, false);
    assert.equal(byRw01.items[2]!.rw_filter_fallback, true);

    const byRw02 = await getArsipFormasiGrouped({ rw: "RW 02" });
    assert.equal(
      byRw02.total,
      0,
      "Revisi ber-rw_snapshot RW 01 tidak boleh salah diklaim sebagai formasi RW 02"
    );

    // Verifikasi filter sumber
    const onlyRolling = await getArsipFormasiGrouped({ sumber: "ROLLING" });
    assert.equal(onlyRolling.total, 1);
    assert.equal(onlyRolling.items[0]!.formasi_id, pastBatch1Id);

    const onlyRevisi = await getArsipFormasiGrouped({ sumber: "REVISI" });
    assert.equal(onlyRevisi.total, 1);
    assert.equal(onlyRevisi.items[0]!.formasi_id, pastBatch2Id);

    // Verifikasi filter rentang tanggal WIB
    const wibDay = await getArsipFormasiGrouped({
      startDate: "2026-12-20",
      endDate: "2026-12-20",
    });
    assert.equal(wibDay.total, 3, "Seluruh 3 batch termasuk 18:30Z (01:30 WIB) wajib masuk tanggal 2026-12-20");

    const wibPrevDay = await getArsipFormasiGrouped({
      startDate: "2026-12-19",
      endDate: "2026-12-19",
    });
    assert.equal(wibPrevDay.total, 0);

    // Verifikasi toggle onlyLatestPerDay
    const latestPerDay = await getArsipFormasiGrouped({ onlyLatestPerDay: true });
    assert.equal(latestPerDay.total, 1);
    assert.equal(latestPerDay.items[0]!.formasi_id, pastBatch2Id);

    // Verifikasi paginasi berbasis jumlah formasi (tidak memotong satu formasi!)
    const page1 = await getArsipFormasiGrouped({ limit: 2, offset: 0 });
    assert.equal(page1.total, 3);
    assert.equal(page1.items.length, 2);
    assert.equal(page1.hasMore, true);
    assert.equal(page1.items[0]!.slots.length, 2, "Slot formasi halaman 1 tidak terpotong");
    assert.equal(page1.items[1]!.slots.length, 2, "Slot formasi halaman 1 tidak terpotong");

    const page2 = await getArsipFormasiGrouped({ limit: 2, offset: 2 });
    assert.equal(page2.total, 3);
    assert.equal(page2.items.length, 1);
    assert.equal(page2.hasMore, false);
    assert.equal(page2.items[0]!.slots.length, 6, "Seluruh 6 slot legacy formasi tetap utuh di halaman 2");
  });

  // ─── 3. Pengecualian formasi aktif hari ini & batch terganti hari sama ──────
  await t.test("3. Formasi aktif terbaru hari ini dikecualikan, formasi lama hari ini tetap masuk arsip", async () => {
    const todayRoll1 = await eksekusiRollingTugas("RW 01");
    await new Promise((r) => setTimeout(r, 40));
    const todayRoll2 = await eksekusiRollingTugas("RW 01");

    const activeNow = await getFormasiAktif();
    assert.equal(activeNow[0]!.formasi_id, todayRoll2.formasiId);

    const archive = await getArsipFormasiGrouped({ limit: 10, offset: 0 });
    assert.equal(archive.hasActiveToday, true);

    // todayRoll2 (aktif terbaru hari ini) TIDAK boleh ada di arsip
    assert.equal(
      archive.items.some((g) => g.formasi_id === todayRoll2.formasiId),
      false,
      "Formasi aktif terbaru hari ini wajib dikecualikan dari arsip"
    );

    // todayRoll1 (terganti di hari yang sama) WAJIB ada di arsip dengan penanda isHariIni=true, isVersiAkhirHari=false
    const replacedToday = archive.items.find((g) => g.formasi_id === todayRoll1.formasiId);
    assert.ok(replacedToday, "Formasi lama yang terganti di hari yang sama wajib tetap muncul di arsip");
    assert.equal(replacedToday.isHariIni, true);
    assert.equal(replacedToday.isVersiAkhirHari, false);
    assert.equal(replacedToday.urutanPadaHari, 1);
    assert.equal(replacedToday.totalFormasiHari, 2);

    assertNoSensitiveKeys(archive);
  });
});
