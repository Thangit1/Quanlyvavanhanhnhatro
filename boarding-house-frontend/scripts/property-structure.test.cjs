/* eslint-disable @typescript-eslint/no-require-imports */
// Component handlers with isolated hooks: no application API or database calls.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");

function load(file, resolve) {
  const source = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", source)(
    resolve,
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}
function nodes(node) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join("");
  if (!node || typeof node === "boolean") return "";
  return typeof node === "object" ? text(node.props?.children) : String(node);
}
function stateHooks() {
  const values = [];
  let cursor = 0;
  return {
    reset() {
      cursor = 0;
    },
    react: {
      ...React,
      useEffect() {},
      useState(initial) {
        const index = cursor++;
        if (!(index in values))
          values[index] = typeof initial === "function" ? initial() : initial;
        return [
          values[index],
          (next) => {
            values[index] =
              typeof next === "function" ? next(values[index]) : next;
          },
        ];
      },
      useRef(initial) {
        const index = cursor++;
        values[index] ??= { current: initial };
        return values[index];
      },
    },
  };
}
const component = () => null;
const integerInput = () => null;
const buildings = [
  {
    id: 11,
    code: "A",
    name: "Dãy A",
    displayOrder: 4,
    floors: [{ id: 21, code: "T1", name: "Tầng 1", displayOrder: 2 }],
  },
  { id: 12, code: "B", name: "Dãy B", displayOrder: 6, floors: [] },
];
function dialog({
  kind = "building",
  buildingId = 0,
  role = "OWNER",
  fail = false,
  floor,
} = {}) {
  const hooks = stateHooks(),
    calls = [],
    created = [];
  let closed = 0;
  const mutation = (type) => ({
    isPending: false,
    mutateAsync: async (payload) => {
      calls.push({ type, payload });
      if (fail) throw new Error("Rejected");
      return { id: 99 };
    },
  });
  const exports = load(
    "components/admin/properties/property-structure.tsx",
    (id) => {
      if (id === "react") return hooks.react;
      if (id === "@/components/ui/number-input")
        return { IntegerInput: integerInput };
      if (id === "@/lib/floor-number")
        return load("lib/floor-number.ts", require);
      if (id === "@/hooks/use-admin-properties")
        return {
          useAdminProperty: () => ({
            data: { name: "Property", buildings, floors: [] },
          }),
          usePropertyMutations: () => ({
            building: mutation("building"),
            floor: mutation("floor"),
            floorNumber: mutation("floorNumber"),
          }),
        };
      if (id === "@/providers/auth-provider")
        return { useAuth: () => ({ user: { activeRole: role } }) };
      if (id === "@/components/admin/accounts/account-ui")
        return { AccountModal: component };
      if (id === "@/lib/api-error")
        return {
          normalizeAdminCode: (v) => v.toUpperCase(),
          apiErrorMessage: (_, fallback) => fallback,
        };
      return require(id);
    },
  );
  const render = () => {
    hooks.reset();
    return exports.PropertyStructureCreateDialog({
      propertyId: 1,
      kind,
      buildingId,
      floor,
      onClose: () => closed++,
      onCreated: (value) => created.push(value),
    });
  };
  return {
    calls,
    created,
    render,
    get closed() {
      return closed;
    },
    fill(code, name, number) {
      const inputs = nodes(render()).filter(
        (n) => n.type === "input" || n.type === integerInput,
      );
      [code, name, number].forEach((value, i) => {
        if (value !== undefined)
          inputs[i].props.onChange({ target: { value } });
      });
    },
    async submit() {
      await nodes(render())
        .find((n) => n.type === "form")
        .props.onSubmit({ preventDefault() {}, stopPropagation() {} });
    },
  };
}
test("building create trims values, uses existing sibling order and returns real id", async () => {
  const h = dialog();
  h.fill("c", "  Dãy C  ");
  await h.submit();
  assert.deepEqual(h.calls, [
    {
      type: "building",
      payload: { code: "C", name: "Dãy C", displayOrder: 7 },
    },
  ]);
  assert.deepEqual(h.created, [
    { kind: "building", propertyId: 1, buildingId: 99, id: 99 },
  ]);
  assert.equal(h.closed, 1);
});
test("duplicate code or normalized name is rejected before mutation", async () => {
  for (const values of [
    ["a", "Other"],
    ["C", "  Dãy   A  "],
    ["C", "Dãy A"],
  ]) {
    const h = dialog();
    h.fill(...values);
    await h.submit();
    assert.equal(h.calls.length, 0);
    assert.ok(nodes(h.render()).some((n) => n.props?.role === "alert"));
  }
});
test("floor uniqueness is scoped to selected building and supports ground floor zero", async () => {
  const h = dialog({ kind: "floor", buildingId: 12 });
  h.fill("T1", "Tầng 1", "0");
  await h.submit();
  assert.deepEqual(h.calls[0], {
    type: "floor",
    payload: {
      code: "T1",
      name: "Tầng 1",
      floorNumber: 0,
      buildingId: 12,
      displayOrder: 1,
    },
  });
  const duplicate = dialog({ kind: "floor", buildingId: 11 });
  duplicate.fill("T1", "Other");
  await duplicate.submit();
  assert.equal(duplicate.calls.length, 0);
});
test("invalid parent, role and malformed input cannot create structures", async () => {
  for (const options of [
    { kind: "floor", buildingId: 999 },
    { role: "ACCOUNTANT" },
    { role: "TECHNICIAN" },
  ]) {
    const h = dialog(options);
    h.fill("C", "New");
    await h.submit();
    assert.equal(h.calls.length, 0);
  }
  for (const values of [
    ["!", "New"],
    ["C", "   "],
    ["C", "New", "1.5"],
  ]) {
    const h = dialog({ kind: "floor", buildingId: 12 });
    h.fill(...values);
    await h.submit();
    assert.equal(h.calls.length, 0);
  }
});
test("API rejection retains input, keeps dialog open and does not select a fake id", async () => {
  const h = dialog({ fail: true });
  h.fill("C", "New");
  await h.submit();
  assert.equal(h.created.length, 0);
  assert.equal(h.closed, 0);
  assert.equal(
    nodes(h.render()).find((n) => n.type === "input").props.value,
    "C",
  );
  assert.ok(nodes(h.render()).some((n) => n.props?.role === "alert"));
});

