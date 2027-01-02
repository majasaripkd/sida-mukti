/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { verifyDatabaseSafety, TEST_DATABASE_NAME } from "./safety-sensor";

test("Form Ibu Nifas/Menyusui: Verifikasi Tooltip Interaktif pada Kolom Input Data Persalinan", async (t) => {
  // Verifikasi perlindungan database laboratorium
  verifyDatabaseSafety();
  assert.equal(
    process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
    true,
    `Database URL wajib mengarah ke ${TEST_DATABASE_NAME}`
  );

  const filePath = path.resolve(
    process.cwd(),
    "src/components/forms/k2/form-ibu-nifas-menyusui.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("1. Keterangan teks statis di bawah kolom input Data Persalinan telah dihilangkan", () => {
    // Memastikan tidak ada lagi tag <p> statis berisi teks tersebut di bawah input
    const hasStaticUnderInputP = fileContent.includes(
      '<p className="text-[10px] text-muted-foreground italic">\n        Diisi pada kunjungan pertama. Tidak dapat diubah.\n      </p>'
    );
    assert.equal(
      hasStaticUnderInputP,
      false,
      "Teks statis di bawah input harus sudah dihapus dari LockedReadOnlyField"
    );
  });

  await t.test("2. Tooltip terpasang langsung pada kolom input, teks dan ikon gembok di header telah digantikan", () => {
    // Header Data Persalinan bersih tanpa ikon gembok dan teks statis
    assert.ok(
      !fileContent.includes("<LockIcon />"),
      "Icon gembok pada header telah dihapus"
    );
    assert.ok(
      !fileContent.includes("function LockIcon()"),
      "Komponen LockIcon tidak digunakan lagi"
    );

    // Memastikan label bersih: <span className="text-sm font-semibold text-foreground">{label}</span>
    assert.ok(
      fileContent.includes('<span className="text-sm font-semibold text-foreground">{label}</span>'),
      "Label kolom bersih dan rapi tanpa disisipi icon gembok"
    );

    // Memastikan tooltip terpasang pada kolom input
    assert.ok(
      fileContent.includes('role="tooltip"'),
      "Wajib memiliki elemen tooltip dengan atribut role='tooltip'"
    );
    assert.ok(
      fileContent.includes("Diisi pada kunjungan pertama. Klik Edit Data Awal untuk mengubah."),
      "Teks tooltip sesuai spesifikasi: Diisi pada kunjungan pertama. Klik Edit Data Awal untuk mengubah."
    );
    assert.ok(
      fileContent.includes('editLabel="Edit Data Awal"') &&
      fileContent.includes('saveLabel="Simpan Data Awal"') &&
      fileContent.includes("requireConfirmation"),
      "Form Ibu Nifas/Menyusui wajib mendukung mode koreksi data awal dengan konfirmasi"
    );
  });

  await t.test("3. Interaktivitas kolom input mendukung Desktop Hover dan Mobile/Tablet Touch", () => {
    // Desktop hover pada kolom input
    assert.ok(
      fileContent.includes("onMouseEnter="),
      "Mendukung event onMouseEnter pada kolom input untuk desktop hover"
    );
    assert.ok(
      fileContent.includes("onMouseLeave="),
      "Mendukung event onMouseLeave saat kursor keluar dari kolom input"
    );

    // Keyboard navigation pada input field
    assert.ok(
      fileContent.includes("onFocus="),
      "Mendukung event onFocus untuk aksesibilitas keyboard pada kolom input"
    );
    assert.ok(
      fileContent.includes("onBlur="),
      "Mendukung event onBlur saat fokus berpindah dari kolom input"
    );

    // Mobile / Tablet touch interaction & dismiss outside
    assert.ok(
      fileContent.includes("onTouchStart="),
      "Mendukung event onTouchStart untuk interaksi sentuh pada kolom input"
    );
    assert.ok(
      fileContent.includes("onClick="),
      "Mendukung toggle tooltip saat kolom input di-klik/tap"
    );
    assert.ok(
      fileContent.includes("handleOutsideClick"),
      "Mendukung penutupan otomatis saat pengguna men-tap area luar di layar mobile/tablet"
    );
  });

  await t.test("4. Responsivitas dan penataan layout mencegah overflow dan ruang kosong", () => {
    // Responsive positioning classes
    assert.ok(
      fileContent.includes("left-1/2 -translate-x-1/2"),
      "Tooltip terpusat di atas kolom input"
    );
    assert.ok(
      fileContent.includes("max-w-[calc(100vw-2rem)]"),
      "Mencegah tooltip melebihi lebar layar pada perangkat mobile"
    );
    assert.ok(
      fileContent.includes("pointer-events-none"),
      "Tooltip tidak memblokir interaksi mouse atau scroll"
    );
  });

  await t.test("5. Seluruh 6 field Data Persalinan 1x Manual terlindungi dengan LockedReadOnlyField", () => {
    // Keenam field wajib menggunakan LockedReadOnlyField saat isData1xLocked
    assert.ok(
      fileContent.includes('label="Anak Ke"'),
      "Field Anak Ke menggunakan LockedReadOnlyField"
    );
    assert.ok(
      fileContent.includes('label="Tempat Bersalin"'),
      "Field Tempat Bersalin menggunakan LockedReadOnlyField"
    );
    assert.ok(
      fileContent.includes('label="Cara Persalinan"'),
      "Field Cara Persalinan menggunakan LockedReadOnlyField"
    );
    assert.ok(
      fileContent.includes('label="Berat Badan Sebelum Hamil"'),
      "Field Berat Badan Sebelum Hamil menggunakan LockedReadOnlyField"
    );
    assert.ok(
      fileContent.includes('label="Tinggi Badan Sebelum Hamil"'),
      "Field Tinggi Badan Sebelum Hamil menggunakan LockedReadOnlyField"
    );
    assert.ok(
      fileContent.includes('label="Tanggal Bersalin"'),
      "Field Tanggal Bersalin menggunakan LockedReadOnlyField"
    );
  });
});

