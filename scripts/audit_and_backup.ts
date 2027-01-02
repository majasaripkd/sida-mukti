import { Prisma, PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

function resolveDirectDatabaseUrl(): string | undefined {
  if (process.env.DIRECT_URL?.trim()) {
    return process.env.DIRECT_URL.trim();
  }
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) {
    return process.env.DATABASE_URL?.trim() || undefined;
  }
  const content = fs.readFileSync(envPath, "utf-8");
  let fallbackUrl: string | undefined;
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex < 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key === "DIRECT_URL" && value) {
      return value;
    }
    if (key === "DATABASE_URL" && value) {
      fallbackUrl = value;
    }
  }
  return process.env.DATABASE_URL?.trim() || fallbackUrl;
}

const resolvedDbUrl = resolveDirectDatabaseUrl();
const prisma = new PrismaClient(
  resolvedDbUrl ? { datasources: { db: { url: resolvedDbUrl } } } : undefined
);

// Seluruh 32 model aplikasi sesuai prisma/schema.prisma
const models = [
  "akun_modul",
  "alokasi_nomor_antrean",
  "antrean",
  "aturan_status_usia",
  "bidan",
  "counter_nomor_antrean",
  "dokumentasi_beranda",
  "event_sinkronisasi_antrean",
  "hasil_skrining",
  "jadwal_posyandu",
  "kader",
  "layanan_kesehatan",
  "log_aktivitas",
  "master_warga",
  "notifikasi",
  "profil_riwayat_skrining_warga",
  "public_display",
  "push_subscription",
  "riwayat_aturan_status_usia",
  "riwayat_bidan",
  "riwayat_pendaftaran",
  "riwayat_penugasan",
  "riwayat_perubahan_wilayah",
  "riwayat_status_medis",
  "sesi_public_display",
  "siklus_reproduksi",
  "snapshot_sasaran_bulanan",
  "status_sinkronisasi_antrean",
  "struktur_organisasi",
  "struktur_organisasi_kelompok",
  "wilayah_rt",
  "wilayah_rw",
] as const;

const PRISMA_MIGRATIONS_TABLE = "_prisma_migrations";
const CRITICAL_SEQUENCE_NAME = "nik_sementara_seq";

interface SequenceBackupEntry {
  schemaname: string;
  sequencename: string;
  data_type: string;
  start_value: string;
  min_value: string;
  max_value: string;
  increment_by: string;
  cycle: boolean;
  last_value: string | null;
  is_called: boolean;
}

interface TriggerBackupEntry {
  table_name: string;
  trigger_name: string;
  function_name: string;
  enabled: string;
  trigger_def: string;
}

interface FunctionBackupEntry {
  function_name: string;
  identity_args: string;
  function_def: string;
}

