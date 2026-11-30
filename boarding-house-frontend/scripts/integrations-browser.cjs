/* eslint-disable @typescript-eslint/no-require-imports */
// Real Chrome + HTTP, isolated test credentials outside the repository. No intercepted API.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const ready = JSON.parse(
  fs.readFileSync(
    (process.env.BROWSER_TEST_ARTIFACTS || require("node:os").tmpdir()) +
      "/prompt15-ready.json",
    "utf8",
  ),
);
const origin = "http://127.0.0.1:13001",
  api = ready.api;
const out = path.resolve("../docs/qa/integrations/browser");
fs.mkdirSync(out, { recursive: true });
let ws,
  seq = 0;
const pending = new Map(),
  results = [],
  exceptions = [];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq,
      timer = setTimeout(() => reject(Error("CDP timeout " + method)), 30000);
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
    userGesture: true,
  });
  if (value.exceptionDetails) throw Error(value.exceptionDetails.text);
  return value.result?.value;
}
async function until(expression, ms = 90000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await evaluate("Boolean(" + expression + ")")) return;
    await pause(250);
  }
  throw Error("Timed out: " + expression);
}
async function navigate(route) {
  await send("Page.navigate", { url: origin + route });
  await until(
    `location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`,
  );
}
async function click(text) {
  await evaluate(
    `(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.innerText.trim()===${JSON.stringify(text)});if(!b||b.disabled)throw Error('Button unavailable');b.click()})()`,
  );
}
async function capture(name) {
  const value = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  fs.writeFileSync(
    path.join(out, name + ".png"),
    Buffer.from(value.data, "base64"),
  );
}
async function test(name, action) {
  try {
    await action();
    results.push({ name, status: "PASS" });
  } catch (e) {
    results.push({
      name,
      status:
        e.message === "BROWSER_PUSH_SERVICE_UNREACHABLE" ? "BLOCKED" : "FAIL",
      error: e.message,
    });
  }
  console.log(name + ": " + results.at(-1).status);
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify({ results, exceptions }, null, 2),
  );
}
async function main() {
  for (const old of await (
    await fetch("http://127.0.0.1:19225/json/list")
  ).json())
    if (old.type === "page")
      await fetch("http://127.0.0.1:19225/json/close/" + old.id);
  const tab = await (
    await fetch("http://127.0.0.1:19225/json/new?about:blank", {
      method: "PUT",
    })
  ).json();
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (p) {
        pending.delete(m.id);
        m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
      }
    } else if (m.method === "Runtime.exceptionThrown")
      exceptions.push(m.params.exceptionDetails.text);
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Page.bringToFront");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Browser.resetPermissions");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Network.clearBrowserCookies");
  await send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
  await navigate("/login");
  const status = await evaluate(
    `fetch(${JSON.stringify(api + "/auth/login")},{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify({ email: "owner@test.invalid", password: ready.password, requestedRole: "OWNER" })})}).then(r=>r.status)`,
  );
  assert.equal(status, 200);
  await test("Owner integration center renders five real API cards", async () => {
    await navigate("/admin/settings/integrations");
    await until(
      "document.body.innerText.includes('Zalo OA / ZBS Template Message')&&document.body.innerText.includes('Web Push')&&document.body.innerText.includes('SMTP_CONNECTION_AUTHENTICATED')",
    );
    await evaluate(
      "[...document.querySelectorAll('h2')].find(e=>e.innerText.includes('Trung t?m t?ch h?p'))?.scrollIntoView()",
    );
    await capture("owner-five-cards");
  });
  await test("SMTP form keeps secret write-only", async () => {
    await evaluate(
      "[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Cấu hình').click()",
    );
    await until("document.querySelector('input[type=password]')");
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('input[type=password]')].every(e=>e.value==='')",
      ),
      true,
    );
    await capture("smtp-configuration");
  });
  await test("Mobile integration layout has no horizontal overflow", async () => {
    await navigate("/admin/settings/integrations");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await until(
      "document.body.innerText.includes('Zalo OA / ZBS Template Message')",
    );
    assert.equal(
      await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
      true,
    );
    await capture("mobile-five-cards");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
  });
  await test("Service worker registers without notification permission prompt", async () => {
    assert.equal(await evaluate("Notification.permission"), "default");
    const scope = await evaluate(
      "navigator.serviceWorker.register('/smarthome-push-sw.js').then(r=>r.scope)",
    );
    assert.equal(scope, origin + "/");
    assert.equal(await evaluate("Notification.permission"), "default");
  });
  await test("Guide is available without a broken link", async () => {
    const status = await evaluate(
      "fetch('/integration-guide.html').then(r=>r.status)",
    );
    assert.equal(status, 200);
  });
  await test("User-triggered push permission and real subscription attempt", async () => {
    await send("Browser.grantPermissions", {
      origin,
      permissions: ["notifications"],
    });
    assert.equal(await evaluate("Notification.permission"), "granted");
    await evaluate(
      "[...document.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')==='Thông báo')?.click()",
    );
    await until(
      "[...document.querySelectorAll('button')].some(e=>e.innerText.trim()==='Bật thông báo trình duyệt'&&!e.disabled)",
      15000,
    );
    await click("Bật thông báo trình duyệt");
    await until(
      "document.body.innerText.includes('Đã đăng ký Web Push')||document.body.innerText.includes('Không kết nối được dịch vụ Push')",
      40000,
    );
    if (
      await evaluate(
        "document.body.innerText.includes('Không kết nối được dịch vụ Push')",
      )
    ) {
      await capture("push-provider-unreachable");
      throw Error("BROWSER_PUSH_SERVICE_UNREACHABLE");
    }
    assert.equal(
      await evaluate("document.body.innerText.includes('Đã đăng ký Web Push')"),
      true,
    );
    await capture("push-subscription");
    await click("Tắt");
    await until(
      "document.body.innerText.includes('Đã tắt thông báo trình duyệt này')",
    );
  });
  await test("Real Web Push is accepted and displayed by the service worker", async () => {
    await click("Bật thông báo trình duyệt");
    await until("document.body.innerText.includes('Đã đăng ký Web Push')");
    const login = await fetch(api + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "owner@test.invalid",
        password: ready.password,
        requestedRole: "OWNER",
      }),
    });
    assert.equal(login.status, 200);
    const token = (await login.json()).data.accessToken;
    const response = await fetch(
      api + "/owner/integrations/WEB_PUSH/TEST_SEND",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: "{}",
      },
    );
    assert.equal(response.status, 200);
    const value = (await response.json()).data;
    assert.equal(value.status, "SENT", value.resultCode);
    await until(
      "navigator.serviceWorker.getRegistration('/').then(r=>r.getNotifications()).then(n=>n.some(item=>item.title==='SmartHome AI'))",
      20000,
    );
    await capture("push-received");
    await click("Tắt");
    await until(
      "document.body.innerText.includes('Đã tắt thông báo trình duyệt này')",
    );
  });
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
  ws.close();
  await fetch("http://127.0.0.1:19225/json/close/" + tab.id);
  if (results.some((row) => row.status === "FAIL")) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error.message);
  ws?.close();
  process.exitCode = 1;
});
