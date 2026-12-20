/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const loaded = { exports: {} };
const source = fs.readFileSync(
  require("node:path").join(
    __dirname,
    "../src/components/technician/maintenance-photo-upload.tsx",
  ),
  "utf8",
);
new Function(
  "require",
  "exports",
  "module",
  ts.transpileModule(source, {
    fileName: "maintenance-photo-upload.tsx",
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
)(
  (name) => (name === "@/lib/api-error" ? {} : require(name)),
  loaded.exports,
  loaded,
);
const validate = loaded.exports.maintenancePhotoError;
test("JPEG, PNG and WebP accept supported extensions, including uppercase", () => {
  for (const [name, type] of [
    ["Ảnh.JPG", "image/jpeg"],
    ["a.jpeg", "image/jpeg"],
    ["a.PNG", "image/png"],
    ["a.webp", "image/webp"],
  ])
    assert.equal(validate({ name, type, size: 123 }), "");
});
test("exactly 10 MiB is accepted; one byte over is rejected", () => {
  assert.equal(
    validate({ name: "a.png", type: "image/png", size: 10 * 1024 * 1024 }),
    "",
  );
  assert.match(
    validate({ name: "a.png", type: "image/png", size: 10 * 1024 * 1024 + 1 }),
    /10 MB/,
  );
});
test("empty file is rejected", () =>
  assert.match(
    validate({ name: "a.png", type: "image/png", size: 0 }),
    /không có dữ liệu/,
  ));
test("unsupported GIF, SVG, PDF and absent MIME are rejected", () => {
  for (const type of ["image/gif", "image/svg+xml", "application/pdf", ""])
    assert.match(
      validate({ name: "a.png", type, size: 1 }),
      /JPEG, PNG hoặc WebP/,
    );
});
test("executable renamed with supported MIME is rejected by extension", () =>
  assert.match(
    validate({ name: "a.exe", type: "image/png", size: 1 }),
    /JPEG, PNG hoặc WebP/,
  ));
