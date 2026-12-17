/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  React = require("react"),
  axios = require("axios");
function load(file, resolve = require, globals = {}) {
  const m = { exports: {} };
  new Function(
    "require",
    "exports",
    "module",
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
  )(resolve, m.exports, m, ...Object.values(globals));
  return m.exports;
}
const pause = () => new Promise((r) => setImmediate(r));
function network() {
  const instances = [];
  const shim = {
    ...axios,
    create: (...args) => {
      const client = axios.create(...args);
      instances.push(client);
      return client;
    },
  };
  shim.default = shim;
  shim.__esModule = true;
  const window = new EventTarget();
  window.location = { pathname: "/activate-account", search: "", hash: "" };
  const api = load(
    "services/api-client.ts",
    (n) => (n === "axios" ? shim : require(n)),
    { window, process: { env: {} } },
  );
  return { api, instances, window };
}
function hooks() {
  const state = [];
  let cursor = 0,
    effects = [];
  const memo = (fn, deps) => {
    const i = cursor++;
    if (!state[i] || deps.some((d, j) => d !== state[i].deps[j]))
      state[i] = { deps, value: fn() };
    return state[i].value;
  };
  return {
    react: {
      ...React,
      useState(initial) {
        const i = cursor++;
        if (!(i in state))
          state[i] = typeof initial === "function" ? initial() : initial;
        return [
          state[i],
          (value) => {
            state[i] = typeof value === "function" ? value(state[i]) : value;
          },
        ];
      },
      useRef(value) {
        const i = cursor++;
        return (state[i] ??= { current: value });
      },
      useMemo: memo,
      useCallback: (fn, deps) => memo(() => fn, deps),
      useEffect(fn, deps) {
        const i = cursor++;
        if (!state[i] || deps?.some((d, j) => d !== state[i].deps?.[j])) {
          state[i]?.cleanup?.();
          state[i] = { deps };
          effects.push(() => {
            state[i].cleanup = fn();
          });
        }
      },
    },
    render(component, props) {
      cursor = 0;
      return component(props);
    },
    flush() {
      const pending = effects;
      effects = [];
      pending.forEach((fn) => fn());
    },
    dispose() {
      state.forEach((slot) => slot?.cleanup?.());
    },
  };
}
test("public setup/forgot/reset never attach owner JWT, refresh, redirect or cancel on session epoch change", async () => {
  const h = network();
  h.api.setAccessToken("owner-fixture");
  let refresh = 0,
    expired = 0;
  h.instances[1].defaults.adapter = () => {
    refresh++;
    throw Error("Unexpected refresh");
  };
  h.window.addEventListener("auth:expired", () => expired++);
  let complete;
  h.api.publicAuthClient.defaults.adapter = (config) => {
    assert.equal(config.headers.Authorization, undefined);
    assert.equal(config.withCredentials, false);
    return new Promise((resolve) => {
      complete = () =>
        resolve({ status: 200, data: { data: null }, headers: {}, config });
    });
  };
  const service = load("services/auth.service.ts", (n) =>
    n === "@/services/api-client" ? h.api : require(n),
  ).authService;
  const pending = service.setupPassword(
    "A".repeat(43),
    "Fixture-New-1",
    "Fixture-New-1",
  );
  await pause();
  h.api.resetApiSession();
  complete();
  await pending;
  h.api.setAccessToken("owner-fixture");
  const paths = [];
  h.api.publicAuthClient.defaults.adapter = async (config) => {
    paths.push(config.url);
    assert.equal(config.headers.Authorization, undefined);
    return { status: 200, data: { data: null }, headers: {}, config };
  };
  await service.forgotPassword("fixture@test.invalid");
  await service.resetPassword("A".repeat(43), "Fixture-New-1", "Fixture-New-1");
  assert.deepEqual(paths, ["/auth/forgot-password", "/auth/reset-password"]);
  h.api.publicAuthClient.defaults.adapter = async (config) => {
    throw new axios.AxiosError(
      "fixture",
      "ERR_BAD_RESPONSE",
      config,
      {},
      {
        status: 401,
        data: {
          errorCode: "PASSWORD_SETUP_INVALID",
          message: "Liên kết không hợp lệ.",
        },
        config,
        headers: {},
      },
    );
  };
  await assert.rejects(
    service.setupPassword("A".repeat(43), "Fixture-New-1", "Fixture-New-1"),
    (e) => e.response.status === 401,
  );
  assert.equal(refresh, 0);
  assert.equal(expired, 0);
  assert.equal(h.api.getAccessToken(), "owner-fixture");
});
test("business APIs cannot start on activation, and a late private 401 cannot expire the owner session there", async () => {
  const h = network();
  h.api.setAccessToken("owner-fixture");
  let requests = 0,
    refresh = 0,
    expired = 0;
  h.instances[0].defaults.adapter = async () => {
    requests++;
    throw Error("Unexpected business request");
  };
  h.instances[1].defaults.adapter = () => {
    refresh++;
    throw Error("Unexpected refresh");
  };
  h.window.addEventListener("auth:expired", () => expired++);
  for (const url of ["/admin/properties/options", "/owner/organizations"])
    await assert.rejects(h.api.apiClient.get(url), axios.isCancel);
  assert.equal(requests, 0);
  h.window.location.pathname = "/owner/dashboard";
  let reject;
  h.instances[0].defaults.adapter = (config) =>
    new Promise((_, fail) => {
      reject = () =>
        fail(
          new axios.AxiosError(
            "fixture",
            "ERR_BAD_RESPONSE",
            config,
            {},
            { status: 401, data: {}, config, headers: {} },
          ),
        );
    });
  const pending = h.api.apiClient.get("/admin/properties/options");
  const rejected = assert.rejects(pending, (e) => e.response.status === 401);
  await pause();
  h.window.location.pathname = "/activate-account";
  reject();
  await rejected;
  assert.equal(refresh, 0);
  assert.equal(expired, 0);
  assert.equal(h.api.getAccessToken(), "owner-fixture");
});
test("AuthProvider skips bootstrap and session redirects on all three public token pages, retaining owner memory", async () => {
  const h = network(),
    ui = hooks();
  const owner = { id: 1, activeRole: "OWNER", mustChangePassword: false };
  let refresh = 0,
    me = 0,
    resets = 0;
  const redirects = [];
  const router = { replace: (p) => redirects.push(p), refresh: () => {} };
  const queries = {};
  const fakeApi = {
    ...h.api,
    refreshAccessToken: async () => {
      refresh++;
      return "owner-fixture";
    },
    resetApiSession: () => {
      resets++;
    },
    getAccessToken: () => "owner-fixture",
  };
  const { AuthProvider } = load(
    "providers/auth-provider.tsx",
    (n) =>
      n === "react"
        ? ui.react
        : n === "next/navigation"
          ? {
              usePathname: () => h.window.location.pathname,
              useRouter: () => router,
            }
          : n === "@/services/api-client"
            ? fakeApi
            : n === "@tanstack/react-query"
              ? { useQueryClient: () => queries }
              : n === "@/services/auth.service"
                ? {
                    authService: {
                      me: async () => {
                        me++;
                        return owner;
                      },
                    },
                  }
                : n === "@/services/auth-error"
                  ? { authErrorMessage: () => "" }
                  : n === "@/services/web-push.service"
                    ? { disableWebPush: async () => {} }
                    : n === "@/services/session-cache"
                      ? {
                          clearSessionCache: () => {
                            resets++;
                          },
                        }
                      : require(n),
    { window: h.window },
  );
  for (const pathname of [
    "/activate-account",
    "/forgot-password",
    "/reset-password",
  ]) {
    h.window.location.pathname = pathname;
    const view = ui.render(AuthProvider, { children: "public-form" });
    ui.flush();
    await pause();
    assert.equal(view.props.value.user, null);
    assert.equal(view.props.value.isBootstrapping, false);
    h.window.dispatchEvent(new Event("auth:expired"));
    h.window.dispatchEvent(new Event("auth:password-change-required"));
  }
  assert.equal(refresh, 0);
  assert.equal(me, 0);
  assert.equal(resets, 0);
  assert.deepEqual(redirects, []);
  h.window.location.pathname = "/owner/dashboard";
  ui.render(AuthProvider, { children: "private" });
  ui.flush();
  await pause();
  await pause();
  assert.equal(
    ui.render(AuthProvider, { children: "private" }).props.value.user,
    owner,
  );
  h.window.location.pathname = "/activate-account";
  ui.render(AuthProvider, { children: "public-form" });
  ui.flush();
  assert.equal(resets, 0);
  h.window.location.pathname = "/owner/dashboard";
  ui.render(AuthProvider, { children: "private" });
  ui.flush();
  await pause();
  await pause();
  assert.equal(
    ui.render(AuthProvider, { children: "private" }).props.value.user,
    owner,
  );
  ui.dispose();
});
test("management scope returns public children directly across owner/epoch changes without mounting queries", () => {
  const h = network();
  let epoch = 0,
    queries = 0;
  const child = { identity: "token-form" };
  const { ManagementScopeProvider } = load(
    "providers/management-scope.tsx",
    (n) =>
      n === "@/providers/auth-provider"
        ? { useAuth: () => ({ user: { id: 1, activeRole: "OWNER" } }) }
        : n === "next/navigation"
          ? { usePathname: () => h.window.location.pathname }
          : n === "@/services/api-client"
            ? { ...h.api, currentSessionEpoch: () => epoch }
            : n === "@/hooks/use-scoped-query"
              ? {
                  useScopedQuery: () => {
                    queries++;
                    throw Error("Public business query");
                  },
                }
              : n.startsWith("@/services/")
                ? {}
                : require(n),
  );
  for (const pathname of [
    "/activate-account",
    "/reset-password",
    "/forgot-password",
    "/login",
    "/register",
  ]) {
    h.window.location.pathname = pathname;
    for (epoch = 0; epoch < 3; epoch++)
      assert.equal(ManagementScopeProvider({ children: child }), child);
  }
  assert.equal(queries, 0);
});
const tree = (n) =>
  n == null || typeof n !== "object"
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
function activation({ fail, pending } = {}) {
  const ui = hooks();
  const h = network();
  h.window.location.hash = "#token=" + "A".repeat(43);
  h.window.history = {
    replaceState: () => {
      h.window.location.hash = "";
    },
  };
  let calls = 0;
  const redirects = [],
    timers = new Map();
  const router = { replace: (url) => redirects.push(url) };
  h.window.setTimeout = (fn) => {
    const id = timers.size + 1;
    timers.set(id, fn);
    return id;
  };
  h.window.clearTimeout = (id) => timers.delete(id);
  const { default: Page } = load(
    "app/activate-account/page.tsx",
    (n) =>
      n === "react"
        ? ui.react
        : n === "@/components/auth/password-input"
          ? { PasswordInput: "input" }
          : n === "next/navigation"
            ? { useRouter: () => router }
            : n === "next/link"
              ? () => null
              : n === "@/services/auth.service"
                ? {
                    authService: {
                      setupPassword: async () => {
                        calls++;
                        if (pending) await pending;
                        if (fail) throw fail;
                        return { message: "Đã thiết lập mật khẩu." };
                      },
                    },
                  }
                : n === "@/lib/api-error"
                  ? load("lib/api-error.ts")
                  : require(n),
    { window: h.window },
  );
  const render = () => ui.render(Page, {});
  render();
  ui.flush();
  return {
    render,
    ui,
    h,
    redirects,
    timers,
    get calls() {
      return calls;
    },
    fill(password, confirm = password) {
      const inputs = tree(render()).filter((n) => n.type === "input");
      inputs[0].props.onChange({ target: { value: password } });
      inputs[1].props.onChange({ target: { value: confirm } });
    },
    submit: () =>
      tree(render())
        .find((n) => n.type === "form")
        .props.onSubmit({ preventDefault() {} }),
  };
}
test("activation captures fragment once and submits without session; mismatch is not called an expired token", async () => {
  const h = activation();
  assert.equal(h.calls, 0);
  assert.equal(h.h.window.location.hash, "");
  h.fill("Fixture-New-1", "different");
  await h.submit();
  assert.equal(h.calls, 0);
  assert.match(text(h.render()), /Mật khẩu xác nhận không khớp/);
  assert.doesNotMatch(text(h.render()), /có thể đã dùng hoặc hết hạn/);
  h.fill("Fixture-New-1");
  await h.submit();
  assert.equal(h.calls, 1);
  assert.match(text(h.render()), /Đã kích hoạt thông tin đăng nhập/);
  assert.equal(
    tree(h.render()).find((n) => n.props?.href)?.props.href,
    "/login?switchAccount=1",
  );
});

