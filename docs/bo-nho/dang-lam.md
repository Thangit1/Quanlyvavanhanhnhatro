# Giấy nhớ việc đang làm (`docs/bo-nho/dang-lam.md`)

- **Nhánh hiện tại:** `feature/integration-smoke-tools` (commit mới nhất xem `git log`) — **chưa push được**: tài khoản GitHub `DNTt30` không có quyền ghi vào `Thangit1/Quanlyvavanhanhnhatro` (403). Cần chủ repo thêm collaborator, hoặc fork rồi tạo PR từ fork.
- **Cập nhật lần cuối:** `2026-11-28`

## 1. Việc vừa hoàn thành

- **Đợt 22: `scripts/demo-tunnel.ps1`** — chạy demo cho người ngoài test: mở cửa sổ riêng cho cloudflared (tự đọc link), MySQL, backend (FRONTEND_URL theo link, -Xmx512m), frontend (AUTH_PROXY_ALLOWED_ORIGINS). Chạy trong cửa sổ của người dùng nên Claude Code không tự tắt khi thiếu RAM. Tham số: -Url (đã có tunnel), -NoTunnel, -Build. File lưu UTF-8 có BOM (PowerShell 5.1). Link quick tunnel hết hạn khi máy tắt/ngủ → chạy lại script để lấy link mới.

- **2026-11-29 (đợt 20): Sửa lỗi từ đợt QA bằng agent** — seed: hồ sơ kế toán + giao SH-CG-01, bản ghi cư trú người thuê demo, contract_services không nhân đôi khi chạy lại (đã áp vào DB local); backend: thiếu header → 400 `IDEMPOTENCY_KEY_REQUIRED` thay vì 500, thông báo khóa idempotency rõ ràng, trợ lý AI lấy tổng theo hóa đơn và ghi rõ số ước tính; frontend: bảng giao dịch không tràn ngang mobile, nhãn ISSUED/SUBMITTED, trang chủ người thuê hiện "Quá hạn". Kiểm chứng: 1080 test backend, 38 test frontend, đo lại trên app thật (kế toán 200, người ở cùng 200, chủ nhà thấy 1 người thuê, /admin/invoices mobile 390=390).
- **Đợt 21:** đã sửa nốt các lỗi QA mức Thấp — thông báo/sổ cọc của người khác trả 404 (không lộ id), RoleGate ở app/admin|owner|manager/layout.tsx chặn sai vai trò trước khi trang gọi API, ẩn bộ lọc công ty/nhà trọ ở thông báo người thuê, nút Đăng xuất kế toán không đè menu, chú thích tỷ lệ lấp đầy đúng công thức, test *-browser dùng thư mục tạm thay D:/DATN (biến BROWSER_TEST_ARTIFACTS). Test trình duyệt cần frontend build trỏ thẳng http://localhost:8080/api (chúng chặn request tới 8080), không chạy được với bản build proxy /api/backend dùng cho tunnel.

- **2026-11-29 (đợt 19): Demo cho bạn qua Cloudflare Tunnel** — frontend bản production dùng proxy `/api/backend` (1 tunnel vào cổng 3000). Sửa `lib/backend-proxy.ts`: thêm `AUTH_PROXY_ALLOWED_ORIGINS` (server-only) vì sau tunnel request.url là http nội bộ còn Origin là https công khai → trước đây bị CSRF_REJECTED. Cách chạy: backend đặt `FRONTEND_URL=http://localhost:3000,<link tunnel>` + `FRONTEND_PUBLIC_URL=<link tunnel>`; build frontend với `NEXT_PUBLIC_API_BASE_URL=/api/backend`, start với `AUTH_PROXY_BACKEND_URL=http://localhost:8080/api` + `AUTH_PROXY_ALLOWED_ORIGINS=<link tunnel>`. Máy ~1 GB RAM trống → backend `-Xmx512m`. Kiểm chứng: đăng nhập qua tunnel 200, Origin lạ 403, ảnh chụp trợ lý qua link công khai; test proxy 24/24.

- **2026-11-29 (đợt 18): Trợ lý AI hỏi đáp theo vai trò** — `/api/assistant` (người thuê/chủ nhà/quản lý; kế toán, kỹ thuật viên 403). Dữ liệu lấy qua TenantHomeService/DashboardService + giá phòng, đơn giá hợp đồng (đã lọc quyền); không gửi tên/SĐT/email cho AI. Hai chế độ: quy tắc (`AssistantRules`, mặc định khi chưa bật cờ `assistantEnabled`) và AI (AiOperations, lỗi thì lùi về quy tắc). Khung chat `components/assistant/assistant-chat.tsx` ở trang người thuê + AdminShell. Kiểm chứng: 1077 test backend, smoke-assistant.mjs 10/10, ảnh chụp thật.

- **2026-11-29 (đợt 17): Sửa giao diện khách thuê** — Tổng quan & Kết quả thanh toán dùng `TenantShell` qua `layout.tsx` như mọi trang khác (trước: Tổng quan tự dựng khung hẹp `max-w-7xl` + menu 220px riêng); thêm `grid-cols-1` cho 35 lưới responsive (Tổng quan bị tràn ngang 431px trên điện thoại); bỏ nền ghi cứng `#e7eef8` ở Người ở cùng. Đo bằng Chrome headless: nội dung Tổng quan/Hóa đơn cùng bắt đầu x=256px; mobile 390px không tràn.

- **2026-11-29 (đợt 16): MoMo mô phỏng** cho demo trên nền giả lập TEST; panel thanh toán người thuê theo luồng hook → service.

