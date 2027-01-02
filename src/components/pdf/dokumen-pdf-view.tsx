"use client";

import React from "react";
import {
  IDENTITAS_INSTANSI,
  ALAMAT_INSTANSI,
  formatBarisTempatTanggalEkspor,
  formatTanggalEkspor,
  STANDAR_MARGIN_PDF,
  sanitizeNik,
  formatJenisKelaminPdf,
  isTugasKaderDokumen,
  isWargaBelumSkriningDokumen,
  isJadwalPosyanduDokumen,
  type DokumenPdfPosyandu,
} from "@/lib/pdf";

export interface DokumenPdfViewProps {
  dokumen: DokumenPdfPosyandu;
  className?: string;
  isPrintPreview?: boolean;
}

/**
 * Komponen Presentasi Visual Komposisi & Layout Dokumen PDF Posyandu
 * Mematuhi spesifikasi Dokumen Sumber _Global/06.md:
 * - §3.1 Urutan Elemen Bagian Atas:
 *   1. Identitas instansi (§3.2)
 *   2. Alamat instansi (§3.3)
 *   3. Garis pemisah (§3.4)
 *   4. Judul dokumen dinamis (§3.5)
 * - §3.2 Identitas Instansi: "POSYANDU SIDA MUKTI", besar, Roboto Bold, rata tengah.
 * - §3.3 Alamat Instansi: "Majasari, Bukateja, Purbalingga, 53382", di bawah identitas, rata tengah.
 * - §3.4 Garis Pemisah: di bawah alamat, pemisah identitas dan judul.
 * - §3.5 Judul Dokumen: dinamis, ukuran sedang, Roboto Bold, rata tengah.
 * - §4.1 Struktur Isi Utama: fleksibel (teks, daftar, tabel).
 * - §4.2 Ketentuan Tabel: border tunggal, tebal 1px, warna gelap, header tebal.
 * - §5.1 & §5.2 Informasi Ekspor: bagian bawah kanan, "Majasari, [Tanggal]", nama_bidan.
 */
