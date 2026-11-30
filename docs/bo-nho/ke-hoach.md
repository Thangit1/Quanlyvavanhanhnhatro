# Kế hoạch: Công cụ kiểm tra API tích hợp (Email · Thanh toán · AI)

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

## Chạy local (2026-11-30)
- [x] Kiểm tra môi trường → README, MySQL → MySQL80 chạy cổng 3306; Java 21 và node_modules sẵn có.
- [ ] Khởi động backend và frontend → tiến trình local → cổng 8080 và 3000 hoạt động.
- [ ] Kiểm tra HTTP và ghi bộ nhớ → dang-lam.md → health và login trả 200.

- [x] Khởi động backend và frontend: Spring Boot PID 8128, Next.js cổng 3000.
- [x] Kiểm tra HTTP: /api/v1/health, /login và /api/backend/v1/health đều 200. Kho khóa tích hợp tạm tắt bằng tham số tiến trình vì INTEGRATION_MASTER_KEY trong .env sai Base64; không sửa .env.

## Đặt lại mật khẩu local 2026-11-30 (người dùng đồng ý)
- [x] Kiểm tra tài khoản và luồng reset → User, PasswordRecoveryService → xác định id=3 OWNER, BCrypt, thu hồi phiên khi đổi mật khẩu.
- [ ] Đặt mật khẩu tạm đúng tài khoản → database local → cập nhật một tài khoản, bỏ khóa và thu hồi phiên cũ.
- [ ] Kiểm chứng đăng nhập qua proxy → API frontend → HTTP 200 đúng OWNER; ghi bộ nhớ không lưu mật khẩu.

- [x] Đặt mật khẩu tạm cho duy nhất user id=3: BCrypt, yêu cầu đổi khi đăng nhập, hạn 24 giờ; thu hồi refresh/reset token cũ và xóa khóa tạm.
- [x] Login thật qua http://localhost:3000/api/backend/auth/login trả HTTP 200, response xác nhận OWNER. Không lưu mật khẩu vào tài liệu.

## Cấu hình demo localhost 2026-11-30
- [x] Đối chiếu .env.example và hiện trạng → .env, .env.local, DB → phát hiện cookie HTTPS/link Vercel và master key sai định dạng; người dùng chọn localhost.
- [ ] Sao lưu và cấu hình local → .env, boarding-house-frontend/.env.local → DB giữ nguyên, khóa hợp lệ, cookie Lax HTTP và proxy localhost.
- [ ] Chuẩn bị lệnh chạy lại → scripts/start-local-demo.ps1 → khởi động local profile, log riêng, không in secret.
- [ ] Build và kiểm chứng → backend/frontend và docs/bo-nho → health, login/refresh, kho secret hoạt động; ghi rõ phần SMTP/AI chưa nghiệm thu.
- [x] Sao lưu/cấu hình local: .env và .env.local; khóa hợp lệ, cookie Lax HTTP, link/CORS/proxy localhost; giữ DB/SMTP và mật khẩu người dùng.
- [x] Lệnh chạy scripts/start-local-demo.ps1: đã khởi động thành công và chạy lại không tạo trùng tiến trình; dùng ExecutionPolicy Bypass.
- [x] Kiểm chứng: 11 test auth/cấu hình backend pass, package thành công; frontend lint 0 lỗi/2 warning cũ và build webpack pass; login/owner-dashboard/tenant-home/health HTTP 200, refresh thiếu cookie 401, Origin lạ 403. Đã ghi hạn chế SMTP/AI/Web Push và việc chưa kiểm lại mật khẩu mới của người dùng vào dang-lam.md.

## Cấu hình tích hợp chủ nhà localhost 2026-11-30
- [x] Xác định cấu hình theo owner id=3, Gemini được người dùng chọn, API key còn thiếu; SMTP có sẵn.
- [ ] Cấu hình bằng service ứng dụng → scripts/setup-local-integrations.java → lưu Email/Payment/Gemini và tạo lại Web Push đúng owner, secret mã hóa, giữ mật khẩu đăng nhập.
- [ ] Kiểm tra CHECK và cập nhật trạng thái → integration_configs/operations → SMTP có kết quả thực, thanh toán MANUAL/TEST, VAPID hợp lệ; nêu rõ Gemini thiếu key và Zalo thiếu credential.

- [x] Đã lưu Email/Payment/OpenRouter và tạo lại VAPID bằng service đúng owner id=3; không gửi email/push, không tạo giao dịch.
- [x] CHECK thực tế: SMTP_CONNECTION_AUTHENTICATED; MANUAL_RECONCILIATION_REQUIRED; VAPID_VALID_NO_DELIVERY_EVIDENCE. SELECT DB xác nhận các trạng thái lưu và thời gian kiểm tra.
- [ ] AI thật: chờ người dùng nhập OpenRouter API key vào .env; CHECK hiện CREDENTIAL_OR_CONFIGURATION_MISSING đúng với dữ liệu. Zalo/bank/merchant chưa có thông tin, không tạo thông tin giả.

