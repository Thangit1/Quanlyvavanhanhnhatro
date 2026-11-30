# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Quy tắc dự án, phong cách trả lời và mục lục tài liệu nằm trong AGENTS.md (dùng chung cho mọi công cụ AI):

@AGENTS.md

Kiến trúc, phân quyền, bảo mật auth và nghiệp vụ đã xác minh: [docs/bo-nho/ghi-chu/kien-truc-va-quy-uoc.md](docs/bo-nho/ghi-chu/kien-truc-va-quy-uoc.md). Phần dưới chỉ bổ sung lệnh và bản đồ code.

## Lệnh thường dùng (PowerShell, Windows)

```powershell
# Hạ tầng local: MySQL 8.4 tại localhost:3306 (cấu hình từ .env ở gốc repo)
docker compose up -d mysql

# Backend (từ boarding-house-backend/) — profile mặc định dev; health: http://localhost:8080/api/v1/health
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
.\mvnw.cmd test                                   # toàn bộ unit/controller test
.\mvnw.cmd '-Dtest=AuthServiceImplTest' test      # một lớp test
.\mvnw.cmd '-Dtest=AuthServiceImplTest#tenMethod' test   # một method
.\mvnw.cmd clean verify

# Frontend (từ boarding-house-frontend/) — http://localhost:3000
npm.cmd run dev
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build            # lỗi MAX_PATH/heap: $env:NODE_OPTIONS='--max-old-space-size=1536'; npm.cmd run build -- --webpack
npm.cmd run test:auth        # node --test scripts/*.test.cjs; xem các script test:* khác trong package.json
node --test scripts/numeric-input.test.cjs       # chạy một file test
```

- Husky pre-commit (`boarding-house-frontend/.husky/pre-commit`) chạy `lint` + `format:check` của frontend — commit sẽ fail nếu chưa `npm.cmd run format`.
- Các script `test:*:browser` cần frontend/backend đang chạy (dùng Chromium).
- **Test MySQL (`*MysqlTest`) bị tắt mặc định**, chỉ bật qua system property (`@EnabledIfSystemProperty`, ví dụ `-Dcommunications.mysql=true`, `-Dpayment.module.mysql=true`) kèm cổng instance riêng, ví dụ:
  `.\mvnw.cmd '-Dtest=PaymentModuleMysqlTest' '-Dpayment.module.mysql=true' '-Dprompt03.mysql.port=13319' '-Dprompt03.mysql.user=root' '-Dprompt03.mysql.password=' test`
  Kiểm tra tên property trong annotation của từng lớp test trước khi chạy. Tuyệt đối không trỏ vào `3306`.
- Kiểm tra API tích hợp trên backend đang chạy: `node scripts/smoke-integrations.mjs` (cần `SMOKE_EMAIL`/`SMOKE_PASSWORD`; tài khoản demo sau khi nạp `database/seed-local-full.sql`: `owner@smarthome.vn` / `Password@123`). Swagger: `/swagger-ui.html` → Authorize bằng token (`SMOKE_PRINT_TOKEN=1`); không đăng nhập trực tiếp trong Swagger (bị `AuthCsrfFilter` chặn).
- Backend cần JDK 21 (Java trong PATH là 17): `$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'`. Jar mặc định chạy profile `dev`; muốn bật thanh toán giả lập phải chạy `java -jar target\boarding-house-backend-0.0.1-SNAPSHOT-exec.jar --spring.profiles.active=local`.
- Gửi email thật chỉ khi đặt `MAIL_SMOKE_TEST=true` (`EmailServiceTest`); không bật nếu người dùng không yêu cầu.

## Bản đồ code

**Backend** — package gốc `com.thangit.boardinghouse` (`boarding-house-backend/src/main/java/`):
- `controller/` → `service/` (interface) + `service/impl/` → `repository/` (Spring Data JPA); `domain/` là Entity, `dto/request|response/<module>/` là DTO trả ra API.
- `service/integration/`: adapter email/Zalo/cổng thanh toán (VNPAY, MoMo, VietQR) dùng chung outbox `communication_deliveries`.
- `security/`: JWT, `AuthCsrfFilter` (bắt `X-Auth-Request: 1` + Origin tin cậy), cookie refresh.
- `common/`: base response, exception handler, validation (số điện thoại VN, CSV).
- `src/main/resources/db/migration/` chứa Flyway migration; migration mới đặt tên `V49__...` trở đi. Profile: `application-{dev,local,prod}.yml`.

**Frontend** — `boarding-house-frontend/src/`:
- `app/<portal>/` theo vai trò (`admin`, `owner`, `manager`, `accountant`, `technician`, `tenant`) + các route auth công khai.
- `services/*.service.ts` gọi API qua `services/api-client.ts` (Axios, gắn access token trong memory, refresh qua cookie) → `hooks/use-*.ts` bọc TanStack Query → component/page.
- `providers/`: `auth-provider` (phiên đăng nhập), `management-scope` (nhà trọ đang chọn; query theo phạm vi dùng `hooks/use-scoped-query.ts` và `lib/business-query-key.ts`), `query-provider`.
- `app/api/backend/[...path]/route.ts` + `lib/backend-proxy.ts`: BFF tùy chọn cho deploy Vercel (bật bằng `NEXT_PUBLIC_API_BASE_URL=/api/backend` và `AUTH_PROXY_BACKEND_URL`).

**Khác:** `database/` (seed/script dữ liệu), `deploy/` + `docker-compose.deploy.yml` (Caddy + Next.js + Spring `prod` + MySQL), `docker-compose.demo.yml` + `scripts/demo.ps1` (môi trường demo).
