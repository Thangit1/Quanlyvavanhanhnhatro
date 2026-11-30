# Kiểm tra API tích hợp (Email · Zalo · Web Push · Thanh toán · AI)

Chốt ngày 2026-11-28. Kế hoạch và bằng chứng: [ke-hoach.md](../ke-hoach.md).

## Công cụ (dùng theo thứ tự)
1. **Script kiểm tra nhanh** [scripts/smoke-integrations.mjs](../../../scripts/smoke-integrations.mjs): in bảng ✅/⚠️/❌ kèm mã lỗi và gợi ý; exit code 1 nếu có ❌.
   ```powershell
   $env:SMOKE_EMAIL='owner@smarthome.vn'; $env:SMOKE_PASSWORD='Password@123'   # tài khoản demo local (seed)
   $env:SMOKE_TENANT_EMAIL='tenant@smarthome.vn'; $env:SMOKE_TENANT_PASSWORD='Password@123'
   node scripts/smoke-integrations.mjs
   ```
   Tùy chọn: `SMOKE_SEND_TEST_EMAIL=<email>` (gửi 1 email thật), `SMOKE_AI_CALL=1` (gọi AI thật, tốn hạn mức), `SMOKE_PRINT_TOKEN=1` (in token cho Swagger), `SMOKE_JSON=1`.
2. **Trung tâm tích hợp trong app** (owner → Cài đặt → Tích hợp): nơi nhập cấu hình/secret và bấm CHECK/TEST_SEND. Đây là cách duy nhất kiểm tra kết nối nhà cung cấp thật.
3. **Swagger** `http://localhost:8080/swagger-ui.html` (spec ở `/api-docs`): bấm **Authorize**, dán access token (lấy bằng `SMOKE_PRINT_TOKEN=1` hoặc DevTools → Network → `/api/auth/login`).

## Quyết định & lý do
- **Không đăng nhập trực tiếp trong Swagger:** `AuthCsrfFilter` chỉ tin Origin của frontend; thêm `localhost:8080` vào danh sách tin cậy là nới bảo mật không cần thiết.
- **Script mặc định không gửi email / không gọi AI:** tránh tác dụng phụ thật và tốn phí; phải bật biến mới chạy.
- **CHECK ghi nhật ký** vào `integration_operations` (thiết kế sẵn, có giới hạn 20 lượt/phút/kênh).
- **`INTEGRATION_MASTER_KEY`** sinh ngẫu nhiên 32 byte base64, chỉ nằm trong `.env` (gitignore). **Đổi khóa này sẽ làm các secret đã lưu không giải mã được** — phải nhập lại.

## Hiện trạng đo được (2026-11-28, profile `local`) — 6 ✅ · 9 ⚠️ · 0 ❌
- ✅ Health, Swagger Authorize, đăng nhập OWNER/TENANT, kho secret ghi được.
- ✅ Thanh toán **giả lập**: tạo phiên → `TEST_SUCCEEDED`/`SIMULATION_SUCCESS`; công nợ thật không đổi, bảng `payments` không có dòng mới.
- ⚠️ Cả 5 kênh `INTEGRATION_DISABLED` (chưa ai lưu cấu hình). AI đang `RULE_BASED` = câu mẫu, không phải mô hình. Bảo trì/bất thường/dự báo chưa có AI thật. VNPAY/MoMo thật chưa có merchant sandbox.

## Quyết định thêm (đợt 2)
- **Profile `local` không bắt buộc Gmail:** `${MAIL_USERNAME:}`/`${MAIL_PASSWORD:}` mặc định rỗng — đúng như README (gửi khi thiếu thì trả `SMTP_CREDENTIALS_MISSING`). Assertion nguyên văn trong `LocalProfileConfigurationTest` được cập nhật theo; ý chính của test (Gmail 587, không có YAML vnpay/momo) giữ nguyên.
- **Script tự chạy luồng giả lập** khi có `SIMULATED` (chỉ tạo giao dịch TEST; tắt bằng `SMOKE_SKIP_SIMULATION=1`). Trạng thái thành công của giả lập là `TEST_SUCCEEDED`, không phải `SUCCESS` — cố ý.

