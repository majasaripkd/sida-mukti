// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
};

import test from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";

test("Tab Layanan Kesehatan: Backend Server & Database Suite (Dokumen Spesifik §2.4, Global 01 §6.1, §6.2, Global 02 §14)", async (t) => {
  const { getLayananKesehatanList, updateLayananKesehatan } = await import(
    "../src/server/layanan"
  );

  await t.test("1. getLayananKesehatanList Wajib Mengembalikan 4 Fokus Utama Canonical (§2.1, Global 02 §14)", async () => {
    const list = await getLayananKesehatanList();
    assert.equal(list.length, 4, "Tepat 4 layanan kesehatan canonical wajib ada di DB");

    const categories = list.map((l) => l.kategori_layanan);
    assert.ok(categories.includes("KESEHATAN_IBU_DAN_ANAK"));
    assert.ok(categories.includes("LAYANAN_IMUNISASI_DASAR"));
    assert.ok(categories.includes("SKRINING_KESEHATAN_USIA_PRODUKTIF"));
    assert.ok(categories.includes("KESEHATAN_LANSIA"));
  });

  await t.test("2. updateLayananKesehatan Memvalidasi Input dan Menyimpan Perubahan (§2.4, §2.5, §2.6)", async () => {
    const list = await getLayananKesehatanList();
    const target = list[0];
    assert.ok(target, "Target layanan harus ada");

    const originalJudul = target.judul_layanan;
    const originalDeskripsi = target.deskripsi_layanan;

    // 2.1 Coba update dengan data invalid (judul kosong) -> Wajib throw error
    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "",
          deskripsi_layanan: "Deskripsi valid",
        });
      },
      /Judul layanan tidak boleh kosong/
    );

    // 2.2 Coba update dengan judul > 50 karakter -> Wajib throw error
    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "A".repeat(51),
          deskripsi_layanan: "Deskripsi valid",
        });
      },
      /Judul layanan maksimal 50 karakter/
    );

    // 2.3 Coba update dengan deskripsi > 500 karakter -> Wajib throw error
    await assert.rejects(
      async () => {
        await updateLayananKesehatan(target.id, {
          judul_layanan: "Judul Valid",
          deskripsi_layanan: "B".repeat(501),
        });
      },
      /Deskripsi layanan maksimal 500 karakter/
    );

    // 2.4 Update dengan data valid
    const newJudul = "Kesehatan Ibu & Anak (Uji)";
    const newDeskripsi = "Deskripsi uji pembaruan layanan kesehatan.";
    const updated = await updateLayananKesehatan(target.id, {
      judul_layanan: newJudul,
      deskripsi_layanan: newDeskripsi,
    });

    assert.equal(updated.judul_layanan, newJudul);
    assert.equal(updated.deskripsi_layanan, newDeskripsi);
    assert.ok(updated.updated_at, "updated_at wajib terisi timestamp setelah update");

    // Kembalikan ke data semula agar database tetap bersih
    await updateLayananKesehatan(target.id, {
      judul_layanan: originalJudul,
      deskripsi_layanan: originalDeskripsi,
    });
  });

  await t.test("3. updateLayananKesehatan Menolak ID yang Tidak Ada", async () => {
    await assert.rejects(
      async () => {
        await updateLayananKesehatan(999999, {
          judul_layanan: "Judul Valid",
          deskripsi_layanan: "Deskripsi Valid",
        });
      },
      /tidak ditemukan/
    );
  });
});
