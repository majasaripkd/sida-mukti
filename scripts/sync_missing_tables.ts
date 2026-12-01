import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as fs from "fs";

const envTest = dotenv.parse(fs.readFileSync(".env.test", "utf-8"));

const prismaTest = new PrismaClient({
  datasources: { db: { url: envTest.DIRECT_URL } },
});

const includeMain = process.argv.includes("--with-main");
const envProd = includeMain ? dotenv.parse(fs.readFileSync(".env", "utf-8")) : null;
const prismaProd = envProd
  ? new PrismaClient({
      datasources: { db: { url: envProd.DIRECT_URL || envProd.DATABASE_URL } },
    })
  : null;

async function syncStrukturOrganisasiKelompok(client: PrismaClient, targetLabel: string) {
  console.log(`Membuat tabel struktur_organisasi_kelompok di ${targetLabel} (aditif)...`);
  await client.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "struktur_organisasi_kelompok" (
      "id" SERIAL NOT NULL,
      "kategori_organisasi" VARCHAR(20) NOT NULL,
      "kelompok_pokja" VARCHAR(100) NOT NULL,
      "urutan_kelompok" INTEGER NOT NULL DEFAULT 1,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3),
      CONSTRAINT "struktur_organisasi_kelompok_pkey" PRIMARY KEY ("id")
    );
  `);
  await client.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "struktur_organisasi_kelompok_kategori_kelompok_key"
      ON "struktur_organisasi_kelompok"("kategori_organisasi", "kelompok_pokja");
  `);
  console.log(`Tabel struktur_organisasi_kelompok siap di ${targetLabel}.`);
}

async function main() {
  console.log("Membuat tabel notifikasi di sida_mukti_test...");
  await prismaTest.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "notifikasi" (
      "id" SERIAL PRIMARY KEY,
      "isi_notifikasi" TEXT NOT NULL,
      "akun_modul_id" INTEGER NOT NULL REFERENCES "akun_modul"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
      "status_baca" BOOLEAN NOT NULL DEFAULT false,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log("Tabel notifikasi berhasil dibuat di sida_mukti_test.");

  console.log("Membuat tabel struktur_organisasi di sida_mukti_test...");
  await prismaTest.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "struktur_organisasi" (
      "id" SERIAL PRIMARY KEY,
      "kategori_organisasi" VARCHAR(20) NOT NULL,
      "kelompok_pokja" VARCHAR(100) NOT NULL,
      "nama_anggota" VARCHAR(100) NOT NULL,
      "jabatan" VARCHAR(50) NOT NULL,
      "is_bidan" BOOLEAN NOT NULL DEFAULT false,
      "urutan_tampil" INTEGER NOT NULL DEFAULT 1,
      "foto_profil" VARCHAR(255),
      "nik" VARCHAR(16),
      "no_hp" VARCHAR(15),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3)
    );
  `);
  console.log("Tabel struktur_organisasi berhasil dibuat di sida_mukti_test.");

  await syncStrukturOrganisasiKelompok(prismaTest, "sida_mukti_test");

  if (prismaProd) {
    await syncStrukturOrganisasiKelompok(prismaProd, "database utama");
  } else {
    console.log(
      "Database utama dilewati (jalankan dengan --with-main untuk membuat tabel pendamping di database utama).",
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (prismaProd) {
      await prismaProd.$disconnect();
    }
    await prismaTest.$disconnect();
  });
