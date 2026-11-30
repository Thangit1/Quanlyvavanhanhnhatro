// Dedicated VNPay sandbox browser only. Uses public NCB test credentials, never a real card.
const fs = require('node:fs');
async function main() {
  const id = fs.readFileSync('.env.vnpay-checkout-target', 'utf8').trim();
  const pages = await (await fetch('http://127.0.0.1:9338/json/list')).json();
  const page = pages.find(p => p.id === id);
  if (!page || new URL(page.url).hostname !== 'sandbox.vnpayment.vn') throw new Error('Expected VNPay sandbox tab');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0;
  const calls = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data), call = calls.get(message.id);
    if (call) { calls.delete(message.id); message.error ? call.reject(message.error) : call.resolve(message.result); }
  };
  const rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; calls.set(id, {resolve, reject}); ws.send(JSON.stringify({id, method, params}));
  });
  const evaluate = async expression => {
    const result = await rpc('Runtime.evaluate', {expression, returnByValue: true});
    if (result.exceptionDetails) throw new Error('Sandbox page script failed');
    return result.result.value;
  };
  const clickText = async text => evaluate(`(() => {
    const control = [...document.querySelectorAll('a,button,input[type=submit]')]
      .find(e => (e.innerText?.trim() === ${JSON.stringify(text)} || e.value === ${JSON.stringify(text)}) && e.getClientRects().length);
    if (!control) throw new Error('Control not visible');
    control.click(); return true;
  })()`);
  try {
    const action = process.argv[2] || 'inspect';
    if (action === 'card') {
      if (!await evaluate('document.body.innerText.includes("(Test)")')) throw new Error('Missing TEST label');
      for (const [id, text] of [['card_number_mask', '9704198526191432198'], ['cardHolder', 'NGUYEN VAN A'], ['cardDate', '07/15']]) {
        await evaluate(`(() => { const input = document.getElementById(${JSON.stringify(id)}); input.focus(); input.select(); })()`);
        await rpc('Input.insertText', {text});
      }
      await evaluate('document.activeElement.blur()');
      const valid = await evaluate(`document.getElementById('cardNumber').value.replace(/\\s/g, '') === '9704198526191432198'`);
      if (!valid) throw new Error('Public test card was not accepted by input mask');
      await clickText('Tiếp tục');
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    if (action === 'agree') {
      await clickText('Đồng ý & Tiếp tục');
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    console.log(await evaluate(`JSON.stringify({host:location.host,path:location.pathname,text:document.body.innerText.slice(0,5000),
      inputs:[...document.querySelectorAll('input')].filter(x=>x.type!=='hidden').map(x=>({id:x.id,type:x.type,name:x.name,placeholder:x.placeholder,length:x.value.length})),
      buttons:[...document.querySelectorAll('a,button')].filter(x=>x.getClientRects().length).map(x=>x.innerText.trim()).filter(x=>x&&x.length<100)})`));
  } finally { ws.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
