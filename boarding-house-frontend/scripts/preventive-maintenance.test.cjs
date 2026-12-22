/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS test harness. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  Module = require("node:module"),
  ts = require("typescript"),
  path = require("node:path");
const file = path.resolve(__dirname, "../src/lib/preventive-maintenance.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const loaded = new Module(file, module);
loaded.filename = file;
loaded.paths = module.paths;
loaded._compile(compiled, file);
const { calendarRange, dateKey, localDate, frequencyText, planStatusLabels } =
  loaded.exports;
test("scheduled work can become overdue within the same day while a date-only plan cannot", () => {
  const now = new Date(2026, 11, 22, 11);
  const event = {
    planned: false,
    date: "2026-12-22",
    end: "2026-12-22T10:00:00",
    status: "IN_PROGRESS",
  };
  assert.equal(loaded.exports.calendarOverdue(event, now), true);
  assert.equal(
    loaded.exports.calendarOverdue({ ...event, status: "RESOLVED" }, now),
    false,
  );
  assert.equal(
    loaded.exports.calendarOverdue(
      { ...event, planned: true, status: "ACTIVE" },
      now,
    ),
    false,
  );
  assert.equal(
    loaded.exports.calendarOverdue(
      { ...event, planned: true, date: "2026-12-21", status: "ACTIVE" },
      now,
    ),
    true,
  );
});
test("month grid starts Monday and retains adjacent-month dates", () => {
  const days = calendarRange(new Date(2027, 0, 31, 12), "month");
  assert.equal(days.length, 42);
  assert.equal(days[0].getDay(), 1);
  assert.equal(dateKey(days[0]), "2026-12-28");
  assert.equal(dateKey(days.at(-1)), "2027-02-07");
});
test("week crosses year boundary without losing seven distinct days", () => {
  const days = calendarRange(new Date(2027, 0, 1, 12), "week");
  assert.equal(dateKey(days[0]), "2026-12-28");
  assert.equal(dateKey(days.at(-1)), "2027-01-03");
  assert.equal(new Set(days.map(dateKey)).size, 7);
});
test("list covers February including leap day", () => {
  const leap = calendarRange(new Date(2028, 1, 29, 12), "list");
  assert.equal(leap.length, 29);
  assert.equal(dateKey(leap.at(-1)), "2028-02-29");
  assert.equal(calendarRange(new Date(2027, 1, 3, 12), "list").length, 28);
});
test("date-only keys roundtrip as local days", () => {
  for (const key of ["2026-12-22", "2027-01-01", "2028-02-29"])
    assert.equal(dateKey(localDate(key)), key);
});
test("frequency and legacy paused states are localized without enum fallback", () => {
  assert.equal(frequencyText("WEEKLY", 2), "Mỗi 2 tuần");
  assert.equal(frequencyText("QUARTERLY", 1), "Mỗi 1 quý");
  assert.equal(frequencyText("UNKNOWN", 1), "Mỗi 1 chu kỳ");
  assert.equal(planStatusLabels.INACTIVE, "Tạm dừng");
});
