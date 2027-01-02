// Mock server-only, _authorization, prisma, upload-cleanup, and fs before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Bidan";
const deletedPaths: string[] = [];

type MockDoc = { id: number; slot_urutan: number; foto_path: string; updated_at: Date | null };
let nextDocId = 6;
let mockDokumentasiDb: MockDoc[] = [
  { id: 1, slot_urutan: 1, foto_path: "/dokumentasi/placeholder-1.jpg", updated_at: new Date() },
  { id: 2, slot_urutan: 2, foto_path: "/dokumentasi/placeholder-2.jpg", updated_at: new Date() },
  { id: 3, slot_urutan: 3, foto_path: "/dokumentasi/placeholder-3.jpg", updated_at: new Date() },
];

const mockPrismaInstance = {
  dokumentasi_beranda: {
    findMany: async () => [...mockDokumentasiDb].sort((a, b) => a.slot_urutan - b.slot_urutan),
    count: async () => mockDokumentasiDb.length,
    aggregate: async () => ({
      _max: {
        slot_urutan: mockDokumentasiDb.length > 0
          ? Math.max(...mockDokumentasiDb.map((item) => item.slot_urutan))
          : null,
      },
    }),
    findUnique: async ({ where }: { where: { id?: number; slot_urutan?: number } }) => {
      if (where.id !== undefined) {
        return mockDokumentasiDb.find((item) => item.id === where.id) || null;
      }
      if (where.slot_urutan !== undefined) {
        return mockDokumentasiDb.find((item) => item.slot_urutan === where.slot_urutan) || null;
      }
      return null;
    },
    create: async ({ data }: { data: { slot_urutan: number; foto_path: string; updated_at?: Date | null } }) => {
      const exists = mockDokumentasiDb.some((item) => item.slot_urutan === data.slot_urutan);
      if (exists) {
        const err = new Error("Unique constraint failed") as Error & { code?: string };
        err.code = "P2002";
        throw err;
      }
      const created: MockDoc = {
        id: nextDocId++,
        slot_urutan: data.slot_urutan,
        foto_path: data.foto_path,
        updated_at: data.updated_at ?? new Date(),
      };
      mockDokumentasiDb.push(created);
      return created;
    },
    upsert: async ({ where, create, update }: { where: { slot_urutan: number }; create: { foto_path: string }; update: Partial<MockDoc> }) => {
      const idx = mockDokumentasiDb.findIndex((item) => item.slot_urutan === where.slot_urutan);
      if (idx !== -1) {
        mockDokumentasiDb[idx] = { ...mockDokumentasiDb[idx]!, ...update, updated_at: new Date() };
        return mockDokumentasiDb[idx]!;
      }
      const newItem: MockDoc = {
        id: nextDocId++,
        slot_urutan: where.slot_urutan,
        foto_path: create.foto_path,
        updated_at: new Date(),
      };
      mockDokumentasiDb.push(newItem);
      return newItem;
    },
    delete: async ({ where }: { where: { id: number } }) => {
      const idx = mockDokumentasiDb.findIndex((item) => item.id === where.id);
      if (idx === -1) {
        throw new Error("Record not found");
      }
      const [removed] = mockDokumentasiDb.splice(idx, 1);
      return removed!;
    },
  },
  $disconnect: async () => {},
};

