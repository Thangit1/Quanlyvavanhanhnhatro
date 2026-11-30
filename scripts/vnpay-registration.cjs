// Inspect/fill the dedicated browser. Never clicks CAPTCHA or submits registration.
const fs = require('node:fs');
async function main() {
  const pages = await (await fetch('http://127.0.0.1:9338/json/list')).json();
  const page = pages.find(p => p.type === 'page' && /vnpay/.test(p.url));
  if (!page) throw new Error('Dedicated VNPay registration page not found');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    const call = pending.get(message.id);
    if (call) {
      pending.delete(message.id);
      message.error ? call.reject(message.error) : call.resolve(message.result);
    }
  };
  const rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, {resolve, reject});
    ws.send(JSON.stringify({id, method, params}));
  });
  try {
    if (process.argv.includes('--navigate')) {
      await rpc('Page.navigate', {url: 'https://pay.vnpaytest.vn/dev-registration'});
      let ready = false;
      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        const probe = await rpc('Runtime.evaluate', {expression: '!!document.getElementById("addressWebsite")', returnByValue: true});
        if (probe.result.value) { ready = true; break; }
      }
      if (!ready) throw new Error('Registration form is not ready');
    }
    if (process.argv.includes('--fill')) {
      const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/)
        .filter(line => /^[A-Z_0-9]+=/.test(line))
        .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
      const values = {addressWebsite: 'SmartHome AI Local Demo', website: new URL(env.LOCAL_VNPAY_IPN_URL).origin,
        email: env.LOCAL_VNPAY_REGISTRATION_EMAIL || env.MAIL_USERNAME, ipnUrl: env.LOCAL_VNPAY_IPN_URL};
      await rpc('Runtime.evaluate', {expression: `(() => {
        const values = ${JSON.stringify(values)};
        for (const [id, value] of Object.entries(values)) {
          const input = document.getElementById(id);
          if (!input) throw new Error('Missing field ' + id);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
          for (const type of ['input', 'change', 'blur']) input.dispatchEvent(new Event(type, {bubbles: true}));
        }
      })()`});
    }
    const result = await rpc('Runtime.evaluate', {returnByValue: true, expression: `JSON.stringify({
      url: location.href,
      hasRegistrationForm: !!document.getElementById('addressWebsite'),
      hasSuccessText: /đăng ký thành công|registration successful|successfully registered/i.test(document.body.innerText),
      hasInvalidUrl: /Không đúng định dạng Url/i.test(document.body.innerText)
    })`});
    console.log(result.result.value);
  } finally { ws.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
