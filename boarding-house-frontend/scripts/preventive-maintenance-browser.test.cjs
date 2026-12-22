/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS browser harness. */
const fs = require("node:fs"),
  path = require("node:path");
const root = process.env.PREVENTIVE_TEST_ROOT,
  origin = "http://localhost:3005",
  base = origin + "/api/backend";
if (
  !root ||
  !path
    .resolve(root)
    .toLowerCase()
    .startsWith(
      path
        .resolve("D:/DATN/test-data/artifacts/preventive-maintenance")
        .toLowerCase() + path.sep,
    )
)
  throw Error("Isolated task root required");
const read = (p) =>
  JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
const fixture = read(root + "/browser-fixture.json"),
  browser = read(root + "/browser-runtime.json"),
  runtime = read(
    "D:/DATN/test-data/registry/preventive-maintenance-runtime.json",
  );
if (
  !fixture.syntheticOnly ||
  fixture.port === 3306 ||
  runtime.production ||
  runtime.frontendPort !== 3005 ||
  runtime.databasePort !== fixture.port ||
  runtime.schema !== fixture.schema
)
  throw Error("Refusing non-synthetic test runtime");
const checks = [],
  responses = [],
  exceptions = [],
  mutations = [],
  suffix = Date.now(),
  title = "Bảo trì thiết bị thử " + suffix;
if (fs.existsSync(root + "/browser-results.json"))
  fs.copyFileSync(
    root + "/browser-results.json",
    root + "/browser-results-before-" + suffix + ".json",
  );
let socket,
  pending = new Map(),
  sequence = 0,
  owner,
  tech;
