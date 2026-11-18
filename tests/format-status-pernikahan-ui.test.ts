import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { formatStatusPernikahan } from "../src/lib/utils";

test("Format Status Pernikahan UI - Rendering Title Case", async (t) => {
  await t.test("1. Fungsi formatStatusPernikahan menghasilkan Title Case yang benar", () => {
    // Format raw enum dari database
    assert.strictEqual(formatStatusPernikahan("BELUM_KAWIN"), "Belum Kawin");
    assert.strictEqual(formatStatusPernikahan("KAWIN"), "Kawin");
    assert.strictEqual(formatStatusPernikahan("CERAI_HIDUP"), "Cerai Hidup");
    assert.strictEqual(formatStatusPernikahan("CERAI_MATI"), "Cerai Mati");

    // Format Title Case / campuran yang sudah rapi
    assert.strictEqual(formatStatusPernikahan("Belum Kawin"), "Belum Kawin");
    assert.strictEqual(formatStatusPernikahan("Kawin"), "Kawin");
    assert.strictEqual(formatStatusPernikahan("Cerai Hidup"), "Cerai Hidup");
    assert.strictEqual(formatStatusPernikahan("Cerai Mati"), "Cerai Mati");

    // Format lowercase dengan underscore
    assert.strictEqual(formatStatusPernikahan("belum_kawin"), "Belum Kawin");
    assert.strictEqual(formatStatusPernikahan("cerai_hidup"), "Cerai Hidup");
    assert.strictEqual(formatStatusPernikahan("cerai_mati"), "Cerai Mati");

    // Nilai kosong / falsy / nullish
    assert.strictEqual(formatStatusPernikahan(null), "-");
    assert.strictEqual(formatStatusPernikahan(undefined), "-");
    assert.strictEqual(formatStatusPernikahan(""), "-");
    assert.strictEqual(formatStatusPernikahan("   "), "-");
    assert.strictEqual(formatStatusPernikahan("-"), "-");
    assert.strictEqual(formatStatusPernikahan("null"), "-");
    assert.strictEqual(formatStatusPernikahan("undefined"), "-");
  });

  await t.test("2. Seluruh komponen form skrining mengadopsi formatStatusPernikahan pada identitas", () => {
    const filesToCheck = [
      {
        name: "Form Dewasa/Lansia (Kluster 3)",
        path: "src/components/forms/k3/form-dewasa-lansia.tsx",
        expectedPattern: /formatStatusPernikahan\(statusPernikahan\)/,
      },
      {
        name: "Form SKILAS (Kluster 3 Tahunan)",
        path: "src/components/forms/k3/form-skilas.tsx",
        expectedPattern: /formatStatusPernikahan\(statusPernikahan\)/,
      },
      {
        name: "Form AKS (Kluster 3 Tahunan)",
        path: "src/components/forms/k3/form-aks.tsx",
        expectedPattern: /formatStatusPernikahan\(statusPernikahan\)/,
      },
      {
        name: "Form Kesehatan Jiwa (Kluster 2 & Kluster 3 Tahunan)",
        path: "src/components/forms/shared/form-kesehatan-jiwa.tsx",
        expectedPattern: /formatStatusPernikahan\(statusPernikahan\)/,
      },
      {
        name: "Screening Identity Section",
        path: "src/components/forms/screening-identity-section.tsx",
        expectedPattern: /formatStatusPernikahan\(identity\.statusPernikahan\)/,
      },
    ];

    for (const file of filesToCheck) {
      const fullPath = path.resolve(process.cwd(), file.path);
      assert.ok(fs.existsSync(fullPath), `File ${file.name} harus ada di ${file.path}`);
      const content = fs.readFileSync(fullPath, "utf-8");

      assert.ok(
        content.includes("formatStatusPernikahan"),
        `File ${file.name} harus mengimpor dan menggunakan formatStatusPernikahan`
      );
      assert.match(
        content,
        file.expectedPattern,
        `File ${file.name} harus memanggil formatStatusPernikahan pada value Status Pernikahan`
      );
    }
  });
});

