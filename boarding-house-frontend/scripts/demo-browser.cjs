/* eslint-disable @typescript-eslint/no-require-imports */
// Native Chrome CDP, real HTTP, no API interception. Credentials stay in ignored local config.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const directory = path.resolve(
  process.env.DEMO_DIRECTORY ||
    "../scripts/.demo-local/boarding_house_e2e_test_v3",
);
const manifest = JSON.parse(
  fs.readFileSync(path.join(directory, "manifest.json"), "utf8"),
);
const { password } = JSON.parse(
  fs.readFileSync(path.join(directory, "credentials.json"), "utf8"),
);
const out = path.resolve("../docs/qa/demo-e2e/browser");
fs.mkdirSync(out, { recursive: true });
const origin = "http://127.0.0.1:13000",
  api = "http://127.0.0.1:18083/api";
let ws,
  sequence = 0;
const pending = new Map(),
  results = [],
  exceptions = [],
  responses = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error("CDP timeout: " + method));
    }, 30000);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject,
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const value = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (value.exceptionDetails)
    throw Error(
      value.exceptionDetails.exception?.description ||
        value.exceptionDetails.text,
    );
  return value.result?.value;
}
async function until(expression) {
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    try {
      if (await evaluate("Boolean(" + expression + ")")) return;
    } catch {}
    await sleep(250);
  }
  throw Error("Timed out: " + expression);
}
async function navigate(route) {
  await send("Page.navigate", { url: origin + route });
  await until(
    `location.pathname===${JSON.stringify(new URL(route, origin).pathname)}&&document.readyState==='complete'`,
  );
}
async function authenticate(email, role, route) {
  await send("Network.clearBrowserCookies");
  await send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
  await navigate("/login");
  const status = await evaluate(
    `fetch(${JSON.stringify(api + "/auth/login")},{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify({ email, password, requestedRole: role })})}).then(r=>r.status)`,
  );
  assert.equal(status, 200);
  await navigate(route);
  await until(
    "document.querySelector('main')&&document.querySelector('aside')",
  );
}
async function test(name, action) {
  const before = exceptions.length;
  try {
    await action();
    assert.equal(
      exceptions.length,
      before,
      JSON.stringify(exceptions.slice(before)),
    );
    results.push({ name, status: "PASS" });
  } catch (error) {
    results.push({ name, status: "FAIL", error: error.message });
  }
  console.log(name + ": " + results.at(-1).status);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ results, exceptions, responses }, null, 2),
  );
}
async function capture(name) {
  const result = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  fs.writeFileSync(
    path.join(out, name + ".png"),
    Buffer.from(result.data, "base64"),
  );
}
async function main() {
  for (const previous of await (
    await fetch("http://127.0.0.1:19224/json/list")
  ).json())
    if (previous.type === "page")
      await fetch("http://127.0.0.1:19224/json/close/" + previous.id);
  const tab = await (
    await fetch("http://127.0.0.1:19224/json/new?about:blank", {
      method: "PUT",
    })
  ).json();
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id);
      if (request) {
        pending.delete(message.id);
        if (message.error) {
          request.reject(Error(message.error.message));
        } else {
          request.resolve(message.result);
        }
      }
    } else if (message.method === "Runtime.exceptionThrown")
      exceptions.push(message.params.exceptionDetails.text);
    else if (
      message.method === "Network.responseReceived" &&
      message.params.response.url.startsWith(api)
    )
      responses.push({
        url: message.params.response.url,
        status: message.params.response.status,
      });
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Page.bringToFront");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const a = manifest.fixtures.find((item) => item.scenario === "A");
  await test("Owner opens actual signed contract", async () => {
    await authenticate(
      "owner@test.invalid",
      "OWNER",
      "/admin/contracts/" + a.contractId,
    );
    await until(
      `document.body.innerText.includes(${JSON.stringify(a.contractCode)})`,
    );
    await capture("owner-contract");
  });
  await test("Manual contract form offers fresh tenant and READY room", async () => {
    const manual = manifest.fixtures.find((item) => item.scenario === "MANUAL");
    await navigate(
      "/admin/contracts/new?propertyId=" +
        manifest.propertyId +
        "&roomId=" +
        manual.roomId +
        "&tenantProfileId=" +
        manual.tenantProfileId,
    );
    await until(
      "document.body.innerText.includes('Nguyễn Văn Test MANUAL')&&document.body.innerText.includes('TEST-P101')",
    );
    await capture("owner-manual-contract");
  });
  await test("Owner invoice shows backend total", async () => {
    await navigate("/admin/invoices/" + a.invoiceId);
    await until("document.body.innerText.includes('4.200.000')");
    await capture("owner-invoice");
  });
  await test("Tenant opens own real invoice", async () => {
    await authenticate(
      a.tenantEmail,
      "TENANT",
      "/tenant/invoices/" + a.invoiceId,
    );
    await until("document.body.innerText.includes('4.200.000')");
    await capture("tenant-invoice");
  });
  await test("Tenant inbox and bell render without resource error", async () => {
    await navigate("/tenant/notifications");
    await until("document.body.innerText.includes('TEST-P201')");
    assert.equal(
      await evaluate(
        "document.body.innerText.includes('Không tìm thấy tài nguyên được yêu cầu')",
      ),
      false,
    );
    await capture("tenant-inbox");
  });
  await test("Accountant sees synthetic receipts", async () => {
    await authenticate(
      "accountant@test.invalid",
      "ACCOUNTANT",
      "/accountant/payments",
    );
    await until("document.querySelector('input[type=month]')");
    await evaluate(
      "(()=>{const e=document.querySelector('input[type=month]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2026-10');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()",
    );
    await until("document.body.innerText.includes('4.200.000')");
    await capture("accountant-payments");
  });
  await test("Manager accesses scoped house", async () => {
    await authenticate("manager@test.invalid", "MANAGER", "/admin/properties");
    await until(
      "document.body.innerText.includes('Nhà trọ kiểm thử SmartHome AI')",
    );
    await capture("manager-properties");
  });
  await test("Technician can open assigned scope", async () => {
    await authenticate(
      "technician@test.invalid",
      "TECHNICIAN",
      "/technician/dashboard",
    );
    await until("document.querySelector('main h1,main h2')");
    await capture("technician-dashboard");
  });
  const errors = responses.filter(
    (item) => item.status >= 400 && item.status !== 401,
  );
  assert.equal(errors.length, 0, JSON.stringify(errors));
  ws.close();
  await fetch("http://127.0.0.1:19224/json/close/" + tab.id);
  if (results.some((item) => item.status !== "PASS")) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error.message);
  ws?.close();
  process.exitCode = 1;
});