## Kiểm tra AI OpenRouter 2026-11-30
- [x] Đối chiếu credential và chuyển key hợp lệ từ ô dự phòng sang API_KEY chính bằng service; GET /api/v1/key trả 200 trước khi cập nhật.
- [x] CHECK lưu CONNECTED / AI_MODEL_VERIFIED; sinh thử phát hiện HTTP 403 Key limit exceeded, hạn mức key bằng $0.00.
- [ ] Chờ người dùng sửa hạn mức/credit trên OpenRouter rồi kiểm tra lại sinh nội dung thật; chưa đánh dấu AI hoạt động đầy đủ.

## Google miễn phí theo yêu cầu 2026-11-30
- [x] Xác minh API danh sách model: Google Gemma 4 31B và 26B A4B :free có giá input/output bằng 0.
- [x] Lưu model chính/dự phòng đều free bằng service, đồng bộ .env và utility; CHECK thành công.
- [ ] Sinh nội dung thực tế chưa đạt do upstream_provider_shared_pool HTTP 429; không đánh dấu AI dùng được ổn định. Giữ trả lời dữ liệu dự phòng khi provider lỗi.

## Khắc phục trợ lý AI không trả lời 2026-11-30
- [x] Kiểm tra nhật ký và cấu hình: 9 lượt assistant trong ngày, lỗi quota provider; người dùng cho phép model miễn phí hãng khác làm dự phòng.
- [ ] Thử model miễn phí bằng prompt tương đương ứng dụng → utility/service → có nội dung thực, không chỉ CHECK key.
- [ ] Lưu chuỗi dự phòng chỉ miễn phí → integration_configs và .env → Google chính, dự phòng hoạt động và không route model trả phí.
- [ ] Kiểm chứng luồng AssistantAi với dữ liệu tổng hợp thật và ghi kết quả → dang-lam.md → AI_ASSISTANT_ANSWERED, không dùng RULE_BASED_FALLBACK.

- [x] Thử model tương đương app: NVIDIA Lightning và Super VL miễn phí trả HTTP 200 và nội dung đúng tiếng Việt.
- [x] Lưu/dồng bộ chuỗi model Google chính và 3 model dự phòng; mọi model có giá input/output=0, giữ secret và hạn mức tài khoản.
- [x] AssistantAi fixture thật gọi provider: AI_ASSISTANT_ANSWERED đúng 2 phòng trống giả lập, dùng NVIDIA Lightning.
- [x] Sau phép rõ ràng của người dùng, AssistantAi với aggregate thực tế owner id=3: AI_ASSISTANT_ANSWERED, đúng 3 phòng trống qua Google :free. Ghi bộ nhớ, proxy health 200; không dùng fallback theo quy tắc trong phép thử thành công.

## Kiểm thử theo yêu cầu báo kết quả 2026-11-30
- [x] Backend: 24/24 test trợ lý/controller/phân quyền/fallback đạt, không chạy suite MySQL trên DB ứng dụng.
- [x] AI thật: chạy 8 ca, kết quả 7 đạt/1 lỗi nội dung; giữ nguyên toàn bộ câu trả lời và thời gian trong scripts/.demo-local/assistant-report.json và assistant-report.txt.
- [x] Báo phạm vi: 1 aggregate phòng trống thật được phép, 7 fixture giả lập; chưa browser E2E. Ghi nhận lỗi sửa chữa (có 2 nhưng AI nói thiếu dữ liệu), chưa sửa lỗi nội dung này.

## Tạo 5 hóa đơn demo theo yêu cầu 2026-11-30
- [x] Kiểm tra hợp đồng hiện tại: đều PENDING_CONFIRMATION, không đủ để tạo 5 hóa đơn thu tiền; dùng dữ liệu demo tách riêng trong phạm vi owner id=3.
- [ ] Tạo fixture demo có nhãn rõ và 5 hóa đơn tháng hiện tại qua AdminInvoiceService, trong một transaction; không ghi nhận thu tiền.
- [ ] Kiểm chứng 5 hóa đơn ISSUED, dư nợ đúng, quyền thu tiền mở; thử người thuê xem hóa đơn/cổng giả lập rồi ghi bộ nhớ.