## Email (2026-11-28)
- Owner demo `owner@smarthome.vn` (id 21) đã có cấu hình EMAIL: Gmail `smtp.gmail.com:587` STARTTLS, môi trường TEST, đã bật. Thiếu duy nhất App Password.
- Dán App Password theo 1 trong 2 cách: (a) UI owner → Cài đặt → Tích hợp → Email → ô PASSWORD → Lưu (mã hóa vào DB, ưu tiên); (b) `.env` dòng `INTEGRATION_21_EMAIL_PASSWORD=` rồi khởi động lại backend. Vault đọc DB trước, không có mới đọc env.
- Ở local/dev chỉ gửi được tới `INTEGRATION_TEST_RECIPIENTS` (đã đặt = email chủ dự án).
- Frontend: `integration-center.tsx` đã đi qua `services/integration.service.ts` + `hooks/use-integrations.ts` (types ở `types/integration.ts`), không còn gọi `apiClient` trực tiếp.

## Sự cố "bấm Gửi thử không thấy gì" (2026-11-28)
- Nguyên nhân 1 (UI): kết quả CHECK/TEST_SEND chỉ hiện ở đầu trang, ngoài màn hình khi đang ở form → đã thêm khung "Kết quả gần nhất" ngay trong form, cảnh báo khi kênh đang tắt, và lời giải thích cho mã lỗi thường gặp.
- Nguyên nhân 2 (cấu hình): form được lưu với "Bật tích hợp" bỏ tick → `INTEGRATION_DISABLED`. Đã bật lại (version 5), giữ nguyên các trường người dùng nhập.
- Sau khi bật: `SMTP_AUTH_FAILED` — Gmail từ chối App Password đã lưu. Người dùng cần tạo lại App Password (bật xác minh 2 bước), dán 16 ký tự **không có dấu cách**, Lưu, rồi bấm CHECK.
- MySQL local từng bị tắt ngang (còn file `PC_Tu.pid`); khởi động lại bằng `mysqld --defaults-file=D:mysql8my.ini --console`.

## Hướng dẫn nhập Gmail App Password (owner demo)
1. https://myaccount.google.com/apppasswords (đăng nhập đúng Gmail gửi thư; cần bật Xác minh 2 bước) → đặt tên `SmartHome AI` → Tạo → chép 16 ký tự.
2. http://localhost:3000/login → `owner@smarthome.vn` / `Password@123` / vai trò Chủ nhà → http://localhost:3000/admin/settings/integrations.
3. F5 → Email → Cấu hình → dán vào ô PASSWORD (form tự bỏ dấu cách) → tick "Bật tích hợp" → Lưu → CHECK → Gửi thử. Đọc khung "Kết quả gần nhất" trong form.
4. Nếu Gmail gửi khác Gmail chủ dự án (xem `.env`): sửa Username + From Email trong form; muốn nhận thư thử ở địa chỉ khác thì sửa `INTEGRATION_TEST_RECIPIENTS` trong `.env` và khởi động lại backend.

