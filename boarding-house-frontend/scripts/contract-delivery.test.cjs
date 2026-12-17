/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  React = require("react");
function load(file, resolve = require) {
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
  )(resolve, m.exports, m);
  return m.exports;
}
const rules = load("lib/contract-delivery.ts");
const tree = (node) =>
  node == null || typeof node !== "object"
    ? []
    : Array.isArray(node)
      ? node.flatMap(tree)
      : [node, ...tree(node.props?.children)];
const text = (node) =>
  node == null || typeof node === "boolean"
    ? ""
    : Array.isArray(node)
      ? node.map(text).join("")
      : typeof node === "object"
        ? text(node.props?.children)
        : String(node);
function harness({
  seconds = 0,
  deliveries = [],
  enabled = true,
  resend,
} = {}) {
  const slots = [];
  let cursor = 0,
    calls = 0;
  const keys = [];
  const query = {
    dataUpdatedAt: Date.now(),
    data: {
      businessEmailEnabled: enabled,
      contractStatus: "PENDING_CONFIRMATION",
      contractUrl: "https://fixture.vercel.app/tenant/contracts/12",
      resendAfterSeconds: seconds,
      deliveries,
      submissionErrors: [],
    },
    refetch: async () => ({ data: query.data }),
  };
  const { ContractDeliveryStatus } = load(
    "components/admin/contracts/contract-delivery-status.tsx",
    (name) => {
      if (name === "react")
        return {
          ...React,
          useEffect: () => {},
          useState(initial) {
            const i = cursor++;
            if (!(i in slots))
              slots[i] = typeof initial === "function" ? initial() : initial;
            return [
              slots[i],
              (value) => {
                slots[i] =
                  typeof value === "function" ? value(slots[i]) : value;
              },
            ];
          },
          useRef(initial) {
            const i = cursor++;
            return (slots[i] ??= { current: initial });
          },
        };
      if (name === "next/link") return () => null;
      if (name === "@/hooks/use-scoped-query")
        return { useScopedQuery: () => query };
      if (name === "@/lib/contract-delivery") return rules;
      if (name === "@/lib/format") return load("lib/format.ts");
      if (name === "@/lib/api-error")
        return { apiErrorMessage: () => "Lỗi mạng thử nghiệm" };
      if (name === "@/services/contract-delivery.service")
        return {
          contractDeliveryService: {
            resend: async (id, key) => {
              calls++;
              keys.push(key);
              assert.equal(id, 12);
              if (resend) await resend();
              query.data = { ...query.data, resendAfterSeconds: 60 };
              query.dataUpdatedAt = Date.now();
            },
          },
        };
      return require(name);
    },
  );
  const render = () => {
    cursor = 0;
    return ContractDeliveryStatus({ contractId: 12 });
  };
  const button = () =>
    tree(render()).find(
      (n) => n.type === "button" && text(n).includes("Gửi lại"),
    );
  return {
    advance: () => {
      slots[0] = Date.now();
    },
    render,
    button,
    query,
    keys,
    get calls() {
      return calls;
    },
  };
}
test("countdown follows server seconds and stops at zero", () => {
  assert.equal(rules.resendRemaining(60000, 0), 60);
  assert.equal(rules.resendRemaining(60000, 59001), 1);
  assert.equal(rules.resendRemaining(60000, 61000), 0);
  const old = Date.now;
  let now = 100000;
  Date.now = () => now;
  try {
    const h = harness({ seconds: 60 });
    assert.match(text(h.button()), /60 giây/);
    assert.equal(h.button().props.disabled, true);
    now += 61000;
    h.advance();
    assert.equal(text(h.button()), "Gửi lại email");
    assert.equal(h.button().props.disabled, false);
  } finally {
    Date.now = old;
  }
});
test("configured success, in-app and activation labels reflect backend states without inventing success", () => {
  const deliveries = [
    { id: 1, source_key: "ONBOARD:SENT:1", channel: "EMAIL", status: "SENT" },
    {
      id: 2,
      source_key: "ONBOARD:SENT:1",
      channel: "IN_APP",
      status: "DELIVERED",
    },
    {
      id: 3,
      source_key: "ONBOARD:ACTIVATE:1",
      channel: "EMAIL",
      status: "SENT",
    },
  ];
  const h = harness({ deliveries });
  const rows = tree(h.render())
    .filter((n) => n.type === "li")
    .map(text);
  assert.match(rows[2], /Gửi hợp đồng.*EmailĐã gửi/);
  assert.match(rows[1], /Thông báo nội bộĐã thông báo/);
  assert.match(rows[0], /Kích hoạt tài khoản.*EmailĐã gửi/);
  const failed = harness({
    deliveries: [
      {
        ...deliveries[0],
        status: "FAILED",
        result_code: "SMTP_NOT_CONFIGURED",
      },
    ],
  });
  const row = text(tree(failed.render()).find((n) => n.type === "li"));
  assert.match(row, /Chủ nhà chưa bật email|SMTP/);
  assert.doesNotMatch(row, /SMTP_NOT_CONFIGURED|Đã gửi/);
});
test("disabled business email and queued work cannot be resent from the button", () => {
  assert.equal(harness({ enabled: false }).button().props.disabled, true);
  assert.equal(
    harness({
      deliveries: [
        {
          id: 1,
          source_key: "ONBOARD:SENT:1",
          channel: "EMAIL",
          status: "QUEUED",
        },
      ],
    }).button().props.disabled,
    true,
  );
});
test("resend locks double clicks, retains no duplicate submission and starts backend countdown", async () => {
  let release;
  const pending = new Promise((r) => {
    release = r;
  });
  const h = harness({ resend: () => pending });
  const click = h.button().props.onClick;
  const first = click(),
    second = click();
  assert.equal(h.calls, 1);
  release();
  await Promise.all([first, second]);
  assert.match(text(h.button()), /60 giây/);
  assert.equal(h.keys.length, 1);
  assert.ok(h.keys[0].length >= 8);
});
test("HTTP429 honors Retry-After and is Vietnamese; network retry reuses idempotency key", async () => {
  const old = Date.now;
  let now = 100000;
  Date.now = () => now;
  try {
    const h = harness({
      resend: () => {
        throw {
          isAxiosError: true,
          response: { status: 429, headers: { "retry-after": "17" } },
        };
      },
    });
    h.query.data.resendAfterSeconds = undefined;
    await h.button().props.onClick();
    assert.match(text(h.render()), /Gửi lại quá nhanh/);
    assert.match(text(h.button()), /17 giây/);
    assert.equal(h.button().props.disabled, true);
    now += 18000;
    h.advance();
    assert.equal(h.button().props.disabled, false);
    await h.button().props.onClick();
    assert.equal(h.keys[0], h.keys[1]);
  } finally {
    Date.now = old;
  }
});
test("required SMTP errors have Vietnamese explanations", () => {
  for (const code of [
    "SMTP_NOT_CONFIGURED",
    "BUSINESS_EMAIL_DISABLED",
    "SMTP_AUTH_FAILED",
    "TEST_RECIPIENT_NOT_ALLOWED",
  ]) {
    assert.notEqual(rules.deliveryErrorLabel(code), code);
    assert.ok(rules.deliveryErrorLabel(code).length > 20);
  }
});

