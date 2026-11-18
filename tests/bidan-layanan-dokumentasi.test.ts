// Mock server-only, _authorization, prisma, upload-cleanup, and fs before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Bidan";

const mockDokumentasiDb = [
  { id: 1, slot_urutan: 1, foto_path: "/dokumentasi/placeholder-1.jpg", updated_at: new Date() },
  { id: 2, slot_urutan: 2, foto_path: "/dokumentasi/placeholder-2.jpg", updated_at: new Date() },
  { id: 3, slot_urutan: 3, foto_path: "/dokumentasi/placeholder-3.jpg", updated_at: new Date() },
  { id: 4, slot_urutan: 4, foto_path: "/dokumentasi/placeholder-4.jpg", updated_at: new Date() },
  { id: 5, slot_urutan: 5, foto_path: "/dokumentasi/placeholder-5.jpg", updated_at: new Date() },
];

const mockPrismaInstance = {
  dokumentasi_beranda: {
    findMany: async () => [...mockDokumentasiDb],
    findUnique: async ({ where }: { where: { slot_urutan: number } }) => {
      return mockDokumentasiDb.find((item) => item.slot_urutan === where.slot_urutan) || null;
    },
    upsert: async ({ where, create, update }: any) => {
      const idx = mockDokumentasiDb.findIndex((item) => item.slot_urutan === where.slot_urutan);
      if (idx !== -1) {
        mockDokumentasiDb[idx] = { ...mockDokumentasiDb[idx], ...update, updated_at: new Date() };
        return mockDokumentasiDb[idx];
      }
      const newItem = { id: mockDokumentasiDb.length + 1, slot_urutan: where.slot_urutan, ...create, updated_at: new Date() };
      mockDokumentasiDb.push(newItem);
      return newItem;
    },
  },
  $disconnect: async () => {},
};