const mockPrismaModule = Object.assign(mockPrismaInstance, {
  default: mockPrismaInstance,
  prisma: mockPrismaInstance,
  __esModule: true,
});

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
    return {
      deleteUploadedFile: async (p?: string | null) => {
        if (p) deletedPaths.push(p);
        return true;
      },
    };
  }
  if (request === "node:fs/promises" || request === "fs/promises") {
    const actualFs = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualFs,
      mkdir: async () => {},
      writeFile: async () => {},
      unlink: async () => {},
      stat: async () => ({ isFile: () => true, size: 1024 }),
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Tab Dokumentasi: Validasi, Backend Server & API Route Handler Suite (Dinamis)", async (t) => {
  await t.test("1. Validasi Zod: Ketentuan File Foto Dokumentasi & Slot Dinamis", async (st) => {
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
        size: 1024 * 1024,
        type: "image/png",
      });
      assert.equal(res.success, true);
    });

    await st.test("1.3 File > 1 MB ditolak dengan pesan 'Batas max file 1 MB'", () => {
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

    await st.test("1.4 Format file selain .jpg dan .png ditolak", () => {
      const res = validateDokumentasiFile({
        name: "dokumen.pdf",
        size: 100 * 1024,
        type: "application/pdf",
      });
      assert.equal(res.success, false);
    });

    await st.test("1.5 Validasi slot_urutan bersifat dinamis (menerima > 5, menolak <= 0 / > 32767)", () => {
      assert.equal(dokumentasiSlotSchema.safeParse(1).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(5).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(6).success, true);
      assert.equal(dokumentasiSlotSchema.safeParse(20).success, true);

      assert.equal(dokumentasiSlotSchema.safeParse(0).success, false);
      assert.equal(dokumentasiSlotSchema.safeParse(-1).success, false);
      assert.equal(dokumentasiSlotSchema.safeParse(32768).success, false);
    });
  });

  await t.test("2. Backend Server: Tanpa Auto-Reseed 5 Slot, Tambah/Update/Hapus Dinamis", async (st) => {
    const {
      getDokumentasiBerandaList,
      createNewDokumentasi,
      saveUploadedDokumentasi,
      deleteDokumentasiBeranda,
    } = await import("../src/server/layanan");

    await st.test("2.1 getDokumentasiBerandaList tidak melakukan auto-reseed 5 slot", async () => {
      const list = await getDokumentasiBerandaList();
      assert.equal(list.length, 3, "Harus mengembalikan tepat 3 baris aktual tanpa auto-upsert ke 5");
      assert.deepEqual(list.map((i) => i.slot_urutan), [1, 2, 3]);
    });

    await st.test("2.2 getDokumentasiBerandaList mengembalikan [] ketika database kosong", async () => {
      const backup = [...mockDokumentasiDb];
      mockDokumentasiDb = [];
      try {
        const list = await getDokumentasiBerandaList();
        assert.deepEqual(list, []);
      } finally {
        mockDokumentasiDb = backup;
      }
    });

    await st.test("2.3 saveUploadedDokumentasi menolak slot <= 0 dan menerima slot > 5", async () => {
      const dummyBuffer = Buffer.from("fake-image-bytes");
      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(0, dummyBuffer, "test.jpg");
        },
        /minimal 1/,
      );

      const savedSlot6 = await saveUploadedDokumentasi(6, dummyBuffer, "slot6.jpg");
      assert.equal(savedSlot6.slot_urutan, 6);
      assert.equal(savedSlot6.foto_path.startsWith("/uploads/dokumentasi/"), true);
    });

    await st.test("2.4 createNewDokumentasi mengisi slot_urutan otomatis MAX + 1", async () => {
      const created = await createNewDokumentasi(Buffer.from("new-photo"), "baru.png");
      assert.equal(created.slot_urutan, 7, "MAX saat ini 6 sehingga slot baru harus 7");
      assert.equal(created.foto_path.startsWith("/uploads/dokumentasi/"), true);
    });

    await st.test("2.5 deleteDokumentasiBeranda menghapus record dan memanggil cleanup file", async () => {
      const target = mockDokumentasiDb.find((d) => d.slot_urutan === 7);
      assert.ok(target);
      deletedPaths.length = 0;

      const deleted = await deleteDokumentasiBeranda({ id: target.id });
      assert.equal(deleted.id, target.id);
      assert.equal(mockDokumentasiDb.some((d) => d.id === target.id), false);
      assert.ok(deletedPaths.includes(target.foto_path));
    });

    await st.test("2.6 saveUploadedDokumentasi menolak berkas > 1 MB dan format invalid", async () => {
      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(1, Buffer.alloc(1024 * 1024 + 10), "large.jpg");
        },
        /Batas max file 1 MB/,
      );

      await assert.rejects(
        async () => {
          await saveUploadedDokumentasi(1, Buffer.from("pdf-data"), "laporan.pdf");
        },
        /Hanya file format \.jpg dan \.png yang diizinkan/,
      );
    });
  });

  await t.test("3. Route Handler: /api/bidan/layanan/dokumentasi (GET, POST create/update, DELETE)", async (st) => {
    const { GET, POST, DELETE } = await import(
      "../src/app/api/bidan/layanan/dokumentasi/route"
    );

    await st.test("3.1 GET mengembalikan daftar aktual saat ini", async () => {
      const res = await GET();
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.length, mockDokumentasiDb.length);
    });

    await st.test("3.2 POST & DELETE menolak unauthenticated (401) dan non-Bidan (403)", async () => {
      mockSessionModule = null;
      const fd = new FormData();
      fd.append("file", new File(["test"], "foto.jpg", { type: "image/jpeg" }));

      assert.equal(
        (await POST(new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", { method: "POST", body: fd }))).status,
        401,
      );
      assert.equal(
        (await DELETE(new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi?id=1", { method: "DELETE" }))).status,
        401,
      );

      mockSessionModule = "Meja Pendaftaran";
      const fd2 = new FormData();
      fd2.append("file", new File(["test"], "foto.jpg", { type: "image/jpeg" }));
      assert.equal(
        (await POST(new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", { method: "POST", body: fd2 }))).status,
        403,
      );
      assert.equal(
        (await DELETE(new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi?id=1", { method: "DELETE" }))).status,
        403,
      );
    });

    await st.test("3.3 POST menolak file > 1 MB dengan 'Batas max file 1 MB' (400)", async () => {
      mockSessionModule = "Bidan";
      const formData = new FormData();
      formData.append("slot_urutan", "2");
      formData.append("file", new File([new Uint8Array(1.2 * 1024 * 1024)], "foto_besar.jpg", { type: "image/jpeg" }));

      const res = await POST(
        new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
          method: "POST",
          body: formData,
        }),
      );
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error, "Batas max file 1 MB");
    });

    await st.test("3.4 POST tanpa slot_urutan menambah foto baru (201) lalu DELETE menghapusnya (200)", async () => {
      mockSessionModule = "Bidan";
      const formData = new FormData();
      formData.append("file", new File([new Uint8Array(200 * 1024)], "baru_kegiatan.png", { type: "image/png" }));

      const createRes = await POST(
        new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi", {
          method: "POST",
          body: formData,
        }),
      );
      assert.equal(createRes.status, 201);
      const createdJson = await createRes.json();
      assert.equal(createdJson.success, true);
      assert.equal(createdJson.data.slot_urutan, 7);

      const delRes = await DELETE(
        new NextRequest(
          `http://localhost:3000/api/bidan/layanan/dokumentasi?id=${createdJson.data.id}`,
          { method: "DELETE" },
        ),
      );
      assert.equal(delRes.status, 200);
      assert.equal(mockDokumentasiDb.some((d) => d.id === createdJson.data.id), false);

      // DELETE missing -> 404
      const missingRes = await DELETE(
        new NextRequest("http://localhost:3000/api/bidan/layanan/dokumentasi?id=999999", {
          method: "DELETE",
        }),
      );
      assert.equal(missingRes.status, 404);
    });
  });

  await t.test("4. Public Route Handler: /api/v1/landing/dokumentasi", async (st) => {
    const { GET } = await import("../src/app/api/v1/landing/dokumentasi/route");

    await st.test("4.1 GET /api/v1/landing/dokumentasi mengembalikan data publik tanpa auth", async () => {
      const res = await GET();
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(Array.isArray(json.data), true);
      assert.equal(json.data.length, mockDokumentasiDb.length);
    });
  });
});
