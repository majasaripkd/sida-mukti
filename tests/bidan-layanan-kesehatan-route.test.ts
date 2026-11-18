// Mock server-only & _authorization before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Bidan";

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request.includes("_authorization") ||
    request === "@/app/api/_authorization" ||
    request === "../../_authorization"
  ) {
    return {
      requireAuthenticatedModule: async () => {
        if (!mockSessionModule) {
          return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
        }
        return { module: mockSessionModule };
      },
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Tab Layanan Kesehatan: Route Handler API Suite (Global 01 §2.2, Dokumen Spesifik §2.4, §2.5, §2.6)", async (t) => {
  const { GET, PUT } = await import("../src/app/api/bidan/layanan/kesehatan/route");

  await t.test("1. GET /api/bidan/layanan/kesehatan Mengembalikan 4 Fokus Layanan", async () => {
    mockSessionModule = "Bidan";
    const res = await GET();
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(Array.isArray(data.data), true);
    assert.equal(data.data.length, 4);
  });

  await t.test("2. PUT /api/bidan/layanan/kesehatan Menolak Request Tanpa Autentikasi Bidan", async () => {
    mockSessionModule = null;

    const req = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: 1,
        judul_layanan: "Judul Baru",
        deskripsi_layanan: "Deskripsi Baru",
      }),
    });

    const res = await PUT(req);
    assert.equal(res.status, 401, "Wajib mengembalikan 401 saat unauthenticated");
  });

  await t.test("3. PUT /api/bidan/layanan/kesehatan Menolak Modul Bukan Bidan", async () => {
    mockSessionModule = "Meja Pendaftaran";

    const req = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: 1,
        judul_layanan: "Judul Baru",
        deskripsi_layanan: "Deskripsi Baru",
      }),
    });

    const res = await PUT(req);
    assert.equal(res.status, 403, "Wajib mengembalikan 403 saat modul bukan Bidan");
  });

  await t.test("4. PUT /api/bidan/layanan/kesehatan Memvalidasi Input dan Menyimpan Perubahan", async () => {
    mockSessionModule = "Bidan";

    // 4.1 Input judul kosong -> 400
    const reqKosong = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: 1,
        judul_layanan: "",
        deskripsi_layanan: "Deskripsi",
      }),
    });
    const resKosong = await PUT(reqKosong);
    assert.equal(resKosong.status, 400);

    // 4.2 Input judul > 50 karakter -> 400
    const reqOver = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: 1,
        judul_layanan: "A".repeat(51),
        deskripsi_layanan: "Deskripsi",
      }),
    });
    const resOver = await PUT(reqOver);
    assert.equal(resOver.status, 400);

    // 4.3 Input valid -> 200
    const getRes = await GET();
    const currentList = (await getRes.json()).data;
    const target = currentList[0];

    const reqValid = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: target.id,
        judul_layanan: "Kesehatan Ibu & Anak (Uji Route)",
        deskripsi_layanan: "Deskripsi uji pembaruan route handler.",
      }),
    });

    const resValid = await PUT(reqValid);
    assert.equal(resValid.status, 200);
    const validJson = await resValid.json();
    assert.equal(validJson.success, true);
    assert.equal(validJson.data.judul_layanan, "Kesehatan Ibu & Anak (Uji Route)");
    assert.equal(validJson.message, "Halaman landing page diperbarui.");

    // Kembalikan data original
    const reqRestore = new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
      method: "PUT",
      body: JSON.stringify({
        id: target.id,
        judul_layanan: target.judul_layanan,
        deskripsi_layanan: target.deskripsi_layanan,
      }),
    });
    await PUT(reqRestore);
  });
});
