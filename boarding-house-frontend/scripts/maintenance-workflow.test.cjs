/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "../src");
function load(file, resolve = require) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(root, file), "utf8"),
    {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  new Function("require", "exports", "module", code)(
    resolve,
    loaded.exports,
    loaded,
  );
  return loaded.exports;
}
const workflow = load("lib/maintenance-workflow.ts");
const labels = load("types/admin-maintenance.ts");
const errors = load("lib/api-error.ts");
const styles = load("components/admin/maintenance/maintenance-styles.ts");
const icons = new Proxy(
  {},
  {
    get: (_, name) =>
      Object.defineProperty(() => null, "name", { value: String(name) }),
  },
);
const staff = [
  { id: 6, name: "Scoped technician" },
  { id: 7, name: "Second scoped technician" },
];
const request = {
  id: 11,
  requestCode: "SC-TEST",
  title: "Broken fan",
  category: "APPLIANCE",
  priority: "HIGH",
  status: "SUBMITTED",
  property: { id: 42, name: "Scoped house" },
  room: { id: 1, name: "P101" },
  version: 0,
  createdAt: "2026-12-20T00:00:00",
  waitingHours: 0,
  overdue: false,
  estimatedCost: 0,
  actualCost: 0,
};
function hooks() {
  const slots = [];
  let cursor = 0;
  return {
    reset() {
      cursor = 0;
    },
    react: {
      useState(initial) {
        const i = cursor++;
        if (!(i in slots))
          slots[i] = typeof initial === "function" ? initial() : initial;
        return [
          slots[i],
          (value) => {
            slots[i] = typeof value === "function" ? value(slots[i]) : value;
          },
        ];
      },
      useRef(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { current: initial };
        return slots[i];
      },
      useEffect() {},
    },
  };
}
function nodes(node) {
  if (node == null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [
    node,
    ...nodes(
      typeof node.type === "function"
        ? node.type(node.props)
        : node.props?.children,
    ),
  ];
}
function text(node) {
  if (node == null || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(text).join("");
  if (typeof node !== "object") return String(node);
  return text(
    typeof node.type === "function"
      ? node.type(node.props)
      : node.props?.children,
  );
}
function assignment(overrides = {}) {
  const state = hooks();
  const calls = [];
  const props = {
    request: { ...request },
    technicians: staff,
    loading: false,
    failed: false,
    retry() {},
    submit: async (payload) => {
      calls.push(payload);
      props.request = {
        ...props.request,
        assignee: staff.find((p) => p.id === payload.technicianId),
        status: "SCHEDULED",
        version: 3,
      };
      return { request: props.request };
    },
    ...overrides,
  };
  const { MaintenanceAssignment } = load(
    "components/admin/maintenance/maintenance-assignment.tsx",
    (name) =>
      ({
        react: state.react,
        "lucide-react": icons,
        "@/lib/api-error": errors,
        "@/lib/maintenance-workflow": workflow,
        "./maintenance-styles": styles,
      })[name] ?? require(name),
  );
  const render = () => {
    state.reset();
    return MaintenanceAssignment(props);
  };
  const find = (type, predicate = () => true) =>
    nodes(render()).find((n) => n.type === type && predicate(n));
  return {
    props,
    calls,
    render,
    find,
    choose(value = "6") {
      find("select").props.onChange({ target: { value } });
    },
    note(value) {
      find("textarea").props.onChange({ target: { value } });
    },
    submit() {
      return find("form").props.onSubmit({ preventDefault() {} });
    },
  };
}

test("assignment keeps the technician ID, future local schedule, note and optimistic version", async () => {
  const h = assignment();
  h.choose();
  h.note("  Inspect wiring first  ");
  await h.submit();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].technicianId, 6);
  assert.equal(h.calls[0].version, 0);
  assert.equal(h.calls[0].note, "Inspect wiring first");
  assert.ok(
    Date.parse(h.calls[0].plannedEnd) > Date.parse(h.calls[0].plannedStart),
  );
  assert.match(text(h.render()), /Đã phân công và cập nhật lịch/);
});
test("empty or failed scoped roster never invents a technician or enables confirmation", async () => {
  for (const overrides of [
    { technicians: [] },
    { loading: true },
    { failed: true },
  ]) {
    const h = assignment(overrides);
    assert.equal(h.find("select").props.disabled, true);
    assert.equal(
      h.find("button", (n) => n.props.type === "submit").props.disabled,
      true,
    );
    await h.submit();
    assert.equal(h.calls.length, 0);
  }
});
test("double submit has one in-flight request", async () => {
  let finish,
    count = 0;
  const h = assignment({
    submit: (payload) => {
      count++;
      return new Promise((resolve) => {
        finish = () =>
          resolve({ request: { ...request, version: payload.version + 3 } });
      });
    },
  });
  h.choose();
  const first = h.submit();
  await h.submit();
  assert.equal(count, 1);
  assert.equal(
    h.find("button", (n) => n.props.type === "submit").props.disabled,
    true,
  );
  finish();
  await first;
});
test("server failure retains the selected technician and note for a deliberate retry", async () => {
  const h = assignment({
    submit: async () => {
      throw {
        isAxiosError: true,
        response: { status: 409, data: { message: "Yêu cầu đã thay đổi" } },
      };
    },
  });
  h.choose("7");
  h.note("Keep my assignment note");
  await h.submit();
  assert.equal(h.find("select").props.value, "7");
  assert.equal(h.find("textarea").props.value, "Keep my assignment note");
  assert.match(text(h.render()), /Yêu cầu đã thay đổi/);
});
test("an externally changed request blocks stale confirmation until explicit version review", async () => {
  const h = assignment();
  h.choose();
  h.note("Reviewed note");
  h.props.request = { ...h.props.request, version: 2, assignee: staff[1] };
  assert.equal(
    h.find("button", (n) => n.props.type === "submit").props.disabled,
    true,
  );
  await h.submit();
  assert.equal(h.calls.length, 0);
  h.find("button", (n) =>
    text(n).includes("tải lại phiên bản"),
  ).props.onClick();
  await h.submit();
  assert.equal(h.calls[0].version, 2);
  assert.equal(h.calls[0].note, "Reviewed note");
});
test("payload rejects foreign staff, missing/reversed/past dates and oversized notes", () => {
  const now = new Date("2026-12-20T00:00:00"),
    defaults = workflow.maintenanceScheduleDefaults(now);
  const valid = { technicianId: "6", ...defaults, note: "Test" };
  for (const patch of [
    { technicianId: "999" },
    { technicianId: "6.5" },
    { plannedStart: "" },
    { plannedEnd: defaults.plannedStart },
    { plannedStart: "2026-12-19T00:00" },
    { note: "x".repeat(1001) },
  ])
    assert.throws(() =>
      workflow.maintenanceAssignmentPayload(
        { ...valid, ...patch },
        staff,
        3,
        now,
      ),
    );
  assert.equal(
    workflow.maintenanceAssignmentPayload(valid, staff, 3, now).version,
    3,
  );
  assert.deepEqual(valid, { technicianId: "6", ...defaults, note: "Test" });
});
test("schedule defaults use the current local clock rather than a frozen module UTC timestamp", () => {
  const first = new Date("2026-12-20T00:00:00"),
    second = new Date(first.getTime() + 24 * 3600000);
  const a = workflow.maintenanceScheduleDefaults(first),
    b = workflow.maintenanceScheduleDefaults(second);
  assert.equal(Date.parse(a.plannedStart), first.getTime() + 3600000);
  assert.equal(Date.parse(a.plannedEnd), first.getTime() + 7200000);
  assert.equal(
    Date.parse(b.plannedStart) - Date.parse(a.plannedStart),
    24 * 3600000,
  );
});
test("pending SC/BT, accepted, scheduled and unknown states each appear in one Kanban group", () => {
  const rows = [
    "SUBMITTED",
    "NEW",
    "TRIAGED",
    "SCHEDULED",
    "ACCEPTED",
    "TRAVELING",
    "REOPENED",
    "FUTURE_STATUS",
  ].map((status, id) => ({ id, status }));
  const columns = workflow.maintenanceKanbanColumns(rows);
  assert.equal(columns.filter((c) => c === "PENDING_INTAKE").length, 1);
  const rendered = columns.flatMap((c) =>
    rows.filter((r) => workflow.maintenanceStatusGroup(r.status) === c),
  );
  assert.equal(rendered.length, rows.length);
  assert.equal(new Set(rendered.map((r) => r.id)).size, rows.length);
  assert.equal(labels.maintenanceStatuses.SUBMITTED, "Chờ tiếp nhận");
});
test("maintenance table has Eye/Xem after status and Kanban preserves both source codes", () => {
  const state = hooks();
  const content = [
    request,
    { ...request, id: 12, requestCode: "BT-TEST", status: "TRIAGED" },
  ];
  const queries = {
    summary: { data: null },
    list: { data: { content, totalPages: 1 }, isLoading: false },
    options: { data: { properties: [] } },
  };
  const shared = load(
    "components/admin/maintenance/maintenance-shared.tsx",
    (n) =>
      n === "lucide-react"
        ? icons
        : n === "@/types/admin-maintenance"
          ? labels
          : require(n),
  );
  const resolve = (n) =>
    ({
      react: state.react,
      "lucide-react": icons,
      "next/link": (p) => require("react").createElement("a", p, p.children),
      "next/navigation": { useSearchParams: () => new URLSearchParams() },
      "@/providers/management-scope": {
        useManagementProperty: () => [42, () => {}],
      },
      "@/components/admin/admin-shell": { AdminShell: (p) => p.children },
      "./maintenance-shared": shared,
      "./maintenance-styles": styles,
      "@/hooks/use-admin-maintenance": { useMaintenanceData: () => queries },
      "@/services/admin-maintenance.service": { adminMaintenanceService: {} },
      "@/lib/api-error": errors,
      "@/lib/format": load("lib/format.ts"),
      "@/types/admin-maintenance": labels,
      "@/lib/maintenance-workflow": workflow,
    })[n] ?? require(n);
  const { MaintenanceListPage } = load(
    "components/admin/maintenance/maintenance-list-page.tsx",
    resolve,
  );
  const render = () => {
    state.reset();
    return MaintenanceListPage();
  };
  const table = nodes(render());
  assert.deepEqual(
    table
      .filter((n) => n.type === "th")
      .map(text)
      .slice(-2),
    ["Trạng thái", "Thao tác"],
  );
  const views = table.filter((n) => n.type === "a" && text(n) === "Xem");
  assert.deepEqual(
    views.map((n) => n.props.href),
    ["/admin/maintenance/11", "/admin/maintenance/12"],
  );
  assert.equal(
    views.every((n) => nodes(n).some((c) => c.type?.name === "Eye")),
    true,
  );
  table
    .find((n) => n.type === "button" && n.props["aria-label"] === "Dạng Kanban")
    .props.onClick();
  const cards = nodes(render()).filter((n) => n.type === "a");
  assert.equal(cards.filter((n) => text(n).includes("SC-TEST")).length, 1);
  assert.equal(cards.filter((n) => text(n).includes("BT-TEST")).length, 1);
});
test("existing API and both role portals invalidate assignment, task and notification caches", async () => {
  const invalidated = [],
    transport = [];
  const state = hooks();
  const client = {
    get: async (url, config) => {
      transport.push({ method: "GET", url, config });
      return { data: { data: { technicians: staff } } };
    },
    post: async (url, body) => {
      transport.push({ method: "POST", url, body });
      return { data: { data: { request: { ...request, version: 3 } } } };
    },
  };
  const api = load("services/admin-maintenance.service.ts", (n) =>
    n.endsWith("api-client") ? { apiClient: client } : require(n),
  );
  const query = {
    useQueryClient: () => ({
      invalidateQueries: async (value) => {
        invalidated.push(value.queryKey[0]);
      },
    }),
    useMutation: (config) => ({
      mutateAsync: async (value) => {
        const result = await config.mutationFn(value);
        await config.onSuccess?.(result);
        return result;
      },
    }),
  };
  const scoped = { useScopedQuery: (config) => config };
  const admin = load(
    "hooks/use-admin-maintenance.ts",
    (n) =>
      ({
        react: state.react,
        "@tanstack/react-query": query,
        "@/hooks/use-scoped-query": scoped,
        "@/services/admin-maintenance.service": api,
      })[n] ?? require(n),
  );
  await admin.useMaintenanceOptions(42).queryFn();
  assert.equal(transport[0].config.params.propertyId, 42);
  await admin
    .useMaintenanceMutations(11)
    .assign.mutateAsync({ technicianId: 6, version: 0 });
  assert.equal(transport.filter((r) => r.method === "POST").length, 1);
  assert.equal(transport[1].url, "/admin/maintenance/11/assign");
  for (const key of [
    "admin-maintenance",
    "maintenance-summary",
    "maintenance-detail",
    "technician-tasks",
    "technician-task",
    "technician-notifications",
  ])
    assert.ok(invalidated.includes(key), key);
  invalidated.length = 0;
  const technical = load(
    "hooks/use-technician.ts",
    (n) =>
      ({
        "@tanstack/react-query": query,
        "@/hooks/use-scoped-query": scoped,
        "@/services/technician.service": {
          technicianService: {
            action: async () => ({ status: "INSPECTION_PENDING" }),
          },
        },
      })[n] ?? require(n),
  );
  await technical
    .useTaskMutations(11)
    .action.mutateAsync({ action: "complete", payload: { version: 8 } });
  for (const key of [
    "maintenance-detail",
    "maintenance-summary",
    "admin-maintenance",
    "technician-task",
    "technician-tasks",
  ])
    assert.ok(invalidated.includes(key), key);
});

