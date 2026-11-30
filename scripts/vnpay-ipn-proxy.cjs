// Public tunnel upstream: expose only VNPay's GET IPN callback, never the application UI.
const http = require('node:http');
const port = Number(process.env.VNPAY_IPN_PROXY_PORT || 9099);
const paths = new Set(['/api/gateways/vnpay/ipn', '/api/backend/gateways/vnpay/ipn']);
http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (request.method !== 'GET' || !paths.has(url.pathname)) {
    response.writeHead(404, {'Content-Type': 'text/plain'}).end('Not found');
    return;
  }
  try {
    const result = await fetch('http://127.0.0.1:8080/api/gateways/vnpay/ipn' + url.search, {
      headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(15000),
    });
    const body = await result.text();
    response.writeHead(result.status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}).end(body);
  } catch {
    response.writeHead(502, {'Content-Type': 'application/json'}).end(JSON.stringify({RspCode: '99', Message: 'Callback backend unavailable'}));
  }
}).listen(port, '127.0.0.1', () => console.log('VNPay IPN-only proxy listening on 127.0.0.1:' + port));