function safeStringify(data: unknown): string {
  return JSON.stringify(
    data,
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
    2
  );
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function writeFileAtomic(targetPath: string, content: string): void {
  const tempPath = `${targetPath}.tmp`;
  fs.writeFileSync(tempPath, content, "utf-8");
  fs.renameSync(tempPath, targetPath);
}

async function run() {
  console.log("=== MEMULAI AUDIT & BACKUP PENUH DATABASE OPERASIONAL (READ-ONLY) ===");
  const backupCreatedAt = new Date().toISOString();

  const snapshot = await prisma.$transaction(
    async (tx) => {
      // Pastikan seluruh pembacaan berada dalam snapshot titik waktu yang konsisten
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");

      const liveTables = await tx.$queryRaw<Array<{ table_name: string }>>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name;
      `;
      const liveTableNames = liveTables.map((t) => t.table_name);
      const knownTableSet = new Set<string>([...models, PRISMA_MIGRATIONS_TABLE]);
      const unexpectedTables = liveTableNames.filter((t) => !knownTableSet.has(t));
      if (unexpectedTables.length > 0) {
        console.warn(
          `[PERINGATAN] Ditemukan tabel tambahan di luar daftar statis: ${unexpectedTables.join(", ")}. Akan tetap dicadangkan.`
        );
      }

      const tableCounts: Record<string, number> = {};
      const tableData: Record<string, unknown[]> = {};

      // 1. Cadangkan seluruh 32 model Prisma
      for (const model of models) {
        const delegate = tx[model] as unknown as {
          count: () => Promise<number>;
          findMany: () => Promise<unknown[]>;
        };
        const expectedCount = await delegate.count();
        const rows = await delegate.findMany();
        if (rows.length !== expectedCount) {
          throw new Error(
            `Integritas backup gagal pada tabel [${model}]: count=${expectedCount}, dumped=${rows.length}`
          );
        }
        tableCounts[model] = rows.length;
        tableData[model] = rows;
        console.log(`[BACKUP] Tabel ${model}: ${rows.length} baris`);
      }

      // 2. Cadangkan tabel internal _prisma_migrations
      if (!liveTableNames.includes(PRISMA_MIGRATIONS_TABLE)) {
        throw new Error(`Tabel internal [${PRISMA_MIGRATIONS_TABLE}] tidak ditemukan di schema public!`);
      }
      const migrationsRows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT * FROM "public".${quoteIdent(PRISMA_MIGRATIONS_TABLE)} ORDER BY "started_at", "migration_name";`
      );
      tableCounts[PRISMA_MIGRATIONS_TABLE] = migrationsRows.length;
      tableData[PRISMA_MIGRATIONS_TABLE] = migrationsRows;
      console.log(`[BACKUP] Tabel ${PRISMA_MIGRATIONS_TABLE}: ${migrationsRows.length} baris`);

      // 3. Cadangkan tabel tambahan jika ada di schema public di masa depan
      for (const extraTable of unexpectedTables) {
        const extraRows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
          `SELECT * FROM "public".${quoteIdent(extraTable)};`
        );
        tableCounts[extraTable] = extraRows.length;
        tableData[extraTable] = extraRows;
        console.log(`[BACKUP] Tabel tambahan ${extraTable}: ${extraRows.length} baris`);
      }

      // 4. Cadangkan seluruh sequence di schema public beserta last_value & is_called
      const sequenceMetaRows = await tx.$queryRaw<
        Array<{
          schemaname: string;
          sequencename: string;
          data_type: string;
          start_value: string;
          min_value: string;
          max_value: string;
          increment_by: string;
          cycle: boolean;
          last_value: string | null;
        }>
      >`
        SELECT
          schemaname,
          sequencename,
          data_type::text,
          start_value::text,
          min_value::text,
          max_value::text,
          increment_by::text,
          cycle,
          last_value::text
        FROM pg_sequences
        WHERE schemaname = 'public'
        ORDER BY sequencename;
      `;

      const sequences: SequenceBackupEntry[] = [];
      for (const meta of sequenceMetaRows) {
        const stateRows = await tx.$queryRawUnsafe<
          Array<{ last_value: string; is_called: boolean }>
        >(
          `SELECT last_value::text AS last_value, is_called FROM "public".${quoteIdent(meta.sequencename)};`
        );
        const state = stateRows[0];
        sequences.push({
          ...meta,
          last_value: meta.last_value ?? state?.last_value ?? null,
          is_called: state?.is_called ?? false,
        });
      }

      const nikSeq = sequences.find((s) => s.sequencename === CRITICAL_SEQUENCE_NAME);
      if (!nikSeq) {
        throw new Error(`Sequence wajib [${CRITICAL_SEQUENCE_NAME}] tidak ditemukan di schema public!`);
      }
      console.log(
        `[BACKUP] Sequence: ${sequences.length} sequence (${CRITICAL_SEQUENCE_NAME}: last_value=${nikSeq.last_value}, is_called=${nikSeq.is_called})`
      );

      // 5. Cadangkan metadata trigger, fungsi, dan indeks non-sistem untuk referensi audit/restore
      const triggers = await tx.$queryRaw<TriggerBackupEntry[]>`
        SELECT
          c.relname AS table_name,
          t.tgname AS trigger_name,
          p.proname AS function_name,
          t.tgenabled::text AS enabled,
          pg_get_triggerdef(t.oid)::text AS trigger_def
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal AND n.nspname = 'public'
        ORDER BY c.relname, t.tgname;
      `;

      const functions = await tx.$queryRaw<FunctionBackupEntry[]>`
        SELECT
          p.proname AS function_name,
          pg_get_function_identity_arguments(p.oid)::text AS identity_args,
          pg_get_functiondef(p.oid)::text AS function_def
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        ORDER BY p.proname;
      `;

      return {
        liveTableCount: liveTableNames.length,
        tableCounts,
        tableData,
        sequences,
        nikSeq,
        triggers,
        functions,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      maxWait: 20_000,
      timeout: 120_000,
    }
  );

  // Simpan file cadangan secara atomik
  const backupDir = path.join(process.cwd(), "backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = backupCreatedAt.replace(/[:.]/g, "-");
  const totalRows = Object.values(snapshot.tableCounts).reduce((acc, n) => acc + n, 0);

  // 1. Khusus master_warga
  const masterWargaRows = snapshot.tableData["master_warga"] ?? [];
  const wargaBackupPath = path.join(backupDir, `backup_master_warga_${timestamp}.json`);
  writeFileAtomic(wargaBackupPath, safeStringify(masterWargaRows));
  console.log(
    `[SUKSES] Backup master_warga tersimpan di: ${wargaBackupPath} (${masterWargaRows.length} baris)`
  );

  // 2. Full backup seluruh tabel + _prisma_migrations + seluruh sequence + metadata trigger/fungsi
  const fullPayload = {
    meta: {
      created_at: backupCreatedAt,
      schema: "public",
      total_tables: snapshot.liveTableCount,
      total_rows: totalRows,
      total_sequences: snapshot.sequences.length,
      total_triggers: snapshot.triggers.length,
      total_functions: snapshot.functions.length,
      critical_sequence: {
        name: snapshot.nikSeq.sequencename,
        last_value: snapshot.nikSeq.last_value,
        is_called: snapshot.nikSeq.is_called,
      },
      table_counts: snapshot.tableCounts,
    },
    tables: snapshot.tableData,
    sequences: snapshot.sequences,
    triggers: snapshot.triggers,
    functions: snapshot.functions,
  };
  const fullBackupPath = path.join(backupDir, `backup_full_database_${timestamp}.json`);
  writeFileAtomic(fullBackupPath, safeStringify(fullPayload));
  console.log(
    `[SUKSES] Backup full database (${snapshot.liveTableCount} tabel, ${totalRows} baris, ${snapshot.sequences.length} sequence) tersimpan di: ${fullBackupPath}`
  );

  // 3. Perbarui audit_baseline.json
  const sequenceSummary: Record<string, { last_value: string | null; is_called: boolean }> = {};
  for (const seq of snapshot.sequences) {
    sequenceSummary[seq.sequencename] = {
      last_value: seq.last_value,
      is_called: seq.is_called,
    };
  }
  const auditBaseline = {
    created_at: backupCreatedAt,
    backup_file: path.basename(fullBackupPath),
    total_tables: snapshot.liveTableCount,
    total_rows: totalRows,
    table_counts: snapshot.tableCounts,
    sequences: sequenceSummary,
  };
  const auditBaselinePath = path.join(backupDir, "audit_baseline.json");
  writeFileAtomic(auditBaselinePath, safeStringify(auditBaseline));
  console.log(`[SUKSES] Baseline audit terbaru tersimpan di: ${auditBaselinePath}`);

  console.log("\nAudit & Backup penuh selesai dengan konsisten.");
}

run()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
