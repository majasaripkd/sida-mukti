import { getCalendarDateInJakarta } from "@/lib/usia";

function toJakartaUtcDayMs(date: Date): number {
  const { year, month, day } = getCalendarDateInJakarta(date);
  return Date.UTC(year, month - 1, day);
}

export function hitungSelisihMinggu(
  tanggalKunjunganPertama: Date,
  tanggalKunjunganSaatIni: Date
): number {
  const diffTime = Math.abs(
    toJakartaUtcDayMs(tanggalKunjunganSaatIni) - toJakartaUtcDayMs(tanggalKunjunganPertama)
  );
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return Math.floor(diffDays / 7);
}

export function hitungUsiaKehamilanSaatIni(
  usiaKehamilanAwal: number,
  tanggalKunjunganPertama: Date,
  tanggalKunjunganSaatIni: Date
): number {
  const firstDayMs = toJakartaUtcDayMs(tanggalKunjunganPertama);
  const currentDayMs = toJakartaUtcDayMs(tanggalKunjunganSaatIni);
  if (currentDayMs < firstDayMs) {
    // Apabila tanggal kunjungan saat ini lebih awal, selisih minggu dianggap 0,
    // (validasi kronologi di sisi form akan mengunci dan memunculkan error, lihat Scope 22)
    return usiaKehamilanAwal;
  }

  const diffDays = Math.floor((currentDayMs - firstDayMs) / (1000 * 60 * 60 * 24));
  const selisihMinggu = Math.floor(diffDays / 7);

  return usiaKehamilanAwal + selisihMinggu;
}