export function DokumenPdfView({
  dokumen,
  className = "",
  isPrintPreview = false,
}: DokumenPdfViewProps) {
  const marginMm = STANDAR_MARGIN_PDF[dokumen.ukuran_kertas].top;
  const barisTempatTanggal = formatBarisTempatTanggalEkspor(dokumen.waktu_ekspor);
  const isTugasKader = isTugasKaderDokumen(dokumen);
  const isWargaBelumSkrining = isWargaBelumSkriningDokumen(dokumen);
  const isJadwalPosyandu = isJadwalPosyanduDokumen(dokumen);

  return (
    <div
      className={`font-sans bg-white text-gray-900 shadow-sm border border-gray-200 rounded-sm mx-auto transition-all ${className}`}
      style={{
        padding: `${marginMm}mm`,
        width: isPrintPreview
          ? dokumen.ukuran_kertas === "A4"
            ? "210mm"
            : "148mm"
          : "100%",
        minHeight: isPrintPreview
          ? dokumen.ukuran_kertas === "A4"
            ? "297mm"
            : "210mm"
          : "auto",
        boxSizing: "border-box",
        fontFamily: "'Roboto', sans-serif",
      }}
      data-testid="dokumen-pdf-container"
      data-ukuran-kertas={dokumen.ukuran_kertas}
    >
      {/* ─── §3.1 Urutan Elemen Bagian Atas ──────────────────────────────── */}

      {/* 1. Identitas Instansi (§3.2) */}
      <h1
        id="identitas-instansi"
        className="text-center font-bold uppercase tracking-wider"
        style={{
          fontFamily: "'Roboto', sans-serif",
          fontWeight: 700,
          fontSize: "18pt",
          lineHeight: 1.3,
          margin: "0 0 4px 0",
        }}
      >
        {IDENTITAS_INSTANSI}
      </h1>

      {/* 2. Alamat Instansi (§3.3) */}
      <p
        id="alamat-instansi"
        className="text-center text-gray-700"
        style={{
          fontFamily: "'Roboto', sans-serif",
          fontWeight: 400,
          fontSize: "10pt",
          margin: "0 0 10px 0",
        }}
      >
        {ALAMAT_INSTANSI}
      </p>

      {/* 3. Garis Pemisah (§3.4) */}
      <hr
        id="garis-pemisah"
        style={{
          border: "none",
          borderTop: "1.5px solid #1f2937",
          margin: "0 0 16px 0",
        }}
      />

      {/* 4. Judul Dokumen Dinamis (§3.5) */}
      <h2
        id="judul-dokumen"
        className="text-center font-bold"
        style={{
          fontFamily: "'Roboto', sans-serif",
          fontWeight: 700,
          fontSize: "13pt",
          lineHeight: 1.4,
          margin: isWargaBelumSkrining || isTugasKader || isJadwalPosyandu || dokumen.periode || dokumen.subjudul ? "0 0 6px 0" : "0 0 20px 0",
        }}
      >
        {dokumen.judul_dokumen}
      </h2>

      {isWargaBelumSkrining ? (
        <p
          id="subjudul-dokumen"
          className="text-center text-gray-700"
          style={{
            fontFamily: "'Roboto', sans-serif",
            fontWeight: 400,
            fontSize: "11pt",
            margin: "0 0 16px 0",
          }}
        >
          {dokumen.subjudul || "Semua RW"} |{" "}
          <span id="tempat-tanggal-ekspor">
            {formatTanggalEkspor(dokumen.waktu_ekspor)}
          </span>
        </p>
      ) : (
        <>
          {dokumen.subjudul && (
            <p
              id="subjudul-dokumen"
              className="text-center text-gray-700"
              style={{
                fontFamily: "'Roboto', sans-serif",
                fontWeight: 400,
                fontSize: "11pt",
                margin: "0 0 4px 0",
              }}
            >
              {dokumen.subjudul}
            </p>
          )}

          {/* 5. Periode Dokumen Dinamis */}
          {dokumen.periode && (
            <p
              id="periode-dokumen"
              className="text-center text-gray-700"
              style={{
                fontFamily: "'Roboto', sans-serif",
                fontWeight: 400,
                fontSize: "10pt",
                margin: isTugasKader ? "0 0 6px 0" : "0 0 16px 0",
              }}
            >
              {dokumen.periode}
            </p>
          )}

          {(isTugasKader || isJadwalPosyandu) && (
            <p
              id="tempat-tanggal-ekspor"
              className="text-center text-gray-700"
              style={{
                fontFamily: "'Roboto', sans-serif",
                fontWeight: 400,
                fontSize: "10pt",
                margin: "0 0 16px 0",
              }}
            >
              {formatTanggalEkspor(dokumen.waktu_ekspor)}
            </p>
          )}
        </>
      )}

      {/* ─── §4. Isi Utama Dokumen (§4.1 & §4.2) ─────────────────────────── */}
      <div id="isi-utama" className="my-4 text-justify leading-relaxed">
        {dokumen.isi_utama.tipe === "teks" && (
          <div className="space-y-3">
            {Array.isArray(dokumen.isi_utama.konten) ? (
              dokumen.isi_utama.konten.map((p, idx) => (
                <p key={idx} style={{ fontSize: "11pt", lineHeight: 1.6 }}>
                  {p}
                </p>
              ))
            ) : (
              <p style={{ fontSize: "11pt", lineHeight: 1.6 }}>
                {dokumen.isi_utama.konten}
              </p>
            )}
          </div>
        )}

        {dokumen.isi_utama.tipe === "daftar" && (
          <div>
            {dokumen.isi_utama.jenis === "nomor" ? (
              <ol className="list-decimal pl-6 space-y-1.5" style={{ fontSize: "11pt" }}>
                {dokumen.isi_utama.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ol>
            ) : (
              <ul className="list-disc pl-6 space-y-1.5" style={{ fontSize: "11pt" }}>
                {dokumen.isi_utama.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {dokumen.isi_utama.tipe === "tabel" && (
          <div className="overflow-x-auto my-3">
            <table
              className="w-full"
              style={{
                borderCollapse: "collapse",
                border: "1px solid #1f2937",
                fontSize: "10.5pt",
                tableLayout: "fixed",
              }}
            >
              {dokumen.isi_utama.headers.length === 3 && (
                <colgroup>
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "45%" }} />
                  <col style={{ width: "45%" }} />
                </colgroup>
              )}
              {dokumen.isi_utama.headers.length === 4 && (
                <colgroup>
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "34%" }} />
                  <col style={{ width: "34%" }} />
                  <col style={{ width: "24%" }} />
                </colgroup>
              )}
              {dokumen.isi_utama.headers.length === 5 && (
                <colgroup>
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "28%" }} />
                  <col style={{ width: "28%" }} />
                  <col style={{ width: "18%" }} />
                </colgroup>
              )}
              {dokumen.isi_utama.headers.length === 6 && (
                <colgroup>
                  <col style={{ width: "5.5%" }} />
                  <col style={{ width: "19.5%" }} />
                  <col style={{ width: "33.5%" }} />
                  <col style={{ width: "14.5%" }} />
                  <col style={{ width: "7.5%" }} />
                  <col style={{ width: "19.5%" }} />
                </colgroup>
              )}
              {dokumen.isi_utama.headers.length === 7 && (
                <colgroup>
                  <col style={{ width: "4.5%" }} />
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "27%" }} />
                  <col style={{ width: "12.5%" }} />
                  <col style={{ width: "7.5%" }} />
                  <col style={{ width: "12.5%" }} />
                  <col style={{ width: "18%" }} />
                </colgroup>
              )}
              {dokumen.isi_utama.headers.length === 9 && (
                <colgroup>
                  <col style={{ width: "4.5%" }} />
                  <col style={{ width: "21%" }} />
                  <col style={{ width: "14.5%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "9.5%" }} />
                  <col style={{ width: "14.5%" }} />
                  <col style={{ width: "9.5%" }} />
                  <col style={{ width: "10%" }} />
                </colgroup>
              )}
              <thead>
                <tr className="bg-gray-100">
                  {dokumen.isi_utama.headers.map((hdr, hIdx) => {
                    const colHdr = hdr?.trim().toUpperCase() || "";
                    const isNowrap =
                      colHdr === "NO" ||
                      colHdr === "NO." ||
                      colHdr === "NIK" ||
                      colHdr === "RT/RW" ||
                      colHdr === "DOMISILI" ||
                      colHdr === "NO. KK" ||
                      colHdr === "NO KK" ||
                      colHdr === "TGL. LAHIR" ||
                      colHdr === "TGL LAHIR" ||
                      colHdr === "TANGGAL LAHIR";
                    return (
                      <th
                        key={hIdx}
                        className="font-bold text-gray-900"
                        style={{
                          border: "1px solid #1f2937",
                          padding: "6px 5px",
                          fontWeight: 700,
                          textAlign: "center",
                          verticalAlign: "middle",
                          backgroundColor: "#e5e7eb",
                          whiteSpace: isNowrap ? "nowrap" : "normal",
                          wordBreak: "break-word",
                          overflowWrap: "break-word",
                        }}
                      >
                        {hdr}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {dokumen.isi_utama.rows.map((row, rIdx) => (
                  <tr key={rIdx} className={rIdx % 2 === 1 ? "bg-gray-50/40" : ""}>
                    {row.map((cell, cIdx) => {
                      const colHeader = (dokumen.isi_utama.tipe === "tabel" && dokumen.isi_utama.headers[cIdx]?.trim().toUpperCase()) || "";
                      const isNikCol = colHeader === "NIK";
                      const isJkCol = colHeader === "JENIS KELAMIN" || colHeader === "JK";
                      const displayCell = isNikCol
                        ? sanitizeNik(cell)
                        : isJkCol
                          ? formatJenisKelaminPdf(cell)
                          : cell;
                      const align = isTugasKader
                        ? "center"
                        : (dokumen.isi_utama.tipe === "tabel" ? dokumen.isi_utama.alignCols?.[cIdx] || "center" : "center");
                      const isNamaCol = colHeader === "NAMA" || colHeader === "NAMA WARGA";
                      const isCompactNowrap =
                        colHeader === "NO" ||
                        colHeader === "NO." ||
                        colHeader === "RT/RW" ||
                        colHeader === "NIK" ||
                        colHeader === "NO. KK" ||
                        colHeader === "NO KK";
                      return (
                        <td
                          key={cIdx}
                          style={{
                            border: "1px solid #1f2937",
                            padding: "5px 5px",
                            textAlign: align,
                            verticalAlign: "middle",
                            whiteSpace: isCompactNowrap ? "nowrap" : "normal",
                            fontVariantNumeric: !isNamaCol ? "tabular-nums" : "normal",
                            wordBreak: "break-word",
                            overflowWrap: "break-word",
                          }}
                        >
                          {displayCell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── §5. Informasi Tempat, Tanggal, dan Nama Bidan (§5.1 & §5.2) ─── */}
      {!isTugasKader && !isWargaBelumSkrining && !isJadwalPosyandu && (
        <div
          id="informasi-ekspor-container"
          className="mt-8 flex justify-end"
          style={{
            marginTop: "28px",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <div
            className="text-left"
            style={{
              minWidth: "220px",
            }}
          >
            {/* Baris tempat dan tanggal ekspor: “Majasari, [Tanggal menyesuaikan waktu ekspor]” */}
            <div
              id="tempat-tanggal-ekspor"
              className="text-gray-900"
              style={{ fontSize: "10.5pt", marginBottom: "50px" }}
            >
              {barisTempatTanggal}
            </div>

            {/* nama_bidan dinamis mengikuti data bidan yang tersedia pada sistem */}
            <div
              id="nama-bidan-ekspor"
              className="font-bold text-gray-900 inline-block"
              style={{
                fontSize: "10.5pt",
                fontWeight: 700,
                borderBottom: "1px solid #1f2937",
                paddingBottom: "2px",
              }}
            >
              {dokumen.nama_bidan}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
