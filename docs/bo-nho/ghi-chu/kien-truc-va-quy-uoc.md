# Kiến trúc & Quy ước dự án SmartHome AI

Ghi nhận trạng thái kỹ thuật đã xác minh tại nhánh `develop` (ngày `2026-11-27`).

## 1. Tech stack & cấu trúc monorepo

- **Frontend (`boarding-house-frontend/`):** Next.js `^16.2.11`, React `19.2.4`, TypeScript `^5`, Tailwind CSS `^4`, `@base-ui/react` / `shadcn/ui`, TanStack Query `^5.101.2`, Zustand `^5.0.14`, React Hook Form + Zod, Axios. Có file quy tắc riêng tại [boarding-house-frontend/AGENTS.md](../../../boarding-house-frontend/AGENTS.md).
- **Backend (`boarding-house-backend/`):** Spring Boot `4.1.0`, Java `21`, Maven Wrapper (`mvnw.cmd`), Spring Security, Spring Data JPA (`open-in-view: false`, `ddl-auto: validate`, JDBC timezone `UTC`), Springdoc OpenAPI (`/swagger-ui.html`), Flyway (`V1`–`V48`).
- **Database & hạ tầng:** MySQL `8.4` (`utf8mb4`, InnoDB) qua [docker-compose.yml](../../../docker-compose.yml) (local) hoặc [docker-compose.deploy.yml](../../../docker-compose.deploy.yml) (Caddy HTTPS + Next.js + Spring Boot `prod` + MySQL). Ngoài ra hỗ trợ triển khai Vercel + Cloudflare Tunnel.

## 2. Phân quyền & các cổng giao diện (Portals)

- **Vai trò hệ thống:** `ADMIN`, `OWNER`, `STAFF` (gồm `MANAGER`, `ACCOUNTANT`, `TECHNICIAN`), `TENANT`.
- **Route portals chính ở Frontend (`src/app/`):** `/admin`, `/owner`, `/manager`, `/accountant`, `/technician`, `/tenant`, cùng các route public/auth (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/activate-account`, `/accept-invitation`, `/change-password`, `/403`).
- **Ranh giới dữ liệu:** Frontend không gọi Axios trực tiếp từ page/component; Backend không trả Entity ở Controller và luôn kiểm tra ownership/phạm vi cơ sở trong Service (theo `owner_id`, `property_managers`, phân công kỹ thuật/kế toán).

## 3. Quyết định bảo mật, Authentication & Proxy

- Refresh token lưu trong cookie `HttpOnly` (`path: /api/auth`, `Secure` trên prod, `SameSite=Lax` ở local HTTP hoặc `None` kèm `Secure=true` khi khác site); tuyệt đối không lưu refresh token vào `localStorage`. Access token chỉ giữ trong bộ nhớ.
- Các POST auth (`refresh`, `logout`, proxy mutating requests) bắt buộc header `X-Auth-Request: 1` và kiểm tra `Origin` tin cậy (`AuthCsrfFilter`).
- **Proxy tùy chọn trên Vercel (`/api/backend/[...path]`):** Khi bật `NEXT_PUBLIC_API_BASE_URL=/api/backend` và `AUTH_PROXY_BACKEND_URL`, cookie refresh được đổi `Path` thành `/api/backend/auth` để thành cookie first-party. Các trang recovery công khai đặt ngoài `ScopeSession` đổi key theo session epoch để tránh mất token fragment `#token=...` trong bộ nhớ. Chi tiết: [PASSWORD_RECOVERY.md](../../06-deployment/PASSWORD_RECOVERY.md).
- **Rate limit & Token:** Recovery và kích hoạt tài khoản dùng token `SecureRandom`, chỉ lưu SHA-256 trong MySQL, truyền qua URL fragment `#token=...` và xóa khỏi history ngay khi trang đọc vào memory.

## 4. Nghiệp vụ cốt lõi (Hợp đồng, Thanh toán, Thông báo)

- **Vòng đời thuê & Onboarding (Prompt 17, V45–V47):** `Room READY -> Booking -> Contract PENDING_CONFIRMATION -> Check-in COMPLETED (Contract ACTIVE, Room OCCUPIED) -> Checkout COMPLETED -> Contract TERMINATED`. Sửa điều khoản trước bàn giao tạo phiên bản mới; yêu cầu sửa cũ chuyển `SUPERSEDED`. Đủ cọc chưa tự kích hoạt hợp đồng — phải đủ định danh, xác nhận 2 bên và biên bản bàn giao. Chi tiết: [PROMPT17_CONTRACT_ONBOARDING.md](../../PROMPT17_CONTRACT_ONBOARDING.md).
- **Thanh toán & Cọc:** Mở rộng `gateway_sessions` (V43) và sổ thu tiền hiện có; giao dịch `TEST` từ giả lập (`PAYMENT_SIMULATION_ENABLED`) hoặc callback TEST không ghi `payments` thật và không trừ dư nợ hóa đơn. VietQR dùng mã `SH<invoiceId-base36>` (hóa đơn) hoặc `CD<depositId-base36>` (cọc). Khóa merchant đọc từ env theo owner (`INTEGRATION_<ownerId>_PAYMENT_*`), không đọc `app.payments.*` global cũ.
- **Email & Zalo:** `MAIL_BUSINESS_DELIVERY_ENABLED` mặc định `false`. Tái sử dụng outbox `communication_deliveries` / `communication_attempts` (gửi sau commit, không gửi lại mù quáng khi chưa rõ kết quả SMTP). Trong local/dev, danh sách nhận thử bị giới hạn theo `MAIL_TEST_RECIPIENT` / `INTEGRATION_TEST_RECIPIENTS`.

## 5. Lưu ý môi trường & lệnh kiểm thử trên Windows

- **MySQL test tách riêng:** Cấm chạy suite test MySQL lên DB ứng dụng cổng `3306`; dùng instance riêng như cổng `3317` (Auth Recovery) hoặc `13319` (Integration/Payment/Onboarding).
- **Frontend build trên Windows:** Nếu Turbopack gặp lỗi `MAX_PATH` hoặc thiếu heap, chạy Webpack kèm tăng heap:
  - `$env:NODE_OPTIONS='--max-old-space-size=1536'; npm.cmd run build -- --webpack`
  - Lint & unit test: `npm.cmd run lint`, `npm.cmd run test:auth` (và các script `test:*` trong `boarding-house-frontend/package.json`).
- **Backend test trên máy giới hạn RAM:** Có thể giới hạn heap với `MAVEN_OPTS='-Xmx384m -XX:MaxMetaspaceSize=224m -XX:ReservedCodeCacheSize=32m -XX:+UseSerialGC'` và `-DforkCount=0` khi chạy `.\mvnw.cmd test`.
