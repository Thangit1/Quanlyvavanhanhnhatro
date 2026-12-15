/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
function load(file) {
  const m = { exports: {} };
  new Function(
    "require",
    "exports",
    "module",
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      },
    ).outputText,
  )(
    (name) =>
      name === "@/lib/contract-document"
        ? load("lib/contract-document.ts")
        : require(name),
    m.exports,
    m,
  );
  return m.exports;
}
const lib = load("lib/contract-document.ts"),
  { ContractDocument } = load("components/shared/contract-document.tsx");
const field = (key, value) =>
  `${key}: ${String(value).replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r")}\n`;
const rows = (label, items) =>
  label +
  "\n" +
  items
    .map((row) =>
      Object.keys(row)
        .sort()
        .map((k) => field(k, row[k]))
        .join(""),
    )
    .join("");
function snapshot({
  services = [],
  extended = [],
  terms = [],
  utility = [],
  general = {},
} = {}) {
  return (
    "NỘI DUNG HỢP ĐỒNG — XÁC NHẬN NỘI BỘ\n" +
    Object.entries({
      id: 991,
      room_id: 998,
      tenant_profile_id: 999,
      code: "HD-SAVED",
      room_code: "P-SAVED",
      property_name: "Nhà trọ đã chốt",
      address: "Địa chỉ đã chốt",
      landlord_name: "Chủ nhà đã chốt",
      tenant_name: "Người thuê đã chốt",
      start_date: "2026-12-01",
      end_date: "2027-12-01",
      agreed_monthly_rent: "2500000",
      deposit_amount: "0",
      payment_cycle: "MONTHLY",
      payment_due_day: "5",
      notice_period_days: "30",
      initial_payment_required: "false",
      ...general,
    })
      .map(([k, v]) => field(k, v))
      .join("") +
    rows("Đơn giá điện nước", utility) +
    rows("Dịch vụ", services) +
    rows("Điều khoản", terms) +
    (extended.length ? rows("Service snapshot v1", extended) : "")
  );
}
const version = (content) => ({
  version: 2,
  content,
  content_hash: "saved-hash",
});
const render = (content, confirmations = []) =>
  renderToStaticMarkup(
    React.createElement(ContractDocument, {
      version: version(content),
      confirmations,
    }),
  );