function room() {
  const hooks = stateHooks(),
    calls = [];
  const options = {
    properties: [
      { id: 1, label: "One" },
      { id: 2, label: "Two" },
    ],
    buildings: [
      { id: 11, label: "A", parentId: 1 },
      { id: 12, label: "B", parentId: 2 },
    ],
    floors: [
      { id: 21, label: "First", parentId: 11, propertyId: 1 },
      { id: 31, label: "Root", parentId: null, propertyId: 1 },
      { id: 32, label: "Foreign root", parentId: null, propertyId: 2 },
    ],
    amenities: [],
  };
  const exports = load("components/admin/properties/room-pages.tsx", (id) => {
    if (id === "react") return hooks.react;
    if (id === "@/hooks/use-admin-properties")
      return {
        usePropertyOptions: () => ({ data: options }),
        useAdminRoom: () => ({}),
        useRoomMutations: () => ({
          create: {
            mutateAsync: async (payload) => {
              calls.push(payload);
              return { id: 1 };
            },
          },
        }),
      };
    if (id === "next/navigation")
      return {
        useRouter: () => ({ push() {} }),
        useSearchParams: () => ({ get: () => "1" }),
      };
    if (id === "@/providers/auth-provider")
      return { useAuth: () => ({ user: { activeRole: "OWNER" } }) };
    if (id === "@/providers/management-scope")
      return { useManagementScope: () => ({}) };
    if (id === "@/lib/api-error")
      return {
        normalizeAdminCode: String,
        apiErrorMessage: (_, fallback) => fallback,
      };
    if (id === "@/lib/numeric-input")
      return { parseNumericFields: (value) => value };
    if (id === "@/lib/format") return { formatCurrency: String };
    if (id === "react/jsx-runtime") return require(id);
    return new Proxy(component, { get: () => component });
  });
  const render = () => {
    hooks.reset();
    return exports.RoomFormPage({});
  };
  return {
    render,
    calls,
    options,
    field(label) {
      return nodes(render()).find((n) => n.props?.label === label).props
        .children;
    },
    quick(label) {
      nodes(render())
        .find((n) => n.type === "button" && text(n) === label)
        .props.onClick();
      return nodes(render()).find((n) => n.props?.onCreated);
    },
  };
}
test("quick create selects returned ids and preserves room fields", () => {
  const h = room();
  h.field("Mã phòng *").props.onChange({ target: { value: "P101" } });
  h.field("Tên phòng *").props.onChange({ target: { value: "Room 101" } });
  h.quick("+ Thêm dãy/tòa").props.onCreated({
    kind: "building",
    propertyId: 1,
    buildingId: 99,
    id: 99,
  });
  assert.equal(h.field("Dãy / tòa (tùy chọn)").props.value, 99);
  h.quick("+ Thêm tầng").props.onCreated({
    kind: "floor",
    propertyId: 1,
    buildingId: 99,
    id: 100,
  });
  assert.equal(h.field("Tầng (tùy chọn)").props.value, 100);
  assert.equal(h.field("Mã phòng *").props.value, "P101");
  assert.equal(h.field("Tên phòng *").props.value, "Room 101");
});
test("property/building changes reset dependents and lists stay scoped", () => {
  const h = room();
  assert.deepEqual(
    h.field("Dãy / tòa (tùy chọn)").props.items.map((b) => b.id),
    [11],
  );
  h.field("Dãy / tòa (tùy chọn)").props.onChange(11);
  h.field("Tầng (tùy chọn)").props.onChange(21);
  h.field("Dãy / tòa (tùy chọn)").props.onChange(undefined);
  assert.equal(h.field("Tầng (tùy chọn)").props.value, undefined);
  h.field("Nhà trọ *").props.onChange(2);
  assert.equal(h.field("Dãy / tòa (tùy chọn)").props.value, undefined);
  assert.deepEqual(
    h.field("Dãy / tòa (tùy chọn)").props.items.map((b) => b.id),
    [12],
  );
  assert.deepEqual(
    h.field("Tầng (tùy chọn)").props.items.map((f) => f.id),
    [32],
  );
});
test("stale quick-create response cannot overwrite another property selection", () => {
  const h = room(),
    modal = h.quick("+ Thêm dãy/tòa");
  h.field("Nhà trọ *").props.onChange(2);
  modal.props.onCreated({
    kind: "building",
    propertyId: 1,
    buildingId: 99,
    id: 99,
  });
  assert.equal(h.field("Nhà trọ *").props.value, 2);
  assert.equal(h.field("Dãy / tòa (tùy chọn)").props.value, undefined);
});
test("cross-property hierarchy is rejected before room submission", async () => {
  const h = room();
  h.field("Dãy / tòa (tùy chọn)").props.onChange(12);
  await nodes(h.render())
    .find((n) => n.type === "form")
    .props.onSubmit({ preventDefault() {} });
  assert.equal(h.calls.length, 0);
});

