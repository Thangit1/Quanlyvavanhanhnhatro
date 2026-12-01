# Kế hoạch: Công cụ kiểm tra API tích hợp (Email · Thanh toán · AI)

## Seed demo tích hợp theo chủ nhà chunha
- [x] Tạo file seed idempotent gắn dữ liệu về `chunha@smarthome.local` — `database/seed-chunha-integrations.sql` — Có 3 tenant test, 1 hợp đồng active, hóa đơn chưa thanh toán, hai kỳ điện nước, yêu cầu sửa chữa urgent; không sửa `integration_configs`/credentials.
- [x] Rà điều kiện schema và cách chạy — đầu file SQL — Chọn owner và phòng trống thuộc đúng owner; chỉ dùng dữ liệu giả và stable email/code.
- [x] Kiểm chứng trên DB local — chạy seed hai lần thành công — cùng contract/invoice/maintenance codes, ba tài khoản không bị nhân đôi.

> Tác vụ lớn (≥ 3 bước) theo quy trình 1000 Giờ. Đánh dấu `[x]` ngay khi xong mỗi bước, kèm bằng chứng.
> Bắt đầu: 2026-11-28.

## Mục tiêu tổng thể
Biết chính xác API tích hợp nào **đã chạy được / chưa chạy được** trên máy local, bằng công cụ chạy lại được nhiều lần, thay vì bấm tay từng API trên Swagger.

## Bối cảnh đã xác minh (2026-11-28)
- Code Email/Thanh toán/AI đã có, nhưng DB local chưa có cấu hình hay lượt thử nào (`integration_configs`, `integration_operations`, `gateway_sessions` đều 0 dòng).
- `INTEGRATION_MASTER_KEY` trong `.env` trống → không lưu được mật khẩu SMTP / API key AI (`SECRET_STORE_NOT_CONFIGURED`).
- Swagger (`/swagger-ui.html`) chưa có nút Authorize → mọi API cần đăng nhập trả 401.
- Đăng nhập ngay trong Swagger (Origin `localhost:8080`) bị `AuthCsrfFilter` chặn — **giữ nguyên**, không nới bảo mật.

## Các bước
- [x] **Bước 1:** Thêm khai báo Bearer JWT cho Swagger → File: `boarding-house-backend/src/main/java/com/thangit/boardinghouse/config/OpenApiConfig.java` → Xong khi: `/api-docs` có `components.securitySchemes.bearerAuth` và Swagger hiện nút Authorize. ✔ `/api-docs` có `bearerAuth` (script báo ✅).
- [x] **Bước 2:** Viết script kiểm tra nhanh → File: `scripts/smoke-integrations.mjs` → Xong khi: chạy với tài khoản local in bảng ✅/⚠️/❌ cho health, đăng nhập, 5 kênh tích hợp, AI suggest, gateway của tenant; không in token/secret; mặc định không gửi email thật. ✔ chạy thật: 4 ✅ · 9 ⚠️ · 0 ❌, exit 0.
- [x] **Bước 3:** Bật kho khóa bí mật local → File: `.env` (đã gitignore) → Xong khi: `secretStoreWritable=true` trong kết quả script; giá trị khóa không xuất hiện trong log/chat. ✔ `secretStoreWritable=true`; `.env` không xuất hiện trong `git status`.
- [x] **Bước 4 (Eval):** `.\mvnw.cmd test` pass; build lại jar, khởi động lại backend, chạy script và lưu kết quả. ✔ `mvnw test`: 1045 test, 0 failure, 2 error **có từ trước** (thiếu `MAIL_USERNAME` cho profile `local`, không liên quan thay đổi); jar build lại + khởi động OK.
- [x] **Bước 5:** Ghi bộ nhớ → `docs/bo-nho/ghi-chu/kiem-tra-tich-hop.md`, `muc-luc.md`, `dang-lam.md`, `CLAUDE.md` (lệnh chạy script). ✔

