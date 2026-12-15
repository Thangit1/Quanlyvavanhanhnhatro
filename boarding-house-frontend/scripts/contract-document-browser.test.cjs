/* eslint-disable @typescript-eslint/no-require-imports */
// Real React and compiled application CSS in Chromium; fixture only, no API/DB.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  os = require("node:os"),
  { spawn } = require("node:child_process"),
  assert = require("node:assert/strict"),
  ts = require("typescript");
const root = path.resolve(__dirname, ".."),
  dist = path.join(root, ".next-audit-contract-document/static");
function cssFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? cssFiles(path.join(dir, e.name))
        : e.name.endsWith(".css")
          ? [fs.readFileSync(path.join(dir, e.name), "utf8")]
          : [],
    );
}
const css = cssFiles(dist).join("\n");
assert.ok(css.length, "Run the isolated contract document build first");
const modules = {};
for (const [name, file] of [
  ["react", "cjs/react.production.js"],
  ["react/jsx-runtime", "cjs/react-jsx-runtime.production.js"],
  ["react-dom", "cjs/react-dom.production.js"],
  ["react-dom/client", "cjs/react-dom-client.production.js"],
  ["scheduler", "cjs/scheduler.production.js"],
])
  modules[name] = fs.readFileSync(
    path.join(
      path.dirname(require.resolve(name.split("/")[0] + "/package.json")),
      file,
    ),
    "utf8",
  );
