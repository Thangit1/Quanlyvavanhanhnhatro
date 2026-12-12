/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  ts = require("typescript");
const loaded = { exports: {} };
new Function(
  "require",
  "exports",
  "module",
  ts.transpileModule(fs.readFileSync("src/lib/utility-workspace.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
)(require, loaded.exports, loaded);
const { readingEstimate: estimate } = loaded.exports;

const meteredRow = {
  id: 501,
  code: "HD-TEST",
  room_id: 101,
  room_code: "P101",
  tenant_name: null,
  canWrite: true,
  policies: ["ELECTRICITY", "WATER"].map((code) => ({
    code,
    calculation_method: "METER",
    effectivePrice: code === "ELECTRICITY" ? 3800 : 20000,
    unit: code === "ELECTRICITY" ? "kWh" : "m³",
  })),
  detail: {
    reading: null,
    previous: { ELECTRICITY: 1500, WATER: 10 },
    meters: ["ELECTRICITY", "WATER"].map((meter_type) => ({
      meter_type,
      status: "ACTIVE",
    })),
    revisions: [],
    rateHistory: [],
    services: [],
    rates: [],
  },
};
const validDraft = {
  version: 0,
  electricity: "1800",
  water: "20",
  reference: "PHOTO-TEST",
  reason: "Đối chiếu thực tế",
  confirmWarnings: true,
};
function validate(draft, row = meteredRow, warnings = []) {
  return loaded.exports.utilityDraftIssues(
    row,
    draft,
    {
      ELECTRICITY: estimate(1500, draft.electricity, 3800),
      WATER: estimate(10, draft.water, 20000),
    },
    warnings,
  );
}

test("P101 electricity calculates correctly but a hidden required water reading must be reported", () => {
  assert.deepEqual(estimate(1500, "1800", 3800), {
    consumption: 300,
    amount: 1140000,
  });
  const errors = validate({ ...validDraft, water: "" });
  assert.ok(
    errors.some(
      (e) => e.field === "water" && e.message.includes("Chưa nhập chỉ số mới"),
    ),
  );
  assert.ok(!errors.some((e) => e.field === "electricity"));
  assert.deepEqual(validate(validDraft), []);
});

test("only actual metered policies require a reading; fixed water must not block electricity", () => {
  const row = {
    ...meteredRow,
    policies: meteredRow.policies.map((p) =>
      p.code === "WATER" ? { ...p, calculation_method: "FIXED" } : p,
    ),
  };
  assert.deepEqual(validate({ ...validDraft, water: "" }, row), []);
  assert.ok(
    validate({ ...validDraft, electricity: "" }).some(
      (e) => e.field === "electricity",
    ),
  );
});

test("warning review, evidence, reason, permissions and captured version remain mandatory", () => {
  assert.ok(
    validate({ ...validDraft, confirmWarnings: false }, meteredRow, [
      "Nước: không phát sinh sử dụng",
    ]).some((e) => e.field === "confirmWarnings"),
  );
  for (const [field, value] of [
    ["reference", ""],
    ["reason", " "],
    ["reference", "x".repeat(501)],
    ["reason", "x".repeat(1001)],
    ["version", -1],
  ]) {
    assert.ok(
      validate({ ...validDraft, [field]: value }).some(
        (e) => e.field === field,
      ),
    );
  }
  assert.ok(
    validate(validDraft, { ...meteredRow, canWrite: false }).some(
      (e) => e.field === "source",
    ),
  );
  assert.ok(
    validate(validDraft, { ...meteredRow, locked: true }).some(
      (e) => e.field === "source",
    ),
  );
  assert.ok(
    validate(validDraft, {
      ...meteredRow,
      detail: { ...meteredRow.detail, reading: { version: 1 } },
    }).some((e) => e.field === "version"),
  );
});

test("API defaults retain saved evidence but never acknowledge new warnings automatically", () => {
  const draft = loaded.exports.utilityDraftFor({
    ...meteredRow,
    detail: {
      ...meteredRow.detail,
      reading: {
        version: 2,
        electricity_current: 1800,
        water_current: 20,
        evidence_reference: "SAVED",
        verification_reason: "Checked",
      },
    },
  });
  assert.equal(draft.reference, "SAVED");
  assert.equal(draft.reason, "Checked");
  assert.equal(draft.version, 2);
  assert.equal(draft.confirmWarnings, false);
});

test("usage comparison distinguishes a multiplier from a percentage increase", () => {
  assert.deepEqual(loaded.exports.utilityUsageComparison(100, 400, 3), {
    previous: 100,
    current: 400,
    multiplier: 3,
    ratio: 4,
    changePercent: 300,
    threshold: 300,
  });
  assert.equal(
    loaded.exports.utilityUsageComparison("20", "70", "2.5").threshold,
    50,
  );
});

test("missing and zero previous consumption never produce a false percentage", () => {
  for (const before of [null, undefined, "", "invalid", 0]) {
    const result = loaded.exports.utilityUsageComparison(before, 0, 3);
    assert.equal(result.changePercent, null);
    assert.equal(result.ratio, null);
    assert.equal(result.threshold, null);
  }
  assert.equal(
    loaded.exports.utilityUsageComparison(20, 0, 3).changePercent,
    -100,
  );
});

test("comparison has no invented threshold and rejects invalid values", () => {
  for (const multiplier of [null, undefined, "", 0, 1, Infinity]) {
    assert.equal(
      loaded.exports.utilityUsageComparison(100, 400, multiplier).threshold,
      null,
    );
  }
  for (const value of [NaN, Infinity, -1, "bad"]) {
    assert.equal(
      loaded.exports.utilityUsageComparison(100, value, 3).current,
      null,
    );
  }
});
test("missing previous is not silently zero", () => {
  for (const p of [null, undefined, "", "Thiếu kỳ trước"])
    assert.ok(estimate(p, "20", 3000).error);
});
test("negative, malformed and excessive decimal readings rejected", () => {
  for (const value of ["-1", "1.234", "NaN", "1e4", ""])
    assert.ok(estimate(0, value, 3000).error);
});
test("ordinary meter segment and estimate", () => {
  assert.deepEqual(estimate(1250, "1370", 3000), {
    consumption: 120,
    amount: 360000,
  });
});
test("zero is a real reading; missing input is not", () => {
  assert.equal(estimate(0, "0", 3000).consumption, 0);
  assert.ok(estimate(0, "", 3000).error);
});
test("decreasing ordinary segment requires replacement", () =>
  assert.ok(estimate(1250, "10", 3000).error));
test("multiple replacements add every valid segment", () => {
  assert.deepEqual(
    estimate(1250, "40", 3000, [
      { removed_reading: 1300, new_reading: 10 },
      { removed_reading: 50, new_reading: 20 },
    ]),
    { consumption: 110, amount: 330000 },
  );
});
test("incomplete replacement evidence blocks estimate", () => {
  assert.ok(
    estimate(1250, "40", 3000, [{ removed_reading: null, new_reading: 0 }])
      .error,
  );
});
test("missing price does not pretend amount is zero", () => {
  assert.equal(estimate(0, "10", null).amount, null);
});

test("draft reload validates data shape and captured version", () => {
  const valid = loaded.exports.validUtilityDrafts;
  assert.equal(valid(null), false);
  assert.equal(valid([]), false);
  assert.equal(valid({ 501: { version: 0 } }), false);
  assert.equal(
    valid({
      501: {
        version: 0,
        electricity: "1250",
        water: "250",
        reference: "PHOTO",
        reason: "Reviewed",
        confirmWarnings: true,
      },
    }),
    true,
  );
});
