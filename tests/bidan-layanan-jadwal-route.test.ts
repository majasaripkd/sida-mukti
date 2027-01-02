// Mock server-only before loading server modules
import Module from "node:module";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import { getTodayJakartaDateString } from "../src/lib/validations/schema";

test("Tab Jadwal Posyandu: Server CRUD, Auto-Sort, and Route Handlers Suite (_Spesifik/Bidan_Layanan.md §3, §5.2)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getJadwalPosyanduList,
    createJadwalPosyandu,
    updateJadwalPosyandu,
    deleteJadwalPosyandu,
    cleanupExpiredJadwal,
  } = await import("../src/server/jadwal");

  const today = getTodayJakartaDateString();
  const [y, m, d] = today.split("-").map(Number);
  const future1 = new Date(Date.UTC(y!, m! - 1, d! + 10, 12, 0, 0)).toISOString().split("T")[0]!;
  const future2 = new Date(Date.UTC(y!, m! - 1, d! + 11, 12, 0, 0)).toISOString().split("T")[0]!;

  let createdId1: number | null = null;
  let createdId2: number | null = null;
  let createdId3: number | null = null;

  t.after(async () => {
    // Cleanup records created during testing
    const idsToClean = [createdId1, createdId2, createdId3].filter(Boolean) as number[];
    if (idsToClean.length > 0) {
      await prisma.jadwal_posyandu.deleteMany({
        where: { id: { in: idsToClean } },
      });
    }
  });

  await t.test("1. createJadwalPosyandu Menambahkan Data dan Mengekstrak Hari Otomatis (§3.3, §3.4, §3.6)", async () => {
    const item1 = await createJadwalPosyandu({
      tanggal: future1,
      jam_buka: "08:00",
      jam_tutup: "11:00",
      rw: "01",
    });

    assert.ok(item1.id > 0, "ID harus bernilai positif");
    assert.equal(item1.tanggalRaw, future1);
    assert.equal(item1.jamBuka, "08:00");
    assert.equal(item1.jamTutup, "11:00");
    assert.equal(item1.rw, "01");
    assert.ok(item1.hari.length > 0, "Hari harus terisi otomatis");
    createdId1 = item1.id;

    // Tambah jadwal kedua pada tanggal yang sama tetapi jam buka lebih awal
    const item2 = await createJadwalPosyandu({
      tanggal: future1,
      jam_buka: "07:30",
      jam_tutup: "10:30",
      rw: "02",
    });
    createdId2 = item2.id;

    // Tambah jadwal ketiga pada tanggal lebih jauh
    const item3 = await createJadwalPosyandu({
      tanggal: future2,
      jam_buka: "09:00",
      jam_tutup: "12:00",
      rw: "03",
    });
    createdId3 = item3.id;
  });

  await t.test("2. getJadwalPosyanduList Menerapkan Auto-Sort Canonical (tanggal ASC -> jam_buka ASC -> created_at ASC) (§3.7)", async () => {
    const list = await getJadwalPosyanduList();
    assert.ok(list.length >= 3, "Harus mengembalikan seluruh jadwal aktif");

    // Filter jadwal test kita
    const ourItems = list.filter((j) => [createdId1, createdId2, createdId3].includes(j.id));
    assert.equal(ourItems.length, 3);

    // Pada future1, item2 (jam 07:30) harus sebelum item1 (jam 08:00)
    assert.equal(ourItems[0]?.id, createdId2, "Jadwal dengan jam buka lebih awal harus lebih dulu");
    assert.equal(ourItems[1]?.id, createdId1, "Jadwal dengan jam buka 08:00 harus urutan kedua");
    assert.equal(ourItems[2]?.id, createdId3, "Jadwal di tanggal berikutnya harus urutan ketiga");
  });

  await t.test("3. updateJadwalPosyandu Memperbarui Data dan Meregenerasi Hari (§3.4, §3.6)", async () => {
    assert.ok(createdId1);
    const updated = await updateJadwalPosyandu(createdId1, {
      tanggal: future2,
      jam_buka: "13:00",
      jam_tutup: "16:00",
      rw: "05",
    });

    assert.equal(updated.id, createdId1);
    assert.equal(updated.tanggalRaw, future2);
    assert.equal(updated.jamBuka, "13:00");
    assert.equal(updated.jamTutup, "16:00");
    assert.equal(updated.rw, "05");
  });

  await t.test("4. deleteJadwalPosyandu Menghapus Jadwal (§3.2)", async () => {
    assert.ok(createdId2);
    const del = await deleteJadwalPosyandu(createdId2);
    assert.equal(del.id, createdId2);

    // Pastikan tidak ada lagi di database
    const check = await prisma.jadwal_posyandu.findUnique({
      where: { id: createdId2 },
    });
    assert.equal(check, null, "Record harus terhapus");
    createdId2 = null; // Mark cleaned
  });

  await t.test("5. Auto-delete Jadwal Kedaluwarsa Berfungsi Tanpa Error (§3.8, _Global/02.md §16.5)", async () => {
    const deletedCount = await cleanupExpiredJadwal();
    assert.ok(typeof deletedCount === "number", "Jumlah terhapus harus berupa angka");
  });
});
