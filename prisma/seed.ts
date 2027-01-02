import { PrismaClient, hari_operasional } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

interface CanonicalAccountInput {
  nama_modul: string;
  email_modul: string;
  password: string;
}

function getRequiredEnvironmentVariable(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `Variabel environment wajib belum disetel untuk seed: ${name}. ` +
        "Setel kredensial kuat melalui file .env / environment sebelum menjalankan seed.",
    );
  }

  return value;
}

function getCanonicalAccounts(): readonly CanonicalAccountInput[] {
  return [
    {
      nama_modul: "Bidan",
      email_modul: getRequiredEnvironmentVariable("INITIAL_BIDAN_EMAIL"),
      password: getRequiredEnvironmentVariable("INITIAL_BIDAN_PASSWORD"),
    },
    {
      nama_modul: "Meja Pendaftaran",
      email_modul: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_PENDAFTARAN_EMAIL",
      ),
      password: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_PENDAFTARAN_PASSWORD",
      ),
    },
    {
      nama_modul: "Meja Kluster 2",
      email_modul: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_KLUSTER_2_EMAIL",
      ),
      password: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_KLUSTER_2_PASSWORD",
      ),
    },
    {
      nama_modul: "Meja Kluster 3",
      email_modul: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_KLUSTER_3_EMAIL",
      ),
      password: getRequiredEnvironmentVariable(
        "INITIAL_MEJA_KLUSTER_3_PASSWORD",
      ),
    },
  ];
}

function assertUniqueEmails(accounts: readonly CanonicalAccountInput[]): void {
  const emails = accounts.map(({ email_modul }) => email_modul);

  if (new Set(emails).size !== emails.length) {
    throw new Error("Canonical module-account emails must be unique.");
  }
}

// ─── Layanan Kesehatan Canonical Data (§14.2) ─────────────────────────────────
//
// Initial setup wajib memastikan tepat satu record untuk masing-masing dari
// empat nilai kategori_layanan canonical.
// Proses bersifat idempotent: update{} memastikan record existing tidak diubah
// saat re-seed, sehingga tidak ada record hilang atau duplikat.
const CANONICAL_LAYANAN_KESEHATAN = [
  {
    kategori_layanan: "KESEHATAN_IBU_DAN_ANAK" as const,
    judul_layanan: "Kesehatan Ibu & Anak",
    deskripsi_layanan:
      "Layanan pemeriksaan kesehatan ibu hamil, ibu nifas, ibu menyusui, bayi, balita, dan anak prasekolah di posyandu.",
  },
  {
    kategori_layanan: "LAYANAN_IMUNISASI_DASAR" as const,
    judul_layanan: "Imunisasi Dasar",
    deskripsi_layanan:
      "Layanan imunisasi dasar lengkap bagi bayi dan balita sesuai jadwal imunisasi nasional untuk mencegah penyakit berbahaya.",
  },
  {
    kategori_layanan: "SKRINING_KESEHATAN_USIA_PRODUKTIF" as const,
    judul_layanan: "Skrining Usia Produktif",
    deskripsi_layanan:
      "Skrining kesehatan rutin bagi remaja dan dewasa usia produktif untuk deteksi dini penyakit tidak menular dan gangguan kesehatan jiwa.",
  },
  {
    kategori_layanan: "KESEHATAN_LANSIA" as const,
    judul_layanan: "Kesehatan Lansia",
    deskripsi_layanan:
      "Layanan pemantauan kesehatan, skrining, dan edukasi kesehatan bagi warga lanjut usia agar tetap sehat dan aktif.",
  },
];

// ─── Bidan Canonical Profile (§8 & §8.12) ──────────────────────────────────
//
// Tabel bidan wajib memiliki tepat satu record Bidan canonical yang menjadi
// pasangan sinkronisasi dengan akun_modul bernama "Bidan".
// Idempotent: upsert berdasarkan email.
const CANONICAL_BIDAN = {
  nik: "3303010101850001",
  nama_bidan: "Bidan Desa Majasari, A.Md.Keb",
  tanggal_lahir: new Date("1985-05-15"),
  alamat:
    "Jl. Purbalingga - Klampok, Perumahan Majasari, Majasari, Bukateja, Purbalingga, 53382",
  rt_rw: "01/05",
  no_hp: "081234567890",
  email: getRequiredEnvironmentVariable("INITIAL_BIDAN_EMAIL"),
};

// ─── Dokumentasi Beranda Canonical Slots (§15.2) ──────────────────────────────
//
// Initial setup wajib memastikan tepat satu record untuk slot_urutan 1, 2, 3.
// Proses bersifat idempotent: update{} memastikan foto yang telah diupload Bidan tidak
// di-overwrite saat re-seed.
const CANONICAL_DOKUMENTASI_BERANDA = [
  { slot_urutan: 1, foto_path: "/dokumentasi/placeholder-1.jpg" },
  { slot_urutan: 2, foto_path: "/dokumentasi/placeholder-2.jpg" },
  { slot_urutan: 3, foto_path: "/dokumentasi/placeholder-3.jpg" },
  { slot_urutan: 4, foto_path: "/dokumentasi/placeholder-4.jpg" },
  { slot_urutan: 5, foto_path: "/dokumentasi/placeholder-5.jpg" },
] as const;

