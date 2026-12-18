/* eslint-disable @typescript-eslint/no-require-imports */
// Real React, shared editor, modal, image decoder and CSS; only transport is a synthetic fixture.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  os = require("node:os"),
  { spawn } = require("node:child_process"),
  assert = require("node:assert/strict"),
  ts = require("typescript");
const root = path.resolve(__dirname, ".."),
  modules = {};
for (const [name, file] of [
  ["react", "react/cjs/react.production.js"],
  ["react/jsx-runtime", "react/cjs/react-jsx-runtime.production.js"],
  ["react-dom", "react-dom/cjs/react-dom.production.js"],
  ["react-dom/client", "react-dom/cjs/react-dom-client.production.js"],
  ["scheduler", "scheduler/cjs/scheduler.production.js"],
  ["lucide-react", "lucide-react/dist/cjs/lucide-react.js"],
])
  modules[name] = fs.readFileSync(
    path.join(root, "node_modules", file),
    "utf8",
  );
for (const [name, file] of [
  ["editor", "components/shared/onboarding-handover-editor.tsx"],
  ["./handover-evidence", "components/shared/handover-evidence.tsx"],
  ["./image-upload", "components/shared/image-upload.tsx"],
  [
    "@/components/admin/accounts/account-ui",
    "components/admin/accounts/account-ui.tsx",
  ],
  ["@/components/ui/number-input", "components/ui/number-input.tsx"],
  ["@/lib/numeric-input", "lib/numeric-input.ts"],
  ["@/lib/format", "lib/format.ts"],
])
  modules[name] = ts.transpileModule(
    fs.readFileSync(path.join(root, "src", file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
modules["next/image"] =
  "exports.__esModule=true;exports.default=({unoptimized,...p})=>require('react').createElement('img',p)";
modules["next/link"] =
  "exports.__esModule=true;exports.default=p=>require('react').createElement('a',p,p.children)";
modules["@/services/api-client"] =
  "exports.apiClient={get(){throw Error('Live API forbidden')}}";
modules["@/lib/api-error"] = "exports.apiErrorMessage=e=>e.message";
modules["@/hooks/use-handover-evidence"] =
  `exports.useHandoverReportSearch=()=>({});exports.useHandoverEvidenceBlob=id=>({data:window.blobs[id]});exports.useHandoverEvidenceActions=()=>({upload:{mutateAsync:async p=>{window.uploads.push(p.file.name);p.progress(50);await new Promise(r=>setTimeout(r,150));const id=window.uploads.length;window.blobs[id]=p.file;return{id,evidence_code:'ANH-BG-20261218-'+String(id).padStart(4,'0'),original_name:p.file.name,mime_type:p.file.type,file_size:p.file.size}}},remove:{mutateAsync:async id=>{window.removed.push(id)}}});`;
modules.entry = `const React=require('react'),{createRoot}=require('react-dom/client'),{OnboardingHandoverEditor}=require('editor');window.uploads=[];window.removed=[];window.blobs={};window.saved=[];const detail={contractId:7,checkin:{version:0,scheduled_date:'2026-12-18',electricity_reading:0,water_reading:0,keys_cards_count:1},assets:[],meters:[],utilityRates:[],draft:{start_date:'2026-12-18',end_date:'2027-12-18'},context:{property_name:'Nhà trọ thử',room_code:'P101',tenant_name:'Người thuê thử'},handoverContextHash:'a'.repeat(64)};function App(){React.useEffect(()=>{window.ready=true},[]);return React.createElement(OnboardingHandoverEditor,{detail,busy:false,act:async(path,payload)=>{window.saved.push({path,payload});return true}})}createRoot(document.getElementById('root')).render(React.createElement(App));`;
const defs = Object.entries(modules)
  .map(
    ([n, s]) => `${JSON.stringify(n)}:function(require,module,exports){${s}\n}`,
  )
  .join(",");
const bundle = `(()=>{const defs={${defs}},cache={};function require(id){if(cache[id])return cache[id].exports;if(!defs[id])throw Error('Unknown module '+id);const m=cache[id]={exports:{}};defs[id](require,m,m.exports);return m.exports}require('entry')})();`;
const cssDir = path.join(root, ".next/dev/static/chunks");
const css = fs
  .readdirSync(cssDir)
  .filter((n) => n.endsWith(".css"))
  .map((n) => fs.readFileSync(path.join(cssDir, n), "utf8"))
  .join("\n");
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body style="margin:0;padding:16px"><div id="root"></div><script>${bundle.replaceAll("</script", "<\\/script")}</script></body></html>`;
const base = fs.readFileSync(
  path.join(root, "scripts/contract-document-browser.test.cjs"),
  "utf8",
);
const helper = base.slice(
  base.indexOf("const pause ="),
  base.indexOf("async function openAndAccept"),
);
const launch = base.slice(
  base.indexOf("  const profile ="),
  base.indexOf("  let original;"),
);
const checks = String.raw`
await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Tiếp tục').click()");await pause(80);
assert.equal(await evaluate("[...document.querySelectorAll('input[readonly]')].some(e=>e.value==='Cấp khi lưu thành công')"),true);
await evaluate("window.choose=async(index,names)=>{const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));const dt=new DataTransfer();for(const name of names)dt.items.add(new File([blob],name,{type:'image/png'}));const input=document.querySelectorAll('input[type=file]')[index];input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));};window.choose(0,['room.png','meter.png'])");
await pause(80);assert.equal(await evaluate("document.querySelector('progress')!==null"),true);assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Tiếp tục').disabled"),true);
await wait("window.uploads.length===2 && !document.querySelector('progress')");assert.equal(await evaluate("document.body.innerText.includes('ANH-BG-20261218-0002')"),true);
await evaluate("document.querySelector('button[aria-label^=Phóng]').click()");await pause(80);assert.equal(await evaluate("!!document.querySelector('dialog[open]')"),true);
await evaluate("document.querySelector('dialog button').click()");await pause(50);
await evaluate("window.choose(1,['replacement.png'])");await wait("window.removed.includes(1)");
await evaluate("[...document.querySelectorAll('button')].filter(b=>b.textContent.includes('Xóa khỏi'))[1].click()");await wait("window.removed.includes(2)");
for(const width of [1280,768,390]){await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await pause(60);assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'overflow at '+width);}
await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Tiếp tục').click()");await pause(80);
assert.equal(await evaluate("document.querySelector('button[type=submit],button:not([type])').disabled"),true);
await evaluate("const c=document.querySelector('input[type=checkbox]');c.click()");await pause(50);
await evaluate("document.querySelector('form').requestSubmit()");await wait('window.saved.length===1');
assert.deepEqual(await evaluate('window.saved[0].payload.evidenceIds'),[3]);assert.equal(await evaluate('window.saved[0].payload.confirmLandlord'),true);assert.equal(await evaluate('window.saved[0].payload.reference'),'');
assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:1,case:'Actual editor multiple upload/progress/lock/zoom/replace/delete/explicit consent and1280/768/390px',browserErrors:0}));
`;
new Function(
  "require",
  "fs",
  "path",
  "http",
  "os",
  "spawn",
  "assert",
  "css",
  "html",
  helper +
    "\n(async()=>{" +
    launch +
    checks +
    "})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{if(socket)socket.close();if(browser)browser.kill();if(server)server.close()});",
)(require, fs, path, http, os, spawn, assert, css, html);
