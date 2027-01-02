import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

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

function safeStringify(data: unknown): string {
  return JSON.stringify(
    data,
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
    2
  );
}

async function run() {
  console.log("=== MEMULAI AUDIT TABEL DATABASE OPERASIONAL ===");
  const auditResults: Record<string, number> = {};

  for (const model of models) {
    try {
      const delegate = prisma[model] as unknown as { count: () => Promise<number> };
      const count = await delegate.count();
      auditResults[model] = count;
      console.log(`Table [${model}]: ${count} baris`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Gagal menghitung table [${model}]:`, message);
      auditResults[model] = -1;
    }
  }

  // Backup data warga
  console.log("\n=== MEMBUAT CADANGAN (BACKUP) DATA WARGA & DATABASE ===");
  const backupDir = path.join(process.cwd(), "backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  
  // 1. Khusus Master Warga (sesuai instruksi poin 1)
  const masterWargaData = await prisma.master_warga.findMany();
  const wargaBackupPath = path.join(backupDir, `backup_master_warga_${timestamp}.json`);
  fs.writeFileSync(wargaBackupPath, safeStringify(masterWargaData), "utf-8");
  console.log(`[SUKSES] Backup Master Warga tersimpan di: ${wargaBackupPath} (${masterWargaData.length} records)`);

  // 2. Full dump semua 24 model untuk garansi keamanan absolut
  const fullBackup: Record<string, unknown[]> = {};
  for (const model of models) {
    try {
      const delegate = prisma[model] as unknown as { findMany: () => Promise<unknown[]> };
      const rows = await delegate.findMany();
      fullBackup[model] = rows;
      console.log(`[BACKUP DUMP] Model ${model}: ${rows.length} rows`);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn(`Warning reading ${model}:`, message);
    }
  }
  const fullBackupPath = path.join(backupDir, `backup_full_database_${timestamp}.json`);
  fs.writeFileSync(fullBackupPath, safeStringify(fullBackup), "utf-8");
  console.log(`[SUKSES] Backup Full Database tersimpan di: ${fullBackupPath}`);

  // Simpan baseline audit
  const auditBaselinePath = path.join(backupDir, `audit_baseline.json`);
  fs.writeFileSync(auditBaselinePath, safeStringify(auditResults), "utf-8");
  console.log(`[SUKSES] Baseline audit tersimpan di: ${auditBaselinePath}`);

  console.log("\nAudit & Backup selesai dengan sempurna.");
}

run()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
