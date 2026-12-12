# Giấy nhớ việc đang làm (`docs/bo-nho/dang-lam.md`)

- **Nhánh hiện tại:** `feature/integration-smoke-tools` (commit mới nhất xem `git log`) — **chưa push được**: tài khoản GitHub `DNTt30` không có quyền ghi vào `Thangit1/Quanlyvavanhanhnhatro` (403). Cần chủ repo thêm collaborator, hoặc fork rồi tạo PR từ fork.
- **Cập nhật lần cuối:** `2026-11-30`

- **2026-11-30 (seed demo tích hợp chủ nhà #3):** thêm `database/seed-chunha-integrations.sql` để chuẩn bị 3 tenant, 1 hợp đồng active, hóa đơn chưa thanh toán, 2 kỳ điện nước và ticket bảo trì urgent; 2 tenant khác để thử tạo hợp đồng/mời email. Seed chỉ gắn vào `chunha@smarthome.local`, không sửa cấu hình/credential tích hợp. Đã chạy hai lần trên DB local thành công, không nhân bản tài khoản/hợp đồng/hóa đơn/ticket.

## 1. Việc vừa hoàn thành

- **2026-11-30 (đợt 26): Bảo trì theo phản hồi bên nhận** — form tạo yêu cầu không lọc được phòng (lọc qua tầng/tòa nhưng phòng chưa gắn tầng) → options trả `parentId` = nhà trọ; seed thêm hồ sơ + giao nhà trọ cho kỹ thuật viên (trước đó danh sách phân công trống); thông báo trong app cho người thuê ở mỗi mốc (tiếp nhận, phân công, lên lịch, bắt đầu, hoàn thành, nghiệm thu, hủy — cả từ quản lý lẫn kỹ thuật viên) và cho kỹ thuật viên khi được phân công. Đã kiểm tra: VNPAY tạo phiên sandbox, VietQR ra mã khi bật chuyển khoản + đủ BIN/số TK/tên. Email: đổi mật khẩu không gửi thư (chỉ ghi nhật ký); thư nghiệp vụ cần `MAIL_BUSINESS_DELIVERY_ENABLED=true` + tích hợp Email + người nhận bật email.
- **2026-11-30 (đợt 25):** giữ lịch sử trợ lý khi chuyển trang (`assistant-store.ts`, bộ nhớ của tab theo người dùng:vai trò:nhà trọ, đổi tài khoản thì xóa); chế độ quy tắc dùng chung công cụ tra cứu (`AssistantTools.ruleAnswer`) nên hết lượt AI vẫn trả lời được kỳ cũ/lịch sử. Hạn mức AI tháng trên DB local đã nâng 100 → 1000. Kiểm chứng: test e2e 88 trang 5 vai trò không lỗi; chạy thật cả chế độ quy tắc và AI.
- **2026-11-30 (đợt 24): Trợ lý AI dùng function calling** — `AssistantTools` + `AssistantToolRepository`: người thuê `tra_hoa_don`, `lich_su_dien_nuoc`, `lich_su_thanh_toan` (khóa theo hợp đồng của chính họ); chủ nhà/quản lý `danh_sach_phong`, `hoa_don_theo_ky`, `cong_no`, `doanh_thu_theo_thang` (quản lý cần FINANCE_READ), `yeu_cau_sua_chua` (che số dài trong tiêu đề). `AiOperations.callWithTools`: Gemini `functionDeclarations` (gửi lại thoughtSignature), OpenRouter `tools` (model không hỗ trợ → trả lời không dùng công cụ), tối đa 3 vòng, kết quả bọc `<<< >>>`. Hết hạn mức AI ngày/tháng → lùi về quy tắc. Kiểm chứng: 1091 test backend; chạy thật Gemini, log `Assistant tool lich_su_thanh_toan role=TENANT`.
- **2026-11-30 (đợt 23): Người thuê chưa có phòng** vẫn mở trợ lý ở chế độ `GUIDE` (hướng dẫn cách dùng, không đọc dữ liệu, không gọi AI). Đã gửi file vá cho bên nhận (nhánh `fix/assistant-help-no-room` từ `origin/develop` sau PR #9).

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
