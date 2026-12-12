/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(source, imports = {}) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../src", source), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  new Function("require", "exports", "module", code)(
    (name) => imports[name] ?? require(name),
    loaded.exports,
    loaded,
  );
  return loaded.exports;
}
const projection = load("lib/property-occupancy.ts");
const { propertyOccupancy } = projection;
// Isolated test inputs representing the camelCase contract emitted by the JDBC mapper.
// These values are never supplied to the application or written to MySQL.
const row = {
  propertyName: "Nhà trọ kiểm thử",
  totalRooms: 10,
  occupiedRooms: 6,
  vacantRooms: 2,
  maintenanceRooms: 1,
  inactiveRooms: 1,
  occupancyRate: 75,
  averageRoomRent: 0,
};

test("camelCase API fields keep the property name and occupancy percentage", () => {
  assert.deepEqual(propertyOccupancy([row]), [
    { propertyName: row.propertyName, occupancyRate: 75 },
  ]);
});

test("fallback uses only eligible rooms, including NOTICE in backend occupiedRooms", () => {
  assert.equal(
    propertyOccupancy([{ ...row, occupancyRate: null }])[0].occupancyRate,
    75,
  );
  assert.equal(
    propertyOccupancy([
      {
        ...row,
        totalRooms: 5,
        occupiedRooms: 1,
        maintenanceRooms: 1,
        inactiveRooms: 1,
        occupancyRate: undefined,
      },
    ])[0].occupancyRate,
    33.33,
  );
});

test("no rooms and only inactive/maintenance rooms follow the report's 0% convention", () => {
  for (const empty of [
    {
      totalRooms: 0,
      occupiedRooms: null,
      maintenanceRooms: null,
      inactiveRooms: null,
    },
    { totalRooms: 4, occupiedRooms: 0, maintenanceRooms: 3, inactiveRooms: 1 },
  ]) {
    assert.equal(
      propertyOccupancy([{ ...row, ...empty, occupancyRate: null }])[0]
        .occupancyRate,
      0,
    );
  }
});

test("zero, full occupancy and decimal rates remain finite and progress stays within bounds", () => {
  for (const rate of [0, 100, 66.67]) {
    assert.equal(
      propertyOccupancy([{ ...row, occupancyRate: rate }])[0].occupancyRate,
      rate,
    );
  }
  assert.equal(
    propertyOccupancy([{ ...row, occupancyRate: 150 }])[0].occupancyRate,
    100,
  );
  assert.equal(
    propertyOccupancy([{ ...row, occupancyRate: "75.00" }])[0].occupancyRate,
    75,
  );
});

test("missing lists/rows/names and invalid numbers never display undefined or NaN", () => {
  for (const list of [null, undefined, [], [null, undefined]])
    assert.deepEqual(propertyOccupancy(list), []);
  assert.deepEqual(propertyOccupancy([{}]), [
    { propertyName: null, occupancyRate: null },
  ]);
  for (const rate of [NaN, Infinity, "invalid", "", -1]) {
    assert.equal(
      propertyOccupancy([{ ...row, occupancyRate: rate }])[0].occupancyRate,
      75,
    );
  }
  assert.equal(
    propertyOccupancy([{ ...row, propertyName: null }])[0].propertyName,
    null,
  );
});

test("service keeps the API route, scope, dates and AbortSignal and maps the actual JSON keys", async () => {
  const calls = [];
  let data = { details: [row] };
  const apiClient = {
    get: async (...args) => {
      calls.push(args);
      return { data: { data } };
    },
  };
  const { adminReportService } = load("services/admin-report.service.ts", {
    "@/services/api-client": { apiClient },
    "@/lib/property-occupancy": projection,
  });
  const filters = {
    propertyIds: [17, 23],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  };
  const signal = new AbortController().signal;
  assert.deepEqual(await adminReportService.occupancy(filters, signal), [
    { propertyName: row.propertyName, occupancyRate: 75 },
  ]);
  assert.equal(calls[0][0], "/admin/reports/occupancy");
  assert.deepEqual(calls[0][1], {
    params: { ...filters, propertyIds: "17,23" },
    signal,
  });
  for (data of [null, {}, { details: null }, { details: [] }]) {
    assert.deepEqual(await adminReportService.occupancy(filters), []);
  }
});
