/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  http = require("node:http");
function load(file, resolve = require, env = {}, globals = {}) {
  const m = { exports: {} };
  new Function(
    "require",
    "module",
    "exports",
    "process",
    ...Object.keys(globals),
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
  )(resolve, m, m.exports, { env }, ...Object.values(globals));
  return m.exports;
}
test("5MiB download preserves every byte and headers through actual Next route and BFF", async (t) => {
  const bytes = Buffer.alloc(5 * 1048576, 53);
  const backend = http.createServer((req, res) => {
    const offset = Number(
      new URL(req.url, "http://test").searchParams.get("offset"),
    );
    res.writeHead(200, {
      "content-type": "image/png",
      "x-file-size": String(bytes.length),
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    });
    res.end(bytes.subarray(offset, offset + 1048576));
  });
  await new Promise((r) => backend.listen(0, "127.0.0.1", r));
  t.after(() => {
    backend.closeAllConnections();
    backend.close();
  });
  const env = {
    AUTH_PROXY_BACKEND_URL: `http://127.0.0.1:${backend.address().port}/api`,
  };
  const proxy = load("lib/backend-proxy.ts", require, env);
  const route = load(
    "app/api/backend/[...path]/route.ts",
    (n) => (n === "@/lib/backend-proxy" ? proxy : require(n)),
    env,
  );
  let requests = 0;
  const apiClient = {
    get: async (url, config) => {
      requests++;
      const q = new URLSearchParams(config.params);
      const response = await route.GET(
        new Request("https://frontend.invalid/api/backend" + url + "?" + q),
        { params: Promise.resolve({ path: url.slice(1).split("/") }) },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      return {
        data: await response.blob(),
        headers: Object.fromEntries(response.headers),
      };
    },
  };
  const service = load("services/deposit-evidence.service.ts", (n) =>
    n === "./api-client" ? { apiClient } : require(n),
  ).depositEvidenceService;
  assert.deepEqual(
    Buffer.from(await (await service.file(1)).arrayBuffer()),
    bytes,
  );
  assert.equal(requests, 5);
});
test("uploads are <=1MiB multipart parts with stable retry key and full checksum", async () => {
  const bytes = Buffer.alloc(5 * 1048576, 11),
    calls = [];
  const apiClient = {
    post: async (url, body, config) => {
      assert.ok(body instanceof FormData);
      assert.ok(body.get("file").size <= 1048576);
      assert.equal(config.headers["Content-Type"], undefined);
      calls.push({
        url,
        key: config.headers["Idempotency-Key"],
        hash: body.get("hash"),
        part: Number(body.get("index")),
        bytes: Buffer.from(await body.get("file").arrayBuffer()),
      });
      return {
        data: {
          data: {
            complete: Number(body.get("index")) === 4,
            evidence: {
              id: 1,
              code: "ANH-COC-20261218-0001",
              name: "receipt.png",
              mime: "image/png",
              size: bytes.length,
            },
          },
        },
      };
    },
  };
  const service = load("services/deposit-evidence.service.ts", (n) =>
    n === "./api-client" ? { apiClient } : require(n),
  ).depositEvidenceService;
  const result = await service.upload(
    7,
    new File([bytes], "receipt.png", { type: "image/png" }),
    "stable-retry",
    () => {},
  );
  assert.equal(result.evidence_code, "ANH-COC-20261218-0001");
  assert.equal(calls.length, 5);
  assert.deepEqual(Buffer.concat(calls.map((c) => c.bytes)), bytes);
  assert.ok(
    calls.every(
      (c) =>
        c.key === "stable-retry" &&
        c.url === "/deposit-evidence/deposits/7/parts",
    ),
  );
  assert.equal(
    calls[0].hash,
    require("node:crypto").createHash("sha256").update(bytes).digest("hex"),
  );
  await assert.rejects(
    service.upload(
      7,
      new File([Buffer.alloc(5242881)], "big.png"),
      "key",
      () => {},
    ),
  );
});
for (const mode of ["missing", "changing", "empty"]) {
  test(`download rejects ${mode} metadata or chunks`, async () => {
    let index = 0;
    const apiClient = {
      get: async () => ({
        data: new Blob(
          [mode === "empty" ? new Uint8Array() : new Uint8Array(1048576)],
          { type: "image/png" },
        ),
        headers:
          mode === "missing"
            ? {}
            : {
                "x-file-size": String(
                  mode === "changing" && index++ ? 3145728 : 2097152,
                ),
              },
      }),
    };
    const service = load("services/deposit-evidence.service.ts", (n) =>
      n === "./api-client" ? { apiClient } : require(n),
    ).depositEvidenceService;
    await assert.rejects(service.file(1));
  });
}
test("Vietnam default date is independent of browser timezone across year boundary", () => {
  class FixedDate extends Date {
    constructor() {
      super("2026-12-31T17:30:00Z");
    }
  }
  const utility = load(
    "services/deposit-ledger.service.ts",
    (n) => (n === "./api-client" ? {} : require(n)),
    {},
    { Date: FixedDate },
  );
  assert.equal(utility.depositVietnamNow(), "2027-01-01T00:30:00");
});
