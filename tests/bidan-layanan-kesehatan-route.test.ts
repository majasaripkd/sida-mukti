// Mock server-only & _authorization before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Bidan";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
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

test("Tab Layanan Kesehatan: Route Handler API Suite (GET, POST, PUT, DELETE + Public Landing)", async (t) => {
  const { GET, POST, PUT, DELETE } = await import(
    "../src/app/api/bidan/layanan/kesehatan/route"
  );
  const { GET: GET_LANDING_LAYANAN } = await import(
    "../src/app/api/v1/landing/layanan/route"
  );

  await t.test("1. GET /api/bidan/layanan/kesehatan & GET /api/v1/landing/layanan Mengembalikan 4 Fokus Canonical", async () => {
    mockSessionModule = "Bidan";
    const res = await GET();
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(Array.isArray(data.data), true);
    assert.ok(data.data.length >= 4);

    mockSessionModule = null;
    const pubRes = await GET_LANDING_LAYANAN();
    const pubData = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.equal(pubData.success, true);
    assert.ok(pubData.data.length >= 4);
  });

  await t.test("2. POST/PUT/DELETE Menolak Request Tanpa Autentikasi Bidan (401)", async () => {
    mockSessionModule = null;

    const postRes = await POST(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "POST",
        body: JSON.stringify({ judul_layanan: "Baru", deskripsi_layanan: "Desk" }),
      }),
    );
    assert.equal(postRes.status, 401);

    const putRes = await PUT(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "PUT",
        body: JSON.stringify({ id: 1, judul_layanan: "Baru", deskripsi_layanan: "Desk" }),
      }),
    );
    assert.equal(putRes.status, 401);

    const delRes = await DELETE(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan?id=1", {
        method: "DELETE",
      }),
    );
    assert.equal(delRes.status, 401);
  });

  await t.test("3. POST/PUT/DELETE Menolak Modul Bukan Bidan (403)", async () => {
    mockSessionModule = "Meja Pendaftaran";

    const postRes = await POST(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "POST",
        body: JSON.stringify({ judul_layanan: "Baru", deskripsi_layanan: "Desk" }),
      }),
    );
    assert.equal(postRes.status, 403);

    const putRes = await PUT(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "PUT",
        body: JSON.stringify({ id: 1, judul_layanan: "Baru", deskripsi_layanan: "Desk" }),
      }),
    );
    assert.equal(putRes.status, 403);

    const delRes = await DELETE(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan?id=1", {
        method: "DELETE",
      }),
    );
    assert.equal(delRes.status, 403);
  });

  await t.test("4. POST, PUT, DELETE Berjalan Lengkap dan Membersihkan Data Uji", async () => {
    mockSessionModule = "Bidan";

    // POST invalid
    const badPostRes = await POST(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "POST",
        body: JSON.stringify({ judul_layanan: "", deskripsi_layanan: "Desk" }),
      }),
    );
    assert.equal(badPostRes.status, 400);

    // POST valid
    const createRes = await POST(
      new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
        method: "POST",
        body: JSON.stringify({
          judul_layanan: "Layanan Uji Route",
          deskripsi_layanan: "Deskripsi uji penambahan layanan via route handler.",
          label_fokus: "Uji Route",
          ikon_key: "stetoskop",
        }),
      }),
    );
    assert.equal(createRes.status, 201);
    const createdJson = await createRes.json();
    assert.equal(createdJson.success, true);
    const createdId = createdJson.data.id as number;
    assert.ok(createdId > 0);

    try {
      // PUT validasi gagal
      const badPutRes = await PUT(
        new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
          method: "PUT",
          body: JSON.stringify({
            id: createdId,
            judul_layanan: "A".repeat(51),
            deskripsi_layanan: "Deskripsi",
          }),
        }),
      );
      assert.equal(badPutRes.status, 400);

      // PUT valid
      const putRes = await PUT(
        new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan", {
          method: "PUT",
          body: JSON.stringify({
            id: createdId,
            judul_layanan: "Layanan Uji Diedit",
            deskripsi_layanan: "Deskripsi uji pembaruan route handler.",
            label_fokus: "Diedit",
            ikon_key: "gizi",
          }),
        }),
      );
      assert.equal(putRes.status, 200);
      const putJson = await putRes.json();
      assert.equal(putJson.success, true);
      assert.equal(putJson.data.judul_layanan, "Layanan Uji Diedit");
      assert.equal(putJson.data.label_fokus, "Diedit");
      assert.equal(putJson.data.ikon_key, "gizi");
      assert.equal(putJson.message, "Halaman landing page diperbarui.");

      // DELETE ID tidak ditemukan -> 404
      const notFoundRes = await DELETE(
        new NextRequest("http://localhost:3000/api/bidan/layanan/kesehatan?id=999999", {
          method: "DELETE",
        }),
      );
      assert.equal(notFoundRes.status, 404);
    } finally {
      // DELETE data uji agar DB bersih kembali
      const delRes = await DELETE(
        new NextRequest(
          `http://localhost:3000/api/bidan/layanan/kesehatan?id=${createdId}`,
          { method: "DELETE" },
        ),
      );
      assert.equal(delRes.status, 200);
    }
  });
});
