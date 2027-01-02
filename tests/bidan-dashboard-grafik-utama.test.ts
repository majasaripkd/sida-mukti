// Mock server-only before loading server modules
import Module from "node:module";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import { describe, it } from "node:test";
import assert from "node:assert";
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from "../src/lib/skrining";

describe("Verifikasi Area Grafik Utama Dashboard Bidan (§5, §6, §7, §8)", async () => {
  const {
    extractRwCanonical,
    getJakartaMonthIndex,
    resolveKategoriPelayanan,
    createDefaultRincianK2,
    createDefaultRincianK3,
    CANONICAL_RW_LIST
  } = await import("../src/server/bidan-dashboard");

  it("§7.2: extractRwCanonical harus mengekstrak RW secara canonical dari format RT/RW maupun format RW", () => {
    assert.strictEqual(extractRwCanonical("01/05"), "RW 05");
    assert.strictEqual(extractRwCanonical("02/01"), "RW 01");
    assert.strictEqual(extractRwCanonical("03/02"), "RW 02");
    assert.strictEqual(extractRwCanonical("04/03"), "RW 03");
    assert.strictEqual(extractRwCanonical("05/04"), "RW 04");
    assert.strictEqual(extractRwCanonical("RW 02"), "RW 02");
    assert.strictEqual(extractRwCanonical("RW 3"), "RW 03");
    assert.strictEqual(extractRwCanonical(""), "RW 01");
    assert.strictEqual(extractRwCanonical(null), "RW 01");
  });

  it("§7.2 & _Global/02.md §1.14: CANONICAL_RW_LIST harus mencakup tepat RW 01 s/d RW 05", () => {
    assert.deepStrictEqual(CANONICAL_RW_LIST, [
      "RW 01",
      "RW 02",
      "RW 03",
      "RW 04",
      "RW 05"
    ]);
  });

  it("§6.4 & _Global/02.md §10.3: resolveKategoriPelayanan harus memetakan prefix A- ke K2 dan B- ke K3", () => {
    assert.strictEqual(resolveKategoriPelayanan("A-001", "Dewasa"), "K2");
    assert.strictEqual(resolveKategoriPelayanan("A-999", "Lansia"), "K2");
    assert.strictEqual(resolveKategoriPelayanan("B-001", "Bayi"), "K3");
    assert.strictEqual(resolveKategoriPelayanan("B-999", "Ibu Hamil"), "K3");

    // Fallback sasaran
    assert.strictEqual(resolveKategoriPelayanan(null, "Bayi"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Balita"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Apras"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Anak"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Remaja"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Ibu Hamil"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Ibu Nifas"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Ibu Menyusui"), "K2");
    assert.strictEqual(resolveKategoriPelayanan(null, "Dewasa"), "K3");
    assert.strictEqual(resolveKategoriPelayanan(null, "Lansia"), "K3");
  });

  it("§8.1 & _Global/04.md §23.1: Rincian Sasaran K2 harus mencakup tepat 8 Sasaran Individu", () => {
    assert.strictEqual(ALL_SASARAN_K2.length, 8);
    assert.deepStrictEqual(ALL_SASARAN_K2, [
      "Bayi",
      "Balita",
      "Apras",
      "Anak",
      "Remaja",
      "Ibu Hamil",
      "Ibu Nifas",
      "Ibu Menyusui"
    ]);

    const defaultK2 = createDefaultRincianK2();
    for (const s of ALL_SASARAN_K2) {
      assert.strictEqual(defaultK2[s], 0);
    }
  });

  it("§8.1 & _Global/04.md §23.1: Rincian Sasaran K3 harus mencakup tepat 2 Sasaran Individu", () => {
    assert.strictEqual(ALL_SASARAN_K3.length, 2);
    assert.deepStrictEqual(ALL_SASARAN_K3, [
      "Dewasa",
      "Lansia"
    ]);

    const defaultK3 = createDefaultRincianK3();
    for (const s of ALL_SASARAN_K3) {
      assert.strictEqual(defaultK3[s], 0);
    }
  });

  it("§6.4 & _Global/02.md §17.1: getJakartaMonthIndex harus menghitung bulan kalender Asia/Jakarta", () => {
    // 2026-09-09T12:00:00Z -> September (month index 8)
    const d1 = new Date("2026-09-09T12:00:00Z");
    assert.strictEqual(getJakartaMonthIndex(d1), 8);

    // 2026-01-01T01:00:00+07:00 -> Januari (month index 0)
    const d2 = new Date("2026-01-01T01:00:00+07:00");
    assert.strictEqual(getJakartaMonthIndex(d2), 0);

    // 2026-12-31T23:00:00+07:00 -> Desember (month index 11)
    const d3 = new Date("2026-12-31T23:00:00+07:00");
    assert.strictEqual(getJakartaMonthIndex(d3), 11);
  });
});
