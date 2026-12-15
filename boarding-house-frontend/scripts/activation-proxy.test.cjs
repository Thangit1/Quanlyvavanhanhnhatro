/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  ts = require("typescript"),
  axios = require("axios");
function load(file, resolve = require, env = {}) {
  const m = { exports: {} };
  new Function(
    "require",
    "exports",
    "module",
    "process",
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
  )(resolve, m.exports, m, { env });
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
