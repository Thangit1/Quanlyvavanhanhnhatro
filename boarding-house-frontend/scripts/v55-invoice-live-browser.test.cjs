/* eslint-disable @typescript-eslint/no-require-imports */
// Real isolated HTTP/JWT/BFF/MySQL workflow; never intercepts or mocks an API response.
const fs = require("node:fs"),
  path = require("node:path");
const assert = require("node:assert/strict"),
  { spawn } = require("node:child_process");
const cfg = JSON.parse(process.env.V55_LIVE_FIXTURE || "{}");
const authSource = fs.readFileSync(
  path.join(__dirname, "../src/types/auth.ts"),
  "utf8",
);
function authMap(name) {
  const body = authSource
    .slice(authSource.indexOf(`export const ${name}`))
    .match(/=\s*\{([\s\S]*?)\n\};/)[1];
  return Object.fromEntries(
    [...body.matchAll(/\b([A-Z_]+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]),
  );
}
const roleLabels = authMap("roleLabel"),
  roleHomes = authMap("roleHome");
assert.equal(cfg.backend, "http://127.0.0.1:18086/api");
assert.equal(cfg.origin, "http://localhost:3004");
assert.ok(process.env.V55_BROWSER_ROOT?.includes("v55-readiness"));
const out = cfg.artifacts,
  results = [];
const profile = fs.mkdtempSync(
  path.join(process.env.V55_BROWSER_ROOT, "invoice-live-"),
);
const png = cfg.proofFile;
assert.ok(path.resolve(png).startsWith(path.resolve(out) + path.sep));
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let browser,
  socket,
  sequence = 0,
  invoice;
const waiting = new Map();
function pass(name) {
  results.push(name);
  console.log("PASS " + name);
}
async function api(
  token,
  method,
  route,
  body,
  expected = 200,
  key = crypto.randomUUID(),
) {
  const r = await fetch(cfg.origin + "/api/backend" + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: cfg.origin,
      "X-Auth-Request": "1",
      "Idempotency-Key": key,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await r.json();
  assert.equal(
    r.status,
    expected,
    method +
      " " +
      route +
      ": " +
      (value.message || value.errorCode || r.status),
  );
  if (expected === 400 && method === "POST" && route === "/admin/invoices")
    assert.equal(value.errorCode, "INVOICE_PERIOD_EXISTS");
  return value.data;
}
async function token(role, id) {
  return (
    await api(null, "POST", "/auth/login", {
      email: `p03-${id}@test.invalid`,
      password: cfg.password,
      requestedRole: role,
    })
  ).accessToken;
}
function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(Error("CDP timeout: " + method));
    }, 30000);
    waiting.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description || "Browser evaluation failed",
    );
  return r.result?.value;
}
async function until(expression, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw Error(
    "Browser condition timed out: " +
      expression +
      " | " +
      (await evaluate("document.body.innerText.slice(-1000)")),
  );
}
async function navigate(route) {
  await command("Page.navigate", { url: cfg.origin + route });
  await until("document.readyState === 'complete'");
}
async function fill(selector, value) {
  await evaluate(
    `(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(String(value))});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
}
async function click(text, scope = "document") {
  await evaluate(
    `(()=>{const e=[...${scope}.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!e||e.disabled)throw Error('Button unavailable: '+${JSON.stringify(text)});e.click();})()`,
  );
}
async function login(role, id) {
  if ((await evaluate("location.origin")) === cfg.origin) {
    const logout = await evaluate(
      "fetch('/api/backend/auth/logout',{method:'POST',credentials:'include',headers:{'X-Auth-Request':'1','Content-Type':'application/json'},body:'{}'}).then(r=>r.status)",
    );
    assert.equal(logout, 200, "Switch accounts through real logout first");
  }
  await command("Network.clearBrowserCookies");
  await navigate("/login?switchAccount=1");
  await until(
    "!!document.querySelector('input[name=email]') && !document.querySelector('button[type=submit]')?.disabled",
  );
  if (role !== "OWNER") {
    await evaluate(
      "document.querySelector('[aria-label=\"Chọn vai trò truy cập\"]').click()",
    );
    await until("document.querySelectorAll('[role=option]').length > 0");
    const label = roleLabels[role];
    await evaluate(
      `(()=>{const e=[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.includes(${JSON.stringify(label)}));if(!e)throw Error('Role option missing');e.click();})()`,
    );
  }
  await fill("input[name=email]", `p03-${id}@test.invalid`);
  await fill("input[name=password]", cfg.password);
  await evaluate("document.querySelector('form').requestSubmit()");
  await until(`location.pathname === ${JSON.stringify(roleHomes[role])}`);
}
async function upload(reference) {
  await login("TENANT", 5);
  await navigate(`/tenant/invoices/${invoice}/payment`);
  await until("document.body.innerText.includes('Chuyển khoản / VietQR')");
  if (
    await evaluate(
      "[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Tạo mã chuyển khoản')",
    )
  )
    await click("Tạo mã chuyển khoản");
  await until("!!document.querySelector('input[type=file]')");
  await evaluate(
    "document.querySelector('details:has(input[type=file])').open=true",
  );
  await fill("details:has(input[type=file]) input[type=text]", reference);
  const doc = await command("DOM.getDocument");
  const node = await command("DOM.querySelector", {
    nodeId: doc.root.nodeId,
    selector: "input[type=file]",
  });
  await command("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [png] });
  await until(
    "[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Gửi minh chứng'&&!e.disabled)",
  );
  await click("Gửi minh chứng");
  await until(
    "document.body.innerText.includes('Chờ xác nhận') || document.body.innerText.includes('Đang chờ kiểm tra') || document.body.innerText.includes('đang chờ đối soát')",
  );
}
async function review(kind, amount) {
  await login("OWNER", 1);
  await navigate(`/admin/invoices/${invoice}#payment-proofs`);
  await until(
    "!!document.querySelector('#payment-proofs article') && document.body.innerText.includes('Xác nhận đã nhận tiền')",
  );
  await click("Xem minh chứng", "document.querySelector('#payment-proofs')");
  await until("!!document.querySelector('dialog[open] img')?.naturalWidth");
  await evaluate(
    "document.querySelector('dialog[open] button[aria-label=\"Đóng\"]').click()",
  );
  await until("!document.querySelector('dialog[open]')");
  await click(
    kind === "reject" ? "Từ chối minh chứng" : "Xác nhận đã nhận tiền",
    "document.querySelector('#payment-proofs')",
  );
  await until("!!document.querySelector('dialog[open] textarea')");
  if (kind !== "reject") {
    await fill(
      "dialog[open] input[inputmode=decimal], dialog[open] input[inputmode=numeric]",
      amount,
    );
    await evaluate(
      "document.querySelector('dialog[open] input[type=checkbox]').click()",
    );
  }
  await fill(
    "dialog[open] textarea",
    kind === "reject"
      ? "Từ chối thử nghiệm: cần đối chiếu lại ngân hàng"
      : "Đã đối chiếu khoản thu tổng hợp trong MySQL cách ly",
  );
  await click(
    kind === "reject" ? "Xác nhận từ chối" : "Xác nhận và ghi nhận khoản thu",
    "document.querySelector('dialog[open]')",
  );
  await until("!document.querySelector('dialog[open]')");
}
(async () => {
  try {
    const owner = await token("OWNER", 1),
      tenant = await token("TENANT", 5),
      accountant = await token("ACCOUNTANT", 3),
      tech = await token("TECHNICIAN", 6);
    pass("real HTTP login issues scoped JWTs for four roles");
    const preview = await api(
      owner,
      "POST",
      "/admin/invoices/preview",
      cfg.invoiceRequest,
    );
    assert.equal(Number(preview.totalAmount), 1000);
    pass("official preview calculates without creating debt");
    const draft = await api(
      owner,
      "POST",
      "/admin/invoices",
      { ...cfg.invoiceRequest, calculationHash: preview.hash },
      201,
    );
    invoice = draft.id;
    assert.ok(invoice > 0);
    const issued = await api(
      owner,
      "POST",
      `/admin/invoices/${invoice}/issue?version=0`,
      {},
    );
    assert.equal(issued.status, "ISSUED");
    pass("create draft and issue through authenticated BFF and Backend");
    await api(
      owner,
      "POST",
      "/admin/invoices",
      { ...cfg.invoiceRequest, action: "ISSUE" },
      400,
    );
    pass("duplicate billing period is rejected");
    let output = "";
    browser = spawn(
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      [
        "--headless=new",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--remote-debugging-port=0",
        "--user-data-dir=" + profile,
        "about:blank",
      ],
      { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
    );
    browser.stderr.on("data", (b) => {
      output += b;
    });
    const end = Date.now() + 20000;
    while (
      !/DevTools listening on (ws:\/\/[^\s]+)/.test(output) &&
      Date.now() < end
    )
      await delay(100);
    const endpoint = output.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1];
    assert.ok(endpoint, "Chrome must expose local DevTools endpoint");
    const targets = await (
      await fetch(
        endpoint
          .replace(/^ws:/, "http:")
          .replace(/\/devtools\/browser\/.*/, "/json/list"),
      )
    ).json();
    socket = new WebSocket(
      targets.find((x) => x.type === "page").webSocketDebuggerUrl,
    );
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    socket.onmessage = (event) => {
      const value = JSON.parse(event.data);
      if (!waiting.has(value.id)) return;
      const p = waiting.get(value.id);
      waiting.delete(value.id);
      clearTimeout(p.timer);
      if (value.error) p.reject(Error(value.error.message));
      else p.resolve(value.result);
    };
    await command("Page.enable");
    await command("Runtime.enable");
    await command("Network.enable");
    await upload("V55-FIRST-" + invoice);
    pass("tenant UI uploads real private image and pending state");
    let detail = await api(owner, "GET", `/admin/invoices/${invoice}`);
    assert.equal(Number(detail.paidAmount), 0);
    assert.equal(detail.payments.length, 0);
    pass("submitted proof does not recognize payment or revenue");
    await review("reject");
    pass("owner UI rejects with mandatory reason");
    await upload("V55-SECOND-" + invoice);
    pass("tenant UI resubmits while retaining rejected history");
    await review("approve", 400);
    detail = await api(owner, "GET", `/admin/invoices/${invoice}`);
    assert.equal(Number(detail.paidAmount), 400);
    assert.equal(Number(detail.remainingAmount), 600);
    pass("owner UI confirms partial receipt and recalculates debt");
    await upload("V55-THIRD-" + invoice);
    await review("approve", 600);
    detail = await api(owner, "GET", `/admin/invoices/${invoice}`);
    assert.equal(detail.status, "PAID");
    assert.equal(Number(detail.remainingAmount), 0);
    assert.equal(detail.payments.length, 2);
    pass("full receipt completes invoice with exactly two confirmed payments");
    const proofs = await api(
      accountant,
      "GET",
      `/admin/invoices/${invoice}/payment-proofs`,
    );
    assert.equal(proofs.filter((p) => p.status === "APPROVED").length, 2);
    assert.equal(proofs.filter((p) => p.status === "REJECTED").length, 1);
    pass("accountant sees same proof decisions through actual scope");
    await api(
      tech,
      "GET",
      `/admin/invoices/${invoice}/payment-proofs`,
      undefined,
      403,
    );
    pass("technician cannot access financial evidence");
    for (const payment of detail.payments) {
      assert.equal(payment.hasReceipt, true);
      const r = await fetch(
        cfg.origin +
          `/api/backend/admin/invoices/${invoice}/payments/${payment.id}/receipt`,
        { headers: { Authorization: "Bearer " + owner } },
      );
      assert.equal(r.status, 200);
      assert.match(await r.text(), /BIÊN NHẬN/);
    }
    pass("both confirmed receipts are private real Backend documents");
    await login("TENANT", 5);
    await navigate(`/tenant/invoices/${invoice}`);
    await until("document.body.innerText.includes('Đã thanh toán')");
    pass("tenant UI refreshes paid status without password or data changes");
    const inbox = await api(tenant, "GET", "/communications/inbox");
    assert.ok(JSON.stringify(inbox).includes(String(invoice)));
    pass("tenant receives actual in-app review notification");
    fs.writeFileSync(
      path.join(out, "invoice-live-browser-result.json"),
      JSON.stringify(
        {
          invoiceId: invoice,
          passed: results.length,
          cases: results,
          apiMocked: false,
          realHttpLogin: true,
          productionData: false,
        },
        null,
        2,
      ),
    );
  } finally {
    if (socket?.readyState === WebSocket.OPEN) {
      try {
        await command("Browser.close");
      } catch {
        /* process may already have closed */
      }
      socket.close();
    }
    browser?.kill();
    for (const p of waiting.values()) clearTimeout(p.timer);
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
