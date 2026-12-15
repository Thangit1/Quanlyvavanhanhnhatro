# Áp dụng V50 trên Database local — 2026-12-15

## Phạm vi

Người dùng xác nhận backup, restart Backend và áp dụng V50 trên MySQL local chính. Kiểm thử chính chỉ dùng ảnh chờ; không tự tạo nghiệp vụ công tơ trên Database chính. Sau đó người dùng thu hẹp phạm vi: chỉ hoàn tất cổng 3000, dừng kiểm thử cổng 3001.

## Nguyên nhân và sửa chữa

- Backend cũ tại 8080 là tiến trình IDE/classpath khởi động trước khi có MeterEvidenceController; chưa nạp endpoint mới. Đã đóng tiến trình cũ và chạy executable JAR mới.
- Phát hiện thêm lỗi vận chuyển ảnh: Axios có Content-Type mặc định application/json. Service upload phải bỏ header mặc định này để trình duyệt gửi FormData multipart kèm boundary. Sửa src/services/meter-evidence.service.ts; thêm scripts/meter-evidence-transport.test.cjs kiểm tra bằng Axios thực, không chỉ mock service.
- Không sửa hợp đồng API, migration V1–V49, cấu hình .env, Vercel hoặc Cloudflare trong lượt áp dụng này.

## Sao lưu và migration

- Bản sao lưu đầy đủ khi Backend cũ đã dừng: D:\DATN\local-backups\smarthome-v50-20261215\before-v50-20261215-021154.sql, 1.233.476 byte. Bao gồm routines/triggers/events và BLOB dạng hex; exit 0, có dấu hoàn tất dump.
- SHA-256: 41B3B07AAB6C6CB0CD44195DE1BD455840C66081798DA7C1A4A6E399AA4CA96A.
- Khôi phục thành công sang instance MySQL riêng 127.0.0.1:13319, schema boarding_house_management, tắt event scheduler. Toàn bộ 172 bảng cũ khớp số dòng và checksum với bản gốc. Không ghi đè schema đã có dữ liệu.
- Flyway áp dụng V50 thành công trên local chính localhost:3306/boarding_house_management. History version=50, description=Private meter evidence, success=1. Hai bảng meter_evidence_counters và meter_evidence_files tồn tại.
- Ngay sau migration, trước đăng nhập/kiểm thử tương tác, cả 172 bảng cũ giữ nguyên số dòng và checksum.
- Backend mới đã được khởi động lại ở chế độ local bình thường, PID 24992, cổng 8080; các cờ tạm dừng scheduler trong giai đoạn bảo trì đã bỏ. Log xác nhận validate 50 migrations, schema version 50, không còn migration cần chạy; health HTTP 200.

## Kiểm thử thực tế cổng 3000