- **2026-11-29 (đợt 15): AI giải thích bất thường điện nước** + tách `AiOperations` dùng chung; 9 ca kiểm thử thật đạt. Đã gỡ LDPlayer (ổ D: còn ~28 GB). Docker Desktop không khởi động (báo thiếu ảo hóa) — dự án không cần Docker.

- **2026-11-28 (đợt 14):** MoMo tạm bỏ qua (quyết định người dùng). Đã tắt Cloudflare tunnel.

- **2026-11-28 (đợt 13): VNPAY sandbox chạy thật** — thẻ test NCB, IPN về qua Cloudflare quick tunnel (`cloudflared` đã cài qua winget). Tunnel tạm thời: mở backend ra Internet khi đang chạy.

- **2026-11-28 (đợt 12): AI gợi ý phân loại yêu cầu sửa chữa** — backend + frontend + 6 unit test; kiểm thử thật đạt 3 ca chính + 4 ca biên. VNPAY/MoMo chờ người dùng đăng ký merchant; push chờ quyền repo.

- **2026-11-28 (đợt 11): Web Push chạy thật** trên Edge (owner #21) sau khi cho phép endpoint `*.notify.windows.com`. Còn lại: VNPAY/MoMo sandbox, AI cho bảo trì/dự báo, push nhánh + PR.

- **2026-11-28: Bỏ Zalo khỏi phạm vi việc cần làm** (quyết định người dùng). Code/DB Zalo giữ nguyên; script kiểm tra không còn CHECK ZALO.

- **2026-11-28 (đợt 10): AI chạy thật** — `gemini-3.6-flash`, sửa câu trả lời bị cắt (tắt thinking, 1024 token), thêm `AI_MODEL_NOT_AVAILABLE`/`AI_PROVIDER_BUSY`. Script tích hợp nên đạt thêm ✅ AI.

- **2026-11-28 (đợt 9): AI Gemini** — xác định nguyên nhân: Google yêu cầu bật billing cho project của key (không phải lỗi code/key). Thêm mã `AI_BILLING_REQUIRED`/`AI_QUOTA_EXCEEDED`, gợi ý lỗi AI trên UI, log chẩn đoán an toàn. mvnw test 1045/0/0.

- **2026-11-28 (đợt 8):** viết lại [.env.example](../../.env.example) tiếng Việt, chia 7 mục [BẮT BUỘC]/[TÙY CHỌN], hướng dẫn tạo App Password + master key cho người dùng máy khác; giữ đủ mọi biến cũ, không chứa secret. Mặc định mới: `PASSWORD_RECOVERY_ENABLED=true`, `PAYMENT_SIMULATION_ENABLED=true` (thiếu Gmail thì quên mật khẩu trả 503 `PASSWORD_RECOVERY_UNAVAILABLE`, không âm thầm). Lưu ý: `.env` local vẫn dùng `JWT_SECRET` mẫu — phải đổi khi deploy.

- **2026-11-28 (đợt 7): Quên mật khẩu** — bật recovery + SMTP hệ thống trong `.env`; thư reset gửi `SENT/SMTP_ACCEPTED`; 2 ca biên đạt. Người dùng đã đặt lại mật khẩu + đăng nhập thành công → **đạt end-to-end**.

- **2026-11-28 (đợt 6): Email hoạt động.** Owner demo #21: CHECK `SMTP_CONNECTION_AUTHENTICATED`, TEST_SEND `SENT/SMTP_ACCEPTED`. Script: **7 ✅ · 8 ⚠️ · 0 ❌**. Ô PASSWORD Email tự bỏ dấu cách. Frontend dev đang chạy `:3000`, backend `local` `:8080`, MySQL `:3306` (chạy tay qua `mysqld --defaults-file=D:mysql8my.ini`).

- **2026-11-28 (đợt 5):** sửa UI Trung tâm tích hợp hiển thị kết quả ngay trong form; bật lại EMAIL owner #21. Kết quả hiện tại: `SMTP_AUTH_FAILED` → **chờ người dùng tạo lại Gmail App Password**. MySQL local đã được khởi động lại.

- **2026-11-28 (đợt 4):** gỡ chặn commit — `boarding-house-frontend/.gitattributes` (LF) + Prettier toàn frontend (69 file định dạng lại, chỉ khoảng trắng). Kiểm chứng: tsc/lint 0 lỗi, format:check pass, 54/54 test, build OK. Danh sách việc còn lại + checklist kiểm thử: [ke-hoach.md](ke-hoach.md#việc-còn-lại-theo-thứ-tự-ưu-tiên).

- **2026-11-28 (đợt 3):** EMAIL của owner demo #21 đã cấu hình + bật (chỉ thiếu App Password); `.env` có `INTEGRATION_TEST_RECIPIENTS`. `integration-center.tsx` chuyển sang service + hook (tsc, lint 0 lỗi).

- **2026-11-28 (đợt 2) — profile `local` & thanh toán giả lập:** `application-local.yml` không còn bắt buộc Gmail (`mvnw test` 1045/0/0, BUILD SUCCESS); backend đang chạy `--spring.profiles.active=local`; script kiểm tra luồng giả lập trọn vẹn → **6 ✅ · 9 ⚠️ · 0 ❌**, công nợ thật không đổi (`payments`=0). Seed hóa đơn được bổ sung `subtotal_amount`/`remaining_amount`.

- **2026-11-28 — Công cụ kiểm tra API tích hợp** (kế hoạch + bằng chứng: [ke-hoach.md](ke-hoach.md), ghi chú: [kiem-tra-tich-hop.md](ghi-chu/kiem-tra-tich-hop.md)):
  - Swagger có nút Authorize (Bearer JWT) — [OpenApiConfig.java](../../boarding-house-backend/src/main/java/com/thangit/boardinghouse/config/OpenApiConfig.java).
  - Script [scripts/smoke-integrations.mjs](../../scripts/smoke-integrations.mjs): kết quả hiện tại 4 ✅ · 9 ⚠️ · 0 ❌ (5 kênh tích hợp đều chưa cấu hình).
  - `.env` local: sinh `INTEGRATION_MASTER_KEY`, thêm `PAYMENT_SIMULATION_ENABLED=true` (chỉ có tác dụng ở profile `local`).
  - Sửa `database/seed-local-full.sql` (trigger `user_roles`, `invoices.property_id/room_id/tenant_id`) và đã nạp vào DB local: 6 tài khoản demo `@smarthome.vn` / `Password@123`, 1 hợp đồng, 1 hóa đơn.
  - Backend đang chạy lại từ jar mới (JDK 21 của Android Studio, profile `dev`).
- Áp dụng cẩm nang 1000 giờ: thêm quy tắc `ke-hoach.md` + tóm tắt 3 dòng vào [AGENTS.md](../../AGENTS.md), lưu cẩm nang tại [16-bai-hoc-1000-gio-claude.md](ghi-chu/16-bai-hoc-1000-gio-claude.md).

- Khởi chạy thành công toàn bộ hệ thống cục bộ phục vụ test:
  - **Database:** Trích xuất và cấu hình MySQL Server 8.4.9 tại `D:\mysql8` (port 3306, user `root`, pass `change_me`), khởi tạo database `boarding_house_management`.
  - **Backend (Spring Boot 4.1, Java 21):** Chạy JAR tại `boarding-house-backend/target/` trên port 8080, Flyway áp dụng thành công toàn bộ 48 migration (V1–V48, tổng 190 bảng), Swagger UI tại `http://localhost:8080/swagger-ui.html`.
  - **Frontend (Next.js 16, Turbopack):** Cấu hình `.env.local`, chạy dev server trên port 3000 tại `http://localhost:3000`.
- Khởi tạo bộ khung điều phối AI và bộ nhớ 3 ngăn theo quy trình 1000 Giờ (`/init dự án`):
  - [AGENTS.md](../../AGENTS.md) (`< 50` dòng, vai trò sổ tay quy định & mục lục chỉ đường).
  - [CLAUDE.md](../../CLAUDE.md) (trỏ `@AGENTS.md` để đồng bộ đa công cụ AI; ngày `2026-11-28` bổ sung lệnh build/test, cách chạy một test, cổng bật test MySQL và bản đồ code backend/frontend).
  - [muc-luc.md](muc-luc.md) & [kien-truc-va-quy-uoc.md](ghi-chu/kien-truc-va-quy-uoc.md) (tóm tắt kiến trúc, bảo mật, nghiệp vụ và quy ước test đã xác minh).
- Trước đó (theo tài liệu QA ngày `2026-11-25` & `2026-11-26`):
  - Hoàn tất kiểm thử cục bộ Authentication & Password Recovery (Migration `V48`, 26/26 ca backend + 17/17 `test:auth` + Chromium proxy/cookie test): xem [QA_AUTH_RECOVERY_2026-11-26.md](../qa/QA_AUTH_RECOVERY_2026-11-26.md).
  - Cập nhật README và hướng dẫn triển khai: xem [README.md](../../README.md) và [QA_DEPLOY_2026-11-25.md](../qa/QA_DEPLOY_2026-11-25.md).


## Lịch tiếp theo (người dùng chốt 2026-11-29)
- ~~Tự test MoMo thật~~ → **chuyển sang MoMo mô phỏng để demo** (2026-11-29). MoMo thật vẫn cần mạng 4G + merchant MoMo Business khi muốn làm.
- AI còn lại: dự báo doanh thu (để sau); ô `forecastEnabled` hiện chưa có chức năng.

## 2. Việc đang mở / Bước tiếp theo gợi ý

1. **Nghiệm thu triển khai production (khi người dùng yêu cầu):**
   - Chạy migration `V48` và cấu hình biến môi trường thực tế (`FRONTEND_URL`, `FRONTEND_PUBLIC_URL`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=None`, SMTP hệ thống, hoặc proxy `/api/backend` trên Vercel).
   - Kiểm thử gửi email tới mailbox thật (xác nhận inbox/spam, bỏ giới hạn `MAIL_TEST_RECIPIENT` khi lên production) và nghiệm thu phiên trên Safari/Firefox qua HTTPS thật.
2. **Nghiệm thu kênh thanh toán thật (nếu bật):**
   - Cấu hình merchant sandbox/prod cho VNPay/MoMo qua `INTEGRATION_<ownerId>_PAYMENT_*` với IPN URL HTTPS công khai.
3. **Tích hợp Email/Thanh toán/AI (tiếp):** làm mục "Để sau" trong [ke-hoach.md](ke-hoach.md) — tiếp theo: commit theo nhóm trên nhánh mới (khi người dùng yêu cầu); chọn OpenAI/Gemini cho AI; gộp cấu hình AI; VNPAY/MoMo sandbox.

## 3. Khung bàn giao phiên mới (dùng khi hội thoại dài)

```markdown
Mình đang làm [Tên việc], bạn đọc AGENTS.md và docs/bo-nho/dang-lam.md rồi giúp mình làm tiếp nhé.
### Đã xong
- ...
### Còn lại (theo thứ tự)
1. ...
### File liên quan
- ...
### Quyết định đã chốt (kèm lý do)
- ...
```

## Chạy local 2026-11-30
- Frontend production: http://localhost:3000/login; backend local/dev: http://localhost:8080; MySQL80 cổng 3306, schema V48.
- Kiểm chứng thực tế: login, health backend và health qua proxy frontend đều HTTP 200.
- INTEGRATION_MASTER_KEY hiện tại sai Base64. Tạm chạy với --INTEGRATION_MASTER_KEY= (kho khóa tích hợp tắt), giữ nguyên .env. Cần khôi phục khóa gốc hợp lệ để dùng các credential đã mã hóa.


## Kiểm tra đăng nhập 2026-11-30
- Login qua backend và proxy frontend trả 401 cho owner@smarthome.vn; các email demo @smarthome.vn không có trong DB MySQL80 hiện tại (users có 9 dòng). Chưa seed, chưa đổi mật khẩu hay dữ liệu. Chờ xác định tài khoản người dùng đang đăng nhập.
- Health 200 chỉ xác nhận kết nối, chưa xác nhận tài khoản/mật khẩu đăng nhập thành công.


## Gỡ khóa đăng nhập local 2026-11-30
- Xác định chunha@smarthome.local (id=3, OWNER) ACTIVE nhưng failed_login_attempts=5, locked_until=2026-11-30 08:50:59 UTC (15:50:59 giờ Việt Nam). Cấu hình khóa 15 phút sau 5 lần sai.
- Đã xóa khóa tạm đúng user id=3: failed_login_attempts=0, locked_until=NULL; SELECT xác nhận ACTIVE/0/NULL. Không đổi mật khẩu, không sửa tài khoản khác. Chưa xác nhận đăng nhập thành công vì không có mật khẩu của người dùng.


## Đặt lại mật khẩu chủ nhà 2026-11-30
- Người dùng đồng ý đặt mật khẩu tạm cho chunha@smarthome.local. Đã cập nhật đúng id=3, BCrypt, must_change_password=true, initial_password_expires_at sau 24 giờ, security_version tăng và thu hồi phiên/token reset cũ; bỏ khóa tạm.
- Kiểm chứng đăng nhập thực tế qua proxy frontend: HTTP 200, đúng vai trò OWNER. Mật khẩu tạm chỉ gửi trong chat, không ghi vào repo/tài liệu. Người dùng cần đổi mật khẩu sau đăng nhập.

## Cấu hình demo localhost hoàn tất 2026-11-30
- Đã cấu hình .env và boarding-house-frontend/.env.local theo mẫu, sao lưu .env.demo-backup-* (gitignore). Giữ nguyên dữ liệu MySQL80 (9 users, 5 nhà, 7 phòng, 2 hợp đồng, chưa có hóa đơn) và mật khẩu người dùng.
- Link/CORS localhost:3000; cookie Secure=false, SameSite=Lax; frontend proxy /api/backend tới localhost:8080/api; master key Base64 32 byte hợp lệ, không còn tắt vault khi khởi động.
- Chạy lại: powershell -ExecutionPolicy Bypass -File .\scripts\start-local-demo.ps1. Thêm -Build khi build lại (dừng app trước). Log ở scripts/.demo-local; Java 21/local profile; backend/frontend giới hạn heap 512 MB.
- Kiểm chứng: 11 test backend auth/cấu hình pass, package thành công; frontend lint 0 lỗi (2 warning cũ), build webpack thành công. Login, owner/dashboard, tenant/home, health/proxy HTTP 200; refresh thiếu cookie 401, Origin lạ 403, CORS localhost đúng. Script chạy lần đầu và chạy lại thành công.
- Mật khẩu chủ nhà đã được người dùng đổi, must_change_password=0; giữ nguyên. Chưa kiểm lại đăng nhập thực tế bằng mật khẩu mới vì không biết mật khẩu đó.
- Thanh toán giả lập bật; chưa có hóa đơn để thử. SMTP có giá trị, recovery bật nhưng chưa xác thực Gmail hay gửi thư thật; gửi nghiệp vụ hàng loạt tắt. AI thật/cổng thanh toán thật chưa cấu hình và nghiệm thu.
- Khóa mã hóa cũ sai định dạng đã được sao lưu; credential cũ duy nhất là WEB_PUSH/PRIVATE_KEY của owner id=3. Cần tạo lại khóa VAPID và đăng ký lại trình duyệt nếu demo Web Push; chưa xóa credential/subscription cũ.

## Tích hợp chủ nhà demo 2026-11-30
- Người dùng đổi lựa chọn AI từ Gemini trực tiếp sang OpenRouter. Đã cấu hình owner id=3 (chunha@smarthome.local) bằng service ứng dụng qua scripts/LocalIntegrationSetup.java, có TransactionTemplate, validation, mã hóa vault, audit và cài communication rules như luồng UI; không thay mật khẩu.
- EMAIL/SMTP/TEST bật: CHECK thực tế CONNECTED / SMTP_CONNECTION_AUTHENTICATED. Sao chép SMTP hiện có từ .env vào credential mã hóa của owner; chưa gửi email hay xác minh inbox.
- PAYMENT/MANUAL/TEST bật: tiền mặt bật, VNPay/MoMo tắt vì chưa có merchant; CHECK CONFIGURED / MANUAL_RECONCILIATION_REQUIRED. Giả lập local vẫn bật; chưa tạo hóa đơn hay giao dịch, chưa có tài khoản ngân hàng để bật QR/chuyển khoản.
- WEB_PUSH/VAPID/TEST: tạo lại cặp khóa do khóa cũ không giải mã được; CHECK CONFIGURED / VAPID_VALID_NO_DELIVERY_EVIDENCE. Subscription cũ bị vô hiệu theo service chuẩn; người dùng cần chủ động đăng ký lại trình duyệt. Chưa gửi push thật.
- AI/OPENROUTER/TEST: model google/gemini-3.8-flash; các tính năng FAQ, assistant, gợi ý, bảo trì, bất thường bật; monthlyLimit=100. CHECK NOT_CONFIGURED / CREDENTIAL_OR_CONFIGURATION_MISSING vì chưa có API key; chưa gọi sinh nội dung hay tốn credit.
- Đã thêm INTEGRATION_3_AI_API_KEY= (trống), INTEGRATION_3_AI_PROVIDER=OPENROUTER và INTEGRATION_3_AI_MODEL=google/gemini-3.8-flash vào .env. Người dùng cần dán OpenRouter key tại file này rồi chạy: powershell -ExecutionPolicy Bypass -File .\scripts\setup-local-integrations.ps1. Utility đọc .env trực tiếp và ghi secret vào vault, không cần đổi mật khẩu đăng nhập hay khởi động lại backend để app đọc credential DB.
- Zalo giữ nguyên, chưa cấu hình vì thiếu OA/app/token/template đã được duyệt. Model OpenRouter đã đối chiếu https://openrouter.ai/google/gemini-3.8-flash; routing/limits theo tài liệu chính thức. Không hứa ổn định tuyệt đối hay miễn phí.

## Xác minh OpenRouter 2026-11-30
- Người dùng đã nhập key trên UI vào vault DB; .env scoped key vẫn trống. Phát hiện API_KEY chính không đúng loại, trong khi OPENROUTER_API_KEY dự phòng là key OpenRouter. Xác thực key dự phòng với /api/v1/key HTTP 200 trước khi chép bằng IntegrationCenter.save vào API_KEY chính, giữ cấu hình model/tính năng hiện tại.
- CHECK thực tế sau sửa: CONNECTED / AI_MODEL_VERIFIED; trạng thái và last_checked_at đã lưu vào integration_configs.
- Sinh nội dung thật vẫn thất bại. Chẩn đoán response OpenRouter /chat/completions HTTP 403: Key limit exceeded (total limit), $0.00 of $0.00 used, does not reset. Key có hạn mức tổng bằng 0; không phải sai mật khẩu ứng dụng, cũng chưa chứng minh AI dùng được. Backend hiện quy 403 thành AI_AUTH_REJECTED nên mã app chưa phân biệt trường hợp budget này.
- Cần người dùng chỉnh hạn mức key trong tài khoản OpenRouter và bảo đảm có credit rồi thử lại. Không tự nâng hạn mức hay nạp tiền.
- Utility hỗ trợ -CheckAi (không thay cấu hình), -RepairOpenRouterKey (xác thực trước khi chép khóa dự phòng sang chính), -TestAiGeneration (một yêu cầu ngắn, có ghi nhận hạn mức/audit qua AiIntegration). Không in khóa/token.

## OpenRouter sau khi tăng hạn mức key lên $1 (2026-11-30)
- Người dùng cung cấp trạng thái key: total limit $1, Reset N/A. Đã CHECK lại CONNECTED / AI_MODEL_VERIFIED nhưng sinh câu thử chưa thành công (AI_PROVIDER_REJECTED).
- Đọc GET /api/v1/credits thực tế HTTP 200: total_credits=0, total_usage=0. Hạn mức key $1 không cấp credit; tài khoản chưa có số dư để dùng model trả phí hiện tại.
- Chưa nạp tiền, chưa chỉnh Auto top-up, chưa đổi sang model miễn phí. Utility -CheckAi nay chỉ đọc thêm tổng credit/usage (không in secret).

## Đối chiếu câu trả lời trợ lý 2026-11-30
- Nhật ký AI_ASSISTANT gần nhất của owner id=3 lỗi AI_PROVIDER_REJECTED; AssistantServiceImpl trả RULE_BASED_FALLBACK và dữ liệu tổng quan có sẵn khi provider lỗi.
- Kiểm tra lại OpenRouter /credits HTTP 200: total_credits=0, total_usage=0; CHECK xác thực key vẫn CONNECTED. Chưa nạp tiền hay đổi model.
- Đối chiếu DB: owner id=3 có đúng 3 phòng VACANT; 4 phòng khác thuộc owner id=2, không nằm trong phạm vi. Toàn schema chưa có hóa đơn. Nội dung tổng quan 3 phòng trống và tiền hóa đơn 0 phù hợp dữ liệu này.

## Chuyển sang model Google miễn phí 2026-11-30
- Người dùng xác nhận muốn model Google miễn phí. Đã sửa lựa chọn trả phí trước đó; model chính google/gemma-4-31b-it:free, dự phòng google/gemma-4-26b-a4b-it:free qua OPENROUTER. Cả hai ID và giá prompt/completion=0 được đối chiếu trực tiếp API /models trước khi lưu.
- Cấu hình lưu bằng IntegrationCenter.save đúng owner id=3, xóa openrouterModel để không dùng chuỗi dự phòng trả phí; giữ secret và các tính năng. Đồng bộ .env scoped model/fallback và mặc định utility về model free để chạy setup lại không quay về model trả phí.
- CHECK CONNECTED / AI_MODEL_VERIFIED. Credit hiện vẫn 0. Lần thử sinh nội dung qua AiIntegration bị AI_QUOTA_EXCEEDED; response trực tiếp xác định HTTP 429 upstream_provider_shared_pool: Google AI Studio tạm giới hạn pool dùng chung. Một probe ngắn 31B có HTTP 200 nhưng các lần thử sinh nội dung thực tế của app sau đó vẫn 429; chưa xác nhận trợ lý hoạt động ổn định, không báo pass.
- Không nạp tiền, không chỉnh hạn mức/auto top-up, không gọi model trả phí sau khi chuyển free. Có thể còn trả lời dự phòng cho tới khi pool miễn phí có lượt. Nguồn: https://openrouter.ai/collections/free-models và GET https://openrouter.ai/api/v1/models.

## Trợ lý AI đã trả lời thực tế 2026-11-30
- Người dùng cho phép dùng model miễn phí hãng khác làm dự phòng, giữ Google chính. Đã thử prompt tiếng Việt 700 token: NVIDIA Nemotron 3.5 Lightning và Super VL đều HTTP 200, có câu trả lời đúng; LiquidAI không dùng vì yêu cầu reasoning bắt buộc.
- Chuỗi đã lưu và đồng bộ .env: google/gemma-4-31b-it:free chính; google/gemma-4-26b-a4b-it:free, nvidia/nemotron-3.5-lightning:free, nvidia/nemotron-3.5-super-vl:free dự phòng. Mọi model được kiểm tra giá prompt/completion=0 qua API /models trước khi lưu; không fallback model trả phí.
- Kiểm tra AssistantAi với dữ liệu giả lập 7 phòng/2 trống: ANSWERED / AI_ASSISTANT_ANSWERED, qua NVIDIA Lightning, trả lời đúng 2 phòng trống. Không dùng RULE_BASED_FALLBACK.
- Ban đầu auto-review chặn phép thử aggregate phòng thật vì chưa có phép gửi dữ liệu; đã chuyển sang fixture giả lập để hoàn thành phần không bị chặn. Sau đó người dùng trả lời rõ “Cho phép dùng số liệu tổng hợp thực tế”. Đã thử lại với phạm vi owner id=3 chỉ gửi tổng phòng/phòng trống, không tên/email/SĐT: ANSWERED / AI_ASSISTANT_ANSWERED, qua Google Gemma 4 26B A4B :free. Câu trả lời: “Hiện tại đang có 3 phòng trống (dữ liệu phòng trong phạm vi chủ nhà).” Không còn phần kiểm thử này bị chặn.
- CHECK key vẫn CONNECTED; tài khoản OpenRouter vẫn total_credits=0, total_usage=0; không nạp tiền hay thay auto top-up/hạn mức. Proxy health HTTP 200. Model free vẫn phụ thuộc quota dùng chung; chuỗi dự phòng đã chứng minh trả lời được.
- Utility có -CheckAi -TestAssistant (mặc định fixture), chỉ dùng thêm -ActualRoomCounts khi đã có phép gửi aggregate. Đã đề xuất quy tắc bổ sung AGENTS.md: chỉ báo AI hoạt động khi đã sinh câu trả lời thực tế, CHECK key không đủ.

## Kết quả kiểm thử trợ lý theo yêu cầu 2026-11-30
- Đã chạy 24 test backend (AssistantControllerTest 2, AssistantServiceImplTest 12, AssistantAiTest 5, AiOperationsFallbackTest 5): 24 pass, 0 failure/error. Bao phủ phạm vi quyền, vai trò, xác thực đầu vào, nhánh fallback/cooldown.
- Đã gọi AI thật qua AssistantAi cho 8 ca, dùng chung AiOperations để cooldown/fallback hoạt động như app: 7 đạt, 1 lỗi nội dung. Một ca chỉ dùng số đếm phòng trống thực tế đã được phép; 7 ca còn lại dùng fixture giả lập, không gửi thông tin khách hàng hay thay dữ liệu nghiệp vụ. Đây là kiểm thử service/provider, không phải browser E2E.
- Đạt: 3 phòng trống thực tế; giá rẻ nhất TEST-A 2.400.000đ; doanh thu 12.600.000đ/công nợ 4.200.000đ giả lập; 1 hợp đồng sắp hết hạn giả lập; hỏi tiếp dựa lịch sử; từ chối ngoài chủ đề; không bịa tài khoản ngân hàng còn thiếu. Cả 8 lượt nhận AI_ASSISTANT_ANSWERED qua NVIDIA Lightning :free, không dùng câu trả lời theo quy tắc.
- Lỗi được giữ nguyên trong báo cáo: fixture có 2 yêu cầu sửa chữa đang mở nhưng model trả “chưa có dữ liệu”. Không ghi thành pass và không thử lại chọn kết quả đẹp. Test hợp đồng chỉ xác nhận số lượng, chưa bảo đảm mọi chi tiết diễn đạt là hoàn hảo.
- Bằng chứng: scripts/.demo-local/assistant-report.json (câu hỏi/trả lời/model/mã/thời gian), assistant-report.txt (báo cáo dễ đọc). Không có key/token trong báo cáo. User có thể xem đường dẫn local; thư mục này đã gitignore.

## Đã tạo 5 hóa đơn demo theo yêu cầu 2026-11-30
- Tạo nhà DEMO - Kiểm thử thanh toán thuộc owner id=3, 5 phòng DEMO-01..05, 5 tài khoản/hồ sơ người thuê và 5 hợp đồng giả lập riêng. Hợp đồng/phòng/người dùng hiện có giữ nguyên. Dữ liệu hỗ trợ là seed có nhãn DEMO; 5 hóa đơn tạo qua AdminInvoiceService.create với TransactionTemplate, snapshot tính tiền và lịch sử đầy đủ.
- Hóa đơn id=1..5, kỳ 11/2026, lần lượt 100.000đ, 200.000đ, 300.000đ, 400.000đ, 500.000đ; tổng 1.500.000đ. ISSUED, paid=0, remaining=total, payment_available_from=2026-11-30, due_date=2026-12-07. Cả 5 có canRecordPayment=true. Chưa ghi khoản thu hay tạo giao dịch gateway.
- Đã kiểm qua API proxy thật cho cả 5 tài khoản TENANT: đăng nhập HTTP 200, mỗi tài khoản thấy đúng 1 hóa đơn, gateway SIMULATED sẵn có. Không thực hiện simulation-outcome để dành user tự test.
- Tài khoản demo và mật khẩu nằm trong .env.demo-payment-credentials (gitignore), không in vào log/tài liệu. Danh sách id/code/phòng/số tiền trong scripts/.demo-local/demo-invoices.json (gitignore).
- Utility scripts/CreateDemoInvoices.java seed mới và tạo hóa đơn trong một transaction; chạy lại nhận diện theo mã nhà/hợp đồng/kỳ, không tự nhân bản hoặc đổi hóa đơn đã thu. Hóa đơn phát hành chỉ tạo thông báo IN_APP cho người thuê demo, không gửi email/push ngoài hệ thống.
- Thao tác: chủ nhà vào Hóa đơn, lọc nhà DEMO - Kiểm thử thanh toán/kỳ 11/2026 để ghi nhận tiền mặt. Người thuê demo có thể dùng MoMo mô phỏng để thử TEST không ghi thu thật.

## Đối chiếu cấu hình chuyển khoản/VietQR 2026-11-30
- Xác nhận owner local là chunha@smarthome.local/id=3; PAYMENT bật MANUAL/TEST, cashEnabled=true, bankTransferEnabled=false, qrEnabled=false; chưa có bankName/accountName/accountNumber trong nhóm payments.
- Điều kiện hiển thị chuyển khoản chỉ cần bankTransferEnabled và đủ bankName/accountName/accountNumber; QR cần bật thêm qrEnabled và mã BIN/tên ngân hàng hợp lệ. QR không tự xác nhận tiền về.
- Đã hỏi người dùng ngân hàng, số tài khoản, tên chủ tài khoản để cấu hình; chưa tự điền thông tin ngân hàng hay bật cổng merchant.

## Đã bật OCB/VietQR theo thông tin người dùng cung cấp 2026-11-30
- Đã tra BIN OCB=970448 từ tài liệu VietQR (https://www.vietqr.io/api-bank/demo). Người dùng cung cấp số tài khoản và tên chủ tài khoản, đã lưu đúng vào config PAYMENT owner id=3 bằng IntegrationCenter.save, giữ secret/provider/môi trường hiện tại; nhóm payments đồng bộ qua AdminSettingService.
- Bật bankTransferEnabled=true và qrEnabled=true, cash giữ bật. Tên chủ tài khoản chuẩn hóa chữ hoa không dấu; số tài khoản giữ số 0 đầu, chỉ ghi dữ liệu riêng ở DB và .env gitignore, không đưa vào file theo dõi Git. Tài khoản kết thúc 3626.
- API thật cả 5 tài khoản người thuê demo: hóa đơn id=1..5 đều trả BANK_TRANSFER, qrEnabled=true; OCB/số tài khoản/tên khớp cấu hình đã cung cấp.
- Kiểm tra service trên hóa đơn demo id=5: tạo session BANK_TRANSFER, BankTransferService.qr trả available=true, số tiền khớp hóa đơn, reference=SH5; transaction test được rollback để không để lại session chờ. Không gọi ảnh VietQR ra ngoài, không xác minh tên tài khoản với ngân hàng, không ghi khoản thu hay thực hiện chuyển tiền.
- PAYMENT CHECK vẫn CONFIGURED / MANUAL_RECONCILIATION_REQUIRED đúng với đối soát thủ công. Tải lại hóa đơn người thuê để chọn chuyển khoản ngân hàng và xem QR.

## VNPay sandbox: đăng ký đã gửi, chờ kích hoạt email 2026-11-30
- Người dùng yêu cầu thực hiện đăng ký VNPay/tunnel theo hướng dẫn. Đã mở devreg; trang hiện chuyển tới https://pay.vnpaytest.vn/dev-registration, cần website URL hợp lệ, email, IPN public và CAPTCHA.
- Dùng email SMTP đã cấu hình (không ghi email vào tài liệu), thương hiệu SmartHome AI Local Demo và website là origin tunnel. Ban đầu localhost bị form từ chối định dạng URL. CAPTCHA được để người dùng tự làm; người dùng đã đồng ý mở cửa sổ Chrome riêng và tự xác nhận. Trang sau đó báo: “Bạn đã đăng ký thành công. Vui lòng kiểm tra mail để kích hoạt tài khoản!”. Chưa truy cập email hay kích hoạt thay người dùng.
- Đã tải cloudflared Windows amd64 bản chính thức 2026.11.2 từ GitHub Cloudflare, SHA-256 khớp digest API release. Binary/log/profile nằm scripts/.demo-local (gitignore).
- Đã chạy proxy scripts/vnpay-ipn-proxy.cjs tại 127.0.0.1:9099, tunnel chỉ công khai GET callback /api/gateways/vnpay/ipn (và alias /api/backend/gateways/vnpay/ipn), không công khai UI/DB/API khác. Probe public IPN HTTP 200 và callback thiếu chữ ký bị từ chối đúng; route /api/tenant/invoices qua tunnel HTTP 404.
- Return URL http://localhost:3000/tenant/payment-return và IPN tunnel đã lưu vào cấu hình PAYMENT của owner id=3 qua service, giữ nguyên OCB/chuyển khoản/QR. URL hiện hành đọc từ LOCAL_VNPAY_IPN_URL trong .env; quick tunnel đổi sau khi chạy lại nên merchant cần cập nhật IPN nếu đổi URL.
- Đã tạo chỗ nhập trong .env: LOCAL_VNPAY_TMN_CODE= và INTEGRATION_3_PAYMENT_VNPAY_HASH_KEY=. Chưa có credential thật, chưa khởi động lại backend hay thử VNPay checkout. Hỏi người dùng kích hoạt email và điền 2 giá trị rồi báo “đã lưu”, không gửi hash qua chat.
- Sau khi có credential: powershell -ExecutionPolicy Bypass -File .\scripts\setup-local-integrations.ps1 -ConfigureVnpay; khởi động lại backend để nạp owner-scoped env key; kiểm gateway/checkout/card/IPN. Utility giữ thông tin OCB, chỉ thêm cấu hình VNPay TEST.
- Đối chiếu code: sandbox IPN thành công chỉ ghi TEST_SUCCEEDED, không tạo payments hay giảm nợ hóa đơn, kể cả có tunnel. Chỉ PRODUCTION mới ghi thu tiền sau xác minh. Hướng dẫn người dùng đưa trước đó nói sandbox có IPN sẽ thanh toán hóa đơn là chưa đúng với ứng dụng này.

## Đăng ký lại VNPay bằng email mới 2026-11-30
- Người dùng yêu cầu đổi email đăng ký merchant sang địa chỉ Gmail đã nêu trong chat. Đã xác nhận địa chỉ này khác MAIL_USERNAME dùng cho đăng ký trước.
- Lưu email được chỉ định trong LOCAL_VNPAY_REGISTRATION_EMAIL ở .env (gitignore), không đổi SMTP hệ thống. scripts/vnpay-registration.cjs ưu tiên biến riêng này khi điền form.
- Đã điều hướng lại cửa sổ Chrome riêng tới form https://pay.vnpaytest.vn/dev-registration, điền thương hiệu/website/IPN và email mới. Kiểm tra form hiện hữu, chưa có thông báo đăng ký thành công, không có lỗi định dạng website. Chờ người dùng xác nhận CAPTCHA rồi bấm Đăng ký; chưa tuyên bố đã tạo merchant mới.

## Đăng ký VNPay email mới đã thành công 2026-11-30
- Theo yêu cầu “oke điền đi”, đã điền lại biểu mẫu bằng LOCAL_VNPAY_REGISTRATION_EMAIL (địa chỉ mới người dùng chỉ định), thương hiệu/website/IPN đã chuẩn bị; script không bấm CAPTCHA.
- Kiểm tra sau đó: trang dev-registration không còn form (hasRegistrationForm=false), hiển thị đăng ký thành công (hasSuccessText=true), không lỗi URL. Chưa kích hoạt email, chưa nhận TMN/hash; cần người dùng mở hộp thư mới để kích hoạt.

## VNPay sandbox đã hoạt động 2026-11-30
- Người dùng cung cấp TMN Code DULXPJMM, Hash Secret đã được lưu đúng INTEGRATION_3_PAYMENT_VNPAY_HASH_KEY trong .env (32 ký tự, không khoảng trắng đầu/cuối; không in secret).
- Đã lưu TMN/Return/IPN qua IntegrationCenter, PAYMENT provider VNPAY, môi trường TEST; cấu hình OCB và VietQR giữ nguyên. Đã dừng đúng PID backend cũ 3664 sau kiểm tra command line và chạy lại bằng start-local-demo.ps1 để nạp .env; health/proxy sẵn sàng.
- API người thuê demo số 2: /tenant/invoices/2/gateways trả VNPAY/TEST và SIMULATED/TEST. Tạo phiên VNPAY id=3 cho hóa đơn 2, số tiền 200.000đ, checkout PENDING. Mở được trang VNPay chọn phương thức thanh toán TEST, chọn NCB và thấy biểu mẫu thẻ nội địa với đúng số tiền 200.000đ.
- Sau thao tác trên trang sandbox, kiểm tra DB trực tiếp: gateway_sessions id=3 provider=VNPAY environment=TEST status=TEST_SUCCEEDED result_code=VNPAY_00 invoice_id=2 payment_id=NULL. Đây là callback IPN đã được xác minh chữ ký/merchant/số tiền theo code; return URL không thực hiện settle.
- Hóa đơn id=2 vẫn ISSUED, paid_amount=0, remaining_amount=200000 đúng thiết kế tách TEST khỏi tiền thật. Không báo hóa đơn đã thanh toán hay có tiền về ngân hàng.
- Tab sandbox đã chuyển về http://localhost:3000/login trong cửa sổ trình duyệt riêng (phiên người thuê thử được đăng nhập qua API, không có cookie trên cửa sổ này). Chưa nghiệm thu browser E2E có phiên đăng nhập sẵn; kết quả gateway/IPN thành công được xác nhận bằng dữ liệu server.
- Khi dùng trên trình duyệt đang đăng nhập tài khoản người thuê số 2, tải lại trang hóa đơn /tenant/invoices/2/payment để chọn VNPAY. Quick tunnel IPN phải tiếp tục chạy; nếu URL đổi cần cập nhật merchant.