test("frontend services keep one request through intake, assignment, acceptance, repair and inspection", async () => {
  const state = { status: "SUBMITTED", version: 0, id: 11, code: "SC-TEST" };
  const calls = [];
  const transitions = {
    triage: ["SUBMITTED", "TRIAGED", 1],
    assign: ["TRIAGED", "SCHEDULED", 2],
    accept: ["SCHEDULED", "ACCEPTED", 1],
    start: ["ACCEPTED", "IN_PROGRESS", 1],
    diagnosis: ["IN_PROGRESS", "IN_PROGRESS", 1],
    "work-logs": ["IN_PROGRESS", "IN_PROGRESS", 1],
    attachments: ["IN_PROGRESS", "IN_PROGRESS", 1],
    complete: ["IN_PROGRESS", "INSPECTION_PENDING", 1],
    inspect: ["INSPECTION_PENDING", "RESOLVED", 1],
  };
  const client = {
    post: async (url, body) => {
      assert.match(url, /\/(maintenance|tasks)\/11\//);
      const action = url.split("/").at(-1),
        expected = transitions[action];
      assert.ok(expected, url);
      const version =
        body instanceof FormData ? Number(body.get("version")) : body.version;
      assert.equal(version, state.version);
      assert.equal(state.status, expected[0]);
      if (action === "assign") assert.equal(body.technicianId, 6);
      if (action === "inspect") assert.equal(body.result, "PASSED");
      calls.push({ url, version });
      state.status = expected[1];
      state.version += expected[2];
      return {
        data: {
          data: {
            taskId: 11,
            status: state.status,
            version: state.version,
            request: { ...request, ...state },
          },
        },
      };
    },
    get: async (url, config) => {
      assert.equal(url, "/technician/tasks");
      assert.equal(config.params.status, "NEW_ASSIGNMENT");
      return {
        data: {
          data: {
            content:
              state.status === "SCHEDULED"
                ? [{ id: 11, requestCode: "SC-TEST", status: state.status }]
                : [],
          },
        },
      };
    },
  };
  const resolve = (n) =>
    n.endsWith("api-client") ? { apiClient: client } : require(n);
  const admin = load(
    "services/admin-maintenance.service.ts",
    resolve,
  ).adminMaintenanceService;
  const technical = load(
    "services/technician.service.ts",
    resolve,
  ).technicianService;
  await admin.triage(11, {
    category: "APPLIANCE",
    priority: "HIGH",
    version: state.version,
  });
  await admin.assign(11, {
    technicianId: 6,
    ...workflow.maintenanceScheduleDefaults(),
    note: "Check fan",
    version: state.version,
  });
  assert.equal(
    (await technical.tasks({ status: "NEW_ASSIGNMENT", page: 0, size: 20 }))
      .content.length,
    1,
  );
  for (const action of ["accept", "start", "diagnosis", "work-logs"])
    await technical.action(11, action, { version: state.version });
  await technical.upload(
    11,
    state.version,
    "AFTER",
    new File([new Uint8Array([137, 80, 78, 71])], "result.png", {
      type: "image/png",
    }),
    "Result",
  );
  await technical.action(11, "complete", { version: state.version });
  await admin.inspect(11, { result: "PASSED", version: state.version });
  assert.equal(state.status, "RESOLVED");
  assert.equal(state.id, 11);
  assert.equal(state.code, "SC-TEST");
  assert.equal(calls.length, 9);
  assert.equal(
    (await technical.tasks({ status: "NEW_ASSIGNMENT", page: 0, size: 20 }))
      .content.length,
    0,
  );
});
