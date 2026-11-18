import "server-only";

import prisma from "@/lib/prisma";

export interface ActiveJadwalItem {
  id: number;
  hari: string;
  tanggalRaw: string; // YYYY-MM-DD
  tanggalFormatted: string; // e.g. "9 September 2026"
  jamBuka: string; // e.g. "08.00"
  jamTutup: string; // e.g. "12.00"
  jamOperasional: string; // e.g. "08.00 - 12.00 WIB"
  rw: string;
  isToday: boolean;
}

export interface BidanKontakData {
  namaBidan: string;
  noHp: string;
  noHpDisplay: string;
  whatsAppUrl: string;
  email: string;
  fotoProfil: string | null;
  alamat: string;
  rtRw: string;
}

interface JadwalPosyanduRow {
  id: number;
  hari: string;
  tanggal: Date;
  jam_buka: Date;
  jam_tutup: Date;
  rw: string;
  created_at: Date;
}

const BULAN_INDONESIA = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function formatDateISO(date: Date | string): string {
  if (typeof date === "string") {
    const trimmed = date.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }
  const d = typeof date === "string" ? new Date(date) : date;
  if (!d || isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatIndonesianDate(date: Date | string): string {
  const iso = formatDateISO(date);
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    const day = parseInt(parts[2], 10);
    const monthIndex = parseInt(parts[1], 10) - 1;
    const month = BULAN_INDONESIA[monthIndex] ?? "";
    const year = parts[0];
    return `${day} ${month} ${year}`;
  }
  return iso;
}

export function formatTimeString(
  timeInput: Date | string | unknown,
  fallback: string = "08.00"
): string {
  if (!timeInput) {
    return fallback;
  }

  if (timeInput instanceof Date) {
    if (isNaN(timeInput.getTime())) {
      return fallback;
    }
    const hours = String(timeInput.getUTCHours()).padStart(2, "0");
    const minutes = String(timeInput.getUTCMinutes()).padStart(2, "0");
    return `${hours}.${minutes}`;
  }

  if (typeof timeInput === "string") {
    const match = timeInput.match(/(\d{1,2})[:.](\d{2})/);
    if (match && match[1] && match[2]) {
      const h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      if (h >= 0 && h < 24 && m >= 0 && m < 60) {
        return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
      }
    }
  }

  return fallback;
}

function getTodayJakartaString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * §6.1.3 — Mengonversi nomor HP ke format internasional WhatsApp (62...)
 */
export function convertPhoneToWhatsAppUrl(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (!digits.startsWith("62")) {
    digits = "62" + digits;
  }
  return `https://wa.me/${digits}`;
}

/**
 * Format nomor telepon untuk tampilan rapi pada UI (+62 812-3456-7890 atau 0812-3456-7890)
 */
function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("62")) {
    const rest = digits.slice(2);
    if (rest.length >= 7) {
      return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
    }
    return `+62 ${rest}`;
  }
  if (digits.startsWith("0")) {
    if (digits.length >= 8) {
      return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
    }
    return digits;
  }
  return phone;
}

/**
 * §5.1, §5.2, §5.3, §5.4, §5.5 — Mengambil seluruh jadwal posyandu aktif:
 * - Filter: ("tanggal" + "jam_tutup") >= waktu sekarang Asia/Jakarta
 * - Pengurutan deterministik: ORDER BY "tanggal" ASC, "jam_buka" ASC, "created_at" ASC
 * - Evaluasi badge Hari Ini berdasarkan tanggal hari ini di Asia/Jakarta
 */
export async function getActiveJadwalPosyandu(): Promise<ActiveJadwalItem[]> {
  try {
    const rows = await prisma.$queryRaw<JadwalPosyanduRow[]>`
      SELECT id, hari, tanggal, jam_buka, jam_tutup, rw, created_at
      FROM "jadwal_posyandu"
      WHERE ("tanggal" + "jam_tutup") >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
      ORDER BY "tanggal" ASC, "jam_buka" ASC, "created_at" ASC
    `;

    const todayJakarta = getTodayJakartaString();

    return rows.map((r) => {
      const dateISO = formatDateISO(r.tanggal);
      const jamBuka = formatTimeString(r.jam_buka);
      const jamTutup = formatTimeString(r.jam_tutup);

      return {
        id: r.id,
        hari: String(r.hari),
        tanggalRaw: dateISO,
        tanggalFormatted: formatIndonesianDate(r.tanggal),
        jamBuka,
        jamTutup,
        jamOperasional: `${jamBuka} - ${jamTutup} WIB`,
        rw: r.rw,
        isToday: dateISO === todayJakarta,
      };
    });
  } catch (error) {
    console.error("Error querying active jadwal_posyandu:", error);
    return [];
  }
}

/**
 * §6.1.1, §6.1.5 — Mengambil data kontak Bidan canonical dari database:
 * - Data actual Bidan (no_hp & email NOT NULL)
 * - Format WhatsApp internasional & mailto
 */
export async function getBidanKontak(): Promise<BidanKontakData> {
  try {
    const bidan = await prisma.bidan.findFirst({
      select: {
        nama_bidan: true,
        no_hp: true,
        email: true,
        foto_profil: true,
        alamat: true,
        rt_rw: true,
      },
      orderBy: { id: "asc" },
    });

    if (bidan) {
      return {
        namaBidan: bidan.nama_bidan,
        noHp: bidan.no_hp,
        noHpDisplay: formatPhoneDisplay(bidan.no_hp),
        whatsAppUrl: convertPhoneToWhatsAppUrl(bidan.no_hp),
        email: bidan.email,
        fotoProfil: bidan.foto_profil,
        alamat: bidan.alamat,
        rtRw: bidan.rt_rw,
      };
    }
  } catch (error) {
    console.error("Error querying bidan contact:", error);
  }

  // Fallback if bidan table has not been initialized
  const defaultEmail = process.env.INITIAL_BIDAN_EMAIL || "bidan@sehat.id";
  const defaultHp = "081234567890";
  return {
    namaBidan: "Bidan Desa Majasari",
    noHp: defaultHp,
    noHpDisplay: formatPhoneDisplay(defaultHp),
    whatsAppUrl: convertPhoneToWhatsAppUrl(defaultHp),
    email: defaultEmail,
    fotoProfil: null,
    alamat: "-",
    rtRw: "-",
  };
}
