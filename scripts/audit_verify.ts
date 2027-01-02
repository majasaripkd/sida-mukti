import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

// Explicitly connect to operational database
const envProd = dotenv.parse(fs.readFileSync(".env", "utf-8"));
const prismaProd = new PrismaClient({
  datasources: {
    db: {
      url: envProd.DIRECT_URL || envProd.DATABASE_URL,
    },
  },
});

const models = [
  "akun_modul",
  "notifikasi",
  "bidan",
  "master_warga",
  "antrean",
  "counter_nomor_antrean",
  "alokasi_nomor_antrean",
  "status_sinkronisasi_antrean",
  "event_sinkronisasi_antrean",
  "sesi_public_display",
  "public_display",
  "riwayat_pendaftaran",
  "siklus_reproduksi",
  "hasil_skrining",
  "snapshot_sasaran_bulanan",
  "kader",
  "struktur_organisasi",
  "struktur_organisasi_kelompok",
  "riwayat_penugasan",
  "jadwal_posyandu",
  "log_aktivitas",
  "layanan_kesehatan",
  "dokumentasi_beranda",
  "push_subscription",
] as const;

async function run() {
  console.log("=== MEMULAI AUDIT AKHIR PENGHITUNGAN DATABASE OPERASIONAL ===");

  const baselinePath = path.join(process.cwd(), "backups", "audit_baseline.json");
  if (!fs.existsSync(baselinePath)) {
    throw new Error("Baseline audit tidak ditemukan!");
  }
  const baseline: Record<string, number> = JSON.parse(fs.readFileSync(baselinePath, "utf-8"));

  const comparison: Array<{
    table: string;
    before: number;
    after: number;
    status: string;
  }> = [];

  let allMatch = true;

  for (const model of models) {
    const beforeCount = baseline[model] ?? -1;
    const delegate = prismaProd[model] as unknown as { count: () => Promise<number> };
    const afterCount = await delegate.count();

    const isMatch = beforeCount === afterCount;
    if (!isMatch) {
      allMatch = false;
    }

    comparison.push({
      table: model,
      before: beforeCount,
      after: afterCount,
      status: isMatch ? "Cocok / Aman 100%" : "TIDAK COCOK",
    });
  }

  console.log("\n| Nama Tabel | Jumlah Data Sebelum | Jumlah Data Sesudah | Status Keamanan |");
  console.log("| :--- | :--- | :--- | :--- |");
  for (const row of comparison) {
    console.log(`| ${row.table} | ${row.before} | ${row.after} | ${row.status} |`);
  }

  console.log(`\nStatus Seluruh Tabel: ${allMatch ? "SEMUA COCOK / AMAN 100%" : "ADA PERBEDAAN DATA!"}`);

  if (!allMatch) {
    process.exit(1);
  }
}

run()
  .catch((err) => {
    console.error("Audit error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prismaProd.$disconnect();
  });
