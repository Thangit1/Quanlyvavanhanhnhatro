/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  ts = require("typescript"),
  axios = require("axios");
function load(file, resolve = require, env = {}, globals = {}) {
  const m = { exports: {} };
  new Function(
    "require",
    "exports",
    "module",
    "process",
    ...Object.keys(globals),
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      },
    ).outputText,
  )(resolve, m.exports, m, { env }, ...Object.values(globals));
  return m.exports;
}
test("public client -> actual Next POST handler -> BFF preserves POST, CSRF marker, exact JSON and single /api prefix", async (t) => {
  const seen = [];
  const backend = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    seen.push({ method: req.method, url: req.url, raw, headers: req.headers });
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/auth/password-setup" && req.method === "POST")
      res.end(
        JSON.stringify({
          success: true,
          data: null,
          message: "Đã thiết lập mật khẩu.",
        }),
      );
    else if (req.url === "/api/auth/refresh") {
      res.writeHead(401);
      res.end(
        JSON.stringify({
          success: false,
          errorCode: "MISSING_REFRESH_TOKEN",
          message: "Phiên đăng nhập đã hết hạn.",
        }),
      );
    } else {
      res.writeHead(405, { Allow: "POST" });
      res.end(
        JSON.stringify({
          success: false,
          errorCode: "METHOD_NOT_ALLOWED",
          message: "Thao tác không được hỗ trợ trên tài nguyên này.",
        }),
      );
    }
  });
  await new Promise((r) => backend.listen(0, "127.0.0.1", r));
  t.after(() => {
    backend.closeAllConnections();
    backend.close();
  });
  const env = {
    AUTH_PROXY_BACKEND_URL: `http://127.0.0.1:${backend.address().port}/api`,
    NEXT_PUBLIC_API_BASE_URL: "https://frontend.test.invalid/api/backend",
  };
  const proxy = load("lib/backend-proxy.ts", require, env);
  const route = load(
    "app/api/backend/[...path]/route.ts",
    (n) => (n === "@/lib/backend-proxy" ? proxy : require(n)),
    env,
  );
  assert.equal(typeof route.POST, "function");
  const api = load("services/api-client.ts", require, env);
  api.setAccessToken("unrelated-owner-fixture");
  const auth = load(
    "services/auth.service.ts",
    (n) => (n === "@/services/api-client" ? api : require(n)),
    env,
  ).authService;
  api.publicAuthClient.defaults.adapter = async (config) => {
    const url =
      config.baseURL.replace(/\/$/, "") + "/" + config.url.replace(/^\//, "");
    const forwarded = new Request(url, {
      method: config.method.toUpperCase(),
      headers: {
        ...config.headers.toJSON(),
        Origin: "https://frontend.test.invalid",
      },
      body: config.data,
    });
    const segments = new URL(url).pathname
      .slice("/api/backend/".length)
      .split("/");
    const r = await route.POST(forwarded, {
      params: Promise.resolve({ path: segments }),
    });
    const data = await r.json();
    if (r.status >= 400)
      throw new axios.AxiosError(
        "fixture",
        "ERR_BAD_RESPONSE",
        config,
        {},
        { status: r.status, data, headers: {}, config },
      );
    return { status: r.status, data, headers: {}, config };
  };
  const token = "A".repeat(43),
    password = "Fixture-New-1";
  await auth.setupPassword(token, password, password);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, "POST");
  assert.equal(seen[0].url, "/api/auth/password-setup");
  assert.deepEqual(JSON.parse(seen[0].raw), {
    token,
    newPassword: password,
    confirmPassword: password,
  });
  assert.equal(seen[0].headers["x-auth-request"], "1");
  assert.equal(seen[0].headers.authorization, undefined);
  const context = {
    params: Promise.resolve({ path: ["auth", "password-setup"] }),
  };
  const wrong = await route.GET(
    new Request(
      "https://frontend.test.invalid/api/backend/auth/password-setup",
    ),
    context,
  );
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get("allow"), "POST");
  assert.equal((await wrong.json()).errorCode, "METHOD_NOT_ALLOWED");
  const refresh = await route.POST(
    new Request("https://frontend.test.invalid/api/backend/auth/refresh", {
      method: "POST",
      headers: { "X-Auth-Request": "1", "Content-Type": "application/json" },
      body: "{}",
    }),
    { params: Promise.resolve({ path: ["auth", "refresh"] }) },
  );
  assert.equal(refresh.status, 401);
  assert.equal((await refresh.json()).errorCode, "MISSING_REFRESH_TOKEN");
  const before = seen.length;
  const missingHeader = await route.POST(
    new Request(
      "https://frontend.test.invalid/api/backend/auth/password-setup",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    ),
    context,
  );
  assert.equal(missingHeader.status, 403);
  assert.equal(seen.length, before);
});