async function main(): Promise<void> {
  const accounts = getCanonicalAccounts();

  assertUniqueEmails(accounts);

  const accountsWithPasswordHash = await Promise.all(
    accounts.map(async (account) => ({
      ...account,
      password: await bcrypt.hash(account.password, 12),
    })),
  );

  // ── Provisioning akun_modul canonical (§9.6) ──────────────────────────────
  // Tepat empat record: Bidan, Meja Pendaftaran, Meja Kluster 2, Meja Kluster 3.
  // Idempotent via upsert; password awal disimpan hanya dalam bentuk hash bcryptjs.
  await prisma.$transaction(
    accountsWithPasswordHash.map((account) =>
      prisma.akun_modul.upsert({
        where: { nama_modul: account.nama_modul },
        update: {},
        create: {
          nama_modul: account.nama_modul,
          email_modul: account.email_modul,
          password: account.password,
        },
      }),
    ),
  );

  // ── Provisioning bidan canonical profile (§8, §8.12) ─────────────────────
  // Wajib tepat 1 record canonical yang tersinkronisasi dengan akun_modul Bidan.
  await prisma.bidan.upsert({
    where: { email: CANONICAL_BIDAN.email },
    update: {},
    create: {
      nik: CANONICAL_BIDAN.nik,
      nama_bidan: CANONICAL_BIDAN.nama_bidan,
      tanggal_lahir: CANONICAL_BIDAN.tanggal_lahir,
      alamat: CANONICAL_BIDAN.alamat,
      rt_rw: CANONICAL_BIDAN.rt_rw,
      no_hp: CANONICAL_BIDAN.no_hp,
      email: CANONICAL_BIDAN.email,
    },
  });

  // ── Provisioning layanan_kesehatan canonical (§14.2) ──────────────────────
  // Tepat satu record untuk masing-masing empat nilai kategori_layanan canonical.
  // Idempotent: update{} memastikan teks layanan yang telah disunting Bidan
  // tidak di-overwrite saat re-seed.
  await prisma.$transaction(
    CANONICAL_LAYANAN_KESEHATAN.map((layanan) =>
      prisma.layanan_kesehatan.upsert({
        where: { kategori_layanan: layanan.kategori_layanan },
        update: {},
        create: {
          kategori_layanan: layanan.kategori_layanan,
          judul_layanan: layanan.judul_layanan,
          deskripsi_layanan: layanan.deskripsi_layanan,
        },
      }),
    ),
  );

  // ── Provisioning dokumentasi_beranda canonical slots (§15.2) ──────────────
  // Tepat satu record untuk slot_urutan 1, 2, 3.
  // Idempotent: update{} memastikan foto yang telah diupload Bidan tidak
  // di-overwrite saat re-seed.
  await prisma.$transaction(
    CANONICAL_DOKUMENTASI_BERANDA.map((slot) =>
      prisma.dokumentasi_beranda.upsert({
        where: { slot_urutan: slot.slot_urutan },
        update: {},
        create: {
          slot_urutan: slot.slot_urutan,
          foto_path: slot.foto_path,
        },
      }),
    ),
  );

  // ── Provisioning wilayah_rw & wilayah_rt awal (idempoten) ─────────────────
  const defaultRws = ["01", "02", "03", "04", "05"] as const;
  for (let i = 0; i < defaultRws.length; i += 1) {
    const kodeRw = defaultRws[i]!;
    await prisma.wilayah_rw.upsert({
      where: { kode_rw: kodeRw },
      update: {},
      create: {
        kode_rw: kodeRw,
        label: `RW ${kodeRw}`,
        urutan: i + 1,
        is_active: true,
        updated_by: "Sistem (Seed Awal)",
      },
    });
  }

  // Pastikan seluruh pasangan RT/RW eksisting tercatat pada wilayah_rw & wilayah_rt
  const [wargaRt, kaderRt, bidanRt, riwayatRt, snapshotRt, jadwalRw] =
    await Promise.all([
      prisma.master_warga.findMany({ distinct: ["rt_rw"], select: { rt_rw: true } }),
      prisma.kader.findMany({ distinct: ["rt_rw"], select: { rt_rw: true } }),
      prisma.bidan.findMany({ distinct: ["rt_rw"], select: { rt_rw: true } }),
      prisma.riwayat_pendaftaran.findMany({
        distinct: ["rt_rw_saat_daftar"],
        select: { rt_rw_saat_daftar: true },
      }),
      prisma.snapshot_sasaran_bulanan.findMany({
        distinct: ["rt_rw_snapshot"],
        select: { rt_rw_snapshot: true },
      }),
      prisma.jadwal_posyandu.findMany({ distinct: ["rw"], select: { rw: true } }),
    ]);

  const rtRwPairs = new Set<string>();
  const rwCodes = new Set<string>(defaultRws);

  const registerPair = (raw?: string | null) => {
    if (!raw) return;
    const trimmed = raw.trim();
    const pairMatch = trimmed.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
    if (pairMatch?.[1] && pairMatch?.[2]) {
      const rt = pairMatch[1].padStart(2, "0");
      const rw = pairMatch[2].padStart(2, "0");
      if (/^(0[1-9]|[1-9]\d)$/.test(rt) && /^(0[1-9]|[1-9]\d)$/.test(rw)) {
        rwCodes.add(rw);
        rtRwPairs.add(`${rt}/${rw}`);
      }
      return;
    }
    if (/^\d{1,2}$/.test(trimmed)) {
      const rw = trimmed.padStart(2, "0");
      if (/^(0[1-9]|[1-9]\d)$/.test(rw)) rwCodes.add(rw);
    }
  };

  wargaRt.forEach((r) => registerPair(r.rt_rw));
  kaderRt.forEach((r) => registerPair(r.rt_rw));
  bidanRt.forEach((r) => registerPair(r.rt_rw));
  riwayatRt.forEach((r) => registerPair(r.rt_rw_saat_daftar));
  snapshotRt.forEach((r) => registerPair(r.rt_rw_snapshot));
  jadwalRw.forEach((r) => registerPair(r.rw));

  const rwIdByCode = new Map<string, number>();
  for (const kodeRw of Array.from(rwCodes).sort((a, b) => Number(a) - Number(b))) {
    const rwRecord = await prisma.wilayah_rw.upsert({
      where: { kode_rw: kodeRw },
      update: {},
      create: {
        kode_rw: kodeRw,
        label: `RW ${kodeRw}`,
        urutan: Number.parseInt(kodeRw, 10) || 1,
        is_active: true,
        updated_by: "Sistem (Seed Eksisting)",
      },
    });
    rwIdByCode.set(kodeRw, rwRecord.id);
  }

  for (const pair of Array.from(rtRwPairs).sort()) {
    const [kodeRt, kodeRw] = pair.split("/");
    if (!kodeRt || !kodeRw) continue;
    const rwId = rwIdByCode.get(kodeRw);
    if (!rwId) continue;
    await prisma.wilayah_rt.upsert({
      where: { kode_rw_kode_rt: { kode_rw: kodeRw, kode_rt: kodeRt } },
      update: {},
      create: {
        rw_id: rwId,
        kode_rw: kodeRw,
        kode_rt: kodeRt,
        is_active: true,
        updated_by: "Sistem (Seed Eksisting)",
      },
    });
  }

  // ── Provisioning jadwal_posyandu contoh (§12, §12.3) ──────────────────────
  // Jika tabel jadwal_posyandu masih kosong, tambahkan agenda mendatang agar
  // section Jadwal Posyandu dan Sticky Action Bar dapat diverifikasi end-to-end.
  const existingJadwalCount = await prisma.jadwal_posyandu.count();
  if (existingJadwalCount === 0) {
    const getJakartaDateAndDay = (offsetDays: number) => {
      const target = new Date();
      target.setUTCHours(12, 0, 0, 0);
      target.setUTCDate(target.getUTCDate() + offsetDays);
      const ymd = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(target);
      const weekdayId = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
      })
        .format(target)
        .toUpperCase();
      const HARI_MAP: Record<string, hari_operasional> = {
        SENIN: hari_operasional.SENIN,
        SELASA: hari_operasional.SELASA,
        RABU: hari_operasional.RABU,
        KAMIS: hari_operasional.KAMIS,
        JUMAT: hari_operasional.JUMAT,
        SABTU: hari_operasional.SABTU,
        MINGGU: hari_operasional.MINGGU,
      };
      return {
        tanggal: new Date(`${ymd}T00:00:00.000Z`),
        hari: HARI_MAP[weekdayId] ?? hari_operasional.RABU,
      };
    };

    const j1 = getJakartaDateAndDay(0);
    const j2 = getJakartaDateAndDay(3);
    const j3 = getJakartaDateAndDay(7);

    await prisma.jadwal_posyandu.createMany({
      data: [
        {
          hari: j1.hari,
          tanggal: j1.tanggal,
          jam_buka: new Date("1970-01-01T08:00:00Z"),
          jam_tutup: new Date("1970-01-01T12:00:00Z"),
          rw: "01",
        },
        {
          hari: j2.hari,
          tanggal: j2.tanggal,
          jam_buka: new Date("1970-01-01T08:30:00Z"),
          jam_tutup: new Date("1970-01-01T11:30:00Z"),
          rw: "02",
        },
        {
          hari: j3.hari,
          tanggal: j3.tanggal,
          jam_buka: new Date("1970-01-01T08:00:00Z"),
          jam_tutup: new Date("1970-01-01T11:00:00Z"),
          rw: "03",
        },
      ],
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
