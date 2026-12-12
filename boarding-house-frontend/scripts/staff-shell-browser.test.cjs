/* eslint-disable @typescript-eslint/no-require-imports */
// Production UI with isolated API fixtures; never reads or changes application data.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const origin = process.env.STAFF_BROWSER_ORIGIN || "http://localhost:3105";
const profile = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "staff-shell-"),
);
const browser = spawn(
  process.env.STAFF_BROWSER_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--no-first-run",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let loggedOut = false;
let socket,
  sequence = 0,
  role = "ACCOUNTANT";
const pending = new Map(),
  requests = [],
  cases = [],
  exceptions = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => reject(Error(method + " timed out")), 25000);
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}
async function until(expression) {
  for (let i = 0; i < 150; i++) {
    if (await evaluate(expression)) return;
    await sleep(100);
  }
  throw Error(expression + ": " + (await evaluate("document.body.innerText")));
}
async function click(selector) {
  await until(`!!document.querySelector(${JSON.stringify(selector)})`);
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
}
async function intercept(event) {
  const route = new URL(event.request.url).pathname.replace(
    /^\/api(?:\/backend)?/,
    "",
  );
  requests.push({ route, method: event.request.method });
  let data = {};
  if (route === "/auth/refresh")
    data = {
      accessToken: "isolated-test",
      expiresIn: 900,
      tokenType: "Bearer",
    };
  else if (route === "/auth/me")
    data = {
      id: 91,
      fullName: "Nguyễn An Test",
      email: "staff@test.invalid",
      avatarUrl: null,
      activeRole: role,
      availableRoles: [role],
    };
  else if (route === "/accountant/account")
    data = {
      id: 91,
      full_name: "Nguyễn An Test",
      email: "staff@test.invalid",
      employee_code: "TEST",
      properties: [{ id: 10, name: "Khu được giao", address: "Test" }],
    };
  else if (route === "/push/options") data = [];
  else if (route === "/technician/account")
    data = {
      technician: { id: 91, fullName: "Nguyễn An Test", properties: [] },
      sessions: [],
      properties: [],
      preferences: {},
    };
  else if (route === "/communications/unread") data = { unreadCount: 3 };
  else if (route === "/communications/inbox")
    data = { rows: [], content: [], totalElements: 0 };
  else if (route.includes("/invoices"))
    data = { content: [], totalElements: 0, totalPages: 0 };
  if (route === "/auth/logout") loggedOut = true;
  await command("Fetch.fulfillRequest", {
    requestId: event.requestId,
    responseCode:
      loggedOut && route === "/auth/refresh"
        ? 401
        : route.endsWith("/dashboard") || route.includes("/finance/")
          ? 503
          : 200,
    responseHeaders: [
      { name: "Content-Type", value: "application/json" },
      { name: "Access-Control-Allow-Origin", value: origin },
      { name: "Access-Control-Allow-Credentials", value: "true" },
      {
        name: "Access-Control-Allow-Headers",
        value: "Authorization,Content-Type,Accept,X-Auth-Request",
      },
      {
        name: "Access-Control-Allow-Methods",
        value: "GET,POST,PUT,PATCH,OPTIONS",
      },
    ],
    body: Buffer.from(JSON.stringify({ success: true, data })).toString(
      "base64",
    ),
  });
}
(async () => {
  try {
    let port;
    for (let i = 0; i < 100; i++) {
      const p = path.join(profile, "DevToolsActivePort");
      if (fs.existsSync(p)) {
        port = Number(fs.readFileSync(p, "utf8").split(/\r?\n/)[0]);
        break;
      }
      await sleep(100);
    }
    assert.ok(port, "Chrome started");
    const targets = await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json();
    socket = new WebSocket(
      targets.find((t) => t.type === "page").webSocketDebuggerUrl,
    );
    await new Promise((resolve) =>
      socket.addEventListener("open", resolve, { once: true }),
    );
    socket.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (p) {
          if (msg.error) p.reject(Error(msg.error.message));
          else p.resolve(msg.result);
        }
      } else if (msg.method === "Fetch.requestPaused")
        void intercept(msg.params).catch((e) => {
          if (!e.message.includes("InterceptionId")) exceptions.push(e.message);
        });
      else if (msg.method === "Runtime.exceptionThrown")
        exceptions.push(
          msg.params.exceptionDetails.exception?.description ??
            msg.params.exceptionDetails.text,
        );
    });
    await command("Page.enable");
    await command("Runtime.enable");
    await command("Fetch.enable", {
      patterns: [
        { urlPattern: "*localhost:8080/api/*" },
        { urlPattern: "*127.0.0.1:8080/api/*" },
        { urlPattern: origin + "/api/*" },
      ],
    });
    for (role of ["ACCOUNTANT", "TECHNICIAN"]) {
      loggedOut = false;
      const base = "/" + role.toLowerCase();
      await command("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 650,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await command("Page.navigate", {
        url: origin + base + "/account/change-password",
      });
      await until(
        '!!document.querySelector("header button[aria-haspopup=menu]")',
      );
      assert.equal(
        await evaluate(
          'document.querySelector("aside").getBoundingClientRect().width',
        ),
        256,
      );
      assert.equal(
        await evaluate(
          'document.querySelector("header > div").getBoundingClientRect().height',
        ),
        80,
      );
      assert.equal(
        await evaluate(
          'document.querySelector("aside div.overflow-y-auto").scrollHeight > document.querySelector("aside div.overflow-y-auto").clientHeight',
        ),
        true,
      );
      assert.equal(
        await evaluate(
          `Array.from(document.querySelectorAll('aside nav a')).every(a=>a.pathname.startsWith(${JSON.stringify(base + "/")}))`,
        ),
        true,
      );
      await click('button[aria-label="Thu gọn sidebar"]');
      await until(
        'document.querySelector("aside").getBoundingClientRect().width===80',
      );
      await click('button[aria-label="Mở rộng sidebar"]');
      await click('header button[aria-haspopup="menu"]');
      await until('!!document.querySelector("[role=menu]")');
      assert.ok(
        await evaluate(
          'document.querySelector("[role=menu]").innerText.includes("Nguyễn An Test")',
        ),
      );
      assert.ok(
        await evaluate(
          `document.querySelector('[role=menu]').innerText.includes(${JSON.stringify(role === "ACCOUNTANT" ? "Kế toán" : "Nhân viên kỹ thuật")})`,
        ),
      );
      assert.equal(
        await evaluate(
          'document.querySelector("[role=menu] a:last-of-type").pathname',
        ),
        base + "/account/change-password",
      );
      await click("[role=menu] a:first-of-type");
      await until(`location.pathname===${JSON.stringify(base + "/account")}`);
      await click('header button[aria-haspopup="menu"]');
      await click("[role=menu] a:last-of-type");
      await until(
        `location.pathname===${JSON.stringify(base + "/account/change-password")}`,
      );
      await click('button[aria-label="Thông báo"]');
      await until(
        `!!document.querySelector('[aria-label="Thông báo gần đây"]')`,
      );
      await click('button[aria-label="Đóng thông báo"]');
      cases.push(
        role +
          ": desktop dimensions, scroll, role menu, collapse, user data, account/password links, notifications",
      );
      if (role === "ACCOUNTANT") {
        assert.ok(
          await evaluate(
            `document.querySelector('select[aria-label="Khu trọ"]').innerText.includes("Khu được giao")`,
          ),
        );
      }
      for (const width of [768, 390]) {
        await command("Emulation.setDeviceMetricsOverride", {
          width,
          height: 844,
          deviceScaleFactor: 1,
          mobile: false,
        });
        assert.ok(
          await evaluate("document.documentElement.scrollWidth<=innerWidth"),
        );
        await click('button[aria-label="Mở menu"]');
        await until('!!document.querySelector("dialog[open]")');
        await click("dialog[open] a");
        await until('!document.querySelector("dialog[open]")');
        await until('!!document.querySelector("aside a[aria-current=page]")');
      }
      cases.push(
        role +
          ": tablet/mobile no horizontal overflow, drawer navigation and active state",
      );
      await click('header button[aria-haspopup="menu"]');
      await click("[role=menu] button");
      await until('!!document.querySelector("[aria-modal=true]")');
      await evaluate(
        'Array.from(document.querySelectorAll("[aria-modal=true] button")).find(b=>b.textContent.trim()==="Đăng xuất").click()',
      );
      await until(
        '!document.querySelector("header button[aria-haspopup=menu]")',
      );
      assert.ok(requests.some((r) => r.route === "/auth/logout"));
      cases.push(
        role +
          ": logout confirmation, cleared user UI and existing logout API (redirect not asserted)",
      );
    }
    assert.deepEqual(exceptions, []);
    console.log(JSON.stringify({ cases, exceptions }, null, 2));
  } catch (e) {
    console.error(e);
    console.error(
      JSON.stringify(
        {
          cases,
          exceptions,
          requests: requests.slice(-18),
          location: await evaluate("location.href").catch(() => ""),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  } finally {
    socket?.close();
    browser.kill();
  }
})();
