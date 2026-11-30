#!/usr/bin/env node
/**
 * Kiểm thử Trợ lý AI hỏi đáp theo vai trò trên backend đang chạy (tài khoản demo của database/seed-local-full.sql).
 *
 *   $env:SMOKE_DEMO_PASSWORD = 'Password@123'
 *   node scripts/smoke-assistant.mjs            # in câu trả lời rút gọn
 *   $env:SMOKE_FULL = '1'                        # in nguyên câu trả lời
 *
 * Chế độ phụ thuộc cấu hình AI của chủ nhà: RULE_BASED (không tốn lượt AI) hoặc AI (Gemini/OpenRouter, mỗi câu 1 lượt).
 * Không in token/khóa.
 */
const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const PASSWORD = process.env.SMOKE_DEMO_PASSWORD;
const FULL = process.env.SMOKE_FULL === "1";

async function call(method, path, { token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method === "POST") headers["Idempotency-Key"] = `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const r = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

async function login(email, role) {
  const r = await call("POST", "/api/auth/login", { body: { email, password: PASSWORD, requestedRole: role } });
  return r.json?.data?.accessToken ?? null;
}

const QUESTIONS = {
  TENANT: ["Tháng này mình phải trả bao nhiêu?", "Vì sao tiền điện tháng này cao?", "Giá điện nước và dịch vụ ở đây thế nào?",
    "Phòng P102 đang nợ bao nhiêu?"],
  OWNER: ["Hiện còn những phòng nào trống, giá bao nhiêu?", "Phòng nào đang nợ tiền?", "Doanh thu tháng này thế nào?",
    "Có yêu cầu sửa chữa nào khẩn cấp không?"],
  MANAGER: ["Phòng nào đang nợ tiền?", "Hợp đồng nào sắp hết hạn?"],
};

async function main() {
  if (!PASSWORD) {
    console.error("Thiếu SMOKE_DEMO_PASSWORD");
    process.exitCode = 1;
    return;
  }
  let failed = 0;
  for (const [email, role] of [["tenant@smarthome.vn", "TENANT"], ["owner@smarthome.vn", "OWNER"], ["manager@smarthome.vn", "MANAGER"]]) {
    const token = await login(email, role);
    if (!token) { console.log(`❌ ${role}: không đăng nhập được`); failed++; continue; }
    const a = await call("GET", "/api/assistant/availability", { token });
    console.log(`\n=== ${role} (${email}) · availability ${a.status} · mode=${a.json?.data?.mode} · reason=${a.json?.data?.reason ?? "-"}`);
    if (!a.json?.data?.available) { failed++; continue; }
    for (const q of QUESTIONS[role]) {
      const r = await call("POST", "/api/assistant/chat", { token, body: { message: q, history: [] } });
      const d = r.json?.data;
      const ok = r.status === 200 && d?.status === "ANSWERED";
      if (!ok) failed++;
      const text = (d?.answer ?? r.json?.message ?? "").replace(/\s+/g, " ");
      console.log(`${ok ? "✅" : "❌"} [${d?.via ?? r.status}${d?.resultCode?.startsWith("RULE_BASED_FALLBACK") ? " ← " + d.resultCode.split(":")[1] : ""}] ${q}\n   → ${FULL ? text : text.slice(0, 220)}`);
    }
  }
  for (const [email, role] of [["accountant@smarthome.vn", "ACCOUNTANT"], ["technician@smarthome.vn", "TECHNICIAN"]]) {
    const token = await login(email, role);
    const r = token ? await call("GET", "/api/assistant/availability", { token }) : { status: 0 };
    const ok = r.status === 403;
    if (!ok) failed++;
    console.log(`${ok ? "✅" : "❌"} ${role}: ${ok ? "bị chặn đúng (403)" : "HTTP " + r.status}`);
  }
  console.log(failed ? `\n${failed} mục chưa đạt` : "\nTất cả đạt");
  process.exitCode = failed ? 1 : 0;
}
main();