## Đợt 2 (2026-11-28) — profile `local` & thanh toán giả lập
- [x] **Bước 6:** Profile `local` khởi động khi chưa có Gmail → File: `boarding-house-backend/src/main/resources/application-local.yml` (`${MAIL_USERNAME:}`, `${MAIL_PASSWORD:}`) + cập nhật assertion `LocalProfileConfigurationTest` → Xong khi: `mvnw test` xanh. ✔ 1045 test, 0 failure, 0 error, BUILD SUCCESS.
- [x] **Bước 7:** Chạy backend `--spring.profiles.active=local` → Xong khi: gateway `SIMULATED` xuất hiện. ✔ profiles "local","dev"; script thấy `SIMULATED/TEST`.
- [x] **Bước 8:** Script kiểm tra luồng giả lập trọn vẹn (tạo phiên → SUCCESS → công nợ thật không đổi) → File: `scripts/smoke-integrations.mjs` → Xong khi: 0 ❌. ✔ 6 ✅ · 9 ⚠️ · 0 ❌; DB: `payments`=0, `gateway_sessions`=2 (TEST).
- [x] **Bước 9:** Sửa seed hóa đơn thiếu `subtotal_amount`/`remaining_amount` (gây `PAYMENT_AMOUNT_INVALID`). ✔
- [x] **Bước 10:** Cấu hình EMAIL (trừ App Password) → `.env` `INTEGRATION_TEST_RECIPIENTS` + `PUT /api/owner/integrations/EMAIL` cho owner demo → Xong khi: CHECK chỉ còn báo thiếu `PASSWORD`. Người dùng dán App Password trong UI rồi chạy script với `SMOKE_SEND_TEST_EMAIL`. ✔ `.env`: `INTEGRATION_TEST_RECIPIENTS` + dòng trống `INTEGRATION_21_EMAIL_PASSWORD=`; EMAIL owner demo #21 đã lưu (SMTP Gmail 587 STARTTLS, bật, version 1); script: `CREDENTIAL_OR_CONFIGURATION_MISSING · PASSWORD:thiếu`. **Còn lại cho người dùng:** dán App Password.
- [x] **Bước 11:** Chuyển lời gọi API trong `integration-center.tsx` sang `services/integration.service.ts` + `hooks/use-integrations.ts` → Xong khi: component không import `apiClient`; `npm.cmd run lint` + `build` pass. ✔ component không còn import `apiClient`; `tsc --noEmit` 0 lỗi; `lint` 0 lỗi (2 cảnh báo cũ ở file khác); `build --webpack` exit 0.

## Đợt 4 (2026-11-28) — gỡ chặn commit (phương án a)
- [x] **Bước 12:** `boarding-house-frontend/.gitattributes` (`* text=auto eol=lf`) + `prettier --write .` → Xong khi: `format:check` pass, chỉ đổi khoảng trắng. ✔ "All matched files use Prettier code style!"; 419 file chỉ khác EOL (Git không coi là thay đổi), 69 file có định dạng sai từ trước được format lại.
- [x] **Bước 13 (Eval):** sau khi format: `tsc` 0 lỗi · `lint` 0 lỗi (2 cảnh báo cũ) · `format:check` pass · 54/54 test frontend pass · `build --webpack` exit 0.

