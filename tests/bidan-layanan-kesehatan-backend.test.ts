// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Tab Layanan Kesehatan: Backend Server & Database Suite (Dinamis + Non-Destruktif)", async (t) => {
  const {
    getLayananKesehatanList,
    createLayananKesehatan,
    updateLayananKesehatan,
    deleteLayananKesehatan,
    LayananNotFoundError,
  } = await import("../src/server/layanan");

  await t.test("1. getLayananKesehatanList Mengembalikan 4 Fokus Utama Canonical Asli", async () => {
    const list = await getLayananKesehatanList();
    assert.ok(list.length >= 4, "Minimal 4 layanan kesehatan canonical asli wajib tetap utuh di DB");

    const categories = list.map((l) => l.kategori_layanan);
    assert.ok(categories.includes("KESEHATAN_IBU_DAN_ANAK"));
    assert.ok(categories.includes("LAYANAN_IMUNISASI_DASAR"));
    assert.ok(categories.includes("SKRINING_KESEHATAN_USIA_PRODUKTIF"));
    assert.ok(categories.includes("KESEHATAN_LANSIA"));

    // Verifikasi urutan_tampil sudah terisi berurutan
    assert.ok(list.every((l) => typeof l.urutan_tampil === "number" && l.urutan_tampil >= 1));
  });

  await t.test("2. updateLayananKesehatan Memvalidasi Input dan Menyimpan Perubahan", async () => {
    const list = await getLayananKesehatanList();
    const target = list[0];
    assert.ok(target, "Target layanan harus ada");

    const originalJudul = target.judul_layanan;
    const originalDeskripsi = target.deskripsi_layanan;
    const originalLabel = target.label_fokus;
    const originalIkon = target.ikon_key;

    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "",
          deskripsi_layanan: "Deskripsi valid",
        });
      },
      /Judul layanan tidak boleh kosong/,
    );

    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "A".repeat(51),
          deskripsi_layanan: "Deskripsi valid",
        });
      },
      /Judul layanan maksimal 50 karakter/,
    );

    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "Judul Valid",
          deskripsi_layanan: "B".repeat(501),
        });
      },
      /Deskripsi layanan maksimal 500 karakter/,
    );

    try {
      const updated = await updateLayananKesehatan(target.id, {
        judul_layanan: "Kesehatan Ibu & Anak (Uji)",
        deskripsi_layanan: "Deskripsi uji pembaruan layanan kesehatan.",
        label_fokus: "KIA Uji",
        ikon_key: "ibu_anak",
      });

      assert.equal(updated.judul_layanan, "Kesehatan Ibu & Anak (Uji)");
      assert.equal(updated.deskripsi_layanan, "Deskripsi uji pembaruan layanan kesehatan.");
      assert.equal(updated.label_fokus, "KIA Uji");
      assert.equal(updated.ikon_key, "ibu_anak");
      assert.ok(updated.updated_at, "updated_at wajib terisi timestamp setelah update");

      // Update parsial (tanpa label_fokus & ikon_key) tidak menimpa nilai sebelumnya
      const partialUpdated = await updateLayananKesehatan(target.id, {
        judul_layanan: "Kesehatan Ibu & Anak (Parsial)",
        deskripsi_layanan: "Deskripsi uji parsial.",
      });
      assert.equal(partialUpdated.label_fokus, "KIA Uji");
      assert.equal(partialUpdated.ikon_key, "ibu_anak");
    } finally {
      await updateLayananKesehatan(target.id, {
        judul_layanan: originalJudul,
        deskripsi_layanan: originalDeskripsi,
        label_fokus: originalLabel,
        ikon_key: originalIkon as Parameters<typeof updateLayananKesehatan>[1]["ikon_key"],
      });
    }
  });

  await t.test("3. createLayananKesehatan & deleteLayananKesehatan Mendukung Layanan Dinamis (kategori NULL)", async () => {
    const beforeList = await getLayananKesehatanList();
    assert.ok(beforeList.length >= 4);

    const createdIds: number[] = [];
    try {
      const created1 = await createLayananKesehatan({
        judul_layanan: "Konseling Gizi (Uji)",
        deskripsi_layanan: "Layanan konseling gizi balita dan ibu hamil untuk pengujian.",
        label_fokus: "Gizi",
        ikon_key: "gizi",
      });
      createdIds.push(created1.id);

      assert.equal(created1.kategori_layanan, null);
      assert.ok(created1.urutan_tampil >= 1);
      assert.equal(created1.label_fokus, "Gizi");
      assert.equal(created1.ikon_key, "gizi");

      // Tambah layanan ke-2 untuk memastikan PostgreSQL UNIQUE mengizinkan banyak NULL
      const created2 = await createLayananKesehatan({
        judul_layanan: "Kesehatan Jiwa (Uji)",
        deskripsi_layanan: "Layanan skrining dan konseling kesehatan jiwa warga untuk pengujian.",
      });
      createdIds.push(created2.id);

      assert.equal(created2.kategori_layanan, null);
      assert.ok(created2.urutan_tampil > created1.urutan_tampil);
      assert.equal(created2.ikon_key, "dokumen");

      const afterCreate = await getLayananKesehatanList();
      assert.ok(afterCreate.some((item) => item.id === created1.id));
      assert.ok(afterCreate.some((item) => item.id === created2.id));
    } finally {
      for (const id of createdIds) {
        await deleteLayananKesehatan(id).catch(() => {});
      }
    }

    const afterCleanup = await getLayananKesehatanList();
    assert.ok(
      createdIds.every((id) => !afterCleanup.some((item) => item.id === id)),
      "Seluruh data uji wajib dibersihkan",
    );
  });

  await t.test("4. updateLayananKesehatan & deleteLayananKesehatan Menolak ID yang Tidak Ada", async () => {
    await assert.rejects(
      async () => {
        await updateLayananKesehatan(999999, {
          judul_layanan: "Judul Valid",
          deskripsi_layanan: "Deskripsi Valid",
        });
      },
      (err) => err instanceof LayananNotFoundError && /tidak ditemukan/.test(err.message),
    );

    await assert.rejects(
      async () => {
        await deleteLayananKesehatan(999999);
      },
      (err) => err instanceof LayananNotFoundError && /tidak ditemukan/.test(err.message),
    );
  });
});