test("legacy and extended service snapshots parse all rows and merge by code, not live catalog order", () => {
  const content = snapshot({
    services: [
      {
        code: "WIFI",
        name: "Internet",
        unit_price: 100000,
        calculation_method: "FIXED",
        effective_date: "2026-12-01",
      },
      {
        code: "PARK",
        name: "Gửi xe",
        unit_price: 50000,
        calculation_method: "PER_PERSON",
        effective_date: "2026-12-01",
      },
    ],
    extended: [
      {
        code: "PARK",
        catalog_service_id: 123,
        description: "Dòng 1\nDòng 2: chi tiết \\n",
        quantity: 2,
        unit: "người",
        status: "INACTIVE",
        billing_cycle: "MONTHLY",
        end_date: "2027-01-01",
        note: "Ghi chú",
        prorate: true,
      },
      {
        code: "WIFI",
        catalog_service_id: 124,
        description: "Miễn phí kỳ đầu",
        quantity: 1,
        unit: "phòng",
        status: "ACTIVE",
        billing_cycle: "MONTHLY",
        end_date: "",
        note: "",
        prorate: false,
      },
    ],
  });
  const parsed = lib.parseContractDocument(content);
  assert.equal(parsed.readable, true);
  assert.equal(parsed.services.length, 2);
  assert.equal(parsed.services[1].quantity, "2");
  assert.equal(parsed.services[1].description, "Dòng 1\nDòng 2: chi tiết \\n");
  const html = render(content);
  for (const value of [
    "Internet",
    "Gửi xe",
    "Không áp dụng",
    "Dòng 2: chi tiết",
    "Tính theo số ngày sử dụng:",
  ])
    assert.ok(html.includes(value));
  assert.doesNotMatch(
    html,
    /catalog_service_id|room_id|tenant_profile_id|Service snapshot|INACTIVE|MONTHLY/,
  );
});
test("all eight articles, national header, zero amounts and exact dates are Vietnamese without technical fields", () => {
  const html = render(snapshot());
  assert.match(html, /HỢP ĐỒNG THUÊ PHÒNG TRỌ/);
  for (let i = 1; i <= 8; i++) assert.ok(html.includes(`Điều ${i}.`));
  assert.match(html, /0 VND/);
  assert.match(html, /01\/12\/2026/);
  assert.match(html, /2\.500\.000 VND/);
  assert.match(html, /Times New Roman/);
  assert.match(html, /không ghi nhận dịch vụ/);
  assert.doesNotMatch(
    html,
    /991|998|999|deposit_amount|start_date|saved-hash|undefined|NaN/,
  );
});
test("original multiline terms and hostile HTML remain literal, without adding penalties or obligations", () => {
  const terms = [
    {
      title: "Nội dung riêng",
      content: "Giữ nguyên dòng 1\nDòng 2: a\\b\n<script>alert(1)</script>",
    },
  ];
  const content = snapshot({ terms });
  const parsed = lib.parseContractDocument(content);
  assert.deepEqual(parsed.terms, terms);
  const html = render(content);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>|phạt chậm trả|tịch thu tiền cọc/);
});
test("all translated payment choices and cycles use snapshot values", () => {
  for (const [key, label] of Object.entries({
    CASH: "Tiền mặt",
    BANK_TRANSFER: "Chuyển khoản ngân hàng",
    VNPAY: "Thanh toán qua VNPay",
    MOMO: "Thanh toán qua ví MoMo",
  })) {
    const html = render(
      snapshot({
        general: { payment_method: key, payment_cycle: "QUARTERLY" },
      }),
    );
    assert.ok(html.includes(label));
    assert.ok(html.includes("Hàng quý"));
    assert.ok(!html.includes(key));
  }
  assert.equal(lib.contractCycle("6"), "6 tháng/lần");
});
test("missing historical data stays missing rather than defaulting to money, payment method or current data", () => {
  const html = render(
    snapshot({
      general: { agreed_monthly_rent: "", deposit_amount: "", start_date: "" },
    }),
  );
  assert.match(html, /Chưa được lưu trong phiên bản này/);
  assert.doesNotMatch(html, /NaN|Invalid Date|Tiền mặt|Chuyển khoản/);
  for (const value of [undefined, "", "bad", "2026-02-30"])
    assert.equal(lib.contractDate(value), lib.contractMissing);
  assert.equal(lib.contractDate("2026-01-02T10:15:00"), "02/01/2026");
});
test("confirmation labels only include the party and original version hash, with no manufactured signatures", () => {
  const html = render(snapshot(), [
    {
      party: "TENANT",
      content_hash: "saved-hash",
      actor_name: "Người thuê đã xác nhận",
      confirmed_at: "2026-12-02T10:00:00",
    },
    {
      party: "LANDLORD",
      content_hash: "other-hash",
      actor_name: "Sai phiên bản",
      confirmed_at: "2026-12-02",
    },
  ]);
  assert.match(html, /Người thuê đã xác nhận/);
  assert.match(html, /02\/12\/2026/);
  assert.doesNotMatch(html, /Sai phiên bản/);
  assert.match(html, /không phải chữ ký điện tử được chứng nhận/);
});
test("prose legacy contracts remain literal; unknown machine snapshots report unreadable without leaking keys", () => {
  assert.match(
    render("Nội dung hợp đồng cũ đã thỏa thuận."),
    /Nội dung hợp đồng cũ đã thỏa thuận/,
  );
  for (const content of [
    '{"room_id":123}',
    "room_id: 123",
    snapshot() + "unknown_cost: 123\n",
  ]) {
    assert.equal(lib.parseContractDocument(content).readable, false);
    assert.doesNotMatch(render(content), /room_id|unknown_cost|123/);
  }
});
test("projection preserves the original bytes, version and digest", () => {
  const crypto = require("node:crypto"),
    v = Object.freeze(
      version(snapshot({ terms: [{ title: "Gốc", content: "a\\n\nb" }] })),
    );
  const before = JSON.stringify(v),
    hash = crypto.createHash("sha256").update(v.content).digest("hex");
  renderToStaticMarkup(React.createElement(ContractDocument, { version: v }));
  assert.equal(JSON.stringify(v), before);
  assert.equal(
    crypto.createHash("sha256").update(v.content).digest("hex"),
    hash,
  );
});