## Đợt 5 (2026-11-28) — AI gợi ý phân loại yêu cầu sửa chữa
> Quyết định người dùng: làm "gợi ý phân loại bảo trì" trước; AI chỉ GỢI Ý, người thuê bấm "Áp dụng" mới đổi; không tự gửi.
- [x] **Bước 14:** Backend `service/integration/MaintenanceTriageAi.java` — gọi Gemini/OpenAI theo cấu hình AI của chủ nhà sở hữu phòng, trả {category, priority, safetyRisk, reason} đã kiểm tra thuộc danh sách hợp lệ. Chặn SĐT/email/CCCD + cần tick đồng ý; Idempotency-Key; giới hạn 20 lượt/người thuê/ngày; tính chung hạn mức tháng với AI_GENERATE. → Xong khi: unit test parser + mvnw test xanh. ✔ 6 unit test `MaintenanceTriageAiTest`.
- [x] **Bước 15:** `POST /api/tenant/maintenance/ai-suggestion` (Controller → TenantMaintenanceService kiểm phòng đang thuê → MaintenanceTriageAi); `GET ai-availability` trả đúng theo cấu hình chủ nhà. Cờ mới `maintenanceTriageEnabled` trong cấu hình AI. ✔ mvnw clean package 1051/0/0.
- [x] **Bước 16:** Frontend: types + service + hook; nút "AI gợi ý" ở bước 3 form tạo yêu cầu, hiện đề xuất + lý do + nút "Áp dụng"; ô tick cờ mới trong Trung tâm tích hợp. → Xong khi: tsc/lint/build pass. ✔ tsc/lint 0 lỗi, build OK.
- [x] **Bước 17 (Eval):** gọi thật với tenant demo (phòng P101 của owner #21): mô tả "ổ cắm bốc khói" → ELECTRICAL + HIGH/URGENT + safetyRisk; ca biên: có SĐT → bị chặn; chưa bật cờ → `AI_FEATURE_DISABLED`; phòng không thuê → 403. ✔ (model `gemini-3-flash-preview`, ~1,2s): ổ cắm bốc khói → ELECTRICAL/URGENT/nguy hiểm; vòi nhỏ giọt → WATER/LOW; wifi → INTERNET/MEDIUM. Biên: chưa bật cờ → ẩn nút + `AI_FEATURE_DISABLED`; có SĐT / không đồng ý → `AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED`; phòng không thuê → 403. `gemini-3.6-flash` lúc thử bị Google quá tải (503/429).

## Đợt 6 (2026-11-29) — AI giải thích bất thường điện nước
> Phát hiện bất thường GIỮ NGUYÊN quy tắc hiện có (bằng 0, hoặc > N lần kỳ trước, N theo nhà trọ). AI chỉ giải thích + gợi ý việc cần kiểm tra cho dòng đang bị cảnh báo; không đổi chỉ số/hóa đơn. Dùng cờ `anomalyEnabled` có sẵn.
- [x] **Bước 18:** Tách phần dùng chung AI → `service/integration/AiOperations.java` (gọi Gemini/OpenAI trả JSON, ghi nhật ký/chống trùng, hạn mức tháng tính chung mọi thao tác `AI_*`, chặn dữ liệu cá nhân); `MaintenanceTriageAi` dùng lại, test cũ vẫn xanh. ✔ `MaintenanceTriageAiTest` 6/6 vẫn xanh sau tách; hạn mức tháng dùng `operation LIKE 'AI_%'`.
- [x] **Bước 19:** `UtilityAnomalyAi` + `POST .../monthly-billing/workspace/ai-explanation` & `GET .../ai-availability`: kiểm quyền bằng `scope()` có sẵn; chỉ gửi SỐ (loại, lượng kỳ này, tối đa 6 kỳ trước đã chốt, quy tắc bị kích hoạt) — không tên/phòng/người thuê. Unit test parser. ✔ 5 test `UtilityAnomalyAiTest`; mvnw clean package 1056/0/0.
- [x] **Bước 20:** Frontend: service + hook; nút "AI giải thích" cạnh dòng cảnh báo trong màn điện nước; nhãn cờ trong Trung tâm tích hợp. tsc/lint/build pass. ✔ tsc/lint 0 lỗi, build OK.
- [x] **Bước 21 (Eval):** gọi thật: tăng gấp 4 → giải thích hợp lý; bằng 0 → gợi ý kiểm tra đồng hồ/phòng trống; chưa bật cờ → `AI_FEATURE_DISABLED`; tenant/người ngoài phạm vi → 403. ✔ (gemini-3-flash-preview, ~2s): điện 95→400 → giải thích + 3 nguyên nhân + 3 việc kiểm tra; nước = 0 → gợi ý nhập nhầm/phòng trống/đồng hồ kẹt; điện 150 → 409 `AI_NO_ACTIVE_WARNING`; cờ tắt → `AI_FEATURE_DISABLED`; người thuê → 403; hợp đồng khác nhà trọ → 403.

## Đợt 7 (2026-11-29) — AI ổn định: chuỗi dự phòng + OpenRouter
> Người dùng đồng ý phương án 3 lớp: model chính → model Gemini dự phòng → OpenRouter. Chỉ chuyển khi lỗi tạm thời/hết lượt; tạm bỏ qua model đang hết lượt theo thời gian Google báo.
- [x] **Bước 22:** `AiOperations`: danh sách đích (chính, `fallbackModels`, OpenRouter), cooldown theo model, hạn thời gian tổng ≤ 22s, trả về model đã trả lời; thêm provider `OPENROUTER` (chat/completions) + secret `OPENROUTER_API_KEY`; `readJson` chịu được chữ thừa quanh JSON. → unit test thứ tự dự phòng với HttpClient giả lập. ✔ 5 test `AiOperationsFallbackTest` (thứ tự đích, cooldown, key Gemini sai → OpenRouter, tất cả lỗi, JSON lẫn chữ).
- [x] **Bước 23:** `AiIntegration` (gợi ý nội dung chủ nhà) dùng chung `AiOperations`; CHECK hỗ trợ OPENROUTER. mvnw test xanh. ✔ mvnw clean package 1061/0/0.
- [x] **Bước 24:** Trung tâm tích hợp: provider OPENROUTER, ô Model dự phòng, Model OpenRouter, secret OPENROUTER_API_KEY. tsc/lint/build. ✔ tsc/lint 0 lỗi, build OK.
- [x] **Bước 25 (Eval):** model chính đã hết lượt → tự chuyển Gemini dự phòng; Gemini lỗi → OpenRouter (cần key người dùng); `smoke-ai-roles` xanh. ◐ model chính `gemini-3.6-flash` hết lượt → `GEMINI:gemini-3-flash-preview` trả lời (3,0s; lần 2 bỏ qua thẳng nhờ cooldown 2,3s); smoke-ai-roles 14/14.  OpenRouter: Gemini hỏng → cả 3 tính năng do `OPENROUTER:baidu/ernie-5.5-flash-preview:free` trả lời (1–2s).

## Việc còn lại (theo thứ tự ưu tiên)
> Zalo đã bỏ khỏi phạm vi (2026-11-28, quyết định người dùng); code/DB Zalo giữ nguyên, không kiểm thử.

| # | Việc | Ai làm | Tiêu chí xong |
|---|---|---|---|
| 1 | ~~Dán Gmail App Password~~ ✔ 2026-11-28 20:35 — CHECK `SMTP_CONNECTION_AUTHENTICATED` | Người dùng | ✔ |
| 2 | ~~Gửi thử email thật~~ ✔ `SENT/SMTP_ACCEPTED` — người dùng xác nhận thư trong hộp thư | Người dùng | ✔ (chờ xác nhận Inbox) |
| 3 | ~~Commit theo nhóm~~ ✔ nhánh `feature/integration-smoke-tools`: `296d295`, `6ddda3d`, `4fd006b` (chưa push — người dùng chọn giữ local) | Claude | ✔ |
| 4 | ~~AI Gemini~~ ✔ `gemini-3.6-flash` + key project free tier → `AI_GENERATION_COMPLETED` (owner #21). Tài khoản #1 vẫn dùng key cũ (project bị chặn), chưa tick FAQ/Gợi ý | Người dùng | ✔ |
| 5 | Gộp 2 nguồn cấu hình AI (`app.ai.*`/`AI_API_KEY` cũ và Trung tâm tích hợp) | Claude, cần chốt hướng | Một nguồn duy nhất, test xanh |
| 6 | ~~VNPAY sandbox~~ ✔. **MoMo: tạm bỏ qua** (quyết định người dùng 2026-11-28; mạng FPT bị MoMo chặn 403). Code MoMo giữ nguyên, chỉ cần điền khóa khi chạy ở mạng/máy chủ khác | — | — |
| 7 | ~~AI phân loại bảo trì~~ ✔ · ~~AI giải thích bất thường điện nước~~ ✔ (đợt 6). Còn: dự báo doanh thu (cần nhiều tháng dữ liệu) | Cần chốt yêu cầu | — |

## Danh sách kiểm thử (chạy lại sau mỗi thay đổi)
1. Backend: `.\mvnw.cmd test` (JDK 21) → 1045 test, 0 failure, 0 error.
2. Frontend: `npx tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run test:auth` (+ các `test:*` khác), `npm.cmd run build -- --webpack`.
3. Tích hợp (backend chạy profile `local`): `node scripts/smoke-integrations.mjs` → 0 ❌; mục tiêu tăng dần số ✅.
4. Thủ công trên UI: owner → Cài đặt → Tích hợp (CHECK/TEST_SEND từng kênh); tenant → Hóa đơn → thanh toán giả lập; Swagger `/swagger-ui.html` → Authorize.

## Trợ lý AI hỏi đáp theo vai trò (2026-11-29)
Tóm tắt: khung chat cho người thuê/chủ nhà/quản lý; backend gom dữ liệu đã kiểm quyền (TenantHomeService, DashboardService + giá phòng, bảng dịch vụ) → AiOperations (dự phòng Gemini→OpenRouter). Chỉ đọc, không gửi tên/SĐT/email cho AI.
- [x] B1 Backend: AssistantRepository, AssistantService(+Impl), AssistantAi, AssistantController `/api/assistant`, cờ `assistantEnabled` → Tiêu chí: compile + unit test phạm vi/prompt — ✅ 17 test mới, toàn bộ 1077 test xanh; thêm AssistantRules (chế độ quy tắc + lùi khi AI lỗi)
- [x] B2 Frontend: assistant.service.ts → use-assistant.ts → AssistantChat dùng chung; gắn vào trang người thuê (thay nút giữ chỗ) + chủ nhà/quản lý; checkbox trong Trung tâm tích hợp → Tiêu chí: lint + build — ✅ lint 0 lỗi, tsc, build OK; ảnh chụp khung chat người thuê + chủ nhà
- [x] B3 Kiểm thử thật 3 vai trò + smoke-ai-roles + tài liệu → Tiêu chí: trả lời đúng số liệu seed, người thuê không thấy phòng khác — ✅ smoke-assistant.mjs: 10/10 câu đạt ở cả chế độ quy tắc và AI (OpenRouter khi Gemini hết lượt), kế toán/kỹ thuật viên 403
