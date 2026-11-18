export function hitungSelisihMinggu(
  tanggalKunjunganPertama: Date,
  tanggalKunjunganSaatIni: Date
): number {
  const diffTime = Math.abs(tanggalKunjunganSaatIni.getTime() - tanggalKunjunganPertama.getTime());
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return Math.floor(diffDays / 7);
}

export function hitungUsiaKehamilanSaatIni(
  usiaKehamilanAwal: number,
  tanggalKunjunganPertama: Date,
  tanggalKunjunganSaatIni: Date
): number {
  if (tanggalKunjunganSaatIni < tanggalKunjunganPertama) {
    // Apabila tanggal kunjungan saat ini lebih awal, selisih minggu dianggap 0,
    // (validasi kronologi di sisi form akan mengunci dan memunculkan error, lihat Scope 22)
    return usiaKehamilanAwal;
  }

  const diffTime = tanggalKunjunganSaatIni.getTime() - tanggalKunjunganPertama.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const selisihMinggu = Math.floor(diffDays / 7);

  return usiaKehamilanAwal + selisihMinggu;
}
