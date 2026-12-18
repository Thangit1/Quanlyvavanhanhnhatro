/* eslint-disable @typescript-eslint/no-require-imports */
// Real React, shared editor, modal, image decoder and CSS; only transport is a synthetic fixture.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  os = require("node:os"),
  { spawn } = require("node:child_process"),
  assert = require("node:assert/strict"),
  ts = require("typescript");
const qaRoot = process.env.DEPOSIT_QA_ROOT;
if (
  !qaRoot ||
  !qaRoot
    .replaceAll("\\", "/")
    .startsWith("D:/DATN/test-data/browsers/manual-deposits/")
)
  throw Error("Set isolated DEPOSIT_QA_ROOT");
fs.mkdirSync(qaRoot, { recursive: true });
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
  ["panel", "components/shared/deposit-ledger-panel.tsx"],
  ["./deposit-transfer-panel", "components/shared/deposit-transfer-panel.tsx"],
  ["@/services/deposit-ledger.service", "services/deposit-ledger.service.ts"],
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
  `exports.useHandoverReportSearch=()=>({});exports.useHandoverEvidenceBlob=id=>({data:window.blobs[id]});exports.useHandoverEvidenceActions=()=>({upload:{mutateAsync:async p=>{window.uploads.push(p.file.name);p.progress(50);await new Promise(r=>setTimeout(r,150));const id=window.uploads.length;window.blobs[id]=p.file;return{id,evidence_code:'ANH-COC-20261218-'+String(id).padStart(4,'0'),original_name:p.file.name,mime_type:p.file.type,file_size:p.file.size}}},remove:{mutateAsync:async id=>{window.removed.push(id)}}});`;
modules["./api-client"] = modules["@/services/api-client"];
modules["@tanstack/react-query"] =
  "exports.useQueryClient=()=>({invalidateQueries:async()=>{}})";
modules["@/providers/auth-provider"] =
  "exports.useAuth=()=>({user:{id:window.portal==='tenant'?5:1,activeRole:window.portal==='tenant'?'TENANT':'OWNER'}})";
modules["@/hooks/use-deposit-ledger"] =
  `const React=require('react');const row={id:7,contract_id:7,contract_code:'HD-2026-P101-001',required_amount:1000,balance_amount:0,remaining_deposit_due:1000,reconciliation_status:'VERIFIED',received_amount:0};exports.useDepositAccounts=()=>({data:[row]});exports.useDepositDetail=()=>({data:{...row,can_write:window.portal!=='tenant',can_approve_refund:0,collection_ready:true,collection_status:'UNPAID',transactions:[],refunds:window.refunds||[]}});exports.useDepositRequests=()=>({data:window.requests||[]});exports.useDepositInstructions=()=>({data:{bankAvailable:false}});exports.useDepositActions=()=>{const [isPending,setPending]=React.useState(false);return {isPending,mutateAsync:async p=>{setPending(true);window.saved.push(p);await new Promise(r=>setTimeout(r,50));setPending(false);}}};`;