test("activation prevents duplicate submissions and redirects only after successful completion", async () => {
  let resolve;
  const pending = new Promise((done) => {
    resolve = done;
  });
  const h = activation({ pending });
  h.fill("Fixture-New-1");
  const first = h.submit();
  await h.submit();
  assert.equal(h.calls, 1);
  assert.deepEqual(h.redirects, []);
  assert.equal(h.timers.size, 0);
  resolve();
  await first;
  h.render();
  h.ui.flush();
  assert.equal(h.timers.size, 1);
  [...h.timers.values()][0]();
  assert.deepEqual(h.redirects, ["/login?switchAccount=1"]);
  h.ui.dispose();
});

test("backend connection failure retains the form and token without automatic retry or redirect", async () => {
  const fail = new axios.AxiosError(
    "fixture",
    "ERR_BAD_RESPONSE",
    {},
    {},
    {
      status: 502,
      headers: {},
      data: {
        errorCode: "BACKEND_DNS_ERROR",
        message: "Không phân giải được địa chỉ backend.",
      },
    },
  );
  const h = activation({ fail });
  h.fill("Fixture-New-1");
  await h.submit();
  h.render();
  h.ui.flush();
  assert.equal(h.calls, 1);
  assert.deepEqual(h.redirects, []);
  assert.equal(h.timers.size, 0);
  assert.match(text(h.render()), /Không phân giải được/);
  assert.ok(tree(h.render()).some((n) => n.type === "form"));
  // A deliberate second click still reaches the service; the token was not discarded.
  await h.submit();
  assert.equal(h.calls, 2);
  h.ui.dispose();
});
test("activation displays actual backend token error in Vietnamese without a session redirect", async () => {
  const fail = new axios.AxiosError(
    "fixture",
    "ERR_BAD_REQUEST",
    {},
    {},
    {
      status: 400,
      headers: {},
      data: {
        errorCode: "PASSWORD_SETUP_INVALID",
        message: "Liên kết đã được sử dụng. Vui lòng yêu cầu chủ nhà gửi lại.",
      },
    },
  );
  const h = activation({ fail });
  h.fill("Fixture-New-1");
  await h.submit();
  assert.equal(h.calls, 1);
  assert.match(text(h.render()), /Liên kết đã được sử dụng/);
});
test("opening another email link into the existing activation tab captures its fragment without auto submitting", async () => {
  const h = activation();
  h.fill("Fixture-New-1");
  await h.submit();
  assert.match(text(h.render()), /Đã kích hoạt thông tin đăng nhập/);
  h.h.window.location.hash = "#token=" + "B".repeat(43);
  h.h.window.dispatchEvent(new Event("hashchange"));
  assert.equal(h.h.window.location.hash, "");
  assert.ok(tree(h.render()).some((n) => n.type === "form"));
  assert.equal(h.calls, 1);
  h.fill("Fixture-New-1");
  await h.submit();
  assert.equal(h.calls, 2);
  h.ui.dispose();
});
test("explicit account-switch login does not send an existing Owner back to their dashboard", () => {
  for (const switching of [true, false]) {
    const ui = hooks(),
      redirects = [];
    const window = {
      location: {
        pathname: "/login",
        search: switching ? "?switchAccount=1" : "",
        hash: "",
      },
      setTimeout: () => 0,
      clearTimeout: () => {},
    };
    const { LoginForm } = load(
      "components/auth/login-form.tsx",
      (name) => {
        if (name === "react") return ui.react;
        if (name === "next/navigation")
          return {
            useRouter: () => ({ replace: (value) => redirects.push(value) }),
          };
        if (name === "@/providers/auth-provider")
          return {
            useAuth: () => ({
              user: { id: 1, activeRole: "OWNER" },
              isBootstrapping: false,
            }),
          };
        if (name === "react-hook-form")
          return {
            useWatch: () => "OWNER",
            useForm: () => ({
              register: () => ({}),
              handleSubmit: (fn) => fn,
              setValue: () => {},
              control: {},
              formState: { errors: {}, isSubmitting: false },
            }),
          };
        if (name === "@hookform/resolvers/zod")
          return { zodResolver: () => ({}) };
        if (name === "@/types/auth") return load("types/auth.ts");
        if (name === "@/lib/api-error") return load("lib/api-error.ts");
        if (name === "@/lib/phone-validation")
          return load("lib/phone-validation.ts");
        if (name === "@/lib/invitation-routing")
          return load("lib/invitation-routing.ts");
        if (name === "lucide-react")
          return { ArrowRight: () => null, LoaderCircle: () => null };
        if (name === "next/link") return () => null;
        if (name === "./brand") return { Brand: () => null };
        if (name === "./password-input") return { PasswordInput: () => null };
        if (name === "./role-selector") return { RoleSelector: () => null };
        return require(name);
      },
      { window },
    );
    ui.render(LoginForm, {});
    ui.flush();
    assert.deepEqual(redirects, switching ? [] : ["/owner/dashboard"]);
    ui.dispose();
  }
});

