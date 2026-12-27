import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Perbaikan Visual Terisolasi Kartu Riwayat Skrining Kluster 3", async (t) => {
  const k3Path = path.resolve(process.cwd(), "src/components/kluster-3/riwayat-skrining-container.tsx");
  const k2Path = path.resolve(process.cwd(), "src/components/kluster-2/riwayat-skrining-container.tsx");

  assert.ok(fs.existsSync(k3Path), "File container Kluster 3 harus ada");
  assert.ok(fs.existsSync(k2Path), "File container Kluster 2 harus ada");

  const k3Content = fs.readFileSync(k3Path, "utf-8");
  const k2Content = fs.readFileSync(k2Path, "utf-8");

  await t.test("1. NIK ditampilkan di bawah nama warga dengan gaya yang sama persis seperti Kluster 2", () => {
    // Di Kluster 2: <p className="font-mono text-xs text-gray-500">{item.nik}</p>
    assert.ok(
      k2Content.includes('<p className="font-mono text-xs text-gray-500">{item.nik}</p>'),
      "Kluster 2 harus memiliki format NIK font-mono text-xs text-gray-500"
    );
    assert.ok(
      k3Content.includes('<p className="font-mono text-xs text-gray-500">{item.nik}</p>'),
      "Kluster 3 harus menampilkan NIK di bawah nama dengan format font-mono text-xs text-gray-500"
    );
  });

  await t.test("2. Informasi detail kartu tersusun dalam 3 baris: Form, Tgl Kunjungan, Waktu Selesai", () => {
    // Baris 1: Form
    assert.ok(
      k3Content.includes('<span className="text-gray-400">Form:</span>'),
      "Baris 1 harus memiliki label 'Form:'"
    );
    assert.ok(
      k3Content.includes('replace(/^Form\\s+/, "")'),
      "Nilai Form harus mengekstrak nama form Kluster 3"
    );

    // Baris 2: Tgl Kunjungan
    assert.ok(
      k3Content.includes('<span className="text-gray-400">Tgl Kunjungan:</span>'),
      "Baris 2 harus menggunakan singkatan baku 'Tgl Kunjungan:'"
    );
    assert.ok(
      !k3Content.includes('<span className="text-gray-500">Tanggal Kunjungan:</span>'),
      "Label 'Tanggal Kunjungan:' lama tidak boleh ada lagi pada kartu"
    );

    // Baris 3: Waktu Selesai
    assert.ok(
      k3Content.includes('<span className="text-gray-400">Waktu Selesai:</span>'),
      "Baris 3 harus memiliki label 'Waktu Selesai:'"
    );

    // Urutan kemunculan: Form -> Tgl Kunjungan -> Waktu Selesai
    const formIndex = k3Content.indexOf('<span className="text-gray-400">Form:</span>');
    const tglIndex = k3Content.indexOf('<span className="text-gray-400">Tgl Kunjungan:</span>');
    const waktuIndex = k3Content.indexOf('<span className="text-gray-400">Waktu Selesai:</span>');

    assert.ok(formIndex > 0, "Form index valid");
    assert.ok(tglIndex > formIndex, "Tgl Kunjungan harus berada setelah Form");
    assert.ok(waktuIndex > tglIndex, "Waktu Selesai harus berada setelah Tgl Kunjungan");
  });

  await t.test("3. Tata letak label status badge: Tampilkan Wajib Rujuk & TBC Positif ringkas, tanpa badge Normal, serta Dropdown Kewajiban Tahunan dinamis", () => {
    // Badge klinis ringkas Wajib Rujuk & TBC Positif ditampilkan secara rapi sesuai kebutuhan terbaru
    assert.ok(
      k3Content.includes("Wajib Rujuk") && k3Content.includes("TBC Positif"),
      "Badge 'Wajib Rujuk' dan 'TBC Positif' harus ditampilkan ringkas pada kartu Kluster 3"
    );
    assert.ok(
      k2Content.includes("Wajib Rujuk") && k2Content.includes("TBC Positif"),
      "Badge 'Wajib Rujuk' dan 'TBC Positif' harus ditampilkan ringkas pada kartu Kluster 2"
    );
    assert.ok(
      !k3Content.includes(">Normal<"),
      "Teks dan badge 'Normal' tetap tidak ditampilkan di kartu depan Kluster 3"
    );
    assert.ok(
      !k2Content.includes(">Normal<"),
      "Teks dan badge 'Normal' tetap tidak ditampilkan di kartu depan Kluster 2"
    );

    // Badge Kewajiban Tahunan dengan dropdown dinamis
    assert.ok(k3Content.includes("Kewajiban Tahunan"), "Teks 'Kewajiban Tahunan' harus dipertahankan pada Kluster 3");
    assert.ok(k2Content.includes("Kewajiban Tahunan"), "Teks 'Kewajiban Tahunan' harus dipertahankan pada Kluster 2");
    assert.ok(k3Content.includes("ChevronDown"), "Ikon dropdown ChevronDown harus ada pada Kluster 3");
    assert.ok(k2Content.includes("ChevronDown"), "Ikon dropdown ChevronDown harus ada pada Kluster 2");
    assert.ok(k3Content.includes("getRingkasanSkriningK3"), "Kluster 3 harus memiliki helper pemetaan skrining tahunan dinamis");
    assert.ok(k2Content.includes("getRingkasanSkriningK2"), "Kluster 2 harus memiliki helper pemetaan skrining tahunan dinamis");
  });

  await t.test("4. Konsistensi grid layout responsif kartu", () => {
    assert.ok(
      k3Content.includes('grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'),
      "Grid kartu Kluster 3 harus sama persis dengan Kluster 2 (grid-cols-1 sm:grid-cols-2 lg:grid-cols-4)"
    );
  });
});