- Dùng phiên Owner do người dùng tự đăng nhập, không thu thập mật khẩu hoặc lưu access token.
- Chọn PNG thử 941 byte tại form lắp ban đầu của công tơ nước phòng hiện có. Giao diện nhận mã Backend MC-NUOC-20261215-0001, mã chỉ đọc; không submit lắp công tơ.
- MySQL ghi ảnh PENDING với file_content thực tế 941 byte. Sau reload, GET ảnh HTTP 200, bytes khớp SHA-256 tệp gốc: 20ffe7f72c7772572e064ebfafa0d16ba63de77aed1e1b099376280e134ca27a.
- DELETE ảnh chờ HTTP 200; gửi lại DELETE HTTP 200; GET sau xóa HTTP 404; GET lịch sử phòng HTTP 200. Kết quả lưu riêng tại main-api-checks.json trong thư mục backup.
- Trong giai đoạn tương tác đã xuất hiện một ảnh điện BOUND và một công tơ/sự kiện mới so với baseline. Tác vụ tự động của lượt này không submit nghiệp vụ lắp công tơ trên DB chính; giữ nguyên bản ghi này, không hoàn tác hoặc xóa ảnh lịch sử. Không khẳng định toàn bộ DB vẫn giống baseline sau thao tác tương tác.
- Đối chiếu sau tương tác và restart bình thường: checksum thay đổi ở communication_rules, refresh_tokens, security_audit_logs, users, utility_meter_events, utility_meters. Số dòng chỉ đổi ở refresh_tokens (582→595), security_audit_logs (61→62), utility_meter_events (4→5), utility_meters (6→7). Các bảng còn lại giữ checksum, gồm hợp đồng, khách thuê, hóa đơn, thanh toán và ghi điện nước. Chưa điều tra thay đổi nội dung communication_rules trong lượt này; không khẳng định bảng đó bất biến. Đây là đối chiếu lưu trữ, không thay thế kiểm thử toàn bộ quy trình nghiệp vụ.
- Kiểm tra cuối: Frontend /login cổng3000 HTTP200; Backend health HTTP200; GET ảnh riêng tư không đăng nhập HTTP401. Ảnh thử id2 đã DELETED, event_id và file_content NULL; ảnh lịch sử id1 vẫn BOUND/event5, giữ nguyên BLOB26.757byte. Hoàn nguyên tsconfig.json tự sinh từ Next, git diff --check đạt.
- Chưa xác nhận trực quan phóng to ảnh lịch sử sau reload trên phiên local cuối: tab Chrome cũ không đáp ứng CDP Runtime.enable, tab mới yêu cầu đăng nhập lại. Không tạo dữ liệu để thay thế việc kiểm chứng. GET history thực tế đạt; kiểm thử UI fixture và tích hợp lưu/bind/ACL từ đợt triển khai trước ghi trong QA_METER_EVIDENCE_V50_2026-12-15.md.
- Bản sao đã khôi phục và migrate được, nhưng không hoàn thành lắp/gắn ảnh/UI lịch sử trên bản sao; đã dừng phần này theo yêu cầu chỉ kiểm thử cổng 3000. Các tiến trình Backend/Frontend/MySQL bản sao đã dừng, dữ liệu backup/bản sao giữ lại.

## Kiểm tra mã nguồn

- TypeScript: npx tsc --noEmit --incremental false đạt. Lần đầu dùng cache incremental bị sandbox EPERM; dùng chế độ không ghi cache để kiểm chứng.
- ESLint: 0 lỗi, 2 cảnh báo cũ tại checkouts-browser.test.cjs:497 và integrations-browser.cjs:116.
- Node tests: 14/14 đạt, gồm transport multipart mới, 8 test uploader và 5 test hồi quy monthly payment.
- Prettier: file service và test transport mới đạt sau format.
- npm run build -- --webpack: exit 0, 128 trang, thư mục riêng .next-audit-v50-final, heap 2 GB. Không ghi đè output dev đang dùng.
- Backend executable package đã build thành công trong lượt áp dụng. Không sửa thêm Java; kết quả suite Backend và MySQL cách ly của phần triển khai trước ở báo cáo QA_METER_EVIDENCE_V50_2026-12-15.md, không coi là chạy lại toàn bộ trong lượt áp dụng.

## File thay đổi thêm trong lượt áp dụng

- boarding-house-frontend/src/services/meter-evidence.service.ts: bỏ Content-Type JSON khi upload FormData.
- boarding-house-frontend/scripts/meter-evidence-transport.test.cjs: hồi quy transport Axios.
- docs/qa/QA_V50_LOCAL_APPLY_2026-12-15.md: báo cáo áp dụng thực tế.
- docs/bo-nho/ke-hoach.md và docs/bo-nho/dang-lam.md: cập nhật trạng thái; giữ lịch sử triển khai trước.

Không commit, push hoặc deploy; không Clean, DROP DATABASE hoặc TRUNCATE. Các helper/backup riêng ở D:\DATN\local-operations và D:\DATN\local-backups, không đưa vào Git. Khi cần khôi phục phải lên kế hoạch riêng vì dump là thời điểm trước V50 và trước thao tác tương tác; không tự động restore đè dữ liệu đang dùng.