const save = () =>
  fs.writeFileSync(
    root + "/browser-results.json",
    JSON.stringify(
      {
        checks,
        responses,
        exceptions,
        mutations,
        fixture: { schema: fixture.schema, port: fixture.port },
        at: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
function check(name, ok, detail = {}) {
  checks.push({ name, pass: !!ok, ...detail });
  save();
  if (!ok) throw Error(name);
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence,
      timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("CDP deadline " + method));
      }, 20000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (r.exceptionDetails) throw Error("Browser evaluation failed");
  return r.result.value;
}
async function until(fn, label, limit = 15000) {
  const start = Date.now();
  while (Date.now() - start < limit) {
    if (await fn()) return;
    await delay(200);
  }
  throw Error("Wait failed: " + label);
}
async function navigate(route) {
  await command("Page.navigate", { url: origin + route });
  await until(
    () => evaluate("document.readyState==='complete' && !!document.body"),
    "page loaded",
  );
  await delay(700);
}
async function click(text, dialog = false, planTitle) {
  const scope = dialog
    ? "document.querySelector('dialog[open]')"
    : planTitle
      ? `[...document.querySelectorAll('article')].find(x=>x.textContent.includes(${JSON.stringify(planTitle)}))`
      : "document";
  const expression = `(()=>{const scope=${scope};if(!scope)return false;const el=[...scope.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)}&&!x.disabled);if(!el)return false;el.scrollIntoView({block:'center'});el.click();return true;})()`;
  await until(() => evaluate(expression), "button " + text);
  await delay(200);
}
async function closeDialog() {
  await evaluate(
    "document.querySelector('dialog[open] button[aria-label=\"Đóng\"]')?.click()",
  );
  await delay(250);
}
async function field(label, value) {
  const expr = `(()=>{const scope=document.querySelector('dialog[open]')||document;const label=[...scope.querySelectorAll('label')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)}));const el=label?.querySelector('input,select,textarea');if(!el)return false;el.scrollIntoView({block:'center'});const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`;
  check("field " + label, await evaluate(expr));
  await delay(120);
}
async function screenshot(name) {
  fs.mkdirSync(root + "/screenshots", { recursive: true });
  const r = await command("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  fs.writeFileSync(
    root + "/screenshots/" + name + ".png",
    Buffer.from(r.data, "base64"),
  );
}
async function request(
  route,
  {
    session = owner,
    method = "GET",
    body,
    expected = 200,
    headers: extra = {},
  } = {},
) {
  const headers = {
    "X-Auth-Request": "1",
    Origin: origin,
    Accept: "application/json",
    ...extra,
  };
  if (session?.token) headers.Authorization = "Bearer " + session.token;
  if (session?.cookie && route.startsWith("/auth/"))
    headers.Cookie = "refresh_token=" + session.cookie;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const r = await fetch(base + route, {
    method,
    headers,
    body: payload,
    signal: AbortSignal.timeout(12000),
  });
  const b = await r.json();
  if (r.status !== expected)
    throw Error("HTTP " + r.status + " " + route + " " + (b.errorCode ?? ""));
  return { data: b.data, response: r, body: b };
}
async function login(role) {
  const r = await request("/auth/login", {
    session: null,
    method: "POST",
    body: {
      email: fixture.accounts[role],
      password: "LocalPreventiveOnly123!",
      requestedRole: role,
    },
  });
  const cookie = r.response.headers
    .getSetCookie()
    .find((x) => x.startsWith("refresh_token="));
  check(
    role + " cookie Secure HttpOnly Lax",
    /;\s*Secure/i.test(cookie) &&
      /;\s*HttpOnly/i.test(cookie) &&
      /SameSite=Lax/i.test(cookie),
  );
  return { token: r.data.accessToken, cookie: cookie.split(";")[0].slice(14) };
}
async function browserSession(session) {
  await command("Page.navigate", { url: "about:blank" });
  await command("Network.setCookie", {
    name: "refresh_token",
    value: session.cookie,
    domain: "localhost",
    path: "/api/backend/auth",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
    expires: Date.now() / 1000 + 604800,
  });
}
async function syncCookie(session) {
  const jar = await command("Storage.getCookies");
  const c = jar.cookies.find(
    (x) =>
      x.name === "refresh_token" &&
      x.domain === "localhost" &&
      x.path === "/api/backend/auth",
  );
  if (c) session.cookie = c.value;
}
const today = () => {
  const d = new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
};
async function main() {
  const [port] = fs
    .readFileSync(browser.profile + "/DevToolsActivePort", "utf8")
    .trim()
    .split(/\r?\n/);
  const pages = await (
    await fetch("http://127.0.0.1:" + port + "/json/list")
  ).json();
  const target = pages.find((x) => x.type === "page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  socket.onmessage = (e) => {
    const v = JSON.parse(e.data);
    if (v.id && pending.has(v.id)) {
      const p = pending.get(v.id);
      clearTimeout(p.timer);
      pending.delete(v.id);
      if (v.error) p.reject(Error("CDP " + v.error.code));
      else p.resolve(v.result);
    } else if (
      v.method === "Network.responseReceived" &&
      v.params.response.url.startsWith(base)
    ) {
      const r = v.params.response;
      responses.push({ path: new URL(r.url).pathname, status: r.status });
    } else if (v.method === "Runtime.exceptionThrown")
      exceptions.push(v.params.exceptionDetails.text);
    else if (
      v.method === "Network.requestWillBeSent" &&
      !["GET", "HEAD", "OPTIONS"].includes(v.params.request.method)
    ) {
      const r = v.params.request;
      mutations.push({ path: new URL(r.url).pathname, method: r.method });
    }
  };
  await command("Network.enable");
  await command("Runtime.enable");
  await command("Page.enable");
  owner = await login("OWNER");
  const invalid = await request("/admin/maintenance/preventive-plans", {
    method: "POST",
    body: { frequencyInterval: 0, reminderDaysBefore: 0, autoCreate: false },
    expected: 400,
  });
  check(
    "invalid form has localized validation messages",
    invalid.body.errors?.length > 0 &&
      invalid.body.errors.every(
        (x) => !/must|blank|greater than/i.test(x.message),
      ),
    { validation: invalid.body },
  );
  await browserSession(owner);
  await navigate("/admin/maintenance");
  await until(
    () =>
      evaluate(
        "!![...document.querySelectorAll('a')].find(x=>x.textContent.includes('Bảo trì định kỳ'))",
      ),
    "maintenance entry",
  );
  check("maintenance page has periodic entry", true);
  await navigate("/admin/maintenance/assets");
  await until(
    () =>
      evaluate(
        `!!document.querySelector('a[href*="assetId=${fixture.assetId}&"]')`,
      ),
    "asset schedule entry",
  );
  const url = await evaluate(
    `document.querySelector('a[href*="assetId=${fixture.assetId}&"]').getAttribute('href')`,
  );
  await navigate(url);
  await until(
    () => evaluate("!!document.querySelector('dialog[open]')"),
    "asset plan form",
  );
  await until(async () => {
    const selected = await evaluate(
      "[...document.querySelectorAll('dialog[open] select')].map(x=>x.value)",
    );
    return (
      selected.includes(String(fixture.propertyId)) &&
      selected.includes(String(fixture.roomId)) &&
      selected.includes(String(fixture.assetId))
    );
  }, "asset prefill");
  check("asset entry prefills property and room and asset", true);
  await field("Tên kế hoạch", title);
  await field(
    "Nội dung thực hiện",
    "Vệ sinh quạt và kiểm tra an toàn điện. Dữ liệu kiểm thử cách ly.",
  );
  await field(
    "Checklist bắt buộc",
    "Kiểm tra nguồn điện\nVệ sinh cánh quạt\nChạy thử an toàn",
  );
  await field("Loại công việc bảo trì", "ELECTRICAL");
  await field("Nhân viên kỹ thuật phụ trách", 6);
  await field("Chi phí dự kiến", 50000);
  await field("Ngày bảo trì tiếp theo", today());
  await click("Tạo kế hoạch", true);
  await until(
    () =>
      evaluate(
        "!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').textContent.includes('Chi tiết kế hoạch')",
      ),
    "new plan detail",
  );
  let list = (
    await request(
      "/admin/maintenance/preventive-plans?keyword=" +
        encodeURIComponent(title),
    )
  ).data;
  let plan = list.content.find((x) => x.name === title);
  check(
    "create form saves complete plan",
    !!plan &&
      plan.assetId === fixture.assetId &&
      plan.checklist.length === 3 &&
      plan.estimatedCost === 50000,
  );
  await closeDialog();
  await click("Cập nhật", false, title);
  await field("Tên kế hoạch", title + " đã cập nhật");
  await click("Lưu cập nhật", true);
  await until(
    () =>
      evaluate(
        "document.querySelector('dialog[open]')?.textContent.includes('đã cập nhật')",
      ),
    "updated plan",
  );
  await closeDialog();
  plan = (await request("/admin/maintenance/preventive-plans/" + plan.id)).data;
  check(
    "update form persists and increments version",
    plan.name.endsWith("đã cập nhật") && plan.version === 1,
  );
  await click("Tạm dừng", false, title);
  await field("Lý do", "Tạm dừng kế hoạch thử nghiệm");
  await click("Xác nhận", true);
  await until(
    async () =>
      (await request("/admin/maintenance/preventive-plans/" + plan.id)).data
        .status === "PAUSED",
    "pause",
  );
  check(
    "pause visible and no generated work",
    (await request("/admin/maintenance/preventive-plans/" + plan.id)).data.jobs
      .length === 0,
  );
  await click("Tiếp tục", false, title);
  await field("Lý do", "Tiếp tục kế hoạch thử nghiệm");
  await click("Xác nhận", true);
  await until(
    async () =>
      (await request("/admin/maintenance/preventive-plans/" + plan.id)).data
        .status === "ACTIVE",
    "resume",
  );
  check("resume succeeds", true);
  await click("Tạo công việc kỳ này", false, title);
  await until(
    async () =>
      !!(await request("/admin/maintenance/preventive-plans/" + plan.id)).data
        .currentTaskId,
    "manual generation",
  );
  plan = (await request("/admin/maintenance/preventive-plans/" + plan.id)).data;
  const task = plan.currentTaskId;
  check("manual generation creates one task", plan.jobs.length === 1);
  const repeated = (
    await request(
      "/admin/maintenance/preventive-plans/" + plan.id + "/generate",
      { method: "POST" },
    )
  ).data;
  check(
    "HTTP retry does not duplicate cycle",
    repeated.taskId === task && !repeated.created,
  );
  const input = {
    propertyId: fixture.propertyId,
    roomId: fixture.roomId,
    assetId: fixture.assetId,
    name: "Tự động bảo trì " + suffix,
    workType: "ELECTRICAL",
    description: "Tự động khi đến hạn trên dữ liệu tổng hợp",
    checklist: ["Kiểm tra thiết bị"],
    frequencyType: "WEEKLY",
    frequencyInterval: 1,
    startDate: today(),
    nextRunDate: today(),
    assigneeId: 6,
    priority: "HIGH",
    estimatedCost: 0,
    reminderDaysBefore: 1,
    status: "ACTIVE",
    autoCreate: true,
  };
  const automatic = (
    await request("/admin/maintenance/preventive-plans", {
      method: "POST",
      body: input,
    })
  ).data;
  await until(
    async () =>
      !!(await request("/admin/maintenance/preventive-plans/" + automatic.id))
        .data.currentTaskId,
    "actual scheduled scan",
    20000,
  );
  await delay(2500);
  check(
    "running scheduler creates automatic cycle exactly once",
    (await request("/admin/maintenance/preventive-plans/" + automatic.id)).data
      .jobs.length === 1,
  );
  const incident = (
    await request("/admin/maintenance", {
      method: "POST",
      headers: { "Idempotency-Key": "periodic-regression-" + suffix },
      body: {
        propertyId: fixture.propertyId,
        roomId: fixture.roomId,
        assetId: fixture.assetId,
        source: "ADMIN",
        maintenanceType: "CORRECTIVE",
        title: "Sửa chữa sự cố thử nghiệm",
        description: "Hồi quy luồng sửa chữa hiện tại",
        category: "ELECTRICAL",
        priority: "MEDIUM",
        safetyRisk: false,
        estimatedCost: 0,
        costResponsibility: "OWNER",
      },
      expected: 201,
    })
  ).data;
  const future = new Date();
  future.setDate(future.getDate() + 1);
  const day =
    future.getFullYear() +
    "-" +
    String(future.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(future.getDate()).padStart(2, "0");
  await request("/admin/maintenance/" + incident.id + "/assign", {
    method: "POST",
    body: {
      technicianId: 6,
      plannedStart: day + "T09:00:00",
      plannedEnd: day + "T10:00:00",
      note: "Hồi quy lịch sự cố",
      version: 0,
    },
  });
  check("existing corrective workflow still assigns and schedules", true);
  await navigate("/admin/maintenance/preventive");
  await until(
    () => evaluate("document.body.innerText.includes('Tự động bảo trì')"),
    "plan list",
  );
  await screenshot("plans-desktop");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await delay(300);
  check(
    "plan page responsive width",
    await evaluate(
      "document.documentElement.scrollWidth<=document.documentElement.clientWidth+2",
    ),
  );
  await screenshot("plans-mobile");
  await command("Emulation.clearDeviceMetricsOverride");
  await navigate("/admin/maintenance/calendar");
  await until(
    () =>
      evaluate(
        "document.body.innerText.includes('Bảo trì định kỳ') && document.body.innerText.includes('Sửa chữa sự cố')",
      ),
    "mixed calendar",
  );
  await screenshot("calendar-month");
  await click("Tuần");
  check(
    "weekly view selectable",
    await evaluate(
      "[...document.querySelectorAll('button')].some(x=>x.textContent==='Tuần'&&x.getAttribute('aria-pressed')==='true')",
    ),
  );
  await screenshot("calendar-week");
  await click("Danh sách");
  check(
    "calendar list view opens",
    await evaluate(
      "[...document.querySelectorAll('button')].some(x=>x.textContent==='Danh sách'&&x.getAttribute('aria-pressed')==='true')",
    ),
  );
  await screenshot("calendar-list");
  const events = (
    await request("/admin/maintenance/calendar?from=" + today() + "&to=" + day)
  ).data;
  check(
    "calendar API distinguishes incident and periodic task",
    events.some(
      (x) =>
        x.id === task &&
        x.maintenanceType === "PREVENTIVE" &&
        x.planId === plan.id,
    ) &&
      events.some(
        (x) => x.id === incident.id && x.maintenanceType === "CORRECTIVE",
      ),
  );
  await syncCookie(owner);
  tech = await login("TECHNICIAN");
  await browserSession(tech);
  await navigate("/technician/preventive-maintenance");
  await until(
    () => evaluate("document.body.innerText.includes('đã cập nhật')"),
    "technician preventive plans",
  );
  check(
    "technician portal links generated tasks",
    await evaluate(
      `!!document.querySelector('a[href="/technician/tasks/${task}"]')`,
    ),
  );
  await screenshot("technician-plans");
  await request("/admin/maintenance/preventive-plans/" + plan.id + "/pause", {
    session: tech,
    method: "POST",
    body: { version: plan.version, reason: "Không được tự sửa kế hoạch" },
    expected: 403,
  });
  check("technician cannot alter plan lifecycle", true);
  const version = async () =>
    (await request("/technician/tasks/" + task, { session: tech })).data.task
      .version;
  await request("/technician/tasks/" + task + "/accept", {
    session: tech,
    method: "POST",
    body: { version: await version() },
  });
  await request("/technician/tasks/" + task + "/start", {
    session: tech,
    method: "POST",
    body: { version: await version() },
  });
  await request("/technician/tasks/" + task + "/diagnosis", {
    session: tech,
    method: "POST",
    body: {
      version: await version(),
      observedCondition: "Bụi nhẹ",
      symptoms: "Cần vệ sinh định kỳ",
      preliminaryCause: "Sử dụng",
      rootCause: "Bảo trì định kỳ",
      damageLevel: "LOW",
      assetUsable: true,
      safetyRisk: false,
      replacementRequired: false,
      supportRequired: false,
      externalVendorRequired: false,
      recommendedSolution: "Vệ sinh và chạy thử",
    },
  });
  await request("/technician/tasks/" + task + "/work-logs", {
    session: tech,
    method: "POST",
    body: {
      version: await version(),
      activityType: "MAINTENANCE",
      description: "Đã vệ sinh quạt thử nghiệm",
      result: "Chạy ổn định",
      progressPercent: 90,
      durationMinutes: 30,
      note: "Dữ liệu tổng hợp",
    },
  });
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  for (const type of ["BEFORE", "AFTER"]) {
    const data = new FormData();
    data.set("version", String(await version()));
    data.set("type", type);
    data.set("caption", "Ảnh kiểm thử tổng hợp");
    data.set(
      "file",
      new Blob([image], { type: "image/png" }),
      type.toLowerCase() + ".png",
    );
    await request("/technician/tasks/" + task + "/attachments", {
      session: tech,
      method: "POST",
      body: data,
      expected: 201,
    });
  }
  const checklist = (
    await request("/technician/tasks/" + task, { session: tech })
  ).data.checklist;
  await request("/technician/tasks/" + task + "/checklist", {
    session: tech,
    method: "PUT",
    body: {
      version: await version(),
      items: checklist.map((x) => ({
        checklistItemId: x.id,
        result: "PASSED",
        note: "Đã kiểm tra",
      })),
    },
  });
  await request("/technician/tasks/" + task + "/complete", {
    session: tech,
    method: "POST",
    body: {
      version: await version(),
      rootCause: "Bảo trì định kỳ",
      resolution: "Đã vệ sinh, kiểm tra và chạy thử",
      assetConditionAfter: "GOOD",
      testResult: "Đạt",
      followUpRequired: false,
      note: "Kết quả tổng hợp",
    },
  });
  check(
    "technician completion waits for owner inspection",
    (await request("/technician/tasks/" + task, { session: tech })).data.task
      .status === "INSPECTION_PENDING",
  );
  await request("/admin/maintenance/" + task + "/inspect", {
    session: tech,
    method: "POST",
    body: {
      result: "PASSED",
      rating: 5,
      comment: "Không được tự nghiệm thu",
      assetWorking: true,
      costConfirmed: true,
      version: await version(),
    },
    expected: 403,
  });
  check("technician cannot self-inspect", true);
  const before = (
    await request("/admin/maintenance/preventive-plans/" + plan.id)
  ).data;
  check(
    "due date not advanced before inspection",
    before.nextRunDate === today(),
  );
  await request("/admin/maintenance/" + task + "/inspect", {
    method: "POST",
    body: {
      result: "PASSED",
      rating: 5,
      comment: "Nghiệm thu dữ liệu tổng hợp",
      assetWorking: true,
      costConfirmed: true,
      version: await version(),
    },
  });
  const inspected = (
    await request("/admin/maintenance/preventive-plans/" + plan.id)
  ).data;
  check(
    "owner inspection advances next cycle and keeps job history",
    inspected.nextRunDate > before.nextRunDate &&
      inspected.completedJobs === 1 &&
      inspected.jobs.some((x) => x.id === task && x.status === "RESOLVED"),
  );
  const manager = await login("MANAGER");
  check(
    "manager reads assigned plan",
    (
      await request("/admin/maintenance/preventive-plans/" + plan.id, {
        session: manager,
      })
    ).data.id === plan.id,
  );
  for (const role of ["ACCOUNTANT", "TENANT"]) {
    const s = await login(role);
    await request("/admin/maintenance/preventive-plans", {
      session: s,
      expected: 403,
    });
    check(role + " cannot manage preventive plans", true);
  }
  await browserSession(owner);
  await navigate("/admin/maintenance/preventive?planId=" + plan.id);
  await until(
    () =>
      evaluate(
        "document.querySelector('dialog[open]')?.textContent.includes('Công việc và lịch sử')",
      ),
    "plan history",
  );
  await screenshot("plan-history");
  check(
    "browser has no server errors",
    responses.every((x) => x.status < 500),
  );
  check("browser has no runtime exceptions", exceptions.length === 0);
  await command("Page.navigate", { url: "about:blank" });
  save();
  console.log(
    JSON.stringify({
      pass: true,
      checks: checks.length,
      screenshots: fs.readdirSync(root + "/screenshots").length,
      manualPlanId: plan.id,
      automaticPlanId: automatic.id,
      taskId: task,
    }),
  );
}
main()
  .catch((e) => {
    checks.push({ name: "Stopped: " + e.message, pass: false });
    save();
    console.error("Browser test stopped: " + e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const p of pending.values()) clearTimeout(p.timer);
    socket?.close();
  });
