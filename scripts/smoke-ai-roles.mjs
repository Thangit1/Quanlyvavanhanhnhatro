#!/usr/bin/env node
/**
 * Kiểm thử AI theo từng vai trò trên backend đang chạy (tài khoản demo sau khi nạp database/seed-local-full.sql
 * và cấp quyền demo — xem docs/bo-nho/ghi-chu/kiem-tra-tich-hop.md).
 *
 *   $env:SMOKE_DEMO_PASSWORD = 'Password@123'   # mật khẩu chung của tài khoản demo local
 *   node scripts/smoke-ai-roles.mjs
 *
 * Biến tùy chọn: SMOKE_BASE_URL (mặc định http://localhost:8080), SMOKE_CONTRACT_ID (mặc định 2).
 * Gọi AI THẬT (tốn hạn mức của chủ nhà demo): ~5 lượt mỗi lần chạy. Không in token/khóa.
 * ✅ đúng kỳ vọng · ⚠️ nhà cung cấp AI tạm lỗi (quá tải/hết hạn mức) · ❌ sai kỳ vọng.
 */
const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const PASSWORD = process.env.SMOKE_DEMO_PASSWORD;
const CONTRACT = Number(process.env.SMOKE_CONTRACT_ID || 2);
const PROVIDER_TRANSIENT = new Set(["AI_PROVIDER_BUSY", "AI_PROVIDER_UNAVAILABLE", "AI_QUOTA_EXCEEDED"]);
const rows = [];

