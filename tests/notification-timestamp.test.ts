import test from "node:test";
import assert from "node:assert/strict";

// Mock server-only before loading component dependencies
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

test("formatNotificationTimestamp Unit Tests", async (t) => {
  const { formatNotificationTimestamp } = await import("../src/components/top-header");

  await t.test("formats ISO date string accurately in Asia/Jakarta timezone", () => {
    // 2026-09-19T09:13:00.000Z -> 16:13 WIB on 19 September 2026
    const isoString = "2026-09-19T09:13:00.000Z";
    const result = formatNotificationTimestamp(isoString);

    assert.ok(result.time.includes("WIB"), "Time should contain WIB");
    assert.ok(result.time.includes("16"), "Time should reflect Jakarta hour");
    assert.ok(result.time.includes("13"), "Time should reflect minute");
    assert.equal(result.date, "19 September 2026", "Date should match full Indonesian date format");
  });

  await t.test("handles Date object correctly", () => {
    const d = new Date("2026-01-05T04:05:00.000Z"); // 11:05 WIB on 5 Januari 2026
    const result = formatNotificationTimestamp(d);

    assert.ok(result.time.includes("WIB"));
    assert.ok(result.time.includes("11"));
    assert.ok(result.time.includes("05"));
    assert.equal(result.date, "5 Januari 2026");
  });

  await t.test("gracefully falls back on invalid date input", () => {
    const result = formatNotificationTimestamp("invalid-date-string");
    assert.equal(result.time, "- WIB");
    assert.equal(result.date, "-");
  });
});
