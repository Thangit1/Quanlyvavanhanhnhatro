#!/usr/bin/env node
/**
 * Kiểm tra nhanh API tích hợp (Email · Web Push · Thanh toán · AI)
 * Zalo đã bỏ khỏi phạm vi kiểm tra theo quyết định 2026-11-28 (code app vẫn giữ nguyên). trên backend đang chạy.
 * In bảng ✅ chạy được / ⚠️ chưa cấu hình hoặc chỉ một phần / ❌ lỗi, kèm mã lỗi backend.
 *
 * Cách chạy (PowerShell, từ gốc repo) — mật khẩu không vào lịch sử lệnh:
 *   $env:SMOKE_EMAIL = 'owner@example.com'
 *   $env:SMOKE_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Mật khẩu' -AsSecureString)).Password
 *   node scripts/smoke-integrations.mjs
 *
 * Biến tùy chọn:
 *   SMOKE_BASE_URL            mặc định http://localhost:8080
 *   SMOKE_TENANT_EMAIL/PASSWORD  tài khoản tenant riêng (mặc định dùng lại SMOKE_EMAIL với vai trò TENANT)
 *   SMOKE_SEND_TEST_EMAIL=<email>  gửi 1 email thử THẬT tới địa chỉ này (phải nằm trong INTEGRATION_TEST_RECIPIENTS)
 *   SMOKE_AI_CALL=1           gọi AI suggest thật (tốn 1 lượt hạn mức tháng; OpenAI/Gemini có thể tính phí)
 *   SMOKE_PRINT_TOKEN=1       in access token OWNER để dán vào Swagger Authorize (chỉ dùng local; token hết hạn sau vài phút)
 *   SMOKE_JSON=1              in kết quả dạng JSON (dùng cho CI/so sánh)
 *   SMOKE_SKIP_SIMULATION=1   không chạy luồng thanh toán giả lập (mặc định chạy khi có cổng SIMULATED; chỉ tạo giao dịch TEST)
 *
 * Tác dụng phụ: mỗi thao tác CHECK ghi 1 dòng nhật ký vào integration_operations (thiết kế sẵn của backend).
 * Script không bao giờ in mật khẩu/secret; không gửi email hay gọi AI trừ khi bật biến tương ứng.
 */
import { randomUUID } from "node:crypto";

const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const KINDS = ["EMAIL", "WEB_PUSH", "PAYMENT", "AI"];
const results = [];
const OK = "✅", WARN = "⚠️ ", FAIL = "❌";

function record(area, check, verdict, detail) {
  results.push({ area, check, verdict, detail });
}

async function call(method, path, { token, body, headers = {} } = {}) {
  const init = { method, headers: { Accept: "application/json", ...headers } };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  try {
    const response = await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(30000) });
    let json = null;
    try { json = await response.json(); } catch { /* body rỗng hoặc không phải JSON */ }
    return { status: response.status, json };
  } catch (error) {
    return { status: 0, json: null, error: error.cause?.code || error.name };
  }
}

const code = (r) => r.json?.errorCode || r.json?.data?.resultCode || r.error || `HTTP_${r.status}`;
const idem = () => `smoke-${randomUUID()}`;

async function login(email, password, role) {
  const r = await call("POST", "/api/auth/login", { body: { email, password, requestedRole: role } });
  return r.status === 200 && r.json?.data?.accessToken ? { token: r.json.data.accessToken } : { failure: code(r) };
}

/** Phân loại kết quả CHECK/TEST_SEND của Trung tâm tích hợp. */
function classify(kind, data) {
  const s = data?.status, c = data?.resultCode;
  if (s === "CONNECTED" || s === "SENT" || s === "DELIVERED") return OK;
  if (s === "CONFIGURED") {
    // MANUAL / RULE_BASED "được cấu hình" nhưng không có kết nối nhà cung cấp thật.
    return c === "MANUAL_RECONCILIATION_REQUIRED" || c === "RULE_BASED_NOT_A_MODEL" ? WARN : OK;
  }
  if (s === "ERROR") return FAIL;
  return WARN; // NOT_CONFIGURED, DISABLED, DEGRADED, TESTING
}

