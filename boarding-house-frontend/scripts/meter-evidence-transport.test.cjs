/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  axios = require("axios");

test("image upload clears the JSON default so Axios retains multipart FormData", async () => {
  let sent;
  const apiClient = axios.create({
    headers: { "Content-Type": "application/json" },
    adapter: async (config) => {
      sent = config;
      return {
        data: { data: { id: 1, code: "MC-DIEN-20261215-0001" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    },
  });
  const source = ts.transpileModule(
    fs.readFileSync(
      path.join(__dirname, "../src/services/meter-evidence.service.ts"),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", source)(
    (name) => (name === "./api-client" ? { apiClient } : require(name)),
    loaded,
    loaded.exports,
  );
  const file = new File([new Uint8Array([1, 2, 3])], "test.png", {
    type: "image/png",
  });
  await loaded.exports.meterEvidenceService.upload(
    7,
    "ELECTRICITY",
    "INITIAL",
    "INSTALLATION",
    file,
    "retry-key",
  );
  assert.ok(sent.data instanceof FormData);
  assert.equal(sent.data.get("file").name, "test.png");
  assert.equal(sent.data.get("type"), "ELECTRICITY");
  assert.equal(sent.headers.get("Idempotency-Key"), "retry-key");
  assert.notEqual(sent.headers.getContentType(), "application/json");
});