test("login handles rejected promises and distinguishes expired initial password, lock and wrong method", async () => {
  for (const [status, code, expected] of [
    [423, "PASSWORD_SETUP_EXPIRED", /Mật khẩu khởi tạo đã hết hạn/],
    [423, "ACCOUNT_LOCKED", /Tài khoản đã bị khóa/],
    [405, "METHOD_NOT_ALLOWED", /phương thức/],
    [401, "METHOD_NOT_ALLOWED", /phương thức/],
  ]) {
    const ui = hooks();
    let calls = 0;
    const failure = new axios.AxiosError(
      "fixture",
      "ERR_BAD_RESPONSE",
      {},
      {},
      {
        status,
        headers: {},
        data: { errorCode: code },
      },
    );
    const { LoginForm } = load(
      "components/auth/login-form.tsx",
      (name) => {
        if (name === "react") return ui.react;
        if (name === "next/navigation")
          return {
            useRouter: () => ({
              replace: () => assert.fail("Failed login must not redirect"),
            }),
          };
        if (name === "@/providers/auth-provider")
          return {
            useAuth: () => ({
              user: null,
              isBootstrapping: false,
              login: async () => {
                calls++;
                throw failure;
              },
            }),
          };
        if (name === "react-hook-form")
          return {
            useWatch: () => "OWNER",
            useForm: () => ({
              register: () => ({}),
              handleSubmit: (fn) => fn,
              setValue() {},
              control: {},
              formState: { errors: {}, isSubmitting: false },
            }),
          };
        if (name === "@hookform/resolvers/zod")
          return { zodResolver: () => ({}) };
        if (name === "@/types/auth") return load("types/auth.ts");
        if (name === "@/lib/api-error") return load("lib/api-error.ts");
        if (name === "@/lib/phone-validation")
          return load("lib/phone-validation.ts");
        if (name === "@/lib/invitation-routing")
          return load("lib/invitation-routing.ts");
        if (name === "lucide-react")
          return { ArrowRight: () => null, LoaderCircle: () => null };
        if (name === "next/link") return () => null;
        if (name === "./brand") return { Brand: () => null };
        if (name === "./password-input") return { PasswordInput: () => null };
        if (name === "./role-selector") return { RoleSelector: () => null };
        return require(name);
      },
      {
        window: {
          location: { pathname: "/login", search: "", hash: "" },
          setTimeout: () => 0,
          clearTimeout() {},
        },
      },
    );
    const form = tree(ui.render(LoginForm, {})).find(
      (node) => node.type === "form",
    );
    await assert.doesNotReject(() =>
      form.props.onSubmit({
        email: "fixture@test.invalid",
        password: "fixture",
        requestedRole: "OWNER",
      }),
    );
    assert.equal(calls, 1);
    const alert = tree(ui.render(LoginForm, {})).find(
      (node) => node.props?.role === "alert",
    );
    assert.match(text(alert), expected);
    if (code === "METHOD_NOT_ALLOWED")
      assert.doesNotMatch(text(alert), /khởi tạo đã hết hạn/);
  }
});
