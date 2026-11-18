import test from "node:test";
import assert from "node:assert/strict";

/**
 * Test logic behavior for queue audio synchronization baseline.
 * Simulates useQueueAudioSync effect execution across:
 * 1. Initial page load / login with existing historical queue call (must NOT play audio).
 * 2. Initial page load / login with pre-existing sessionStorage value from past session (must NOT play audio).
 * 3. Subsequent real-time queue call from Kluster 2 or 3 (MUST play audio).
 * 4. Duplicate / stale poll snapshot (must NOT play audio).
 */

const CALL_VERSION_STORAGE_KEY = "sipm:last-played-queue-call-version";

function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return BigInt(candidate) > BigInt(current);
  } catch {
    return false;
  }
}

class TestQueueAudioSyncHarness {
  private observedCallVersion: string | null = null;
  public playedCalls: Array<{ category: string; queueNumber: number | string }> = [];
  public storage: Record<string, string> = {};

  public triggerEffect(latestCall: { category: string; queueNumber: number | string; version: string } | null) {
    if (!latestCall) return;

    if (this.observedCallVersion === null) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;
      return;
    }

    if (isNewerVersion(latestCall.version, this.observedCallVersion)) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;
      this.playedCalls.push({ category: latestCall.category, queueNumber: latestCall.queueNumber });
    }
  }

  public getObservedVersion() {
    return this.observedCallVersion;
  }
}

test("useQueueAudioSync — Inisialisasi Login & Panggilan Real-Time Test Suite", async (t) => {
  await t.test("1. Login ke Meja Pendaftaran dengan antrean aktif/lampau TIDAK memutar audio (§2.5.2)", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Skenario: tab sebelumnya memiliki versi lama di storage dari sesi kemarin/tadi pagi
    harness.storage[CALL_VERSION_STORAGE_KEY] = "2";

    // Kader login, sistem memuat snapshot terkini dari backend (versi 5 dari panggilan sebelumnya)
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 1, version: "5" });

    // Audio TIDAK boleh berbunyi saat login/inisialisasi
    assert.strictEqual(
      harness.playedCalls.length,
      0,
      "Suara panggilan antrean TIDAK BOLEH berbunyi saat login/inisialisasi pertama kali",
    );

    // Versi baseline harus tercatat sesuai snapshot terkini
    assert.strictEqual(harness.getObservedVersion(), "5", "Baseline version harus disinkronkan ke 5");
    assert.strictEqual(harness.storage[CALL_VERSION_STORAGE_KEY], "5", "Storage harus dimutakhirkan ke 5");
  });

  await t.test("2. Polling dengan versi yang sama atau lebih kecil TIDAK memutar audio", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Inisialisasi baseline versi 10
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0);

    // Polling snapshot berikutnya membawa versi yang sama (10)
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0, "Polling berulang tidak boleh memutar audio");

    // Polling dengan versi lebih kecil (misal race condition network)
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "9" });
    assert.strictEqual(harness.playedCalls.length, 0, "Versi lebih lama tidak boleh memutar audio");
  });

  await t.test("3. Panggilan baru dari Kluster 2 atau Kluster 3 saat dashboard terbuka HARUS memutar audio secara real-time", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Inisialisasi baseline versi 10
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0);

    // Kader Kluster 3 menekan tombol panggil -> versi naik menjadi 11
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 2, version: "11" });

    assert.strictEqual(harness.playedCalls.length, 1, "Audio harus berbunyi tepat 1 kali untuk panggilan baru");
    assert.deepStrictEqual(harness.playedCalls[0], { category: "KLUSTER_3", queueNumber: 2 });
    assert.strictEqual(harness.getObservedVersion(), "11");
    assert.strictEqual(harness.storage[CALL_VERSION_STORAGE_KEY], "11");

    // Kader Kluster 2 menekan tombol panggil berikutnya -> versi naik menjadi 12
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 3, version: "12" });

    assert.strictEqual(harness.playedCalls.length, 2, "Audio harus berbunyi lagi untuk panggilan baru selanjutnya");
    assert.deepStrictEqual(harness.playedCalls[1], { category: "KLUSTER_2", queueNumber: 3 });
  });
});
