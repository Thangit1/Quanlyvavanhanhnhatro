/* eslint-disable @typescript-eslint/no-require-imports */
// Real dialog + IntegerInput + browser events. Hooks are fixtures; no application API is contacted.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  os = require("node:os"),
  { spawn } = require("node:child_process"),
  assert = require("node:assert/strict"),
  ts = require("typescript");
const root = path.resolve(__dirname, ".."),
  qaRoot = process.env.FLOOR_QA_ROOT;
if (
  !qaRoot ||
  !qaRoot
    .replaceAll("\\", "/")
    .startsWith("D:/DATN/test-data/browsers/v53-numeric/")
)
  throw Error("Set isolated FLOOR_QA_ROOT");
fs.mkdirSync(qaRoot, { recursive: true });
const modules = {};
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
  ["dialog", "components/admin/properties/property-structure.tsx"],
  [
    "@/components/admin/accounts/account-ui",
    "components/admin/accounts/account-ui.tsx",
  ],
  ["@/components/ui/number-input", "components/ui/number-input.tsx"],
  ["@/lib/numeric-input", "lib/numeric-input.ts"],
  ["@/lib/floor-number", "lib/floor-number.ts"],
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
modules["@/lib/api-error"] =
  "exports.normalizeAdminCode=v=>v.toUpperCase();exports.apiErrorMessage=e=>e.message";
modules["@/providers/auth-provider"] =
  "exports.useAuth=()=>({user:{activeRole:window.role}})";
modules["@/hooks/use-admin-properties"] =
  `const mutation=kind=>({isPending:false,mutateAsync:async payload=>{window.saved.push({kind,payload});await new Promise(r=>setTimeout(r,80));return {id:99}}});exports.useAdminProperty=()=>({data:{name:'QA property',buildings:[{id:11,code:'A',name:'A',displayOrder:1,floors:[]}],floors:[]}});exports.usePropertyMutations=()=>({building:mutation('building'),floor:mutation('floor'),floorNumber:mutation('floorNumber')});`;
modules.entry = `const React=require('react'),{createRoot}=require('react-dom/client'),{PropertyStructureCreateDialog}=require('dialog');window.saved=[];window.closed=0;window.role='OWNER';function App(){const [state,setState]=React.useState({revision:0,edit:false,buildingId:0});window.mount=(edit=false,buildingId=0,role='OWNER')=>{window.role=role;setState(s=>({revision:s.revision+1,edit,buildingId}))};React.useEffect(()=>{window.ready=true},[]);return React.createElement(PropertyStructureCreateDialog,{key:state.revision,propertyId:1,kind:'floor',buildingId:state.buildingId,floor:state.edit?{id:21,code:'T1',name:'Floor 1',floorNumber:3}:undefined,onClose:()=>window.closed++})}createRoot(document.getElementById('root')).render(React.createElement(App));`;
const defs = Object.entries(modules)
  .map(
    ([n, s]) => `${JSON.stringify(n)}:function(require,module,exports){${s}\n}`,
  )
  .join(",");