test("manager can add structures through the same mutation", async () => {
  const h = dialog({ role: "MANAGER" });
  h.fill("C", "New");
  await h.submit();
  assert.equal(h.calls.length, 1);
  assert.equal(h.created[0].id, 99);
});

test("simple property can save a room without building or floor", async () => {
  const h = room();
  h.field("Mã phòng *").props.onChange({ target: { value: "P101" } });
  h.field("Tên phòng *").props.onChange({ target: { value: "Room" } });
  await nodes(h.render())
    .find((n) => n.type === "form")
    .props.onSubmit({ preventDefault() {} });
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].buildingId, 0);
  assert.equal(h.calls[0].floorId, 0);
});

test("direct floor creation needs no building and returns a root selection", async () => {
  const h = dialog({ kind: "floor" });
  h.fill("ROOT", "Root floor", "3");
  await h.submit();
  assert.equal(h.calls[0].payload.buildingId, undefined);
  assert.equal(h.created[0].buildingId, 0);
  assert.equal(h.created[0].id, 99);
});

test("root floor button is enabled and only property root floors are offered", () => {
  const h = room();
  const button = nodes(h.render()).find(
    (n) => n.type === "button" && text(n) === "+ Thêm tầng",
  );
  assert.equal(button.props.disabled, false);
  assert.deepEqual(
    h.field("Tầng (tùy chọn)").props.items.map((f) => f.id),
    [31],
  );
  h.quick("+ Thêm tầng").props.onCreated({
    kind: "floor",
    id: 99,
    buildingId: 0,
    propertyId: 1,
  });
  assert.equal(h.field("Dãy / tòa (tùy chọn)").props.value, undefined);
  assert.equal(h.field("Tầng (tùy chọn)").props.value, 99);
});