const HINTS = {
  INTEGRATION_DISABLED: "chưa bật/chưa lưu cấu hình trong Trung tâm tích hợp",
  CREDENTIAL_OR_CONFIGURATION_MISSING: "thiếu trường cấu hình hoặc secret",
  SECRET_STORE_NOT_CONFIGURED: "INTEGRATION_MASTER_KEY trống trong .env",
  GATEWAY_PROVIDER_CHECK_REQUIRED: "có cấu hình nhưng CHECK không gọi VNPAY/MoMo thật",
  MANUAL_RECONCILIATION_REQUIRED: "chỉ tiền mặt/chuyển khoản thủ công",
  RULE_BASED_NOT_A_MODEL: "chế độ câu mẫu, KHÔNG gọi mô hình AI",
  AI_FEATURE_DISABLED: "AI chưa bật hoặc chưa bật faqEnabled",
  AI_API_KEY_MISSING: "chưa nhập API key AI",
  TEST_RECIPIENT_NOT_ALLOWED: "email nhận thử không nằm trong INTEGRATION_TEST_RECIPIENTS",
  SMTP_AUTH_FAILED: "sai Gmail/App Password",
};
const explain = (c) => (HINTS[c] ? `${c} — ${HINTS[c]}` : c);

async function main() {
  // 1. Health (public)
  const health = await call("GET", "/api/v1/health");
  if (health.status !== 200) {
    record("Hệ thống", "Backend health", FAIL, `${health.error || "HTTP_" + health.status} tại ${BASE}`);
    return;
  }
  record("Hệ thống", "Backend health", OK, health.json?.data?.status || "UP");

  const docs = await call("GET", "/api-docs");
  const bearer = docs.json?.components?.securitySchemes?.bearerAuth;
  record("Hệ thống", "Swagger có nút Authorize", bearer ? OK : WARN,
    bearer ? `${BASE}/swagger-ui.html` : "chưa có securityScheme bearerAuth (backend cũ?)");

  const email = process.env.SMOKE_EMAIL, password = process.env.SMOKE_PASSWORD;
  if (!email || !password) {
    record("Đăng nhập", "OWNER", FAIL, "thiếu biến SMOKE_EMAIL / SMOKE_PASSWORD");
    return;
  }

  // 2. Owner: Trung tâm tích hợp
  const owner = await login(email, password, "OWNER");
  if (!owner.token) { record("Đăng nhập", "OWNER", FAIL, owner.failure); return; }
  record("Đăng nhập", "OWNER", OK, "access token nhận được (không in ra)");
  if (process.env.SMOKE_PRINT_TOKEN === "1") console.error(`\n[SMOKE_PRINT_TOKEN] Dán vào Swagger Authorize:\n${owner.token}\n`);

  const list = await call("GET", "/api/owner/integrations", { token: owner.token });
  if (list.status !== 200) { record("Tích hợp", "Đọc cấu hình", FAIL, code(list)); return; }
  const views = Object.fromEntries((list.json.data || []).map((v) => [v.kind, v]));
  const writable = list.json.data?.[0]?.secretStoreWritable === true;
  record("Tích hợp", "Kho secret (INTEGRATION_MASTER_KEY)", writable ? OK : FAIL,
    writable ? "lưu được mật khẩu/API key" : explain("SECRET_STORE_NOT_CONFIGURED"));

  for (const kind of KINDS) {
    const v = views[kind] || {};
    const secrets = Object.entries(v.secretsConfigured || {})
      .map(([k, present]) => `${k}:${present ? "có" : "thiếu"}`).join(", ");
    const r = await call("POST", `/api/owner/integrations/${kind}/CHECK`, { token: owner.token, headers: { "Idempotency-Key": idem() } });
    const detail = `${v.provider || "?"}/${v.environment || "?"} ${v.enabled ? "bật" : "tắt"} · ` +
      (r.status === 200 ? explain(r.json.data.resultCode) : explain(code(r))) + (secrets ? ` · ${secrets}` : "");
    record(kind, "CHECK kết nối", r.status === 200 ? classify(kind, r.json.data) : FAIL, detail);
  }

  const recipient = process.env.SMOKE_SEND_TEST_EMAIL;
  if (recipient) {
    const r = await call("POST", "/api/owner/integrations/EMAIL/TEST_SEND",
      { token: owner.token, headers: { "Idempotency-Key": idem() }, body: { recipient } });
    record("EMAIL", "TEST_SEND (email thật)", r.status === 200 ? classify("EMAIL", r.json.data) : FAIL,
      (r.status === 200 ? explain(r.json.data.resultCode) : explain(code(r))) + " · SMTP chấp nhận ≠ đã vào Inbox");
  } else {
    record("EMAIL", "TEST_SEND (email thật)", WARN, "bỏ qua — đặt SMOKE_SEND_TEST_EMAIL để gửi thử");
  }

  const ai = views.AI || {};
  if (process.env.SMOKE_AI_CALL === "1") {
    const r = await call("POST", "/api/owner/integrations/AI/suggest", {
      token: owner.token, headers: { "Idempotency-Key": idem() },
      body: { purpose: "FAQ", consent: true, text: "Gợi ý câu trả lời ngắn khi khách hỏi giờ đóng cửa nhà trọ." },
    });
    const d = r.json?.data;
    record("AI", "Gợi ý nội dung (suggest)", r.status === 200 ? classify("AI", d) : FAIL,
      r.status === 200 ? `${d.mode} · ${explain(d.resultCode)}` : explain(code(r)));
  } else {
    record("AI", "Gợi ý nội dung (suggest)", WARN,
      `bỏ qua — đặt SMOKE_AI_CALL=1 để gọi thật (hiện provider=${ai.provider || "?"}, ${ai.enabled ? "bật" : "tắt"})`);
  }
  record("AI", "Bảo trì / bất thường / dự báo", WARN, "chưa có AI thật phía backend (chỉ cờ bật/tắt hoặc quy tắc)");

  // 3. Tenant: cổng thanh toán cho hóa đơn
  const tenant = await login(process.env.SMOKE_TENANT_EMAIL || email, process.env.SMOKE_TENANT_PASSWORD || password, "TENANT");
  if (!tenant.token) { record("PAYMENT", "Đăng nhập TENANT", WARN, `${tenant.failure} — bỏ qua kiểm tra gateway`); return; }
  const invoices = await call("GET", "/api/tenant/invoices?size=5", { token: tenant.token });
  const rows = invoices.json?.data?.content || [];
  if (invoices.status !== 200) { record("PAYMENT", "Hóa đơn tenant", FAIL, code(invoices)); return; }
  if (!rows.length) { record("PAYMENT", "Gateway cho hóa đơn", WARN, "tenant chưa có hóa đơn nào để thử"); return; }
  const gw = await call("GET", `/api/tenant/invoices/${rows[0].id}/gateways`, { token: tenant.token });
  const options = (gw.json?.data || []).map((o) => `${o.provider}/${o.environment || ""}`);
  record("PAYMENT", `Gateway cho hóa đơn #${rows[0].id}`,
    gw.status !== 200 ? FAIL : options.some((o) => !o.startsWith("SIMULATED")) ? OK : WARN,
    gw.status !== 200 ? explain(code(gw)) : options.length ? options.join(", ") : "không có cổng nào (chưa cấu hình; giả lập cần profile local + PAYMENT_SIMULATION_ENABLED=true)");

  // Luồng giả lập: chỉ tạo giao dịch TEST; công nợ thật của hóa đơn phải giữ nguyên.
  if (options.some((o) => o.startsWith("SIMULATED")) && process.env.SMOKE_SKIP_SIMULATION !== "1") {
    const id = rows[0].id;
    const before = await call("GET", `/api/tenant/invoices/${id}`, { token: tenant.token });
    const session = await call("POST", `/api/tenant/invoices/${id}/simulation`, { token: tenant.token, headers: { "Idempotency-Key": idem() } });
    if (session.status !== 200) { record("PAYMENT", "Giả lập: tạo phiên", FAIL, explain(code(session))); return; }
    const done = await call("POST", `/api/tenant/gateway-sessions/${session.json.data.id}/simulation-outcome`,
      { token: tenant.token, body: { outcome: "SUCCESS" } });
    const after = await call("GET", `/api/tenant/invoices/${id}`, { token: tenant.token });
    const debt = (r) => JSON.stringify([r.json?.data?.paidAmount, r.json?.data?.remainingAmount, r.json?.data?.status]);
    const untouched = before.status === 200 && after.status === 200 && debt(before) === debt(after);
    record("PAYMENT", "Giả lập: tạo phiên → SUCCESS",
      // Backend cố ý dùng TEST_SUCCEEDED (không phải SUCCESS) để tách giao dịch giả lập khỏi tiền thật.
      done.status === 200 && done.json.data.result_code === "SIMULATION_SUCCESS" ? OK : FAIL,
      done.status === 200 ? `phiên #${session.json.data.id} ${done.json.data.status} · ${done.json.data.result_code || ""}` : explain(code(done)));
    record("PAYMENT", "Giả lập không đổi công nợ thật", untouched ? OK : FAIL,
      untouched ? `hóa đơn #${id} giữ nguyên ${debt(after)}` : `trước ${debt(before)} ≠ sau ${debt(after)}`);
  }
}

await main();

if (process.env.SMOKE_JSON === "1") {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log(`\nKiểm tra tích hợp · ${BASE} · ${new Date().toLocaleString("vi-VN")}\n`);
  const width = Math.max(...results.map((r) => `${r.area} › ${r.check}`.length));
  for (const r of results) console.log(`${r.verdict} ${`${r.area} › ${r.check}`.padEnd(width)}  ${r.detail}`);
  const count = (v) => results.filter((r) => r.verdict === v).length;
  console.log(`\nTổng: ${count(OK)} chạy được · ${count(WARN)} chưa cấu hình/một phần · ${count(FAIL)} lỗi`);
}
process.exitCode = results.some((r) => r.verdict === FAIL) ? 1 : 0;
