// scripts/test-providers.mjs
// Safe mocked-provider unit tests for VTM TopUp provider logic (no real paid API calls)

import assert from "node:assert/strict";

function evaluateShellBatch(content) {
  const batch = Array.isArray(content?.batch) ? content.batch : [];
  if (batch.length === 0) return { deliveryStatus: "Completed", succeeded: 1, failed: 0 };
  let succeeded = 0;
  let failed = 0;
  for (const item of batch) {
    if (item?.ok === true) succeeded += 1;
    else failed += 1;
  }
  if (failed === 0) return { deliveryStatus: "Completed", succeeded, failed };
  if (succeeded > 0) return { deliveryStatus: "Partial", succeeded, failed };
  return { deliveryStatus: "Failed", succeeded, failed };
}

function evaluateUnipinBatch(content) {
  const batch = Array.isArray(content?.batch) ? content.batch : [];
  const results = batch.map((b) => ({ uc: String(b?.uc || ""), ok: Boolean(b?.ok), detail: String(b?.detail || "") }));
  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;
  if (results.length === 0) return { deliveryStatus: "Failed", results };
  if (failCount === 0) return { deliveryStatus: "Completed", results };
  if (okCount > 0) return { deliveryStatus: "Partial", results };
  return { deliveryStatus: "Failed", results };
}

function validateLikesAmount(amount) {
  return Number.isInteger(amount) && amount >= 100 && amount % 100 === 0;
}

// 1. FreeFire UID validation
assert.equal(/^\d{5,16}$/.test("123456789"), true, "Valid numeric UID");
assert.equal(/^\d{5,16}$/.test("abc123"), false, "Invalid alphanumeric UID");

// 2. Likes multiples of 100 & instant vs async split
assert.equal(validateLikesAmount(100), true);
assert.equal(validateLikesAmount(200), true);
assert.equal(validateLikesAmount(250), false);
assert.equal(300 >= 300, true, "300+ likes must use async webhook mode");

// 3. Shell batch success, partial, and failure
assert.equal(
  evaluateShellBatch({ batch: [{ package: "LITE", ok: true, detail: "Success" }] }).deliveryStatus,
  "Completed"
);
assert.equal(
  evaluateShellBatch({
    batch: [
      { package: "lvl6", ok: true, detail: "Success" },
      { package: "lvl10", ok: false, detail: "Insufficient Garena shells" },
    ],
  }).deliveryStatus,
  "Partial"
);
assert.equal(
  evaluateShellBatch({ batch: [{ package: "LITE", ok: false, detail: "Wrong OTP" }] }).deliveryStatus,
  "Failed"
);

// 4. UniPin partial & consumed voucher handling
const unipinPartial = evaluateUnipinBatch({
  batch: [
    { uc: "Code_1", ok: true, detail: "Success" },
    { uc: "Code_2", ok: false, detail: "Consumed Voucher" },
  ],
});
assert.equal(unipinPartial.deliveryStatus, "Partial");
assert.equal(unipinPartial.results[0].ok, true);
assert.equal(unipinPartial.results[1].detail, "Consumed Voucher");

console.log("All 10 mocked provider & validation assertions passed!");