modules.entry = `const React=require('react'),{createRoot}=require('react-dom/client'),{DepositLedgerPanel}=require('panel');window.uploads=[];window.removed=[];window.blobs={};window.saved=[];window.portal='admin';function App(){const [portal,setPortal]=React.useState('admin');const [revision,setRevision]=React.useState(0);window.refresh=()=>setRevision(n=>n+1);window.switchPortal=p=>{window.portal=p;setPortal(p)};React.useEffect(()=>{window.ready=true},[]);return React.createElement(DepositLedgerPanel,{key:portal,portal})}createRoot(document.getElementById('root')).render(React.createElement(App));`;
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
let launch = base.slice(
  base.indexOf("  const profile ="),
  base.indexOf("  let original;"),
);
launch = launch.replace(
  'path.join(os.tmpdir(), "contract-document-browser-")',
  'path.join(qaRoot, "profile-")',
);
launch = launch.replace(
  "const portFile =",
  'fs.writeFileSync(path.join(qaRoot,"runtime.json"),JSON.stringify({task:"manual-deposits-browser",path:profile,pid:browser.pid,port:server.address().port,datadir:null,sourceRevision:"working-tree",retention:"retain until approved"})); const portFile =',
);
const checks = String.raw`
await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Ghi nhận thực thu')).click()");await pause(100);
assert.equal(await evaluate("document.querySelector('input[name=reconciled]').checked"),false);
assert.ok(await evaluate("document.querySelector('input[type=datetime-local]').value.length>10"));
await evaluate("window.type=(selector,value)=>{const e=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));};window.type('input[inputmode]', '400');window.choose=async()=>{const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));const dt=new DataTransfer();dt.items.add(new File([blob],'receipt.png',{type:'image/png'}));const e=document.querySelector('input[type=file]');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));};window.choose()");
await wait("window.uploads.length===1 && !document.querySelector('progress')");
await evaluate("document.querySelector('form').requestSubmit()");await pause(50);assert.equal(await evaluate('window.saved.length'),0);
for(const width of [1280,768,390]){await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await pause(60);assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'overflow at '+width);}
await evaluate("document.querySelector('input[name=reconciled]').click()");await pause(50);await evaluate("document.querySelector('form').requestSubmit()");await wait('window.saved.length===1');
assert.equal(await evaluate('window.saved[0].body.amount'),400);assert.equal(await evaluate('window.saved[0].body.reconciled'),true);assert.equal(await evaluate('window.saved[0].body.reference'),null);assert.deepEqual(await evaluate('window.saved[0].body.evidenceIds'),[1]);
for(const method of ['CASH','BANK_TRANSFER']){
await evaluate("window.switchPortal('tenant')");await pause(120);assert.equal(await evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Ghi nhận thực thu'))"),false);
await evaluate("var paymentMethodInput=document.querySelector('select[name=method]');paymentMethodInput.value="+JSON.stringify(method)+";paymentMethodInput.dispatchEvent(new Event('change',{bubbles:true}));window.choose()");
await wait("window.uploads.length>="+(method==='CASH'?2:3)+" && !document.querySelector('progress')");
await pause(200);await evaluate("document.querySelector('form').requestSubmit()");await wait('window.saved.length==='+ (method==='CASH'?2:3));
const posted=await evaluate('window.saved[window.saved.length-1].body');assert.equal(posted.method,method);assert.equal(posted.bankReference,null);assert.equal(posted.amount,1000);assert.equal(posted.evidenceIds.length,1);
await evaluate("window.switchPortal('admin')");await pause(100);
}
await evaluate("window.requests=[{id:91,amount:1000,payment_method:'CASH',status:'PENDING',version:0,created_at:'2026-12-18T10:00:00Z',images:[{id:3,evidence_code:'ANH-COC-20261218-0003',original_name:'receipt.png'}]}];window.refresh()");await pause(120);
await evaluate("document.querySelector('article details').open=true");await wait("document.querySelector('article img')!==null");await evaluate("document.querySelector('article button[aria-label^=Phóng]').click()");await wait("document.querySelector('dialog[open]')!==null");await evaluate("document.querySelector('dialog button').click()");
assert.equal(await evaluate("document.querySelector('article input[type=checkbox]').checked"),false);
await evaluate("window.type('article input[inputmode]', '500');const note=document.querySelector('article textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(note,'Actually received 500');note.dispatchEvent(new Event('input',{bubbles:true}));");await pause(80);
await evaluate("document.querySelector('article input[type=checkbox]').click()");await pause(50);await evaluate("window.type('article input[inputmode]', '400')");await pause(50);assert.equal(await evaluate("document.querySelector('article input[type=checkbox]').checked"),false);
await evaluate("document.querySelector('article input[type=checkbox]').click()");await pause(50);await evaluate("const approve=[...document.querySelectorAll('article button')].find(b=>b.textContent.includes('Xác nhận đã thu tiền'));approve.click();approve.click()");await wait('window.saved.length===4');assert.equal(await evaluate('window.saved[3].body.actualAmount'),400);assert.equal(await evaluate('window.saved[3].body.confirmed'),true);
await evaluate("window.requests=[];window.refunds=[{id:11,amount:1000,paid_amount:0,retained_amount:0,status:'APPROVED'}];window.refresh()");await pause(100);await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Ghi nhận thực chi').click()");await pause(100);await evaluate("window.type('input[inputmode]', '200');window.choose()");await wait("window.uploads.length===4&&!document.querySelector('progress')");await evaluate("document.querySelector('input[name=reconciled]').click()");await pause(50);await evaluate("document.querySelector('form').requestSubmit()");await wait('window.saved.length===5');assert.equal(await evaluate('window.saved[4].path'),'/admin/deposit-ledger/7/refunds/11/payments');assert.equal(await evaluate('window.saved[4].body.amount'),200);
assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:1,case:'Collect/refund, tenant CASH/BANK_TRANSFER, review actualAmount and consent reset, private zoom; 1280/768/390px',browserErrors:0}));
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
  "qaRoot",
  helper +
    "\n(async()=>{" +
    launch +
    checks +
    "})().catch(e=>{console.error(e,JSON.stringify(errors));process.exitCode=1}).finally(()=>{if(socket)socket.close();if(browser)browser.kill();if(server)server.close()});",
)(require, fs, path, http, os, spawn, assert, css, html, qaRoot);
