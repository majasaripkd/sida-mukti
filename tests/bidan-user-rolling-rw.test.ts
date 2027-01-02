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

test("Modul Bidan – Rolling Tugas Per Wilayah RW (RW 01 - RW 05)", async (t) => {
  const {
    hitungRekomendasiRolling,
    eksekusiRollingTugas,
    getFormasiAktif,
  } = await import("../src/server/penugasan");

  const prisma = (await import("../src/lib/prisma")).default;

  const testNikPrefix = "997701000000"; // Unique prefix for test cleanup
  const rwList = ["01", "02", "03", "04", "05"];

  // Cleanup data tes lama bila ada
  await prisma.riwayat_penugasan.deleteMany({
    where: {
      kader: {
        nik: { startsWith: testNikPrefix },
      },
    },
  });
  await prisma.kader.deleteMany({
    where: {
      nik: { startsWith: testNikPrefix },
    },
  });

  // Seed 50 kader (10 kader per RW: RW 01 sampai RW 05)
  const createdKaderList: any[] = [];
  for (let r = 0; r < rwList.length; r++) {
    const rwNum = rwList[r]!;
    for (let k = 1; k <= 10; k++) {
      const paddedK = String(k).padStart(2, "0");
      const nik = `${testNikPrefix}${rwNum}${paddedK}`;
      const rec = await prisma.kader.create({
        data: {
          nik,
          nama_kader: `Kader RW${rwNum} No${paddedK}`,
          tanggal_lahir: new Date("1992-05-10"),
          rt_rw: `01/${rwNum}`,
          jabatan: k === 1 ? "Ketua" : k === 2 ? "Sekretaris" : "Anggota",
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderList.push(rec);
    }
  }

  t.after(async () => {
    // Cleanup seluruh data pengujian dari database laboratorium sida_mukti_test
    await prisma.riwayat_penugasan.deleteMany({
      where: {
        kader: {
          nik: { startsWith: testNikPrefix },
        },
      },
    });
    await prisma.kader.deleteMany({
      where: {
        nik: { startsWith: testNikPrefix },
      },
    });
  });

  await t.test("1. Rolling tugas dengan filter RW 05 hanya mengambil 10 kader dari RW 05", async () => {
    const hasil05 = await hitungRekomendasiRolling("RW 05");
    assert.equal(hasil05.jumlahKaderAktif, 10, "Jumlah kader aktif RW 05 wajib tepat 10 orang");
    assert.equal(hasil05.formasi.length, 10, "Total formasi penugasan RW 05 wajib tepat 10 slot");

    // Pastikan seluruh kader dalam formasi berasal dari RW 05
    for (const item of hasil05.formasi) {
      assert.ok(item.kader, "Data kader wajib terdefinisi");
      assert.ok(item.kader.rt_rw.endsWith("/05"), `Kader ${item.nama_kader_snapshot} harus berasal dari RW 05`);
    }

    // 5 slot utama + 5 status cadangan
    const primaryCount = hasil05.formasi.filter((item) => item.tugas !== "Status Cadangan").length;
    const cadanganCount = hasil05.formasi.filter((item) => item.tugas === "Status Cadangan").length;
    assert.equal(primaryCount, 5, "Harus ada tepat 5 kader di meja utama");
    assert.equal(cadanganCount, 5, "Harus ada tepat 5 kader di Status Cadangan");
  });

  await t.test("2. Eksekusi rolling tugas RW 05 dan verifikasi rotasi sekuensial (+1 langkah)", async () => {
    // Eksekusi rolling RW 05 putaran 1
    const resR1 = await eksekusiRollingTugas("RW 05");
    assert.equal(resR1.jumlahPenugasan, 10);

    const formasiR1 = await getFormasiAktif();
    assert.equal(formasiR1.length, 10);
    const firstPersonR1 = formasiR1[0]!.nama_kader_snapshot;

    // Eksekusi rolling RW 05 putaran 2
    const resR2 = await eksekusiRollingTugas("RW 05");
    assert.equal(resR2.jumlahPenugasan, 10);

    const formasiR2 = await getFormasiAktif();
    // Pada putaran 2, orang pertama putaran 1 harus bergeser ke slot kedua (Meja Kluster 2)
    assert.equal(formasiR2[1]!.nama_kader_snapshot, firstPersonR1, "Orang pertama R1 harus rotasi ke slot 2 pada R2");
  });

  await t.test("3. Rolling tugas RW 02 independen dan hanya mengambil 10 kader dari RW 02", async () => {
    const hasil02 = await hitungRekomendasiRolling("RW 02");
    assert.equal(hasil02.jumlahKaderAktif, 10, "Jumlah kader aktif RW 02 wajib tepat 10 orang");
    assert.equal(hasil02.formasi.length, 10);

    for (const item of hasil02.formasi) {
      assert.ok(item.kader?.rt_rw.endsWith("/02"), `Kader ${item.nama_kader_snapshot} harus berasal dari RW 02`);
    }
  });
});