const bundle = `(()=>{const defs={${defs}},cache={};function require(id){if(cache[id])return cache[id].exports;if(!defs[id])throw Error('Unknown module '+id);const m=cache[id]={exports:{}};defs[id](require,m,m.exports);return m.exports}require('entry')})();`;
const cssDir = [
  path.join(root, ".next/static/css"),
  path.join(root, ".next/static/chunks"),
  path.join(root, ".next/dev/static/chunks"),
].find(
  (p) => fs.existsSync(p) && fs.readdirSync(p).some((n) => n.endsWith(".css")),
);
if (!cssDir) throw Error("Build isolated Frontend before browser fixture");
const css = fs
  .readdirSync(cssDir)
  .filter((n) => n.endsWith(".css"))
  .map((n) => fs.readFileSync(path.join(cssDir, n), "utf8"))
  .join("\n");
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>${bundle.replaceAll("</script", "<\\/script")}</script></body></html>`;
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
launch = launch
  .replace(
    'path.join(os.tmpdir(), "contract-document-browser-")',
    'path.join(qaRoot, "profile-")',
  )
  .replace(
    "const portFile =",
    'fs.writeFileSync(path.join(qaRoot,"runtime.json"),JSON.stringify({task:"floor-numeric-browser",path:profile,pid:browser.pid,port:server.address().port,datadir:null,retention:"retain until approved"})); const portFile =',
  );
const checks = String.raw`
await evaluate("window.field=()=>document.querySelector('input[inputmode=numeric]');window.fill=(selector,value)=>{const e=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));};window.prepare=()=>{const inputs=[...document.querySelectorAll('form input')];window.fill('form input:nth-of-type(1)','ROOT');};window.paste=text=>{const dt=new DataTransfer();dt.setData('text/plain',text);window.field().dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));}");
async function mount(edit=false,building=0,role='OWNER'){await evaluate('window.mount('+JSON.stringify(edit)+','+building+','+JSON.stringify(role)+')');await pause(70);if(!edit){await evaluate("var fields=[...document.querySelectorAll('form input')];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(fields[0],'ROOT');fields[0].dispatchEvent(new Event('input',{bubbles:true}));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(fields[1],'Root floor');fields[1].dispatchEvent(new Event('input',{bubbles:true}));");await pause(30);}}
async function draft(value){await evaluate('window.fill(\'input[inputmode=numeric]\','+JSON.stringify(value)+')');await pause(40);}
const fieldValue=()=>evaluate('window.field().value');
assert.equal(await evaluate('window.field().type'),'text');
await mount(true);assert.equal(await fieldValue(),'3');
await evaluate('window.field().focus();window.field().select()');await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});await pause(40);assert.equal(await fieldValue(),'');
await command('Input.insertText',{text:'01'});await pause(40);assert.equal(await fieldValue(),'01');await evaluate("document.querySelector('button[type=submit]').focus()");await pause(40);assert.equal(await fieldValue(),'1');await evaluate("document.querySelector('form').requestSubmit();document.querySelector('form').requestSubmit()");await wait('window.saved.length===1');assert.deepEqual(await evaluate('window.saved[0]'),{kind:'floorNumber',payload:{floorId:21,floorNumber:1}});
for(const building of [0,11])for(const value of ['', '0','2147483647']){await mount(false,building,building?'MANAGER':'OWNER');await draft(value);assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),false);const before=await evaluate('window.saved.length');await evaluate("document.querySelector('form').requestSubmit()");await wait('window.saved.length==='+ (before+1));assert.equal(await evaluate('window.saved.at(-1).payload.floorNumber'),value===''?undefined:Number(value));assert.equal(await evaluate('window.saved.at(-1).payload.buildingId'),building||undefined);}
for(const invalid of ['-1','1.5','1.0','1e2','+1','NaN','Infinity',' 1','1 ','١٢','2147483648','9'.repeat(100)]){await mount();await draft('0');const before=await evaluate('window.saved.length');await evaluate('window.paste('+JSON.stringify(invalid)+')');await pause(30);assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true,'paste '+invalid);await evaluate("document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))");await pause(30);assert.equal(await evaluate('window.saved.length'),before);await draft('12');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),false);}
await mount();await draft('2147483648');assert.equal(await fieldValue(),'2147483648');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);await draft('');assert.equal(await fieldValue(),'');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),false);
for(const key of ['-','.','e','+','a']){await mount();await draft('0');await evaluate('window.field().focus()');await command('Input.dispatchKeyEvent',{type:'keyDown',key,text:key});await command('Input.dispatchKeyEvent',{type:'keyUp',key});await pause(30);assert.equal(await fieldValue(),'0');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);await draft('1');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),false);}
await mount(false,0,'TENANT');assert.equal(await evaluate("document.querySelector('fieldset').disabled"),true);const deniedCount=await evaluate('window.saved.length');await evaluate("document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))");await pause(40);assert.equal(await evaluate('window.saved.length'),deniedCount);
await mount();for(const width of [1280,768,390]){await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await pause(60);assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'overflow '+width);}
assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,cases:'clear/retype, raw leading zeros, optional/ground/max, scopes, negative/decimal/exponent/overflow/Unicode/paste, correction, edit-only payload, double submit, role, responsive',viewports:[1280,768,390],browserErrors:0,liveApiCalls:0}));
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
