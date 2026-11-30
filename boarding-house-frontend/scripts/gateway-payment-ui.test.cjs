/* eslint-disable @typescript-eslint/no-require-imports -- Component test harness. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, mocks) {
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const sandbox = { exports: {} };
  vm.runInNewContext(compiled, {
    module: sandbox,
    exports: sandbox.exports,
    require: (name) =>
      Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  });
  return sandbox.exports;
}

function render(status, environment = "PRODUCTION", provider = "VNPAY") {
  let stateIndex = 0;
  const session = {
    id: 7,
    provider,
    environment,
    status,
    checkout_url: "https://sandbox.vnpayment.vn/test",
  };
  const mocks = {
    react: {
      ...React,
      useState: (initial) =>
        React.useState(stateIndex++ === 0 ? session : initial),
    },
    "@/hooks/use-tenant-gateway": {
      useInvoiceGateways: () => ({ data: [{ provider, environment }] }),
      useGatewayActions: () => ({
        create: { mutateAsync: () => Promise.resolve(session) },
        refresh: { mutateAsync: () => Promise.resolve(session) },
        change: { mutateAsync: () => Promise.resolve(session) },
      }),
    },
    "@tanstack/react-query": {
      useQueryClient: () => ({ invalidateQueries: () => Promise.resolve() }),
    },
    "@/lib/api-error": { apiErrorMessage: () => "Provider error" },
  };
  mocks["./momo-mock-checkout"] = load(
    "src/components/tenant/invoices/momo-mock-checkout.tsx",
    { "@/lib/format": { formatCurrency: (v) => `${v} đ` } },
  );
  const panel = load(
    "src/components/tenant/invoices/gateway-payment-panel.tsx",
    mocks,
  );
  return renderToStaticMarkup(
    React.createElement(panel.GatewayPaymentPanel, { invoiceId: 11 }),
  );
}

test("pending session exposes checkout while requiring verified server result", () => {
  const html = render("PENDING");
  assert.match(html, /href=/);
  assert.match(html, /không xác nhận đã thu tiền/);
});
test("failed session keeps debt warning and hides stale checkout", () => {
  const html = render("FAILED");
  assert.match(html, /Hóa đơn chưa được thanh toán/);
  assert.doesNotMatch(html, /href=/);
});
test("review state prevents initiating another payment", () => {
  const html = render("REVIEW_REQUIRED");
  assert.match(html, /disabled=""/);
  assert.match(html, /Vui lòng chưa thanh toán lại/);
  assert.doesNotMatch(html, /href=/);
});
test("sandbox success remains labelled and does not claim real payment", () => {
  const html = render("TEST_SUCCEEDED", "TEST");
  assert.match(html, /Sandbox thành công/);
  assert.match(html, /hóa đơn thật vẫn giữ công nợ/);
  assert.doesNotMatch(html, /href=/);
});

test("MoMo mock controls are explicit and do not expose a real checkout link", () => {
  const html = render("PENDING", "TEST", "SIMULATED");
  assert.match(html, /MoMo \(mô phỏng\)/);
  assert.match(html, /MÔ PHỎNG · DEMO/);
  assert.match(html, /Xác nhận thanh toán/);
  assert.match(html, /Ví không đủ số dư/);
  assert.match(html, /không thu tiền thật/);
  assert.match(html, /không trừ tiền thật/);
  assert.match(html, /QR minh họa/);
  assert.doesNotMatch(html, /href=/);
});
test("MoMo mock success never claims the real invoice was paid", () => {
  const html = render("TEST_SUCCEEDED", "TEST", "SIMULATED");
  assert.match(html, /thanh toán thành công \(demo\)/);
  assert.match(html, /Hóa đơn thật vẫn giữ công nợ/);
});
test("expired attempts allow retry but never claim collected money", () => {
  const html = render("EXPIRED");
  assert.match(html, /hết hạn/);
  assert.match(html, /công nợ không tự thay đổi/);
  assert.doesNotMatch(html, /href=/);
});
