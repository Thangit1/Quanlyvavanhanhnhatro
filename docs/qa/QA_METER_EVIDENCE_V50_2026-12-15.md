# Ảnh minh chứng công tơ và mã tự động — V50

## Trạng thái triển khai

Chỉ sửa mã nguồn local. **Chưa áp dụng V50 lên Database chính, chưa khởi động/restart Backend ứng dụng, chưa commit/push/deploy.** Không sửa `.env`, Vercel, Cloudflare hoặc migration V1–V49. Các ghi chú có thay đổi từ trước được giữ nguyên.

Kiểm thử Database dùng MySQL 8.0.46 riêng tại `127.0.0.1:13319`, datadir `D:/DATN/smarthome-floor-mysql-test-20261214`, schema mới ngẫu nhiên `meter_evidence_test_*`. Test V50 không đọc `.env` hoặc dùng thông tin kết nối ứng dụng. Không sử dụng Clean, DROP DATABASE, TRUNCATE.

## Migration và lưu trữ

`V50__Private_meter_evidence.sql` thêm:

1. `meter_evidence_counters`: khóa chính `(code_date,meter_type)`, last_number 0–9999. Không xóa/reset counter, kể cả ảnh bị hủy/hết hạn.
2. `meter_evidence_files`: ID, mã minh chứng unique, property/room/type, purpose (`INITIAL`, `REPLACEMENT`, `ONBOARDING`), stage (`REMOVAL`, `INSTALLATION`), event_id, tên gốc đã làm sạch, MIME, **ảnh gốc thực tế MEDIUMBLOB**, kích thước, SHA-256, idempotency key, người tải, ngày tải/hết hạn và trạng thái.
3. Unique retry `(uploaded_by,request_key)`, unique `(event_id,stage)`, FK actor, FK sự kiện, FK ghép `(property_id,room_id)`; unique index tương ứng trên rooms. CHECK giới hạn 5 MiB và tính nhất quán trạng thái/ảnh/event.

Migration không UPDATE/DELETE dữ liệu nghiệp vụ cũ. Test snapshot các bảng trước/sau V49→V50 và đối chiếu giữ nguyên, gồm lịch sử công tơ mẫu không có ảnh.

Ảnh được đọc qua API riêng tư; không ghi vào thư mục ảnh public hoặc URL công khai. `PropertyImageStorage.validateEvidence` dùng lại cùng bộ giải mã ảnh thật, kiểm tra tên/MIME/nội dung/5 MiB/giới hạn pixel; giữ bytes gốc đã kiểm tra và hash cho minh chứng. `validate()` của ảnh nhà trọ vẫn giữ hành vi chuẩn hóa PNG như cũ. Không thay đổi storage của phân hệ khác.

## Mã và transaction

- Mã `MC-DIEN-YYYYMMDD-XXXX` hoặc `MC-NUOC-YYYYMMDD-XXXX`, ngày lấy từ BusinessTime với Asia/Ho_Chi_Minh. Bốn chữ số 0001–9999, dùng chung tất cả nhà trọ theo loại/ngày.
- Counter được khóa row trong transaction, có unique mã làm chốt bảo vệ. Hết mã trả 409 `METER_EVIDENCE_CODES_EXHAUSTED`; không quay vòng.
- Upload dùng READ_COMMITTED, cùng thứ tự khóa phòng hiện có, tránh snapshot cũ và gap-lock deadlock giữa nhiều chủ nhà; retry/quota đọc sau khóa phòng. Test đã tái hiện và xử lý deadlock khi dùng locking range read cho bản ghi retry chưa tồn tại.
- Cùng user/key + cùng room/type/purpose/stage/hash trả cùng ID/mã; thay nội dung hoặc tái dùng khóa cho ảnh đã hủy/hết hạn bị từ chối. Retry key được giữ tối thiểu trong thời gian giữ metadata staging.
- Các request nghiệp vụ vẫn gửi `reference` hiện có; UI điền mã Backend trả về. Backend tự tra ID bằng mã unique, kiểm tra uploader/room/type/purpose/stage/trạng thái/hạn, rồi gắn vào event **trong transaction của nghiệp vụ**, không tin readonly ở client.
- Khi không có ảnh, mã biên bản thủ công vẫn hoạt động. Prefix MC-DIEN-/MC-NUOC- là namespace minh chứng tự động và phải trỏ tới ảnh hợp lệ; không cho giả mã tự động.
- Mã vật lý `meter_code`/newCode chỉ lấy từ trường vật lý do người dùng nhập; không lấy từ mã minh chứng. Upload không xác nhận/lắp công tơ hoặc đọc chỉ số tự động.
- Lắp ban đầu, thay theo kỳ (ảnh tháo và ảnh lắp), thay/reset trước nhận phòng đều gắn ảnh qua cùng cơ chế. Không bổ sung tháo riêng làm mất nguồn đo: công đoạn tháo vẫn thuộc quy trình tháo/lắp hiện có với chỉ số tháo/lắp và kiểm tra kỳ.