test("collapsed history prioritizes the latest of each kind/channel without mutating the full history", () => {
  const rows = [
    {
      id: 12,
      source_key: "ONBOARD:SENT:2",
      channel: "EMAIL",
      status: "FAILED",
    },
    { id: 11, source_key: "ONBOARD:SENT:2", channel: "EMAIL", status: "SENT" },
    { id: 10, source_key: "ONBOARD:SENT:1", channel: "EMAIL", status: "SENT" },
    {
      id: 9,
      source_key: "ONBOARD:SENT:2",
      channel: "IN_APP",
      status: "DELIVERED",
    },
    {
      id: 8,
      source_key: "ONBOARD:ACTIVATE:1",
      channel: "EMAIL",
      status: "SENT",
    },
    { id: 7, source_key: "ONBOARD:SENT:1", channel: "EMAIL", status: "SENT" },
  ];
  assert.deepEqual(
    rules.deliveryHistory(rows, false).map((r) => r.id),
    [12, 9, 8],
  );
  assert.deepEqual(rules.deliveryHistory(rows, true), rows);
  assert.equal(rows.length, 6);
  assert.deepEqual(rules.deliveryHistory([], false), []);
  assert.equal(rules.deliveryHistory(rows.slice(0, 2), false).length, 2);
  assert.deepEqual(
    rules.deliveryHistory(rows.slice(0, 4), false).map((r) => r.id),
    [12, 11, 9],
  );
});

test("history expands/collapses, displays timestamps, keeps actions outside scrolling and stays collapsed after resend", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    id: 12 - i,
    source_key: "ONBOARD:SENT:1",
    channel: "EMAIL",
    status: "SENT",
    created_at: "2026-12-18T01:00:00Z",
    finished_at: "2026-12-18T01:01:00Z",
  }));
  const h = harness({ deliveries: rows });
  const toggle = () =>
    tree(h.render()).find(
      (n) => n.type === "button" && n.props["aria-expanded"] !== undefined,
    );
  const list = () => tree(h.render()).find((n) => n.type === "ul");
  assert.equal(tree(list()).filter((n) => n.type === "li").length, 3);
  assert.equal(text(toggle()), "Xem lịch sử gửi (12)");
  assert.equal(toggle().props["aria-expanded"], false);
  assert.match(text(h.render()), /Gửi lúc:/);
  assert.equal(
    tree(list()).find((n) => n.type === "time").props.dateTime,
    rows[0].finished_at,
  );
  toggle().props.onClick();
  assert.equal(text(toggle()), "Thu gọn");
  assert.equal(tree(list()).filter((n) => n.type === "li").length, 12);
  assert.match(list().props.className, /max-h-\[300px\].*overflow-y-auto/);
  assert.equal(tree(list()).filter((n) => n.type === "button").length, 0);
  assert.match(text(h.render()), /Sao chép liên kết hợp đồng/);
  toggle().props.onClick();
  h.query.refetch = async () => {
    h.query.data = {
      ...h.query.data,
      deliveries: [{ ...rows[0], id: 13 }, ...rows],
    };
    return { data: h.query.data };
  };
  await h.button().props.onClick();
  assert.equal(toggle().props["aria-expanded"], false);
  assert.equal(text(toggle()), "Xem lịch sử gửi (13)");
  assert.equal(tree(list()).filter((n) => n.type === "li").length, 3);
});
