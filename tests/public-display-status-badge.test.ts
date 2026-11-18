import test from "node:test";
import assert from "node:assert/strict";
import { getQueueStatusBadge } from "../src/components/queue/public-queue-display-client";

test("Layar Publik — Skema Warna & Diferensiasi Visual Label Status Antrean", async (t) => {
  await t.test("1. Status 'Dipanggil' menggunakan warna Kuning / Amber yang kontras", () => {
    const badge = getQueueStatusBadge("DIPANGGIL");
    assert.ok(badge, "Badge status Dipanggil harus terdefinisi");
    assert.strictEqual(badge.label, "Dipanggil");
    assert.ok(
      badge.className.includes("bg-amber-100") &&
      badge.className.includes("text-amber-800") &&
      badge.className.includes("border-amber-300"),
      `Badge Dipanggil harus menggunakan skema amber/kuning: ${badge.className}`
    );
  });

  await t.test("2. Status null/undefined (fallback default) menggunakan warna Kuning / Amber 'Dipanggil'", () => {
    const badge = getQueueStatusBadge(null);
    assert.ok(badge, "Badge status null harus terdefinisi");
    assert.strictEqual(badge.label, "Dipanggil");
    assert.ok(
      badge.className.includes("bg-amber-100") &&
      badge.className.includes("text-amber-800") &&
      badge.className.includes("border-amber-300"),
      `Badge fallback harus menggunakan skema amber/kuning: ${badge.className}`
    );
  });

  await t.test("3. Status 'Selesai' tetap menggunakan warna Hijau (Emerald)", () => {
    const badge = getQueueStatusBadge("SELESAI");
    assert.ok(badge, "Badge status Selesai harus terdefinisi");
    assert.strictEqual(badge.label, "Selesai");
    assert.ok(
      badge.className.includes("bg-emerald-100") &&
      badge.className.includes("text-emerald-800") &&
      badge.className.includes("border-emerald-300"),
      `Badge Selesai harus menggunakan skema hijau/emerald: ${badge.className}`
    );
  });

  await t.test("4. Status 'Sedang Diperiksa' tetap menggunakan warna Biru (Sky)", () => {
    const badge = getQueueStatusBadge("SEDANG_DIPERIKSA");
    assert.ok(badge, "Badge status Sedang Diperiksa harus terdefinisi");
    assert.strictEqual(badge.label, "Sedang Diperiksa");
    assert.ok(
      badge.className.includes("bg-sky-100") &&
      badge.className.includes("text-sky-800") &&
      badge.className.includes("border-sky-300"),
      `Badge Sedang Diperiksa harus menggunakan skema biru/sky: ${badge.className}`
    );
  });

  await t.test("5. Status 'Dilewati' tetap menggunakan warna Oranye (Orange)", () => {
    const badge = getQueueStatusBadge("DILEWATI");
    assert.ok(badge, "Badge status Dilewati harus terdefinisi");
    assert.strictEqual(badge.label, "Dilewati");
    assert.ok(
      badge.className.includes("bg-orange-100") &&
      badge.className.includes("text-orange-800") &&
      badge.className.includes("border-orange-300"),
      `Badge Dilewati harus menggunakan skema oranye/orange: ${badge.className}`
    );
  });

  await t.test("6. Status 'Menunggu' tidak menampilkan badge (null)", () => {
    const badge = getQueueStatusBadge("MENUNGGU");
    assert.strictEqual(badge, null, "Badge Menunggu harus bernilai null");
  });

  await t.test("7. Diferensiasi visual: Setiap status memiliki kelas warna latar & teks yang unik", () => {
    const dipanggil = getQueueStatusBadge("DIPANGGIL")!;
    const selesai = getQueueStatusBadge("SELESAI")!;
    const sedangDiperiksa = getQueueStatusBadge("SEDANG_DIPERIKSA")!;
    const dilewati = getQueueStatusBadge("DILEWATI")!;

    const classNames = [
      dipanggil.className,
      selesai.className,
      sedangDiperiksa.className,
      dilewati.className
    ];

    // Pastikan tidak ada duplikasi kelas styling antar keempat status antrean
    const uniqueClassNames = new Set(classNames);
    assert.strictEqual(
      uniqueClassNames.size,
      4,
      "Keempat status antrean wajib memiliki diferensiasi visual yang unik satu sama lain"
    );
  });
});