## Trạng thái, phân quyền và cleanup

- PENDING: tối đa 48 giờ, chỉ uploader được xem/xóa trong phạm vi nhà trọ. Tối đa 20 ảnh chờ/phòng/user để giới hạn tích lũy; chọn ảnh mới thay ảnh cũ sẽ xóa ảnh chờ cũ sau khi ảnh mới tải thành công.
- BOUND: gắn event, người quản lý đúng phạm vi được xem; không có API sửa bytes, delete từ chối. Không bị cleanup dù ngày hết hạn đã qua.
- DELETED/EXPIRED: xóa bytes, không tái dùng mã. Metadata staging đã hủy/hết hạn và được tải lên quá 7 ngày được xóa; counter vẫn giữ, không xóa lịch sử đã gắn.
- Cleanup chạy mỗi giờ, bắt đầu sau một giờ, tối đa 100 batch/lần, mỗi batch tối đa 200 ảnh hết hạn và 200 metadata cũ. Dùng cờ `app.scheduling.enabled` hiện có; không thay cấu hình. Khi scheduling bị tắt, tự động cleanup không chạy, cần bật theo quy trình vận hành đã có.
- Owner/Manager đúng phạm vi: đọc ảnh/history. Upload/delete: Owner hoặc Manager có CONTRACT_APPROVE cho lắp ban đầu/trước nhận phòng, FINANCE_WRITE cho thay theo kỳ. Pending còn kiểm tra chính uploader. Không mở quyền ảnh cho Accountant/Tenant/Technician.
- GET ảnh kiểm tra quyền trước khi lấy BLOB. Headers `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, Content-Disposition inline có filename an toàn. Bytes không đưa vào response lịch sử; chỉ có metadata/ID.
- Delete ảnh chờ gửi lại an toàn nếu ảnh đã DELETED/EXPIRED của đúng uploader. Lưu nghiệp vụ thất bại/rollback giữ ảnh PENDING; cleanup xử lý ảnh bỏ dở. Không gắn ảnh bằng cách sửa chuỗi reference trong lịch sử cũ.

## API mới

| Method | Đường dẫn | Nội dung |
| --- | --- | --- |
| POST | `/api/admin/meter-evidence/rooms/{room}` | Multipart `file`, `type`, `purpose`, `stage`; header `Idempotency-Key`. Trả ID, mã, tên, MIME, size, stage, state. |
| GET | `/api/admin/meter-evidence/{id}/file` | Bytes ảnh riêng tư sau kiểm tra quyền. |
| DELETE | `/api/admin/meter-evidence/{id}` | Chỉ ảnh chờ thuộc uploader đúng quyền; không xóa ảnh BOUND. |
| GET | `/api/admin/meter-evidence/rooms/{room}/history?page=0` | 20 sự kiện/trang, metadata ảnh đã gắn, tương thích sự kiện cũ không có ảnh. |

Các API lắp/thay đang có được giữ nguyên hợp đồng. Điều kiện phòng chưa sử dụng, phạm vi/capability, chỉ số không giảm, version/kỳ đã khóa/hóa đơn đã phát hành, tính tiêu thụ theo các đoạn và xác nhận bàn giao vẫn do service nghiệp vụ hiện tại kiểm tra.

## Giao diện

- Form Lắp công tơ ban đầu ở phòng/cảnh báo sẵn sàng nhận phòng có bộ tải ảnh mới.
- Form Thay đồng hồ trong kỳ và form Thay/reset trước nhận phòng có hai công đoạn tải ảnh tháo/lắp.
- JPG/JPEG/PNG/WEBP ≤5 MiB; kiểm tra client và giải mã preview trước upload. Có tên ảnh, thumbnail, dialog phóng to, thay/xóa, trạng thái tải/lỗi và nút retry giữ nguyên khóa khi mạng lỗi.
- Mã server trả về readonly, autofill off; xóa hết ảnh quay lại mã biên bản thủ công đã nhập. Upload đang chạy sẽ chặn lưu, không hiển thị mã giả.
- Đổi loại công tơ tách trạng thái ảnh theo đúng loại; giữ các trường vật lý/chỉ số/lý do đã nhập. Sau lưu nghiệp vụ thành công reset staging của form, kể cả thay/reset mà mã vật lý giữ nguyên.
- Lịch sử tại phòng có nút ảnh; panel điện nước và trước nhận phòng có lịch sử ảnh phân trang. Ảnh lịch sử tải bằng Axios có auth rồi mới tạo blob URL, được thu hồi khi đóng/unmount.

## File thay đổi

Backend dưới `boarding-house-backend/`:

- `src/main/resources/db/migration/V50__Private_meter_evidence.sql`
- `src/main/java/com/thangit/boardinghouse/controller/MeterEvidenceController.java`
- `src/main/java/com/thangit/boardinghouse/service/MeterEvidenceService.java`
- `src/main/java/com/thangit/boardinghouse/repository/MeterEvidenceRepository.java`
- `src/main/java/com/thangit/boardinghouse/config/MeterEvidenceCleanup.java`
- `src/main/java/com/thangit/boardinghouse/service/PropertyImageStorage.java`
- `src/main/java/com/thangit/boardinghouse/service/RoomMeterService.java`
- `src/main/java/com/thangit/boardinghouse/service/MonthlyBillingService.java`
- `src/main/java/com/thangit/boardinghouse/service/ContractOnboardingService.java`
- `src/test/java/com/thangit/boardinghouse/service/MeterEvidenceMysqlTest.java`
- `src/test/java/com/thangit/boardinghouse/controller/MeterEvidenceControllerTest.java`

Frontend dưới `boarding-house-frontend/`:

- `src/services/meter-evidence.service.ts`
- `src/hooks/use-meter-evidence.ts`
- `src/components/shared/meter-evidence.tsx`
- `src/components/shared/initial-room-meter-form.tsx`
- `src/components/shared/monthly-billing-panel.tsx`
- `src/components/shared/contract-onboarding-panel.tsx`
- `src/components/shared/room-meter-management.tsx`
- `src/types/admin-property.ts`
- `scripts/meter-evidence.test.cjs`
- `scripts/room-meters-browser.test.cjs`

Tài liệu: báo cáo này, `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`.

## Kiểm thử

- Backend full Maven test: 1123 tổng, 315 chạy đạt, 808 opt-in bỏ qua, 0 failure/error. Chỉ bật `meter.evidence.mysql=true`; các suite MySQL khác không bật.
- MySQL V49→V50 cách ly: 9 test integration bao gồm PNG/JPEG/WEBP thực, bytes/hash, ảnh giả/hỏng/quá dung lượng, pending delete/expiry/purge, mã đồng thời xuyên owner, retry đồng thời, hết 9999/ngày VN, scope/Manager capability, lắp/manual/rollback, thay theo kỳ và trước nhận phòng cho cả điện/nước, tiêu thụ qua các đoạn 50+20=70, không tạo hóa đơn/thanh toán ngoài nghiệp vụ.
- Controller: 3 test multipart/retry key, private headers/bytes, delete/history; bộ kiểm tra ảnh có sẵn vẫn đạt (6 test).
- Frontend: 8 test handler mới + 5 test monthly payment hồi quy, tổng 13/13. Chromium fixture: 3/3 (assets không mất dữ liệu; native file picker/readonly code/zoom/delete giữ mã vật lý; lắp điện và nước refresh đúng), 0 browser error; không gọi API ứng dụng.
- Bộ kiểm tra tập trung cuối sau review retry DELETE/rollback ảnh thứ hai: 18/18 (9 integration, 3 controller, 6 validator ảnh cũ). Schema cuối `meter_evidence_test_1ac7731763d5447cb60d9a3a89de820c`. MySQL test đã shutdown riêng, giữ nguyên schema/datadir để kiểm tra.
- TypeScript noEmit đạt; ESLint đạt 0 lỗi/2 cảnh báo cũ (checkouts-browser.test.cjs:497, integrations-browser.cjs:116). Prettier tất cả file Frontend sửa đạt. `npm.cmd run build -- --webpack` exit0, 128 trang, NEXT_AUDIT_DIST_DIR=.next-audit-meter-evidence và heap2GB. Hoàn nguyên tsconfig do Next tự thêm đường dẫn audit. Git diff --check đạt.
- Chưa kiểm thử bằng tài khoản thật trên localhost/Vercel hoặc Database chính. Test ảnh UI dùng API fixture; test lưu trữ/transaction/ACL thật dùng MySQL riêng. Không gọi AI.

## Hướng dẫn cập nhật Database an toàn — CHƯA THỰC HIỆN

1. Chỉ sau xác nhận riêng: xác định đúng server/schema/version, kiểm tra Flyway history/checksum đang ở V49. Không chạy Backend bản mới với auto-Flyway trên DB chính trước bước phê duyệt.
2. Thống nhất cửa sổ bảo trì và tạm dừng ghi/scheduler. Sao lưu đầy đủ bằng tài khoản quản trị được phép; dump nhất quán, bao gồm routines/triggers/events và `--hex-blob`. Không ghi mật khẩu vào lệnh hoặc commit backup.
3. Kiểm tra khôi phục bản sao lưu trên instance cách ly; đối chiếu bảng công tơ/events, hợp đồng, hóa đơn, thanh toán, điện nước. Thử V50 trên bản sao trước khi áp dụng thật.
4. Sau xác nhận và backup đã kiểm chứng, chạy migration một lần bằng công cụ Flyway/quy trình có sẵn. V50 chỉ tạo bảng và index; MySQL DDL không rollback toàn bộ như DML. Nếu lỗi, dừng để đánh giá, không Clean/Repair/reset schema tự động.
5. Kiểm tra version=50, hai bảng/index/FK mới và row counts/checksums nghiệp vụ cũ không đổi. Cập nhật Backend/Frontend đồng bộ trên môi trường được cho phép; không đổi .env hoặc thông tin kết nối trong lượt này.
6. Kiểm tra thủ công trên môi trường test đã có V50: lắp mới điện/nước với ảnh, manual fallback, ảnh tháo/lắp theo kỳ, ảnh trước nhận phòng, xem lịch sử sau reload, quyền chéo phạm vi, rollback khi nhập chỉ số sai, ảnh BOUND không xóa được. Không tạo dữ liệu thử trên DB chính.
7. Theo dõi dung lượng BLOB/backup và cleanup. Giữ counter; chỉ staging chưa gắn được dọn. Không xóa ảnh lịch sử để giảm dung lượng.
