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
    "module",
    "exports",
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      },
    ).outputText,
  )(resolve, m, m.exports);
  return m.exports;
}
const format = load("lib/format.ts");
const tree = (n) =>
  !n || typeof n !== "object"
    ? []
    : Array.isArray(n)
      ? n.flatMap(tree)
      : [n, ...tree(n.props?.children)];
const text = (n) =>
  n == null || typeof n === "boolean"
    ? ""
    : Array.isArray(n)
      ? n.map(text).join("")
      : typeof n === "object"
        ? text(n.props?.children)
        : String(n);
function fixture({
  act = async () => true,
  portal = "admin",
  allowed = true,
} = {}) {
  const state = [];
  let cursor = 0;
  const calls = [];
  const detail = {
    identityVerified: false,
    progress: { canVerifyIdentity: allowed },
    identityProfile: {
      fields: [
        { key: "full_name", label: "Họ tên", present: true },
        { key: "date_of_birth", label: "Ngày sinh", present: true },
        { key: "identity_number", label: "Số giấy tờ tùy thân", present: true },
      ],
      complete: true,
      canEdit: allowed,
      dataHash: "a".repeat(64),
      full_name: "Fixture renter",
      date_of_birth: "2006-01-18T17:00:00.000Z",
      identity_number: "••••1234",
      verification: null,
    },
  };
  const component = load(
    "components/shared/onboarding-identity-profile.tsx",
    (name) => {
      if (name === "react")
        return {
          ...React,
          useState(initial) {
            const i = cursor++;
            if (!(i in state))
              state[i] = typeof initial === "function" ? initial() : initial;
            return [
              state[i],
              (v) => {
                state[i] = typeof v === "function" ? v(state[i]) : v;
              },
            ];
          },
          useRef(initial) {
            const i = cursor++;
            return (state[i] ??= { current: initial });
          },
        };
      if (name === "next/link") return () => null;
      if (name === "@/lib/format") return format;
      if (name === "@/lib/api-error") return load("lib/api-error.ts");
      return require(name);
    },
  ).OnboardingIdentityProfile;
  const render = () => {
    cursor = 0;
    return component({
      detail,
      portal,
      busy: false,
      act: async (...args) => {
        calls.push(args);
        const ok = await act(...args);
        if (ok) {
          detail.identityVerified = true;
          detail.progress.canVerifyIdentity = false;
          detail.identityProfile.verification = {
            actor_name: "Fixture manager",
            verified_at: "2026-12-18T01:00:00Z",
            evidence_reference: args[1].reference,
          };
        }
        return ok;
      },
    });
  };
  const button = (label) =>
    tree(render()).find((n) => n.type === "button" && text(n) === label);
  const field = () =>
    tree(render()).find(
      (n) => n.type === "input" && n.props.name === "reference",
    );
  return {
    render,
    button,
    field,
    calls,
    detail,
    open() {
      button("Xác minh hồ sơ").props.onClick();
    },
    fill(v) {
      field().props.onChange({ target: { value: v } });
    },
    check(v) {
      tree(render())
        .find((n) => n.type === "input" && n.props.type === "checkbox")
        .props.onChange({ target: { checked: v } });
    },
    submit() {
      return tree(render())
        .find((n) => n.type === "form")
        .props.onSubmit({ preventDefault() {} });
    },
  };
}
test("calendar birthday and legacy UTC midnight are formatted without browser timezone drift", () => {
  for (const zone of [
    "UTC",
    "Asia/Ho_Chi_Minh",
    "America/Los_Angeles",
    "Pacific/Kiritimati",
  ]) {
    const previous = process.env.TZ;
    try {
      process.env.TZ = zone;
      assert.equal(format.formatDateOnly("2006-01-19"), "19/01/2006");
      assert.equal(
        format.dateInputValue("2006-01-18T17:00:00.000Z"),
        "2006-01-19",
      );
      assert.equal(
        format.formatDateOnly("2006-01-18T17:00:00.000Z"),
        "19/01/2006",
      );
      assert.equal(
        format.formatDateOnly("2006-01-19T00:00:00+07:00"),
        "19/01/2006",
      );
      assert.equal(format.formatDateOnly("2000-02-29"), "29/02/2000");
      for (const invalid of [
        null,
        "",
        "invalid",
        "2006-02-29",
        "2006-02-30T17:00:00Z",
      ])
        assert.equal(format.formatDateOnly(invalid), "—");
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  }
});
test("review renders dd/MM/yyyy, keeps identity masked and uses exact manual-reference guidance", () => {
  const h = fixture();
  h.open();
  const content = text(h.render());
  assert.match(content, /19\/01\/2006/);
  assert.doesNotMatch(content, /2006-01-18T/);
  assert.match(content, /••••1234/);
  assert.equal(
    h.field().props.placeholder,
    "Ví dụ: HS-NT-001 hoặc BBXM-20261218-001",
  );
  assert.match(
    content,
    /Nhập mã hồ sơ, mã chứng từ hoặc số biên bản thực tế đã kiểm tra để phục vụ tra cứu và đối chiếu khi cần thiết\./,
  );
  assert.equal(h.field().props.value, "");
  assert.equal(h.calls.length, 0);
});
test("date edit input receives a calendar date instead of a timestamp", () => {
  const h = fixture();
  h.button("Cập nhật hồ sơ người thuê").props.onClick();
  assert.equal(
    tree(h.render()).find((n) => n.props?.name === "dateOfBirth").props
      .defaultValue,
    "2006-01-19",
  );
});
test("blank/whitespace reference and missing review cannot submit even with forced submit", async () => {
  const h = fixture();
  h.open();
  h.check(true);
  h.fill(" \t ");
  assert.equal(h.button("Xác nhận đã đối chiếu hồ sơ").props.disabled, true);
  await h.submit();
  assert.equal(h.calls.length, 0);
  assert.match(text(h.render()), /Vui lòng nhập mã/);
  h.fill("HS-NT-001");
  h.check(false);
  await h.submit();
  assert.equal(h.calls.length, 0);
  assert.match(text(h.render()), /Cần xác nhận/);
});
test("explicit review sends the trimmed manual code/hash once and displays server-refreshed verification", async () => {
  let release;
  const pending = new Promise((r) => {
    release = r;
  });
  const h = fixture({ act: () => pending });
  h.open();
  h.fill("  HS-NT-001  ");
  h.check(true);
  const first = h.submit();
  await h.submit();
  assert.equal(h.calls.length, 1);
  assert.equal(h.field().props.disabled, true);
  assert.deepEqual(h.calls[0], [
    "identity-verification",
    {
      reference: "HS-NT-001",
      documentsReviewed: true,
      dataHash: "a".repeat(64),
    },
  ]);
  release(true);
  await first;
  const content = text(h.render());
  assert.match(content, /Đã xác minh hồ sơ người thuê/);
  assert.match(content, /Hồ sơ đã xác minh/);
  assert.match(content, /Fixture manager/);
  assert.match(content, /HS-NT-001/);
  assert.match(content, /Thời gian xác minh/);
});
test("failed verification preserves manual input and review state for a deliberate retry", async () => {
  for (const act of [
    async () => false,
    async () => {
      throw new Error("fixture");
    },
  ]) {
    const h = fixture({ act });
    h.open();
    h.fill("BBXM-20261218-001");
    h.check(true);
    await h.submit();
    assert.equal(h.field().props.value, "BBXM-20261218-001");
    assert.equal(h.detail.identityVerified, false);
    assert.ok(tree(h.render()).some((n) => n.props?.role === "alert"));
    assert.equal(h.button("Xác nhận đã đối chiếu hồ sơ").props.disabled, false);
    assert.equal(h.calls.length, 1);
  }
});
test("read-only portal receives no verification or edit actions", () => {
  const h = fixture({ portal: "tenant", allowed: false });
  assert.equal(h.button("Xác minh hồ sơ"), undefined);
  assert.equal(h.button("Cập nhật hồ sơ người thuê"), undefined);
  assert.equal(h.calls.length, 0);
});
