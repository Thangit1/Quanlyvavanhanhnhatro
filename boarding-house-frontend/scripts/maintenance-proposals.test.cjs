/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript");
function load(file, overrides = {}) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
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
    (name) => overrides[name] ?? require(name),
    loaded.exports,
    loaded,
  );
  return loaded.exports;
}
const rules = load("lib/maintenance-proposals.ts");
test("aggregate/invalid property filters are never converted to real IDs", () => {
  for (const value of [
    undefined,
    null,
    "ALL",
    0,
    -1,
    1.5,
    "",
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.equal(rules.positiveId(value), undefined);
  assert.equal(rules.positiveId("42"), 42);
});
test("deep links explicitly select approvals or costs and current maintenance", () => {
  assert.equal(
    rules.operationsLink("costs", 11),
    "/admin/maintenance/assets?tab=costs&maintenanceId=11",
  );
  assert.equal(
    rules.operationsLink("approvals", 11),
    "/admin/maintenance/assets?tab=approvals&maintenanceId=11",
  );
});
test("shared service reviews exact proposal ID with no property or organization filter", async () => {
  const calls = [];
  const { maintenanceProposalsService: api } = load(
    "services/maintenance-proposals.service.ts",
    {
      "@/services/api-client": {
        apiClient: {
          post: async (...args) => {
            calls.push(args);
            return { data: { ok: true } };
          },
        },
      },
    },
  );
  const decision = { version: 9, approve: true, reason: "Đủ minh chứng" };
  await api.review("costs", 7, decision);
  await api.review("approvals", 8, { ...decision, approve: false });
  assert.deepEqual(calls, [
    ["/admin/operations/costs/7/review", decision],
    [
      "/admin/operations/material-requests/8/review",
      { ...decision, approve: false },
    ],
  ]);
});
test("detail queries use actual request property and task ID", async () => {
  let call;
  const { maintenanceProposalsService: api } = load(
    "services/maintenance-proposals.service.ts",
    {
      "@/services/api-client": {
        apiClient: {
          get: async (...args) => {
            call = args;
            return { data: { data: { rows: [] } } };
          },
        },
      },
    },
  );
  await api.list("costs", 11, 42, 2);
  assert.equal(call[0], "/admin/operations");
  assert.deepEqual(call[1].params, {
    tab: "costs",
    maintenanceId: 11,
    propertyId: 42,
    status: "PENDING",
    page: 2,
    size: 20,
  });
});
test("review mutation refreshes both roles and centralized approval lists", async () => {
  let options;
  const keys = [];
  load("hooks/use-maintenance-proposals.ts", {
    "@tanstack/react-query": {
      useMutation: (o) => (options = o),
      useQueryClient: () => ({
        invalidateQueries: async (o) => keys.push(o.queryKey[0]),
      }),
    },
    "@/hooks/use-scoped-query": {},
    "@/services/maintenance-proposals.service": {
      maintenanceProposalsService: {},
    },
  }).useReviewMaintenanceProposal();
  await options.onSuccess();
  for (const key of [
    "operations-workspace",
    "maintenance-proposals",
    "maintenance-detail",
    "technician-task",
    "technician-tasks",
    "technician-notifications",
  ])
    assert.ok(keys.includes(key), key);
});
test("server route preserves requested tab/task and rejects unknown tab", async () => {
  const { default: Page } = load("app/admin/maintenance/assets/page.tsx", {
    "@/components/admin/maintenance/operations-workspace": {
      OperationsWorkspace: () => null,
    },
    "@/lib/maintenance-proposals": rules,
  });
  const page = await Page({
    searchParams: Promise.resolve({ tab: "costs", maintenanceId: "11" }),
  });
  assert.equal(page.props.initialTab, "costs");
  assert.equal(page.props.maintenanceId, 11);
  const fallback = await Page({
    searchParams: Promise.resolve({ tab: "unknown", maintenanceId: "ALL" }),
  });
  assert.equal(fallback.props.initialTab, "assets");
  assert.equal(fallback.props.maintenanceId, undefined);
});
test("proposal display shows author/time, real room, line quantities and Vietnamese status labels", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ProposalDetails } = load(
    "components/admin/maintenance/maintenance-proposals.tsx",
    {
      "next/link": () => null,
      "@/hooks/use-maintenance-proposals": {},
      "@/lib/maintenance-proposals": rules,
      "@/lib/api-error": {},
      "@/lib/format": load("lib/format.ts"),
      "@/components/admin/accounts/account-ui": {},
      "./maintenance-styles": {},
    },
  );
  const html = renderToStaticMarkup(
    require("react").createElement(ProposalDetails, {
      row: {
        id: 4,
        code: "BT-TEST",
        room_code: "P101",
        requester: "Người đề xuất",
        created_at: "2026-12-20T09:00:00",
        amount: 200000,
        proposal_kind: "ADDITIONAL",
        line_items: [
          {
            name: "Đầu nối",
            quantity: 2,
            unit_price: 100000,
            amount: 200000,
            reason: "Hỏng đầu nối",
            cost_type: "MATERIAL",
          },
        ],
      },
    }),
  );
  for (const text of [
    "P101",
    "Đề xuất #4",
    "Người đề xuất",
    "Đầu nối",
    "Hỏng đầu nối",
    "Vật tư",
    "Khoản đề xuất độc lập",
  ])
    assert.ok(html.includes(text), text);
  assert.equal(rules.proposalLabels.PENDING, "Chờ duyệt");
  assert.equal(rules.proposalLabels.REJECTED, "Đã từ chối");
});
