/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, imports = {}) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  new Function("require", "exports", "module", code)(
    (name) => imports[name] ?? require(name),
    loaded.exports,
    loaded,
  );
  return loaded.exports;
}
const comparison = load("src/lib/utility-workspace.ts");
const { UtilityUsageWarning } = load(
  "src/components/admin/utilities/utility-usage-warning.tsx",
  {
    "@/lib/utility-workspace": comparison,
  },
);
const { imageFileError } = load("src/components/shared/image-upload.tsx", {
  "@/services/api-client": {
    apiClient: new Proxy(
      {},
      {
        get() {
          throw Error("Unexpected API access");
        },
      },
    ),
  },
});
const { UtilityMeterPhoto } = load(
  "src/components/admin/utilities/utility-meter-photo.tsx",
  {
    "@/components/shared/image-upload": {
      imageFileError,
      IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp"],
      PropertyImage: () => null,
    },
  },
);
const renderWarning = (props) =>
  renderToStaticMarkup(
    React.createElement(UtilityUsageWarning, {
      warning: "Cảnh báo từ quy tắc hiện tại",
      type: "ELECTRICITY",
      previousConsumption: 100,
      currentConsumption: 400,
      highMultiplier: 3,
      unit: "kWh",
      draft: true,
      ...props,
    }),
  );

test("warning shows actual inputs, percentage, configured threshold and rule guidance", () => {
  const html = renderWarning({});
  for (const text of [
    "100 kWh",
    "400 kWh",
    "+300%",
    "4 lần",
    "trên 300 kWh",
    "đang nhập",
    "hướng dẫn theo quy tắc",
    "thiết bị mới",
  ])
    assert.ok(html.includes(text), text);
  assert.equal(renderWarning({ warning: "" }), "");
});

test("zero and missing history stay distinct, including on confirmed readings", () => {
  const zero = renderWarning({
    previousConsumption: 0,
    currentConsumption: 0,
    draft: false,
  });
  assert.ok(zero.includes("Kỳ trước bằng 0"));
  assert.ok(zero.includes("đã chốt"));
  assert.ok(!zero.includes("NaN") && !zero.includes("Infinity"));
  const missing = renderWarning({
    previousConsumption: null,
    currentConsumption: 0,
    type: "WATER",
    unit: "m³",
  });
  assert.ok(missing.includes("Chưa có lượng dùng kỳ trước"));
  assert.ok(missing.includes("không phát sinh tiêu thụ"));
});

test("water guidance and missing policy do not invent a rule threshold", () => {
  const html = renderWarning({
    type: "WATER",
    unit: "m³",
    highMultiplier: null,
  });
  assert.ok(html.includes("Kiểm tra vòi, van"));
  assert.ok(html.includes("Chưa có ngưỡng từ dữ liệu nguồn"));
});

test("shared image validation enforces types, extension, nonempty file and 5 MB", () => {
  for (const [type, name] of [
    ["image/jpeg", "meter.JPG"],
    ["image/jpeg", "meter.jpeg"],
    ["image/png", "meter.png"],
    ["image/webp", "meter.webp"],
  ]) {
    assert.equal(imageFileError({ type, name, size: 5 * 1024 * 1024 }), "");
  }
  for (const file of [
    { type: "image/svg+xml", name: "meter.svg", size: 100 },
    { type: "image/png", name: "meter.exe", size: 100 },
    { type: "image/png", name: "meter.png", size: 0 },
    { type: "image/png", name: "meter.png", size: 5 * 1024 * 1024 + 1 },
  ])
    assert.ok(imageFileError(file));
});

test("photo picker is explicitly local-only and respects disabled permission", () => {
  const html = renderToStaticMarkup(
    React.createElement(UtilityMeterPhoto, {
      disabled: true,
      roomCode: "TEST",
    }),
  );
  assert.ok(html.includes("Tải ảnh công tơ"));
  assert.ok(html.includes("ảnh chưa được lưu trên máy chủ"));
  assert.ok(html.includes("không thay thế mã chứng từ"));
  assert.match(html, /type="file"[^>]*disabled/);
  assert.match(html, /<button[^>]*disabled/);
});