for (const [name, file] of [
  ["@/lib/contract-document", "lib/contract-document.ts"],
  ["./contract-document", "components/shared/contract-document.tsx"],
  ["progress", "components/shared/contract-confirmation-progress.tsx"],
  ["@/lib/format", "lib/format.ts"],
  ["@/types/contract-onboarding", "types/contract-onboarding.ts"],
])
  modules[name] = ts.transpileModule(
    fs.readFileSync(path.join(root, "src", file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
modules["lucide-react"] =
  "const React=require('react');for(const name of ['CheckCircle2','Circle','FileCheck2'])exports[name]=p=>React.createElement('svg',p)";
const content =
  "NỘI DUNG HỢP ĐỒNG — XÁC NHẬN NỘI BỘ\nid: 9001\ncode: HD-SNAPSHOT\nroom_id: 9002\nroom_code: P101\nproperty_name: Nhà trọ đã chốt\naddress: Địa chỉ phiên bản đã chốt\nlandlord_name: Bên A đã chốt\ntenant_profile_id: 9003\ntenant_name: Bên B đã chốt\ntenant_phone: 0900000000\nstart_date: 2026-12-01\nend_date: 2027-12-01\nagreed_monthly_rent: 2500000\ndeposit_amount: 0\npayment_cycle: MONTHLY\npayment_due_day: 5\nnotice_period_days: 30\ninitial_payment_required: false\nĐơn giá điện nước\ncalculation_method: METER\ncode: ELECTRICITY\neffective_date: 2026-12-01\nname: Điện\nunit: kWh\nunit_price: 3800\nDịch vụ\ncalculation_method: FIXED\ncode: WIFI\neffective_date: 2026-12-01\nname: Internet theo thỏa thuận\nunit_price: 50000\nĐiều khoản\ncontent: Nội dung đã thống nhất.\\nGiữ nguyên dòng thứ hai.\ntitle: Điều khoản riêng\nService snapshot v1\nbilling_cycle: MONTHLY\ncatalog_service_id: 988\ncode: WIFI\ndescription: Dịch vụ đã chọn\nend_date: \nnote: Ghi chú đã chốt\nprorate: false\nquantity: 1\nstatus: ACTIVE\nunit: phòng\n";
modules.entry = `const React=require('react'),{createRoot}=require('react-dom/client'),{ContractConfirmationProgress}=require('progress');window.confirm=()=>true;window.calls=[];function App(){const [role,setRole]=React.useState('OWNER'),[version,setVersion]=React.useState({id:11,version:1,content:${JSON.stringify(content)},content_hash:'ORIGINAL-HASH'}),[confirmations,setConfirmations]=React.useState([]);window.setRole=setRole;window.changeVersion=()=>setVersion(v=>({...v,id:12,version:2,content:v.content.replace('HD-SNAPSHOT','HD-V2'),content_hash:'NEW-HASH'}));const party=role==='TENANT'?'TENANT':'LANDLORD',current=confirmations.filter(c=>c.content_hash===version.content_hash),own=current.some(c=>c.party===party),tenant=current.some(c=>c.party==='TENANT'),landlord=current.some(c=>c.party==='LANDLORD');const detail={context:{code:'LIVE-CODE',tenant_name:'LIVE-TENANT',property_name:'LIVE-PROPERTY',room_code:'LIVE-ROOM'},draft:{start_date:'2099-01-01',deposit_amount:999999999},monthlyRent:999999999,services:[{name:'LIVE-SERVICE'}],utilityRates:[],terms:[],contractVersion:version,contractConfirmations:confirmations,progress:{stage:'WAITING_TENANT',contentCurrent:true,tenant:{confirmed:tenant},landlord:{confirmed:landlord},bothConfirmed:tenant&&landlord,ownParty:party,ownConfirmed:own,confirmedByCurrentActor:own,canConfirm:!own,checklist:[],completedCount:0},confirmationNotice:'Xác nhận nội bộ'};React.useEffect(()=>{window.ready=true});return React.createElement(ContractConfirmationProgress,{key:role+':'+version.content_hash,detail,busy:false,onConfirm:v=>{window.calls.push({party,version:v});setConfirmations(old=>[...old,{party,content_hash:v.content_hash,confirmed_at:'2026-12-15T10:00:00',actor_name:role}]);}})}createRoot(document.getElementById('root')).render(React.createElement(App));`;
const defs = Object.entries(modules)
  .map(
    ([name, source]) =>
      `${JSON.stringify(name)}:function(require,module,exports){${source}\n}`,
  )
  .join(",");
const bundle = `(()=>{const defs={${defs}},cache={};function require(id){if(cache[id])return cache[id].exports;if(!defs[id])throw Error('Unknown module '+id);const m=cache[id]={exports:{}};defs[id](require,m,m.exports);return m.exports}require('entry')})();`;
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>body{padding:16px;margin:0}</style></head><body><div id="root"></div><script>${bundle.replaceAll("</script", "<\\/script")}</script></body></html>`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let browser,
  server,
  socket,
  id = 0;
const pending = new Map(),
  errors = [],
  cases = [];
async function command(method, params = {}) {
  const n = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("CDP timeout: " + method)),
      20000,
    );
    pending.set(n, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject,
    });
    socket.send(JSON.stringify({ id: n, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
async function wait(expression) {
  for (let i = 0; i < 100; i++) {
    if (await evaluate(expression)) return;
    await pause(50);
  }
  throw Error("Browser condition failed: " + expression);
}
async function openAndAccept() {
  await evaluate("document.querySelector('details').open=true");
  await wait("!document.querySelector('input[type=checkbox]').disabled");
  await evaluate("document.querySelector('input[type=checkbox]').click()");
  await wait("!document.querySelector('#contract-content button').disabled");
  await evaluate("document.querySelector('#contract-content button').click()");
  await pause(50);
}
(async () => {
  const profile = fs.mkdtempSync(
    path.join(os.tmpdir(), "contract-document-browser-"),
  );
  server = http.createServer((req, res) => {
    res.setHeader(
      "Content-Type",
      req.url === "/style.css" ? "text/css" : "text/html; charset=utf-8",
    );
    res.end(req.url === "/style.css" ? css : html);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = spawn(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--user-data-dir=" + profile,
      "--remote-debugging-port=0",
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await pause(100);
  const port = Number(fs.readFileSync(portFile, "utf8").split(/\r?\n/)[0]);
  const target = (
    await (await fetch("http://127.0.0.1:" + port + "/json/list")).json()
  ).find((t) => t.type === "page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    socket.onopen = r;
    socket.onerror = j;
  });
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (p) {
        if (m.error) p.reject(Error(JSON.stringify(m.error)));
        else p.resolve(m.result);
      }
    } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params);
  };
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await command("Page.navigate", {
    url: "http://127.0.0.1:" + server.address().port,
  });
  await wait("window.ready===true");
  let original;
  for (const role of ["OWNER", "MANAGER", "TENANT"]) {
    await evaluate(`window.setRole(${JSON.stringify(role)})`);
    await pause(50);
    await evaluate("document.querySelector('details').open=true");
    await pause(50);
    const text = await evaluate("document.querySelector('article').innerText");
    if (original) assert.equal(text, original);
    else original = text;
    assert.doesNotMatch(
      text,
      /LIVE-|9001|9002|9003|988|room_id|payment_cycle|ORIGINAL-HASH/,
    );
    assert.match(text, /01\/12\/2026/);
    assert.equal(
      await evaluate("document.querySelector('input[type=checkbox]').checked"),
      false,
    );
  }
  cases.push(
    "Owner/Manager/Tenant render identical snapshot, not current live data",
  );
  for (const width of [1280, 768, 390]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 500,
    });
    await pause(80);
    const metrics = await evaluate(
      "(()=>{const e=document.querySelector('article'),s=getComputedStyle(e);return {width:e.getBoundingClientRect().width,scroll:document.documentElement.scrollWidth,viewport:innerWidth,font:s.fontFamily,bg:s.backgroundColor,color:s.color}})()",
    );
    assert.ok(metrics.scroll <= metrics.viewport, JSON.stringify(metrics));
    assert.ok(metrics.width <= 794);
    assert.match(metrics.font, /Times New Roman/);
    assert.equal(metrics.bg, "rgb(255, 255, 255)");
    assert.equal(metrics.color, "rgb(0, 0, 0)");
  }
  cases.push(
    "A4 white/black Times New Roman with compiled Tailwind CSS, desktop/tablet/mobile without horizontal overflow",
  );
  await evaluate("window.setRole('OWNER')");
  await pause(50);
  assert.equal(
    await evaluate("document.querySelector('input[type=checkbox]').disabled"),
    true,
  );
  await openAndAccept();
  assert.equal(await evaluate("window.calls.length"), 1);
  assert.equal(
    await evaluate("window.calls[0].version.content_hash"),
    "ORIGINAL-HASH",
  );
  assert.equal(await evaluate("window.calls[0].version.content"), content);
  await evaluate("window.setRole('TENANT')");
  await pause(50);
  assert.equal(
    await evaluate("document.querySelector('input[type=checkbox]').checked"),
    false,
  );
  await openAndAccept();
  assert.equal(await evaluate("window.calls.length"), 2);
  assert.equal(await evaluate("window.calls[1].version.content"), content);
  assert.ok(
    await evaluate(
      "document.body.innerText.includes('Hai bên đã xác nhận nội dung hợp đồng')",
    ),
  );
  cases.push(
    "parties confirm independently after opening and accepting, callback preserves exact content/version/hash",
  );
  await evaluate("window.changeVersion()");
  await pause(50);
  assert.equal(
    await evaluate("document.querySelector('input[type=checkbox]').checked"),
    false,
  );
  assert.equal(
    await evaluate("document.querySelector('input[type=checkbox]').disabled"),
    true,
  );
  await evaluate("document.querySelector('details').open=true");
  await pause(50);
  assert.equal(await evaluate("window.calls.length"), 2);
  assert.ok(
    await evaluate(
      "document.querySelector('article').innerText.includes('HD-V2')",
    ),
  );
  cases.push(
    "new version resets reading consent without changing old confirmations",
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({ passed: cases.length, cases, browserErrors: 0 }, null, 2),
  );
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    if (socket) socket.close();
    if (browser) browser.kill();
    if (server) server.close();
  });