async function call(method, path, { token, body, key } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers["Idempotency-Key"] = `roles-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const r = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(40000) });
    return { status: r.status, json: await r.json().catch(() => null) };
  } catch (e) {
    return { status: 0, json: null, error: e.name };
  }
}
const code = (r) => r.json?.errorCode || r.json?.data?.resultCode || r.error || `HTTP_${r.status}`;

async function login(email, role) {
  const r = await call("POST", "/api/auth/login", { body: { email, password: PASSWORD, requestedRole: role } });
  return r.json?.data?.accessToken ?? null;
}

/** Gọi AI; thử lại 1 lần nếu nhà cung cấp tạm lỗi. */
async function ai(method, path, token, body) {
  let r = await call(method, path, { token, body, key: true });
  if (PROVIDER_TRANSIENT.has(code(r))) {
    await new Promise((x) => setTimeout(x, 3000));
    r = await call(method, path, { token, body, key: true });
  }
  return r;
}

function expectOk(role, feature, r, okCode, summary) {
  const c = code(r);
  const verdict = r.status === 200 && c === okCode ? "✅" : PROVIDER_TRANSIENT.has(c) ? "⚠️ " : "❌";
  rows.push({ role, feature, verdict, detail: verdict === "✅" ? summary(r.json.data) : c });
}
function expectDenied(role, feature, r) {
  rows.push({ role, feature, verdict: r.status === 403 ? "✅" : "❌", detail: r.status === 403 ? "bị chặn đúng (403)" : `HTTP ${r.status} ${code(r)}` });
}

async function main() {
  if (!PASSWORD) {
    console.error("Thiếu SMOKE_DEMO_PASSWORD");
    process.exitCode = 1;
    return;
  }
  const accounts = {
    OWNER: "owner@smarthome.vn", MANAGER: "manager@smarthome.vn", ACCOUNTANT: "accountant@smarthome.vn",
    TENANT: "tenant@smarthome.vn", TECHNICIAN: "technician@smarthome.vn",
    // Không có ADMIN: RoleCode của hệ thống chỉ gồm OWNER/MANAGER/ACCOUNTANT/TECHNICIAN/TENANT.
  };
  const t = {};
  for (const [role, email] of Object.entries(accounts)) {
    t[role] = await login(email, role);
    rows.push({ role, feature: "Đăng nhập", verdict: t[role] ? "✅" : "❌", detail: email });
  }
  const loc = (await call("GET", "/api/tenant/maintenance/available-locations", { token: t.TENANT })).json?.data?.[0]?.location;
  const property = loc?.propertyId, room = loc?.roomId;
  const period = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" })
    .format(new Date()) + "-01";
  // Nước = 0 luôn kích hoạt cảnh báo (utility_warn_zero), không phụ thuộc lịch sử chỉ số.
  const anomaly = { propertyId: property, contractId: CONTRACT, period, type: "WATER", currentConsumption: 0 };
  const explain = (d) => `${d.summary?.slice(0, 70)}… (${d.likelyCauses.length} nguyên nhân, ${d.suggestedChecks.length} việc kiểm tra)`;

  expectOk("OWNER", "Gợi ý nội dung (FAQ)",
    await ai("POST", "/api/owner/integrations/AI/suggest", t.OWNER, { purpose: "FAQ", consent: true, text: "Gợi ý câu trả lời ngắn khi khách hỏi giờ đóng cổng nhà trọ." }),
    "AI_GENERATION_COMPLETED", (d) => `${d.content.replace(/\s+/g, " ").slice(0, 70)}…`);
  expectOk("OWNER", "Giải thích bất thường điện nước",
    await ai("POST", "/api/admin/monthly-billing/workspace/ai-explanation", t.OWNER, anomaly), "AI_ANOMALY_EXPLAINED", explain);
  expectOk("MANAGER", "Giải thích bất thường điện nước",
    await ai("POST", "/api/admin/monthly-billing/workspace/ai-explanation", t.MANAGER, anomaly), "AI_ANOMALY_EXPLAINED", explain);
  expectOk("ACCOUNTANT", "Giải thích bất thường điện nước",
    await ai("POST", "/api/accountant/monthly-billing/workspace/ai-explanation", t.ACCOUNTANT, anomaly), "AI_ANOMALY_EXPLAINED", explain);
  expectOk("TENANT", "Gợi ý phân loại sửa chữa",
    await ai("POST", "/api/tenant/maintenance/ai-suggestion", t.TENANT, { roomId: room, title: "Ổ cắm bốc khói", description: "Ổ cắm cạnh giường bốc khói và có mùi khét khi cắm sạc.", consent: true }),
    "AI_TRIAGE_SUGGESTED", (d) => `${d.category} · ${d.priority}${d.safetyRisk ? " · nguy hiểm" : ""}`);

  // Vai trò không có AI: phải bị chặn.
  expectDenied("TECHNICIAN", "Không được dùng AI điện nước", await call("POST", "/api/admin/monthly-billing/workspace/ai-explanation", { token: t.TECHNICIAN, body: anomaly, key: true }));
  expectDenied("TECHNICIAN", "Không được dùng AI của người thuê", await call("POST", "/api/tenant/maintenance/ai-suggestion", { token: t.TECHNICIAN, body: { roomId: room, title: "Thử quyền", description: "Kiểm tra phân quyền AI", consent: true }, key: true }));
  expectDenied("MANAGER", "Không được dùng AI riêng của chủ nhà", await call("POST", "/api/owner/integrations/AI/suggest", { token: t.MANAGER, body: { purpose: "FAQ", consent: true, text: "Thử quyền" }, key: true }));
  expectDenied("TENANT", "Không được dùng AI điện nước", await call("POST", "/api/admin/monthly-billing/workspace/ai-explanation", { token: t.TENANT, body: anomaly, key: true }));
}

await main();
console.log(`\nAI theo vai trò · ${BASE}\n`);
const w = Math.max(...rows.map((r) => `${r.role} › ${r.feature}`.length));
for (const r of rows) console.log(`${r.verdict} ${`${r.role} › ${r.feature}`.padEnd(w)}  ${r.detail}`);
const n = (v) => rows.filter((r) => r.verdict.trim() === v).length;
console.log(`\nTổng: ${n("✅")} đạt · ${n("⚠️")} AI tạm lỗi · ${n("❌")} sai`);
process.exitCode = rows.some((r) => r.verdict === "❌") ? 1 : 0;
