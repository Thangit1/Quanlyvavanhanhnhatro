# AGENTS.md — SmartHome AI (Quản lý & Vận hành Nhà trọ)

Monorepo gồm `boarding-house-frontend/` (Next.js 16, React 19, Tailwind v4, TanStack Query, Zustand) và `boarding-house-backend/` (Spring Boot 4.1, Java 21, MySQL 8.4, Flyway V1–V48).

## Phong cách làm việc
- Trả lời tiếng Việt ngắn gọn, kết luận trước, giải thích kèm link file click được.
- Trước khi báo hoàn thành phải chạy kiểm tra thực tế và cập nhật `docs/bo-nho/dang-lam.md`.
- Việc ≥ 3 bước: lập checklist trong `docs/bo-nho/ke-hoach.md` (Làm gì → File → Tiêu chí xong), tick `[x]` kèm bằng chứng khi xong từng bước.
- Yêu cầu dài/lộn xộn: tóm tắt 3 dòng trước khi làm. Bị nhắc cùng một điều lần 2: đề xuất 1 dòng thêm vào file này.

## Quy tắc bất di bất dịch
- **Frontend:** Theo luồng `page -> component -> TanStack Query hook -> service -> Axios`; không gọi Axios trực tiếp từ UI; đọc [boarding-house-frontend/AGENTS.md](boarding-house-frontend/AGENTS.md) và `node_modules/next/dist/docs/` khi sửa Next.js.
- **Backend:** Theo `Controller -> Service -> Repository`; không trả Entity từ Controller; kiểm tra quyền sở hữu/phạm vi nhà trọ ở Service (`open-in-view: false`, `ddl-auto: validate`).
- **Database:** Không sửa Flyway migration `V1`–`V48` đã có; thay đổi schema phải tạo migration mới nối tiếp. Không chạy bộ test MySQL lên DB ứng dụng cổng `3306` (dùng instance riêng `3317`/`13319`).
- **Bảo mật & Bí mật:** Refresh token chỉ qua cookie `HttpOnly` (`withCredentials`, `X-Auth-Request: 1`); access token chỉ giữ trong memory; không ghi secret/key vào Git, `NEXT_PUBLIC_*`, log hay tham số Maven.
- **Kiểm chứng:** Frontend chạy `npm.cmd run lint` và `npm.cmd run build` (hoặc `--webpack` trên Windows khi gặp `MAX_PATH`); Backend chạy `.\mvnw.cmd test` / `verify`.

## Mục lục bộ nhớ & tài liệu
- Việc đang làm & bước tiếp theo: [docs/bo-nho/dang-lam.md](docs/bo-nho/dang-lam.md)
- Mục lục sổ ghi chép quyết định: [docs/bo-nho/muc-luc.md](docs/bo-nho/muc-luc.md) · Kế hoạch tác vụ lớn: [docs/bo-nho/ke-hoach.md](docs/bo-nho/ke-hoach.md)
- Kiểm tra API tích hợp (Email/Thanh toán/AI): `node scripts/smoke-integrations.mjs` — xem [kiem-tra-tich-hop.md](docs/bo-nho/ghi-chu/kiem-tra-tich-hop.md)
- Cài đặt & chạy local: [README.md](README.md)
- Kiến trúc & domain: [docs/02-analysis-design/architecture.md](docs/02-analysis-design/architecture.md), [docs/02-analysis-design/tingtong-domain-mapping.md](docs/02-analysis-design/tingtong-domain-mapping.md)
- Database & API: [docs/03-database/README.md](docs/03-database/README.md), [docs/04-api/README.md](docs/04-api/README.md)
- Triển khai & Auth Recovery: [docs/06-deployment/README.md](docs/06-deployment/README.md), [docs/06-deployment/PASSWORD_RECOVERY.md](docs/06-deployment/PASSWORD_RECOVERY.md)
- Báo cáo QA gần nhất: [docs/qa/QA_AUTH_RECOVERY_2026-11-26.md](docs/qa/QA_AUTH_RECOVERY_2026-11-26.md), [docs/qa/QA_DEPLOY_2026-11-25.md](docs/qa/QA_DEPLOY_2026-11-25.md)
