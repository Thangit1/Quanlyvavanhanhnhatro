/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  React = require("react");
function load(file, resolve = require, globals = {}) {
  const m = { exports: {} };
  new Function(
    "require",
    "module",
    "exports",
    ...Object.keys(globals),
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
  )(resolve, m, m.exports, ...Object.values(globals));
  return m.exports;
}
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
test("tenant service sends keyword and page to the backend without changing business codes", async () => {
  const codes = [
    "HD-2026-NT01-P101-001",
    "HD-19af7ce7-61c9-4c5b-8535-bc47906fd4c4",
  ];
  const seen = [];
  const { tenantContractService } = load(
    "services/tenant-contract.service.ts",
    (n) =>
      n === "@/services/api-client"
        ? {
            apiClient: {
              get: async (url, config) => {
                seen.push({ url, config });
                return {
                  data: {
                    data: {
                      content: codes.map((contractCode) => ({ contractCode })),
                    },
                  },
                };
              },
            },
          }
        : require(n),
  );
  const params = {
    keyword: "Search House",
    page: 2,
    size: 50,
    sort: "endDate,desc",
  };
  const data = await tenantContractService.getContracts(params);
  assert.equal(seen[0].url, "/tenant/contracts");
  assert.deepEqual(seen[0].config.params, params);
  assert.deepEqual(
    data.content.map((c) => c.contractCode),
    codes,
  );
});
test("cards render full new, long and legacy business codes with their original numeric links", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ContractCard } = load(
    "components/tenant/contracts/contract-card.tsx",
    (n) => {
      if (n === "next/link")
        return (p) => React.createElement("a", p, p.children);
      if (n === "@/lib/format") return load("lib/format.ts");
      if (n === "./contract-status-badge")
        return { ContractStatusBadge: () => null };
      return require(n);
    },
  );
  for (const code of [
    "HD-2026-NT01-P101-001",
    `HD-2026-${"N".repeat(30)}-${"P".repeat(50)}-1000`,
    "HD-19af7ce7-61c9-4c5b-8535-bc47906fd4c4",
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(ContractCard, {
        contract: {
          id: 42,
          contractCode: code,
          status: "TERMINATED",
          propertyName: "Fixture house",
          roomCode: "P101",
          startDate: "2026-01-01",
          endDate: "2027-01-01",
          daysRemaining: 100,
          monthlyRent: 1000,
          tenantRole: "REPRESENTATIVE",
        },
        downloading: false,
        onDownload() {},
      }),
    );
    assert.ok(html.includes(code));
    assert.ok(html.includes('title="' + code + '"'));
    assert.ok(html.includes("/tenant/contracts/42"));
    assert.match(html, /break-words/);
  }
});
test("tenant list debounces server search, sends pagination and resets page on a new query", () => {
  const slots = [];
  let cursor = 0,
    options;
  const effects = [];
  const timers = new Map();
  let timerId = 0;
  const window = {
    setTimeout(fn) {
      const id = ++timerId;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const react = {
    ...React,
    useState(initial) {
      const i = cursor++;
      if (!(i in slots))
        slots[i] = typeof initial === "function" ? initial() : initial;
      return [
        slots[i],
        (v) => (slots[i] = typeof v === "function" ? v(slots[i]) : v),
      ];
    },
    useMemo: (fn) => fn(),
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((d, j) => d !== slots[i].deps[j])) {
        slots[i]?.cleanup?.();
        slots[i] = { deps };
        effects.push(() => (slots[i].cleanup = fn()));
      }
    },
  };
  const data = {
    content: [
      { id: 42, contractCode: "HD-2026-NT01-P101-001", status: "ACTIVE" },
    ],
    totalElements: 101,
    totalPages: 3,
  };
  const { ContractListPage } = load(
    "components/tenant/contracts/contract-list-page.tsx",
    (n) => {
      if (n === "react") return react;
      if (n === "next/link") return "a";
      if (n === "@/providers/auth-provider")
        return { useAuth: () => ({ user: { activeRole: "TENANT" } }) };
      if (n === "@/hooks/use-tenant-contracts")
        return {
          useTenantContracts: (enabled, p) => {
            assert.equal(enabled, true);
            options = p;
            return { data, isLoading: false, isFetching: false };
          },
        };
      if (n === "@/services/tenant-contract.service")
        return { tenantContractService: {} };
      if (n === "./contract-card") return { ContractCard: "article" };
      if (n === "@/components/shared/dashboard-ui")
        return {
          EmptyState: () => null,
          ErrorState: () => null,
          PageLoading: () => null,
        };
      return require(n);
    },
    { window },
  );
  const render = () => {
    cursor = 0;
    const view = ContractListPage();
    effects.splice(0).forEach((fn) => fn());
    return view;
  };
  const button = (label) =>
    tree(render()).find((n) => n.type === "button" && text(n) === label);
  render();
  assert.equal(options.page, 0);
  button("Trang sau").props.onClick();
  render();
  assert.equal(options.page, 1);
  tree(render())
    .find((n) => n.type === "input")
    .props.onChange({ target: { value: "Unique Renter" } });
  render();
  assert.equal(options.keyword, undefined);
  [...timers.values()].forEach((fn) => fn());
  render();
  assert.equal(options.keyword, "Unique Renter");
  assert.equal(options.page, 0);
  assert.ok(
    tree(render()).some(
      (n) => n.type === "article" && n.props.contract?.id === 42,
    ),
  );
});