const mockPrismaModule = Object.assign(mockPrismaInstance, {
  default: mockPrismaInstance,
  prisma: mockPrismaInstance,
  __esModule: true,
});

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
  if (
    request === "@/lib/prisma" ||
    request === "../lib/prisma" ||
    request === "./lib/prisma" ||
    request.endsWith("/lib/prisma") ||
    request.endsWith("\\lib\\prisma") ||
    request.endsWith("/lib/prisma.ts") ||
    request.endsWith("\\lib\\prisma.ts")
  ) {
    return mockPrismaModule;
  }
  if (request.includes("upload-cleanup") || request === "@/server/upload-cleanup") {
    return { deleteUploadedFile: async () => true };
  }
  if (request === "node:fs/promises" || request === "fs/promises") {
    const actualFs = origLoad.call(this, request, parent, isMain);
    return {
      ...actualFs,
      mkdir: async () => {},
      writeFile: async () => {},
      unlink: async () => {},
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Tab Dokumentasi: Validasi, Backend Server & API Route Handler Suite (_Spesifik/Bidan_Layanan.md §4, §5.3, _Global/02.md §15)", async (t) => {
  // ─── 1. TEST SUITE VALIDASI ZOD FRONTEND & BACKEND ─────────────────────────
  await t.test("1. Validasi Zod: Ketentuan File Foto Dokumentasi (§4.5, §4.6)", async (st) => {
    const {
      validateDokumentasiFile,
      dokumentasiSlotSchema,
      MAX_DOKUMENTASI_FILE_SIZE,
      ERROR_DOKUMENTASI_SIZE,
    } = await import("../src/lib/validations/schema");

    await st.test("1.1 File valid .jpg <= 1 MB lolos validasi", () => {
      const res = validateDokumentasiFile({
        name: "foto_kegiatan.jpg",
        size: 500 * 1024,
        type: "image/jpeg",
      });
      assert.equal(res.success, true);
    });

    await st.test("1.2 File valid .png <= 1 MB lolos validasi", () => {
      const res = validateDokumentasiFile({
        name: "dokumentasi_posyandu.png",
        size: 1024 * 1024, // tepat 1 MB
        type: "image/png",
      });
      assert.equal(res.success, true);
    });

    await st.test("1.3 File > 1 MB ditolak dengan pesan 'Batas max file 1 MB' (§4.6)", () => {
      const res = validateDokumentasiFile({
        name: "foto_besar.jpg",
        size: MAX_DOKUMENTASI_FILE_SIZE + 1,
        type: "image/jpeg",
      });
      assert.equal(res.success, false);
      if (!res.success) {
        const errors = res.error.flatten().fieldErrors;
        assert.equal(errors.size?.[0], ERROR_DOKUMENTASI_SIZE);
      }
    });

    await st.test("1.4 Format file selain .jpg dan .png ditolak (§4.5)", () => {
      const res = validateDokumentasiFile({
        name: "dokumen.pdf",
        size: 100 * 1024,
        type: "application/pdf",
      });
      assert.equal(res.success, false);
    });

    await st.test("1.5 Validasi slot_urutan menerima 1 sampai 5", () => {
      assert.equal(dokumentasiSlotSchema.safeParse(1).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(2).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(3).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(4).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(5).success, true);

      assert.equal(dokumentasiSlotSchema.safeParse(0).success, false);
      assert.equal(dokumentasiSlotSchema.safeParse(6).success, false);
      assert.equal(dokumentasiSlotSchema.safeParse(-1).success, false);
    });
  });

  // ─── 2. TEST SUITE BACKEND SERVER FUNCTION ─────────────────────────────────
  await t.test("2. Backend Server: getDokumentasiBerandaList & saveUploadedDokumentasi", async (st) => {
    const { getDokumentasiBerandaList, saveUploadedDokumentasi } = await import(
      "../src/server/layanan"
    );

    await st.test("2.1 getDokumentasiBerandaList mengembalikan 5 slot", async () => {
      const list = await getDokumentasiBerandaList();
      assert.equal(Array.isArray(list), true);
      assert.equal(list.length, 5);
      const slots = list.map((item) => item.slot_urutan);
      assert.deepEqual(slots, [1, 2, 3, 4, 5]);
    });

    await st.test("2.2 saveUploadedDokumentasi menolak slot di luar 1 sampai 5", async () => {
      const dummyBuffer = Buffer.from("fake-image-bytes");
      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(6, dummyBuffer, "test.jpg");
        },
        /Slot urutan foto hanya boleh 1, 2, 3, 4, atau 5/,
      );
    });

    await st.test("2.3 saveUploadedDokumentasi menolak berkas > 1 MB (§4.6)", async () => {
      const largeBuffer = Buffer.alloc(1024 * 1024 + 10);
      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(1, largeBuffer, "large.jpg");
        },
        /Batas max file 1 MB/,
      );
    });

    await st.test("2.4 saveUploadedDokumentasi menolak format tidak valid", async () => {
      const dummyBuffer = Buffer.from("pdf-data");
      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(1, dummyBuffer, "laporan.pdf");
        },
        /Hanya file format \.jpg dan \.png yang diizinkan/,
      );
    });

    await st.test("2.5 saveUploadedDokumentasi berhasil menyimpan berkas valid dan mengembalikan record terupdate", async () => {
      const dummyBuffer = Buffer.from("valid-jpg-bytes");
      const updated = await saveUploadedDokumentasi(1, dummyBuffer, "test_kegiatan.jpg");

      assert.equal(updated.slot_urutan, 1);
      assert.equal(typeof updated.foto_path, "string");
      assert.equal(updated.foto_path.startsWith("/uploads/dokumentasi/"), true);
      assert.notEqual(updated.updated_at, null);
    });
  });

  // ─── 3. TEST SUITE ROUTE HANDLER /api/bidan/layanan/dokumentasi ───────────
  await t.test("3. Route Handler: /api/bidan/layanan/dokumentasi", async (st) => {
    const { GET, POST } = await import(
      "../src/app/api/bidan/layanan/dokumentasi/route"
    );

    await st.test("3.1 GET /api/bidan/layanan/dokumentasi mengembalikan 5 slot", async () => {
      const res = await GET();
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.length, 5);
    });

    await st.test("3.2 POST menolak request unauthenticated (401)", async () => {
      mockSessionModule = null;
      const formData = new FormData();
      formData.append("slot_urutan", "1");
      formData.append("file", new File(["test"], "foto.jpg", { type: "image/jpeg" }));

      const req = new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
      });

      const res = await POST(req);
      assert.equal(res.status, 401);
    });

    await st.test("3.3 POST menolak modul non-Bidan (403)", async () => {
      mockSessionModule = "Meja Pendaftaran";
      const formData = new FormData();
      formData.append("slot_urutan", "1");
      formData.append("file", new File(["test"], "foto.jpg", { type: "image/jpeg" }));

      const req = new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
      });

      const res = await POST(req);
      assert.equal(res.status, 403);
    });

    await st.test("3.4 POST menolak file melebihi 1 MB dengan error 'Batas max file 1 MB' (400)", async () => {
      mockSessionModule = "Bidan";
      const formData = new FormData();
      formData.append("slot_urutan", "2");

      // Berkas 1.2 MB
      const largeContent = new Uint8Array(1.2 * 1024 * 1024);
      formData.append("file", new File([largeContent], "foto_besar.jpg", { type: "image/jpeg" }));

      const req = new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
      });

      const res = await POST(req);
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.success, false);
      assert.equal(json.error, "Batas max file 1 MB");
    });

    await st.test("3.5 POST berhasil mengunggah berkas valid <= 1 MB (200)", async () => {
      mockSessionModule = "Bidan";
      const formData = new FormData();
      formData.append("slot_urutan", "2");

      const validContent = new Uint8Array(200 * 1024);
      formData.append("file", new File([validContent], "posyandu_kegiatan.png", { type: "image/png" }));

      const req = new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
      });

      const res = await POST(req);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.data.slot_urutan, 2);
      assert.equal(json.data.foto_path.startsWith("/uploads/dokumentasi/"), true);
    });
  });

  // ─── 4. TEST SUITE ROUTE HANDLER PUBLIK /api/v1/landing/dokumentasi ─────────
  await t.test("4. Public Route Handler: /api/v1/landing/dokumentasi (§5.3)", async (st) => {
    const { GET } = await import(
      "../src/app/api/v1/landing/dokumentasi/route"
    );

    await st.test("4.1 GET /api/v1/landing/dokumentasi mengembalikan data publik tanpa auth", async () => {
      const res = await GET();
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(Array.isArray(json.data), true);
      assert.equal(json.data.length, 5);
    });
  });
});
