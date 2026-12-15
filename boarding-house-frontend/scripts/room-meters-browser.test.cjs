/* eslint-disable @typescript-eslint/no-require-imports */
// Isolated real React/browser fixture. Never connects to the application API.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { spawn } = require("node:child_process");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const liveBridge = process.env.ROOM_METERS_LIVE_BRIDGE;
const browserPath =
  process.env.ROOM_METERS_BROWSER_PATH ||
  [
    "C:/Program Files/CocCoc/Browser/Application/browser.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find((p) => fs.existsSync(p));
if (!browserPath)
  throw new Error(
    "Set ROOM_METERS_BROWSER_PATH to a Chromium browser executable.",
  );
const readPackage = (name, file) =>
  fs.readFileSync(
    path.join(path.dirname(require.resolve(`${name}/package.json`)), file),
    "utf8",
  );
const modules = {
  react: readPackage("react", "cjs/react.production.js"),
  "react/jsx-runtime": readPackage(
    "react",
    "cjs/react-jsx-runtime.production.js",
  ),
  "react-dom": readPackage("react-dom", "cjs/react-dom.production.js"),
  "react-dom/client": readPackage(
    "react-dom",
    "cjs/react-dom-client.production.js",
  ),
  scheduler: readPackage("scheduler", "cjs/scheduler.production.js"),
};
for (const [name, file] of [
  ["@/lib/numeric-input", "lib/numeric-input.ts"],
  ["@/components/ui/number-input", "components/ui/number-input.tsx"],
  ["assets", "components/admin/properties/room-assets-editor.tsx"],
  ["management", "components/shared/room-meter-management.tsx"],
  [
    "./initial-room-meter-form",
    "components/shared/initial-room-meter-form.tsx",
  ],
  ["readiness", "components/shared/contract-meter-readiness.tsx"],
  ["./meter-evidence", "components/shared/meter-evidence.tsx"],
  ["./image-upload", "components/shared/image-upload.tsx"],
  [
    "@/components/admin/accounts/account-ui",
    "components/admin/accounts/account-ui.tsx",
  ],
]) {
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
}
modules["next/link"] =
  "const React=require('react');function Link(p){return React.createElement('a',p,p.children)};Link.default=Link;module.exports=Link";
modules["@/lib/format"] =
  "exports.formatDate=String;exports.formatCurrency=n=>String(n)+' VND';";
modules["@/providers/auth-provider"] =
  "exports.useAuth=()=>({user:{id:1,activeRole:'OWNER'}})";
modules["@tanstack/react-query"] =
  "exports.useQueryClient=()=>({invalidateQueries:async()=>{await window.refreshMeters();}})";
modules["@/services/api-client"] =
  "exports.apiClient={post:async(path,payload)=>{window.calls.push({path,payload});if(window.liveMeters){const r=await fetch('/live/install',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!r.ok)throw Error(await r.text());return r.json();}return {};}}";
modules["@/lib/api-error"] = "exports.apiErrorMessage=String;";
modules["@/hooks/use-admin-properties"] =
  "exports.useAdminRoom=()=>({data:window.roomDetail});exports.useRoomMutations=()=>({installMeter:{mutateAsync:async payload=>{await require('@/services/api-client').apiClient.post('/admin/rooms/9/meters',payload);await window.refreshMeters();}}})";
modules["next/image"] =
  "const React=require('react');exports.default=({unoptimized,...p})=>React.createElement('img',p)";
modules["lucide-react"] =
  "const React=require('react');for(const name of ['ImagePlus','Trash2','ZoomIn','ImageOff','X'])exports[name]=p=>React.createElement('svg',p)";
// This fixture never calls application APIs. The real uploader, decoder and native dialog run in Chromium.
modules["@/hooks/use-meter-evidence"] =
  `window.evidenceCalls=[];window.evidenceFiles=new Map();let next=0;exports.useMeterEvidenceActions=()=>({upload:{mutateAsync:async p=>{window.evidenceCalls.push({kind:'upload',room:p.room,type:p.type,stage:p.stage,key:p.key});const id=++next;window.evidenceFiles.set(id,p.file);return {id,code:'MC-'+(p.type==='WATER'?'NUOC':'DIEN')+'-20261215-'+String(id).padStart(4,'0'),name:p.file.name,stage:p.stage,state:'PENDING'};}},remove:{mutateAsync:async id=>{window.evidenceCalls.push({kind:'remove',id});window.evidenceFiles.delete(id);}},file:{isPending:false,mutateAsync:async id=>window.evidenceFiles.get(id)}});exports.useMeterEvidenceHistory=()=>({data:[]});`;
modules.entry = fs.readFileSync(
  path.join(__dirname, "room-meters-browser-fixture.cjs"),
  "utf8",
);
const definitions = Object.entries(modules)
  .map(
    ([name, source]) =>
      `${JSON.stringify(name)}:function(require,module,exports){${source}\n}`,
  )
  .join(",");
const bundle = `(()=>{const modules={${definitions}},cache={};function require(id){if(cache[id])return cache[id].exports;if(!modules[id])throw Error('Unknown module '+id);const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}require('entry');})();`;
const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;margin:24px}label{display:block;margin:16px 0}input{display:block;padding:10px;width:220px}button{margin:8px;padding:10px}</style><div id="root"></div><script>${bundle.replaceAll("</script", "<\\/script")}</script>`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let server, browser, socket, profile;
const cases = [],
  errors = [],
  pending = new Map();
let sequence = 0;
async function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error(`CDP timeout: ${method}`));
    }, 15000);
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
  const result = await command("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails)
    throw Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function insert(text) {
  await command("Input.insertText", { text });
  await pause(15);
}
async function run(name, fn) {
  await fn();
  cases.push(name);
}
(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "room-meters-browser-"));
  server = http.createServer(async (req, res) => {
    if (liveBridge && req.url.startsWith("/live/")) {
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const r = await fetch(liveBridge + req.url.slice(5), {
          method: req.method,
          headers: { "Content-Type": "application/json" },
          ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}),
        });
        res.writeHead(r.status, { "Content-Type": "application/json" });
        res.end(await r.text());
      } catch (e) {
        res.writeHead(502);
        res.end(String(e));
      }
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(
      page.replace("<script>", `<script>window.liveMeters=${!!liveBridge};`),
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  let port;
  for (let i = 0; i < 100; i++) {
    const p = path.join(profile, "DevToolsActivePort");
    if (fs.existsSync(p)) {
      port = Number(fs.readFileSync(p, "utf8").split(/\r?\n/)[0]);
      break;
    }
    await pause(200);
  }
  if (!port) throw Error("Browser DevTools did not start");
  const targets = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  socket = new WebSocket(
    (
      targets.find((t) => t.type === "page" && t.url === "about:blank") ||
      targets.find((t) => t.type === "page")
    ).webSocketDebuggerUrl,
  );
  await new Promise((r, j) => {
    socket.onopen = r;
    socket.onerror = j;
  });
  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id) {
      const waiter = pending.get(data.id);
      pending.delete(data.id);
      if (waiter) {
        if (data.error) waiter.reject(Error(JSON.stringify(data.error)));
        else waiter.resolve(data.result);
      }
    } else if (data.method === "Runtime.exceptionThrown")
      errors.push(data.params);
  };
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}`,
  });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.onboardingReady===true")) break;
    await pause(100);
  }
  assert.equal(
    await evaluate("window.onboardingReady===true"),
    true,
    JSON.stringify(errors),
  );
  if (liveBridge) {
    await run(
      "real MySQL service: both installation orders and reload of all four states",
      async () => {
        for (const order of [
          ["ELECTRICITY", "WATER"],
          ["WATER", "ELECTRICITY"],
        ]) {
          await evaluate("fetch('/live/reset',{method:'POST'})");
          await evaluate("window.onboardingReady=false");
          await command("Page.reload");
          for (let i = 0; i < 100; i++) {
            if (await evaluate("window.onboardingReady===true")) break;
            await pause(50);
          }
          assert.deepEqual(
            await evaluate(
              "window.roomDetail.meterManagement.installableTypes",
            ),
            ["ELECTRICITY", "WATER"],
          );
          for (let index = 0; index < order.length; index++) {
            const type = order[index];
            if (
              !(await evaluate("!!document.querySelector('#room-meters form')"))
            )
              await evaluate(
                "document.querySelector('#room-meters button[type=button]').click()",
              );
            await pause(50);
            await evaluate(
              `document.querySelector('#room-meters select[name=type]').value=${JSON.stringify(type)};document.querySelector('#room-meters select[name=type]').dispatchEvent(new Event('change',{bubbles:true}))`,
            );
            await pause(50);
            for (const [name, value] of Object.entries({
              code: "LIVE-" + Date.now() + "-" + type,
              reading: "12",
              reference: "TEST-PRIVATE-RECORD",
              reason: "Isolated initial installation",
            })) {
              await evaluate(
                `document.querySelector('#room-meters input${name === "reading" ? "[inputmode]" : "[name=" + name + "]"}').focus()`,
              );
              await insert(value);
            }
            await evaluate(
              "document.querySelector('#room-meters form').requestSubmit()",
            );
            for (let i = 0; i < 100; i++) {
              if (
                await evaluate(`window.roomDetail.meters.length===${index + 1}`)
              )
                break;
              await pause(50);
            }
            assert.equal(
              await evaluate("window.roomDetail.meters.length"),
              index + 1,
            );
            if (index === 0)
              assert.equal(
                await evaluate("!!document.querySelector('#room-meters form')"),
                true,
              );
            await evaluate("window.onboardingReady=false");
            await command("Page.reload");
            for (let i = 0; i < 100; i++) {
              if (await evaluate("window.onboardingReady===true")) break;
              await pause(50);
            }
            assert.deepEqual(
              await evaluate(
                "window.roomDetail.meterManagement.installableTypes",
              ),
              index === 0 ? [order[1]] : [],
            );
            assert.equal(
              await evaluate("window.roomDetail.meterManagement.canInstall"),
              index === 0,
            );
          }
          assert.equal(
            await evaluate("!!document.querySelector('#room-meters form')"),
            false,
          );
        }
      },
    );
  } else {
    // Included by onboarding-browser.test.cjs inside its async browser scenario.
    await run(
      "multiple assets can be edited and deleted without losing other rows",
      async () => {
        await evaluate(
          "document.querySelector('#assets-form button[type=button]').click()",
        );
        await pause(30);
        await evaluate(
          "document.querySelector('#assets-form input[maxlength=\"150\"]').focus()",
        );
        await insert("Desk");
        await evaluate(
          "document.querySelector('#assets-form textarea').focus()",
        );
        await insert("Actual desk photo reference");
        await evaluate(
          "document.querySelectorAll('#assets-form button[type=button]')[1].click()",
        );
        await pause(30);
        await evaluate(
          "document.querySelectorAll('#assets-form input[maxlength=\"150\"]')[1].focus()",
        );
        await insert("Chair");
        assert.equal((await evaluate("window.assetDrafts")).length, 2);
        await evaluate(
          "document.querySelectorAll('#assets-form select')[1].value='DAMAGED';document.querySelectorAll('#assets-form select')[1].dispatchEvent(new Event('change',{bubbles:true}))",
        );
        await pause(30);
        await evaluate(
          "document.querySelector('#assets-form button[type=button]').click()",
        );
        await pause(30);
        const remaining = await evaluate("window.assetDrafts");
        assert.equal(remaining.length, 1);
        assert.equal(remaining[0].name, "Chair");
        assert.equal(remaining[0].conditionStatus, "DAMAGED");
      },
    );
    await run(
      "native file upload, readonly code, zoom and delete preserve entered physical code",
      async () => {
        await evaluate(
          "document.querySelector('#room-meters button[type=button]').click()",
        );
        await pause(40);
        await evaluate(
          "document.querySelector('#room-meters input[name=code]').focus()",
        );
        await insert("KEEP-PHYSICAL");
        const imagePath = path.join(profile, "meter.png");
        fs.writeFileSync(
          imagePath,
          Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2mkAAAAASUVORK5CYII=",
            "base64",
          ),
        );
        const doc = await command("DOM.getDocument");
        const node = await command("DOM.querySelector", {
          nodeId: doc.root.nodeId,
          selector: "#room-meters input[type=file]",
        });
        await command("DOM.setFileInputFiles", {
          nodeId: node.nodeId,
          files: [imagePath],
        });
        for (let i = 0; i < 40; i++) {
          if (
            await evaluate(
              "document.querySelector('#room-meters input[name=reference]').readOnly && document.querySelector('#room-meters input[name=reference]').value.startsWith('MC-')",
            )
          )
            break;
          await pause(25);
        }
        assert.match(
          await evaluate(
            "document.querySelector('#room-meters input[name=reference]').value",
          ),
          /^MC-DIEN-/,
        );
        assert.equal(
          await evaluate(
            "document.querySelector('#room-meters input[name=code]').value",
          ),
          "KEEP-PHYSICAL",
        );
        await evaluate(
          "document.querySelector('#room-meters button[aria-label=\"Phóng to meter.png\"]').click()",
        );
        await pause(40);
        assert.equal(
          await evaluate("!!document.querySelector('dialog[open]')"),
          true,
        );
        await evaluate(
          "document.querySelector('dialog button[aria-label=\"Đóng\"]').click()",
        );
        await pause(30);
        await evaluate(
          "document.querySelector('#room-meters button[aria-label=\"Xóa meter.png\"]').click()",
        );
        await pause(40);
        assert.equal(
          await evaluate(
            "document.querySelector('#room-meters input[name=reference]').readOnly",
          ),
          false,
        );
        assert.equal(
          await evaluate(
            "window.evidenceCalls.filter(c=>c.kind==='upload').length",
          ),
          1,
        );
        assert.equal(
          await evaluate(
            "window.evidenceCalls.filter(c=>c.kind==='remove').length",
          ),
          1,
        );
        await evaluate(
          "document.querySelector('#room-meters form').reset();document.querySelector('#room-meters button[type=button]').click()",
        );
        await pause(30);
      },
    );
    await run(
      "installing each real meter refreshes cards and early contract warning",
      async () => {
        assert.equal(
          await evaluate(
            "document.querySelectorAll('aside[role=alert]').length",
          ),
          1,
        );
        for (const [type, code, reading] of [
          ["ELECTRICITY", "REAL-E1250", "1250"],
          ["WATER", "REAL-W50", "50"],
        ]) {
          if (
            !(await evaluate("!!document.querySelector('#room-meters form')"))
          ) {
            await evaluate(
              "document.querySelector('#room-meters button[type=button]').click()",
            );
          }
          await pause(30);
          await evaluate(
            "document.querySelector('#room-meters input[name=code]').focus()",
          );
          await insert(code);
          await evaluate(
            "document.querySelector('#room-meters input[inputmode]').focus()",
          );
          await insert(reading);
          await evaluate(
            "document.querySelector('#room-meters input[name=reference]').focus()",
          );
          await insert("ACTUAL-PROOF");
          await evaluate(
            "document.querySelector('#room-meters input[name=reason]').focus()",
          );
          await insert("Initial physical installation");
          await evaluate(
            "document.querySelector('#room-meters form').requestSubmit()",
          );
          await pause(60);
          const call = (await evaluate("window.calls")).at(-1);
          assert.equal(call.path, "/admin/rooms/9/meters");
          assert.equal(call.payload.type, type);
          assert.equal(call.payload.reading, Number(reading));
          assert.ok(
            (
              await evaluate(
                "document.querySelector('#room-meters').textContent",
              )
            ).includes(code),
          );
          if (type === "ELECTRICITY") {
            assert.equal(
              await evaluate("!!document.querySelector('#room-meters form')"),
              true,
            );
            assert.equal(
              await evaluate(
                "document.querySelector('#room-meters select[name=type]').value",
              ),
              "WATER",
            );
            assert.equal(
              await evaluate(
                "document.querySelector('#room-meters input[name=code]').value",
              ),
              "",
            );
            assert.equal(
              await evaluate(
                "document.querySelector('#room-meters input[name=reference]').value",
              ),
              "",
            );
          }
        }
        assert.equal(
          await evaluate(
            "document.querySelectorAll('aside[role=alert]').length",
          ),
          0,
        );
        assert.equal(
          await evaluate(
            "document.querySelector('#room-meters button[type=button]')===null",
          ),
          true,
        );
        assert.equal((await evaluate("window.calls")).length, 2);
        assert.equal((await evaluate("window.assetDrafts"))[0].name, "Chair");
      },
    );
    await run(
      "water first then electricity keeps missing type available and survives reload",
      async () => {
        await evaluate(
          "localStorage.setItem('meter-fixture',JSON.stringify({meters:[],events:[]}))",
        );
        await evaluate("window.onboardingReady=false");
        await command("Page.reload");
        for (let i = 0; i < 100; i++) {
          if (await evaluate("window.onboardingReady===true")) break;
          await pause(50);
        }
        for (const type of ["WATER", "ELECTRICITY"]) {
          if (
            !(await evaluate("!!document.querySelector('#room-meters form')"))
          )
            await evaluate(
              "document.querySelector('#room-meters button[type=button]').click()",
            );
          await pause(30);
          await evaluate(
            `document.querySelector('#room-meters select[name=type]').value=${JSON.stringify(type)};document.querySelector('#room-meters select[name=type]').dispatchEvent(new Event('change',{bubbles:true}))`,
          );
          await pause(30);
          for (const [name, value] of Object.entries({
            code: "REVERSE-" + type,
            reading: "12",
            reference: "MANUAL-REVERSE",
            reason: "Initial installation",
          })) {
            await evaluate(
              `document.querySelector('#room-meters input${name === "reading" ? "[inputmode]" : "[name=" + name + "]"}').focus()`,
            );
            await insert(value);
          }
          await evaluate(
            "document.querySelector('#room-meters form').requestSubmit()",
          );
          await pause(100);
          if (type === "WATER") {
            assert.equal(
              await evaluate(
                "document.querySelector('#room-meters select[name=type]').value",
              ),
              "ELECTRICITY",
            );
            assert.equal(
              await evaluate(
                "document.querySelector('#room-meters select[name=type]').options.length",
              ),
              1,
            );
            await evaluate("window.onboardingReady=false");
            await command("Page.reload");
            for (let i = 0; i < 100; i++) {
              if (await evaluate("window.onboardingReady===true")) break;
              await pause(50);
            }
            assert.equal(
              await evaluate(
                "window.roomDetail.meterManagement.installableTypes.join(',')",
              ),
              "ELECTRICITY",
            );
          }
        }
        await evaluate("window.onboardingReady=false");
        await command("Page.reload");
        for (let i = 0; i < 100; i++) {
          if (await evaluate("window.onboardingReady===true")) break;
          await pause(50);
        }
        assert.equal(await evaluate("window.roomDetail.meters.length"), 2);
        assert.equal(
          await evaluate("!!document.querySelector('#room-meters form')"),
          false,
        );
        assert.equal(
          await evaluate("window.roomDetail.meterManagement.canInstall"),
          false,
        );
      },
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      { passed: cases.length, cases, browserErrors: errors.length },
      null,
      2,
    ),
  );
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (socket) socket.close();
    if (browser) browser.kill();
    if (server)
      server.close(); /* Profile is retained in OS temp for browser shutdown; no recursive deletion. */
  });