test("all four room models submit their exact hierarchy without inventing a building", async () => {
  for (const [building, floor] of [
    [undefined, undefined],
    [undefined, 31],
    [11, undefined],
    [11, 21],
  ]) {
    const h = room();
    h.field("Dãy / tòa (tùy chọn)").props.onChange(building);
    h.field("Tầng (tùy chọn)").props.onChange(floor);
    await nodes(h.render())
      .find((n) => n.type === "form")
      .props.onSubmit({ preventDefault() {} });
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].buildingId, building ?? 0);
    assert.equal(h.calls[0].floorId, floor ?? 0);
  }
});

test("foreign root floor cannot be submitted under another property", async () => {
  const h = room();
  h.field("Tầng (tùy chọn)").props.onChange(32);
  await nodes(h.render())
    .find((n) => n.type === "form")
    .props.onSubmit({ preventDefault() {} });
  assert.equal(h.calls.length, 0);
});

test("invalid floor drafts show the exact inline error and cannot save", async () => {
  for (const value of [
    "-1",
    "1.5",
    "1.0",
    "1e2",
    "+1",
    "abc",
    " 1",
    "2147483648",
  ]) {
    const h = dialog({ kind: "floor" });
    h.fill("ROOT", "Root", value);
    const rendered = nodes(h.render());
    const field = rendered.find((n) => n.type === integerInput);
    assert.equal(field.props.min, 0);
    assert.equal(field.props.step, 1);
    assert.equal(field.props["aria-invalid"], true);
    assert.match(field.props.className, /border-danger/);
    assert.ok(
      rendered.some(
        (n) =>
          n.props?.role === "alert" &&
          text(n) === "Số tầng phải là số nguyên lớn hơn hoặc bằng 0.",
      ),
    );
    assert.equal(
      rendered.find((n) => n.type === "button" && n.props.type === "submit")
        .props.disabled,
      true,
    );
    await h.submit();
    assert.equal(h.calls.length, 0);
  }
});

test("typing and pasting invalid tokens are blocked; valid correction clears error", () => {
  for (const value of ["-", ".", "e", "+", "a"]) {
    const h = dialog({ kind: "floor" });
    h.fill("ROOT", "Root", "0");
    const input = () => nodes(h.render()).find((n) => n.type === integerInput);
    let prevented = false;
    input().props.onKeyDown({
      key: value,
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    assert.equal(input().props["aria-invalid"], true);
    input().props.onChange({
      target: { value: "1", validity: { badInput: false } },
    });
    assert.equal(input().props["aria-invalid"], false);
    prevented = false;
    input().props.onPaste({
      clipboardData: { getData: () => "-2.5" },
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    assert.equal(input().props["aria-invalid"], true);
    input().props.onChange({
      target: { value: "", validity: { badInput: true } },
    });
    assert.equal(input().props["aria-invalid"], true);
    input().props.onChange({
      target: { value: "", validity: { badInput: false } },
    });
    assert.equal(input().props["aria-invalid"], false);
  }
});

test("blank, ground floor and positive integers remain valid in both floor scopes", async () => {
  for (const buildingId of [0, 12])
    for (const value of ["", "0", "12"]) {
      const h = dialog({ kind: "floor", buildingId });
      h.fill("ROOT", "Root", value);
      await h.submit();
      assert.equal(h.calls.length, 1);
      assert.equal(
        h.calls[0].payload.floorNumber,
        value === "" ? undefined : Number(value),
      );
    }
});

test("edit uses the same validation and changes only the floor number", async () => {
  const floor = {
    id: 21,
    code: "T1",
    name: "Tầng 1",
    floorNumber: 2,
    displayOrder: 2,
  };
  for (const buildingId of [0, 11])
    for (const value of ["", "0", "3", "-1", "1.5", "abc"]) {
      const h = dialog({ kind: "floor", buildingId, floor });
      h.fill(undefined, undefined, value);
      await h.submit();
      if (["-1", "1.5", "abc"].includes(value)) {
        assert.equal(h.calls.length, 0);
        continue;
      }
      assert.deepEqual(h.calls, [
        {
          type: "floorNumber",
          payload: {
            floorId: 21,
            floorNumber: value === "" ? undefined : Number(value),
          },
        },
      ]);
      assert.equal(h.created.length, 0);
      assert.equal(h.closed, 1);
      const inputs = nodes(h.render()).filter((n) => n.type === "input");
      assert.equal(inputs[0].props.disabled, true);
      assert.equal(inputs[1].props.disabled, true);
    }
});