- [x] Tạo 5 hóa đơn ISSUED qua service trong 1 transaction, có nhãn DEMO và fixture riêng, không thu tiền.
- [x] Kiểm chứng canRecordPayment=true, paid=0, dư nợ 100k/200k/300k/400k/500k; tổng 1,5 triệu.
- [x] API thật 5 tài khoản TENANT đăng nhập 200, thấy đúng hóa đơn của mình và gateway SIMULATED; đã ghi bộ nhớ và lưu manifest không có secret.

## Bật chuyển khoản/VietQR OCB 2026-11-30
- [x] Người dùng cung cấp ngân hàng/tài khoản/tên chủ tài khoản; tra BIN OCB 970448 từ tài liệu VietQR.
- [ ] Lưu cấu hình qua IntegrationCenter đúng owner id=3, đồng bộ nhóm payments và bật QR.
- [ ] Kiểm tra API người thuê thấy BANK_TRANSFER và lấy được thông tin QR; không thu/chuyển tiền.

- [x] Lưu OCB/BIN 970448/tài khoản/tên được cung cấp qua service đúng owner3; bankTransferEnabled và qrEnabled bật, nhóm payments đồng bộ.
- [x] Kiểm API thật 5 hóa đơn: hiện BANK_TRANSFER, QR bật, thông tin người nhận khớp; kiểm service tạo QR instruction đúng số tiền và SH5, rollback session kiểm tra; không chuyển tiền/ghi thu hay gửi thông tin tài khoản tới dịch vụ ảnh bên ngoài.

## Đăng ký/cấu hình VNPay sandbox theo yêu cầu 2026-11-30
- [x] Kiểm tra form devreg thực tế HTTP 200: cần tên thương hiệu, website, email, IPN URL. Chưa có TMN/hash của owner3.
- [ ] Chuẩn bị callback IPN công khai và Return URL localhost, giữ cấu hình OCB hiện tại.
- [ ] Hoàn tất đăng ký merchant sandbox, lưu TMN/hash đúng chỗ; không in secret.
- [ ] Khởi động lại backend, kiểm VNPay hiện trên hóa đơn và trả kết quả sandbox; TEST không ghi thu tiền thật theo code hiện hành.

- [x] Chuẩn bị Return URL và tunnel IPN-only, thử public IPN HTTP 200/không chữ ký bị từ chối; API khác bị chặn 404.
- [x] Đăng ký form VNPay: người dùng tự CAPTCHA, trang hiển thị đăng ký thành công và yêu cầu kích hoạt email. Chưa có TMN/hash.
- [ ] Chờ người dùng kích hoạt email và điền credential trong .env; sau đó restart backend, kiểm VNPay/card test/IPN. Không đánh dấu thanh toán thành công khi chưa thử.

- [x] Theo yêu cầu đổi email đăng ký VNPay: đã điền lại form bằng email mới qua LOCAL_VNPAY_REGISTRATION_EMAIL, giữ SMTP hệ thống.
- [ ] Người dùng xác nhận CAPTCHA/Đăng ký tài khoản email mới, kích hoạt email rồi cung cấp TMN/hash vào đúng nguồn.

- [x] Trang VNPay xác nhận đăng ký thành công với lần đăng ký email mới; đã kiểm tra trạng thái trực tiếp trong trình duyệt.
- [ ] Kích hoạt email mới và nhận/lưu merchant credential để tiếp tục kiểm thử VNPay.
- [x] Đã có TMN DULXPJMM và owner3 hash trong .env; lưu cấu hình app và khởi động lại backend, health OK.
- [x] Hóa đơn2 hiện VNPay/TEST qua API, checkout mở trang phương thức/thẻ NCB TEST với đúng 200.000đ.
- [x] Giao dịch sandbox #3 nhận IPN thành công TEST_SUCCEEDED/VNPAY_00, payment_id NULL; hóa đơn2 paid0/debt200k, không ghi thu tiền thật. Ghi rõ giới hạn kiểm tra trình duyệt riêng trong dang-lam.md.

## Agent tester kiểm thử tổng thể dự án 2026-11-30
- [x] Người dùng yêu cầu tạo 1 agent tester; đã tạo /root/project_tester, chỉ kiểm thử và báo cáo, không sửa mã/dữ liệu hay gửi email/push/thu tiền.
- [ ] Kiểm thử backend và frontend phù hợp, tách test DB khỏi ứng dụng 3306; ghi rõ pass/fail/skip và không build đè .next đang phục vụ user.
- [ ] Smoke API/role/browser demo theo điều kiện thực tế, không thanh toán/gửi ngoài hệ thống; lưu bằng chứng không secret.
- [ ] Root đối chiếu kết quả và tổng hợp báo cáo, cập nhật dang-lam.md; nêu rõ các phần chưa nghiệm thu.

