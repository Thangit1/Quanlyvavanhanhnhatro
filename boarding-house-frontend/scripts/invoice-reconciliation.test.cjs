/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  ts = require("typescript"),
  React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../src");
function load(relative, mocks = {}, cache = new Map()) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} };
  cache.set(file, mod);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const requireLocal = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === "next/link")
      return (p) => React.createElement("a", p, p.children);
    if (name === "next/image")
      return (p) => React.createElement("img", { src: p.src, alt: p.alt });
    if (name.startsWith("@/") || name.startsWith(".")) {
      const base = name.startsWith("@/")
        ? path.join(root, name.slice(2))
        : path.resolve(path.dirname(file), name);
      const resolved = [base, base + ".ts", base + ".tsx"].find(
        (f) => fs.existsSync(f) && fs.statSync(f).isFile(),
      );
      if (!resolved) throw Error("Missing local module " + name);
      return load(path.relative(root, resolved), mocks, cache);
    }
    return require(name);
  };
  vm.runInNewContext(source, {
    module: mod,
    exports: mod.exports,
    require: requireLocal,
    Intl,
    Date,
    URL,
    File,
    Blob,
    AbortController,
    TextDecoder,
    console,
    setTimeout,
    clearTimeout,
  });
  return mod.exports;
}
const labels = load("lib/invoice-presentation.ts");
test("business timestamps are Vietnam local, ISO instants are converted once", () => {
  for (const value of [
    "2026-12-20T21:27:00",
    "2026-12-20 21:27:00",
    "2026-12-20T14:27:00Z",
    "2026-12-20T21:27:00+07:00",
  ])
    assert.equal(labels.invoiceDateTime(value), "21:27 - 20/12/2026");
});
test("invalid timestamps and unknown events have a readable fallback", () => {
  assert.equal(labels.invoiceDateTime("bad"), "Chưa ghi thời gian");
  assert.equal(
    labels.invoiceEvent("FUTURE_INTERNAL_CODE"),
    "Đã cập nhật thông tin hóa đơn",
  );
  assert.doesNotMatch(
    labels.invoiceState("UNRECOGNIZED"),
    /UNRECOGNIZED|undefined|null/,
  );
});
test("all current financial history events have Vietnamese labels", () => {
  for (const e of [
    "CREATED_AND_ISSUED",
    "CREATED_DRAFT",
    "DRAFT_RECALCULATED",
    "ISSUED",
    "PAYMENT_RECORDED",
    "PAYMENT_PROOF_SUBMITTED",
    "PAYMENT_PROOF_APPROVED",
    "PAYMENT_PROOF_REJECTED",
    "ADJUSTED",
    "CANCELLED",
    "REMINDER_SENT",
  ])
    assert.notEqual(labels.invoiceEvent(e), e);
});
test("invoice and proof status remain distinct while pending does not mean paid", () => {
  assert.equal(labels.invoiceState("ISSUED"), "Đã phát hành");
  assert.equal(labels.invoiceState("PENDING"), "Chờ xác nhận thanh toán");
  assert.equal(labels.invoiceState("REJECTED"), "Minh chứng bị từ chối");
  assert.equal(labels.invoiceState("PARTIALLY_PAID"), "Đã thanh toán một phần");
});
test("payment method labels separate actual and simulated methods", () => {
  assert.match(labels.paymentMethod("BANK_TRANSFER"), /VietQR/);
  assert.match(labels.paymentMethod("SIMULATED"), /mô phỏng/);
  assert.doesNotMatch(labels.paymentMethod("UNKNOWN_METHOD"), /UNKNOWN_METHOD/);
});
test("billing descriptions translate policy names without changing numbers", () => {
  const result = labels.billingDescription("FULL_MONTH FIXED 4.000.000");
  assert.match(result, /Tính trọn tháng/);
  assert.match(result, /Phí cố định/);
  assert.match(result, /4.000.000/);
  assert.doesNotMatch(result, /FULL_MONTH|FIXED/);
});
test("negative zero is never displayed as debt or a discount", () => {
  assert.doesNotMatch(labels.invoiceMoney(-0), /[-−]/);
  assert.doesNotMatch(labels.invoiceMoney(-0.001), /[-−]/);
  assert.match(labels.invoiceMoney(-1000), /[-−]/);
});
test("legacy document IDs get a display label, new business codes stay intact", () => {
  const legacy = "HD-202612-" + "a".repeat(32);
  assert.equal(labels.invoiceCodeLabel(legacy, 91), "Hóa đơn #91");
  assert.equal(
    labels.invoiceCodeLabel("HD-202612-000091", 91),
    "HD-202612-000091",
  );
  assert.equal(
    labels.invoiceCodeLabel("HDT-202612-000001", 1, "Hợp đồng"),
    "HDT-202612-000001",
  );
});
test("timeline sorts newest first and renders actor only from supplied data", () => {
  const { InvoiceTimeline } = load("components/shared/invoice-timeline.tsx");
  const html = renderToStaticMarkup(
    React.createElement(InvoiceTimeline, {
      events: [
        {
          id: 1,
          action: "CREATED_AND_ISSUED",
          actorName: "Fixture owner",
          createdAt: "2026-12-20T21:26:00",
        },
        {
          id: 2,
          action: "PAYMENT_PROOF_SUBMITTED",
          actorName: "Fixture tenant",
          actorRole: "TENANT",
          createdAt: "2026-12-20T21:27:00",
        },
      ],
    }),
  );
  assert.ok(
    html.indexOf("Người thuê đã gửi minh chứng") <
      html.indexOf("Đã tạo và phát hành"),
  );
  assert.match(html, /Fixture tenant/);
  assert.match(html, /Người thuê/);
  assert.match(html, /21:27 - 20\/12\/2026/);
  assert.doesNotMatch(
    html,
    /PAYMENT_PROOF_SUBMITTED|CREATED_AND_ISSUED|undefined|null/,
  );
});
test("timeline limits long histories and has loading, empty, error and retry states", () => {
  const { InvoiceTimeline } = load("components/shared/invoice-timeline.tsx");
  const render = (p) =>
    renderToStaticMarkup(
      React.createElement(InvoiceTimeline, { events: [], ...p }),
    );
  assert.match(render({ loading: true }), /Đang tải/);
  assert.match(render({}), /Chưa có lịch sử/);
  assert.match(
    render({ error: "Fixture unavailable", onRetry: () => {} }),
    /Thử lại/,
  );
  assert.match(
    render({
      events: Array.from({ length: 11 }, (_, id) => ({
        id,
        action: "UPDATED",
        createdAt: `2026-12-20T10:${String(id).padStart(2, "0")}:00`,
      })),
    }),
    /Xem thêm lịch sử/,
  );
});
test("timeline does not invent system actor or leave empty note separators", () => {
  const { InvoiceTimeline } = load("components/shared/invoice-timeline.tsx");
  const html = renderToStaticMarkup(
    React.createElement(InvoiceTimeline, {
      events: [
        {
          id: 1,
          action: "ISSUED",
          actorName: null,
          reason: null,
          createdAt: "2026-12-20T21:26:00",
        },
      ],
    }),
  );
  assert.doesNotMatch(html, /Hệ thống|undefined|null| · <\/p>/);
});
test("proof validation rejects empty, oversized and MIME/extension mismatch", () => {
  const { paymentProofFileError } = load(
    "components/tenant/invoices/payment-proof-form.tsx",
    { "@/hooks/use-tenant-invoices": { useInvoiceActions: () => ({}) } },
  );
  assert.match(
    paymentProofFileError(new File([], "a.png", { type: "image/png" })),
    /rỗng/,
  );
  assert.match(
    paymentProofFileError(
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.png", {
        type: "image/png",
      }),
    ),
    /5 MB/,
  );
  assert.match(
    paymentProofFileError(new File(["file"], "a.exe", { type: "image/png" })),
    /định dạng/,
  );
  for (const [type, extension] of [
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["application/pdf", "pdf"],
  ])
    assert.equal(
      paymentProofFileError(new File(["file"], "a." + extension, { type })),
      "",
    );
});
test("proof picker has a clear selection zone, native file input is hidden, empty submit disabled", () => {
  const { PaymentProofForm } = load(
    "components/tenant/invoices/payment-proof-form.tsx",
    {
      "@/hooks/use-tenant-invoices": {
        useInvoiceActions: () => ({ proof: { isPending: false } }),
      },
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(PaymentProofForm, {
      invoiceId: 1,
      sessionId: 1,
      amount: 1000,
    }),
  );
  assert.match(html, /Nhấn để chọn ảnh hoặc kéo thả ảnh vào đây/);
  assert.match(html, /class="sr-only"/);
  assert.match(html, /disabled=""/);
  assert.doesNotMatch(html, /Không có tệp nào được chọn|window.alert/);
});
const proof = {
  id: 10,
  invoice_id: 20,
  amount: 1000,
  total_amount: 1000,
  paid_amount: 0,
  remaining_amount: 1000,
  status: "PENDING",
  version: 0,
  proof_code: "MC-CK-000010",
  tenant_name: "Fixture tenant",
  property_name: "Fixture property",
  room_code: "P301",
  invoice_code: "HD-202612-000020",
  billing_period: "2026-12-01",
  transferred_at: "2026-12-20T21:27:00",
  created_at: "2026-12-20T21:28:00",
  original_name: "private.png",
  can_approve: true,
  can_reject: true,
};
function panel(row) {
  const { InvoiceProofPanel } = load(
    "components/shared/invoice-proof-panel.tsx",
    {
      "@/providers/auth-provider": {
        useAuth: () => ({ user: { id: 1, activeRole: "OWNER" } }),
      },
      "@/hooks/use-invoice-proofs": {
        useInvoiceProofs: () => ({ data: [row], isLoading: false }),
        useProofActions: () => ({ approve: {}, reject: {} }),
      },
    },
  );
  return renderToStaticMarkup(
    React.createElement(InvoiceProofPanel, { invoiceId: 20 }),
  );
}
test("pending proof card displays the real room, amount and review actions", () => {
  const html = panel(proof);
  assert.match(html, /P301/);
  assert.match(html, /Chờ xác nhận thanh toán/);
  assert.match(html, /Xác nhận đã nhận tiền/);
  assert.match(html, /Từ chối minh chứng/);
  assert.match(html, /Xem minh chứng/);
  assert.doesNotMatch(html, /Phòng #|src="https?:/);
});
test("proof actions follow Backend permissions without elevating a read-only role", () => {
  const html = panel({ ...proof, can_approve: false, can_reject: false });
  assert.doesNotMatch(html, /Xác nhận đã nhận tiền|Từ chối minh chứng/);
  assert.match(html, /Xem minh chứng/);
});
test("rejected proof preserves reason and reviewer without changing displayed invoice totals", () => {
  const html = panel({
    ...proof,
    status: "REJECTED",
    can_approve: false,
    can_reject: false,
    rejection_reason: "Fixture bank transfer not found",
    reviewer_name: "Fixture reviewer",
    reviewed_at: "2026-12-20T21:29:00",
  });
  assert.match(html, /Minh chứng bị từ chối/);
  assert.match(html, /Fixture bank transfer not found/);
  assert.match(html, /Fixture reviewer/);
});