## Quên mật khẩu (2026-11-28)
- Dùng **SMTP hệ thống** (`MAIL_USERNAME`/`MAIL_PASSWORD` trong `.env`), KHÔNG dùng cấu hình Email của chủ nhà. Cần `PASSWORD_RECOVERY_ENABLED=true`; ở local thư chỉ đi tới `MAIL_TEST_RECIPIENT`.
- `.env` local: bật recovery, `MAIL_USERNAME`/`MAIL_TEST_RECIPIENT` = Gmail chủ dự án, `MAIL_PASSWORD` = cùng App Password đã xác minh (giải mã từ vault, không in ra). Đổi App Password trên Google thì phải sửa cả 2 nơi.
- Đã kiểm: gửi thư cho user #1 → `SENT/SMTP_ACCEPTED`; email không tồn tại → cùng thông báo, không phát sinh thư; token sai → `PASSWORD_RESET_TOKEN_INVALID`. Giới hạn 3 yêu cầu/email/15 phút.
- ✅ Người dùng đã bấm link, đặt mật khẩu mới (token #1 `used`, users#1 cập nhật 20:42:11) và đăng nhập lại thành công (`Login succeeded userId=1 role=OWNER`). **Luồng quên mật khẩu đạt end-to-end ở local.**

## AI Gemini (2026-11-28)
- Code + key + model đều đúng: CHECK `AI_MODEL_VERIFIED` (model `gemini-2.5-flash`). Tạo nội dung bị Google trả 403 *"free tier is not available for this project… set up billing"* → **cần bật thanh toán** ở aistudio.google.com/billing hoặc tạo key ở project/tài khoản khác có free tier.
- Backend nay phân biệt `AI_BILLING_REQUIRED` / `AI_QUOTA_EXCEEDED` / `AI_AUTH_REJECTED`; UI giải thích các mã AI (`AI_FEATURE_DISABLED`, `AI_USAGE_DISABLED`…). `IntegrationCenter` log tên lỗi khi CHECK lỗi chung (`PROVIDER_REQUEST_FAILED`), không log secret.
- Lỗi `AI_FEATURE_DISABLED` của người dùng: cấu hình ở tài khoản chủ nhà #1 chưa tick FAQ/Gợi ý và `monthlyLimit=0`. Owner demo #21 đã cấu hình đầy đủ (dùng chung key của chủ dự án, chỉ trên máy local).

- Đã thử `generateContent` với 15 model Flash (2.5 → 3.8, gồm `gemini-3.6-flash`): **tất cả 403 "free tier not available for this project"** → chặn theo project, đổi model không giải quyết. Owner #21 đặt model `gemini-3.6-flash` (CHECK `AI_MODEL_VERIFIED`).

- ✅ **AI chạy thật (2026-11-28 21:5x):** key mới ở project có free tier, owner #21, `gemini-3.6-flash` → `AI_GENERATION_COMPLETED`, câu trả lời đầy đủ.
- Model Gemini 3.x có "suy nghĩ" chiếm `maxOutputTokens` (366/384) → câu trả lời bị cắt. Backend gửi `maxOutputTokens=1024` + `thinkingConfig.thinkingBudget=0` (đã thử OK với 3-flash-preview, 3.5-flash, 3.6-flash). `gemini-2.5-flash*` trả 404 "no longer available to new users" → mã `AI_MODEL_NOT_AVAILABLE`; 503 quá tải → `AI_PROVIDER_BUSY`. Nhánh OpenAI chưa đổi (vẫn 384 token) — cần kiểm lại nếu dùng model reasoning.

- `AI_PROVIDER_UNAVAILABLE` sau đúng 15 giây = Gemini quá tải (3.6/3.5-flash trả 503 "high demand" hoặc treo); `gemini-3-flash-preview` vẫn trả lời ~3s. Là sự cố tạm thời phía Google, thử lại hoặc đổi model.

## Web Push (2026-11-28)
- Owner #21: đã tạo VAPID (`POST /api/owner/integrations/WEB_PUSH/keys`, subject `mailto:owner@smarthome.vn`), bật kênh; CHECK `VAPID_VALID_NO_DELIVERY_EVIDENCE` (khóa hợp lệ, chưa có trình duyệt đăng ký).
- Đăng ký: biểu tượng chuông → "Bật thông báo trình duyệt" → cho phép. Gửi thử: Trung tâm tích hợp → Web Push → Cấu hình → Gửi thử (gửi cho chính chủ nhà). Endpoint chỉ chấp nhận FCM/Mozilla/Apple; localhost là secure context nên dùng được.
- `PUSH_ENDPOINT_NOT_ALLOWED` khi bật trên Edge: Edge dùng Windows Push (`wns2-*.notify.windows.com`), trước chỉ cho FCM/Mozilla/Apple. Đã cho phép đúng dạng `<tên>.notify.windows.com` (test chặn `notify.windows.com.attacker.example`, `evil-notify…`, nhiều cấp, http). Host bị từ chối được log (không log token).
- ✅ **Web Push chạy thật (22:17):** Edge đăng ký `wns2-pn1p.notify.windows.com`; TEST_SEND `SENT/PUSH_SERVICE_ACCEPTED` ×2, người dùng nhận được thông báo.
- Nợ kỹ thuật: `components/shared/web-push-preferences.tsx` gọi `services/web-push.service.ts` trực tiếp (chưa qua hook).

## VNPAY / MoMo (2026-11-28)
- **MoMo bị chặn theo mạng (2026-11-28):** mọi tên miền MoMo (`test-payment`, `business`, `developers`.momo.vn) trả nginx 403 cho IP FPT Telecom Hà Nội của máy dev, **cả từ trình duyệt** → không phải lỗi code/khóa. Cần mạng khác (4G) cho cả bước đăng ký lẫn backend gọi API tạo phiên.
- **MoMo:** sandbox `test-payment.momo.vn` trả **nginx 403 cho mọi request** từ mạng local (cả GET trang chủ) với cả 2 bộ khóa test công khai → cần tài khoản merchant MoMo Business đã đăng ký/được cấp phép. Code tạo phiên + ký HMAC đã chạy tới bước gọi MoMo. Owner #21: metadata MoMo giữ lại nhưng `momoEnabled=false`, provider `MANUAL`; `.env` có khóa test công khai `INTEGRATION_21_PAYMENT_MOMO_*` (không phải bí mật).
- ✅ **VNPAY sandbox chạy thật (2026-11-28 23:21):** merchant TMN `7SZ0JMHO` (đăng ký trên `sandbox.vnpaytest.vn`, dùng được cả `sandbox.vnpayment.vn` mà code đang gọi). Owner #21: provider VNPAY, Return `http://localhost:3000/tenant/payment-return`, IPN qua Cloudflare quick tunnel; Hash Secret ở `.env` `INTEGRATION_21_PAYMENT_VNPAY_HASH_KEY`. Thẻ test NCB → phiên #10 `PENDING→TEST_SUCCEEDED` (`VNPAY_00`, actor NULL = IPN); hóa đơn không đổi, `payments`=0 (đúng thiết kế TEST).
- Mỗi hóa đơn chỉ 1 phiên đang chờ (`GATEWAY_PAYMENT_ALREADY_PENDING`); hủy bằng `POST /api/tenant/gateway-sessions/{id}/cancel`.
- **Tunnel đã tắt** sau khi thử xong (không để backend local mở ra Internet). Chạy lại khi cần thử VNPAY: `"C:Program Files (x86)cloudflaredcloudflared.exe" tunnel --url http://localhost:8080` → lấy URL `*.trycloudflare.com` → cập nhật IPN URL trong Trung tâm tích hợp và trang merchant VNPAY.
- Quick tunnel đổi URL mỗi lần chạy lại → phải sửa IPN URL ở trang merchant VNPAY; muốn cố định cần named tunnel + tên miền.
- **IPN** (MoMo/VNPAY báo kết quả về server) cần URL HTTPS công khai, ví dụ Cloudflare Tunnel (`cloudflared` chưa cài). Mở tunnel = đưa backend local ra Internet → chỉ làm khi người dùng đồng ý, dùng tài khoản demo khác mật khẩu mặc định.
- `GatewayPayments` nay log lý do khi tạo phiên lỗi (`Gateway {provider} create failed: {mã/loại lỗi}`), không log khóa/chữ ký.

## AI gợi ý phân loại sửa chữa (2026-11-28)
- `POST /api/tenant/maintenance/ai-suggestion` (người thuê, phòng đang thuê) → `MaintenanceTriageAi` dùng cấu hình AI của chủ nhà sở hữu phòng; cần cờ `maintenanceTriageEnabled` (ô tick trong Trung tâm tích hợp → AI). Chỉ gợi ý, người thuê bấm "Áp dụng" ở bước 3 form tạo yêu cầu.
- An toàn: chặn SĐT/email/giấy tờ + bắt tick đồng ý; chỉ gửi tiêu đề + mô tả (≤2000 ký tự); kết quả phải thuộc đúng danh sách mã của form; URGENT luôn bật "nguy cơ an toàn"; 20 lượt/người thuê/ngày; tính chung hạn mức tháng với gợi ý nội dung (`AI_GENERATE`).
- Model: `gemini-3-flash-preview` ổn định; `gemini-3.6-flash` hay quá tải (503/429); `gemini-3.5-flash-lite` trả 400 với `thinkingBudget=0`/JSON mode — tránh dùng.

## AI giải thích bất thường điện nước (2026-11-29)
- Phát hiện vẫn theo quy tắc nhà trọ (bằng 0 khi bật `utility_warn_zero`, hoặc > `utility_high_usage_multiplier` lần kỳ trước đã chốt). Backend tính lại quy tắc, chỉ cho gọi AI khi dòng đang bị cảnh báo (`AI_NO_ACTIVE_WARNING`).
- `GET|POST /api/{admin|accountant}/monthly-billing/workspace/ai-availability|ai-explanation`; quyền theo `scope()` của màn điện nước; cờ `anomalyEnabled`. Chỉ gửi số liệu (loại, lượng kỳ này, ≤6 kỳ trước, quy tắc) — không tên/phòng/người thuê. 50 lượt/người/ngày; hạn mức tháng chung mọi thao tác `AI_*`.
- Phần dùng chung AI: `service/integration/AiOperations.java` (gọi provider JSON, chống trùng, hạn mức, mã lỗi). Tính năng AI mới nên dùng lại class này.
- Dữ liệu thử: đã thêm `utility_readings` CONFIRMED kỳ 2026-10 cho hợp đồng #2 (điện 95, nước 4).

## MoMo mô phỏng để demo (2026-11-29, quyết định người dùng)
- Không gọi MoMo thật. Cổng `SIMULATED` (giả lập có sẵn: chỉ ở profile `local` + `PAYMENT_SIMULATION_ENABLED=true`, prod luôn chặn) được hiển thị thành **"MoMo (mô phỏng)"**: giao diện ví MoMo (QR minh họa không quét được, nút Xác nhận / Ví không đủ số dư / Hủy trên ví), ghi rõ MÔ PHỎNG · DEMO.
- Backend không đổi: giao dịch lưu TEST (`TEST_SUCCEEDED`), không ghi `payments`, công nợ giữ nguyên (đã kiểm: hóa đơn #2 vẫn 4.150.000).
- `gateway-payment-panel.tsx` chuyển sang `services/tenant-gateway.service.ts` + `hooks/use-tenant-gateway.ts` (hết gọi apiClient trực tiếp); test `scripts/gateway-payment-ui.test.cjs` 7/7.
- Code MoMo thật (sandbox/production) vẫn giữ nguyên để bật khi có merchant + mạng không bị chặn.

## MoMo sandbox bằng khóa test công khai (2026-11-29)
- Trên mạng **4G VNPT**, backend tạo được phiên MoMo sandbox (`test-payment.momo.vn`, phiên #14 PENDING, có payUrl) với bộ khóa test công khai trong repo mẫu của MoMo: `partnerCode=MOMO` (đã có ở `.env` `INTEGRATION_21_PAYMENT_MOMO_*`). Mạng FPT vẫn bị 403.
- `momoRequestType` (Trung tâm tích hợp → Thanh toán): `captureWallet` (QR, cần app MoMo Test) · **`payWithATM`** (thẻ ATM test qua Napas, KHÔNG cần app) · `payWithMethod`. Owner #21 đang dùng `payWithATM`; phiên #15 tạo OK (`test-payment.momo.vn/v2/gateway/pay`).
- Thẻ ATM test (trang test-instructions của MoMo, khớp tài liệu Napas của Adyen): `9704 0000 0000 0018` NGUYEN VAN A 03/07 + OTP = thành công; `…0026` khóa, `…0034` không đủ số dư, `…0042` vượt hạn mức. developers.momo.vn chặn 403 cả 4G lẫn công cụ fetch.
- ✅ Bằng chứng tích hợp: backend tạo phiên MoMo sandbox `captureWallet` được MoMo chấp nhận chữ ký, trả payUrl hiển thị **QR thật** trên `test-payment.momo.vn` (2026-11-29).
- ❌ Chưa thanh toán trọn vòng: link tải app MoMo Test `https://test-payment.momo.vn/download/` (theo tài liệu Adyen) trả **404**; trang developers bị 403; thẻ ATM test `…0018` bị Napas sandbox từ chối "do nhà phát hành". App UAT có vẻ chỉ cấp cho đối tác đã đăng ký. Không cài APK ví từ nguồn lạ.
- Demo: dùng **VNPAY sandbox** (đã chạy trọn vòng + IPN) cho cổng thật và **MoMo (mô phỏng)** cho phần MoMo.
- Quét QR sandbox cần **app MoMo bản test (UAT)**, không dùng app MoMo thật. IPN cần tunnel (`cloudflared`) — người dùng tự chạy vì Claude Code không được phép.

## Tài khoản demo theo vai trò & kiểm thử AI (2026-11-29)
| Vai trò | Email (mật khẩu demo chung) | AI dùng được |
|---|---|---|
| OWNER | owner@smarthome.vn | Gợi ý nội dung · Giải thích điện nước |
| MANAGER | manager@smarthome.vn (FINANCE_READ ở SH-CG-01, SH-TX-01) | Giải thích điện nước |
| ACCOUNTANT | accountant@smarthome.vn (giao SH-CG-01) | Giải thích điện nước (API; cổng kế toán chưa có màn hình) |
| TENANT | tenant@smarthome.vn (phòng P101) | Gợi ý phân loại sửa chữa |
| TECHNICIAN | technician@smarthome.vn | Không có AI (đã kiểm bị chặn 403) |
- `admin@smarthome.vn` trong seed **không đăng nhập được**: `RoleCode` chỉ có OWNER/MANAGER/ACCOUNTANT/TECHNICIAN/TENANT.
- Sửa dữ liệu demo theo quy tắc `exclusiveStaff`: bỏ vai trò `STAFF` thừa; bỏ liên kết nhân sự demo với chủ nhà #1 (seed đã sửa tương ứng). Quyền demo cấp qua `PUT /api/owner/accounts/{id}/assignments`.
- Hướng dẫn kiểm thử thủ công từng vai trò: [docs/qa/HUONG_DAN_KIEM_THU_AI.md](../../qa/HUONG_DAN_KIEM_THU_AI.md). Màn Điện nước cần nhận phòng + công tơ + mốc bàn giao — seed (mục 8b) đã dựng cho P101: tháng trước điện 95/nước 4, tháng này điện 405/nước 0 → 2 cảnh báo. Seed chạy lại nhiều lần không sinh trùng.
- Chạy: `$env:SMOKE_DEMO_PASSWORD=...; node scripts/smoke-ai-roles.mjs` → 14/14 ✅ (2026-11-29). Tốn ~5 lượt AI/lần.
- **Gemini free tier: 20 lượt/ngày cho MỖI model** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`). 3.6-flash và 3.5-flash đã hết hôm nay → owner #21 chuyển sang `gemini-3-flash-preview`. Trước buổi demo tránh chạy thử quá nhiều.

## AI ổn định: chuỗi dự phòng + OpenRouter (2026-11-29)
- `AiOperations.call`: thử lần lượt **model chính → `fallbackModels` (≤3, cùng nhà cung cấp) → `openrouterModel`** (chỉ khi có secret `OPENROUTER_API_KEY`). Chuyển đích khi lỗi tạm thời/hết lượt/model ngừng/key-billing; key/billing sai bỏ qua cả nhà cung cấp đó. Tổng ≤22s, mỗi lần ≤12s.
- Cooldown: 429 → bỏ qua model theo `retryDelay` Google báo (mặc định 60s, tối đa 1 ngày); 503 → 20s. Lưu trong bộ nhớ (mất khi khởi động lại backend).
- Kết quả có `mode` = đích đã trả lời (vd `GEMINI:gemini-3-flash-preview`, `OPENROUTER:…:free`), hiện "Trả lời bởi …" trên UI.
- Cả 3 tính năng (gợi ý nội dung, phân loại sửa chữa, giải thích điện nước) dùng chung. Provider chính có thể là `OPENROUTER` (dùng `API_KEY`); CHECK gọi `GET openrouter.ai/api/v1/key`.
- Owner #21 hiện: model `gemini-3.6-flash`, dự phòng `gemini-3-flash-preview, gemini-3.5-flash`, OpenRouter `baidu/ernie-5.5-flash-preview:free, nvidia/nemotron-3.5-lightning:free, google/gemma-4-31b-it:free` (key gói free, credit limit 0).
- OpenRouter free (2026-11-29): chỉ 10 model `:free`; Gemma hay "rate-limited upstream" (429); Nemotron là model suy nghĩ → gửi `reasoning.enabled=false` (0,7s, nếu không thì content trống/finish=length). Kiểm thật: Gemini hỏng → cả 3 tính năng do ERNIE trả lời 1–2s.

## Cạm bẫy môi trường đã gặp
- Build Maven tăng dần sau khi sửa file Java nén 1 dòng có thể để lại class cũ → lỗi 500 `ServletException`; dùng `mvnw clean package` trước khi chạy jar.
- Frontend `format:check` lỗi hàng loạt do CRLF (`core.autocrlf=true`) vs Prettier `endOfLine: lf` — có từ trước, chặn hook pre-commit.
- Giả lập thanh toán chỉ đọc `PAYMENT_SIMULATION_ENABLED` ở profile `local`; chạy jar mặc định là `dev` → phải thêm `--spring.profiles.active=local`.
- Hóa đơn thiếu `remaining_amount` → `PAYMENT_AMOUNT_INVALID` khi tạo phiên thanh toán.
- `database/seed-local-full.sql`: trigger trên `user_roles` cập nhật `users` nên không được `INSERT … SELECT FROM users`; trigger `finance_invoice_insert` cần `invoices.property_id`; trang tenant lọc theo `invoices.room_id`/`tenant_id`. Đã sửa seed theo cả 3 điểm.
- Backend chạy bằng jar cần JDK 21: máy có sẵn `C:\Program Files\Android\Android Studio\jbr` (Java trong PATH là 17).
