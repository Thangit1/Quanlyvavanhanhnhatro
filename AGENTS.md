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

## Quy tắc workspace SmartHome AI

- Trước khi sửa mã nguồn, kiểm tra `git rev-parse --show-toplevel` và resolve đường dẫn: repository phát triển chính duy nhất là `D:/DATN/Quanlyvavanhanhnhatro`. `D:/ĐATN` là junction tới `D:/DATN`; giữ nguyên junction và không coi đó là một bản nguồn khác.
- Chỉ chỉnh sửa mã nguồn nghiệp vụ trong repository chính. Không sửa bản v2, repository QA, source-backups, archive hoặc thư mục backend nằm ngoài repo để triển khai thay đổi nghiệp vụ. Dùng workdir và đường dẫn tuyệt đối đúng repo; không ghi đè thay đổi chưa commit.
- Tạo dữ liệu kiểm thử mới theo nhiệm vụ tại `D:/DATN/test-data/<loại>/<task>/<timestamp>/`, với các nhóm `mysql`, `browsers`, `workspaces`, `artifacts`, `tools`. Không tạo thêm bản sao nguồn, datadir MySQL, log, JAR hoặc JSON kiểm thử rải ở gốc `D:/DATN`/`D:/ĐATN`. Không giả định mọi fixture cũ đã hỗ trợ biến test root; kiểm tra producer/consumer trước khi chạy.
- Ghi registry cho mỗi instance kiểm thử tại `D:/DATN/test-data/registry/`: task, source revision, đường dẫn, port, PID, datadir, thời điểm và retention. Kiểm tra cổng/đích trước khi khởi động; không dùng Database thật cổng3306 cho test.
- Không tự động xóa backup, dữ liệu kiểm thử, datadir hoặc workspace cũ. Mọi delete/move/rename phải có phạm vi/đường dẫn được người dùng duyệt; xác minh resolved path, reparse point, Git/uncommitted và tiến trình đang dùng. Archive là dữ liệu tham khảo, không phải repo phát triển.
- Không đưa secret, file .env thực, dump Database, ảnh/bằng chứng chứa dữ liệu cá nhân hoặc browser profile vào Git. Báo cáo nhỏ và metadata đã lược bí mật có thể lưu trong `docs/qa`; dữ liệu nhạy cảm/backup phải ở vùng riêng có ACL phù hợp.
- Bảo vệ `local-backups`, `local-operations`, các cấu hình riêng, Database đang hoạt động và bằng chứng V51/V52 trong khi triển khai; chỉ tổ chức lại chúng khi có phê duyệt riêng. Không tự áp migration, restart dịch vụ chính, commit/push/deploy từ một tác vụ kiểm kê hoặc dọn workspace.