test("proxy classifies connection failures without leaking secrets or retrying POST", async () => {
  const cases = [
    [
      Object.assign(new Error("secret"), { cause: { code: "ENOTFOUND" } }),
      502,
      "BACKEND_DNS_ERROR",
    ],
    [{ cause: { code: "EAI_AGAIN" } }, 502, "BACKEND_DNS_ERROR"],
    [{ name: "TimeoutError" }, 504, "BACKEND_TIMEOUT"],
    [{ cause: { code: "UND_ERR_CONNECT_TIMEOUT" } }, 504, "BACKEND_TIMEOUT"],
    [{ cause: { code: "CERT_HAS_EXPIRED" } }, 502, "BACKEND_TLS_ERROR"],
    [
      { cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } },
      502,
      "BACKEND_TLS_ERROR",
    ],
    [{ cause: { code: "ECONNREFUSED" } }, 502, "BACKEND_UNREACHABLE"],
    [{ cause: { code: "ECONNRESET" } }, 502, "BACKEND_UNREACHABLE"],
    [new Error("secret"), 502, "BACKEND_UNREACHABLE"],
  ];
  for (const [error, status, code] of cases) {
    let calls = 0;
    const logs = [];
    const { proxyBackend } = load(
      "lib/backend-proxy.ts",
      require,
      {
        AUTH_PROXY_BACKEND_URL: "https://backend.test.invalid/api",
      },
      {
        console: { error: (...args) => logs.push(args) },
        fetch: async () => {
          calls++;
          throw error;
        },
      },
    );
    const response = await proxyBackend(
      new Request(
        "https://frontend.test.invalid/api/backend/auth/password-setup?token=secret",
        {
          method: "POST",
          headers: {
            "X-Auth-Request": "1",
            Authorization: "Bearer secret",
            Cookie: "refresh_token=secret",
          },
          body: "secret",
        },
      ),
      ["auth", "password-setup"],
    );
    assert.equal(calls, 1);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).errorCode, code);
    assert.equal(logs[0][1].reason, code);
    assert.equal(logs[0][1].requestId, response.headers.get("x-request-id"));
    assert.equal(logs[0][1].upstreamHost, "backend.test.invalid");
    assert.doesNotMatch(
      JSON.stringify(logs),
      /secret|password-setup|token=|Bearer/,
    );
  }
});

test("missing or invalid configuration never fetches or leaks credentials", async () => {
  for (const value of [
    undefined,
    "https://backend.test.invalid",
    "https://backend.test.invalid/api/api",
    "http://external.test.invalid/api",
    "https://user:secret@backend.test.invalid/api",
  ]) {
    const logs = [];
    const { proxyBackend } = load(
      "lib/backend-proxy.ts",
      require,
      { AUTH_PROXY_BACKEND_URL: value },
      {
        fetch: () => assert.fail("Must not fetch invalid config"),
        console: { error: (...args) => logs.push(args) },
      },
    );
    const r = await proxyBackend(
      new Request(
        "https://frontend.test.invalid/api/backend/auth/password-setup",
        { method: "POST", headers: { "X-Auth-Request": "1" }, body: "{}" },
      ),
      ["auth", "password-setup"],
    );
    assert.equal(r.status, 503);
    assert.equal((await r.json()).errorCode, "AUTH_PROXY_UNAVAILABLE");
    assert.doesNotMatch(JSON.stringify(logs), /secret/);
  }
});

test("Cloudflare HTML failures are normalized while backend token/validation errors pass through", async () => {
  for (const status of [502, 503, 504, 522, 525, 530]) {
    const { proxyBackend } = load(
      "lib/backend-proxy.ts",
      require,
      { AUTH_PROXY_BACKEND_URL: "https://backend.test.invalid/api" },
      {
        fetch: async () =>
          new Response("Cloudflare failure secret", {
            status,
            headers: { server: "cloudflare", "content-type": "text/html" },
          }),
        console: { error() {} },
      },
    );
    const r = await proxyBackend(
      new Request(
        "https://frontend.test.invalid/api/backend/auth/password-setup",
        { method: "POST", headers: { "X-Auth-Request": "1" }, body: "{}" },
      ),
      ["auth", "password-setup"],
    );
    assert.equal(r.status, 502);
    assert.equal((await r.json()).errorCode, "BACKEND_TUNNEL_UNAVAILABLE");
  }
  for (const errorCode of [
    "PASSWORD_SETUP_INVALID",
    "PASSWORD_SETUP_EXPIRED",
    "PASSWORD_SETUP_USED",
    "PASSWORD_WEAK",
    "PASSWORD_CONFIRMATION_MISMATCH",
    "VALIDATION_ERROR",
  ]) {
    const body = { success: false, errorCode, message: "Thông báo nghiệp vụ" };
    const { proxyBackend } = load(
      "lib/backend-proxy.ts",
      require,
      { AUTH_PROXY_BACKEND_URL: "https://backend.test.invalid/api" },
      {
        fetch: async () =>
          Response.json(body, {
            status: 400,
            headers: { server: "cloudflare" },
          }),
        console: {
          error: () =>
            assert.fail("Business error is not a connection failure"),
        },
      },
    );
    const r = await proxyBackend(
      new Request(
        "https://frontend.test.invalid/api/backend/auth/password-setup",
        { method: "POST", headers: { "X-Auth-Request": "1" }, body: "{}" },
      ),
      ["auth", "password-setup"],
    );
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), body);
  }
});
test("METHOD_NOT_ALLOWED remains a routing/method error even if an upstream incorrectly labels HTTP401", () => {
  const { apiErrorMessage } = load("lib/api-error.ts");
  for (const status of [401, 405]) {
    const error = new axios.AxiosError(
      "fixture",
      "ERR_BAD_RESPONSE",
      {},
      {},
      {
        status,
        data: {
          errorCode: "METHOD_NOT_ALLOWED",
          message: "Thao tác không được hỗ trợ trên tài nguyên này.",
        },
      },
    );
    const label = apiErrorMessage(error);
    assert.match(label, /phương thức/);
    assert.doesNotMatch(label, /hết hạn|đăng nhập lại/);
  }
});
