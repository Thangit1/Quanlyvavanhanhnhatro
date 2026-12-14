# Nhà trọ – Dãy/tòa – Tầng – Phòng: tầng trực thuộc nhà trọ

## Phạm vi và trạng thái Database

Người dùng cho phép sửa Backend, Frontend và viết migration; việc migrate Database ứng dụng phải chờ xác nhận riêng. Chỉ khởi tạo MySQL test riêng ở `127.0.0.1:13319`, datadir `D:/DATN/smarthome-floor-mysql-test-20261214`; test tạo schema ngẫu nhiên `floor_structure_test_*` và giữ lại để kiểm tra. Không đọc cấu hình kết nối ứng dụng cho test này. Không chạy Flyway Clean, DROP DATABASE, TRUNCATE, không khởi động/restart Backend ứng dụng.

## Migration V49

`V49__Allow_property_floors.sql` nối tiếp V48, không sửa migration cũ:

- Thêm `floors.property_id`, backfill qua `buildings.property_id`, giữ nguyên `updated_at`, sau đó đặt NOT NULL.
- Cho phép `floors.building_id` NULL. Không tạo dãy/tòa mặc định hoặc tự chuyển phòng.
- FK nhà trọ; FK ghép `(property_id, building_id)` bảo đảm dãy thuộc đúng nhà trọ; FK ghép phòng `(property_id, floor_id)` chống tham chiếu tầng khác nhà trọ.
- Thay FK tầng→dãy có cascade bằng FK ghép không cascade, tránh xóa dây chuyền tầng. FK phòng→tầng và phòng→dãy hiện có tiếp tục chặn xóa khi còn phòng.
- Unique `(property_id, COALESCE(building_id,0), code)` qua cột generated: mã tầng trùng bị chặn trong phạm vi trực thuộc nhà trọ hoặc trong từng dãy. Giữ unique cũ để tương thích.
- Không thêm unique tên trên dữ liệu cũ để tránh làm hỏng migration nếu tên lịch sử trùng. API kiểm tra mã/tên theo phạm vi, khóa nhà trọ và dùng đọc `FOR UPDATE` để tránh snapshot cũ khi tạo đồng thời.

Không cập nhật bảng hợp đồng, khách thuê, hóa đơn, thanh toán, điện nước hoặc bảo trì. Test chụp toàn bộ các bảng trước/sau V49 (trừ floors và lịch sử Flyway), so sánh giữ nguyên; đối chiếu riêng toàn bộ cột cũ của tầng, bao gồm ID, cha và timestamp.

## Hợp đồng API

- Giữ `POST /api/admin/buildings/{id}/floors` với payload `SaveFloor` cũ.
- Thêm `POST /api/admin/properties/{id}/floors` nhận `buildingId` tùy chọn, `code`, `name`, `floorNumber`, `displayOrder`.
- `buildingId` bỏ trống/null: tầng trực thuộc nhà trọ; có giá trị: xác minh dãy thuộc nhà trọ đó. Chỉ Owner/Manager có quyền trong phạm vi được tạo.
- Options tầng giữ `parentId` là ID dãy/null và bổ sung `propertyId`. Detail nhà trọ giữ nguyên `buildings[].floors`, thêm `floors` cho tầng trực thuộc.
- Room/bulk room tiếp tục nhận `propertyId`, `buildingId`, `floorId` hiện có; cả hai ID phụ có thể null. Validation xác minh đúng cả nhà trọ lẫn loại cha của tầng.
- Cập nhật số tầng nhà trọ, join tên tầng lúc tạo/cập nhật phòng, options hóa đơn/bảo trì. Không sửa công thức, số tiền hoặc quy trình nghiệp vụ.

## File ứng dụng và kiểm thử thay đổi trong lượt triển khai

Backend, dưới `boarding-house-backend/src/main/`:

- `resources/db/migration/V49__Allow_property_floors.sql`
- `java/com/thangit/boardinghouse/controller/AdminPropertyController.java`
- `java/com/thangit/boardinghouse/dto/request/property/AdminPropertyRequests.java`
- `java/com/thangit/boardinghouse/dto/response/property/AdminPropertyResponses.java`
- `java/com/thangit/boardinghouse/dto/response/maintenance/AdminMaintenanceResponses.java`
- `java/com/thangit/boardinghouse/service/AdminPropertyService.java`
- `java/com/thangit/boardinghouse/service/impl/AdminPropertyServiceImpl.java`
- `java/com/thangit/boardinghouse/repository/AdminPropertyRepository.java`
- `java/com/thangit/boardinghouse/repository/AdminInvoiceRepository.java`
- `java/com/thangit/boardinghouse/repository/AdminMaintenanceRepository.java`

Backend test, dưới `boarding-house-backend/src/test/java/com/thangit/boardinghouse/`:

- `controller/PropertyFloorControllerTest.java`: route cũ/mới, payload không có dãy, validation.
- `service/PropertyFloorMysqlTest.java`: V48→V49, bảo toàn dữ liệu, bốn mô hình, scope, FK, mã trùng, tên trùng đồng thời, options/số tầng/bộ lọc liên quan.
- `service/PropertyWorkspaceMysqlTest.java`, `service/RoomMeterManagementMysqlTest.java`: bổ sung property_id cho INSERT fixture tầng sau migration mới; không thay đổi nghiệp vụ test.

Frontend, dưới `boarding-house-frontend/`:

- `src/components/admin/properties/property-structure.tsx`: chọn nhà trọ/dãy, tạo tầng tùy chọn dãy, panel hiển thị tầng trực tiếp và tổng tầng.
- `src/components/admin/properties/room-pages.tsx`: bật nút khi có nhà trọ, lọc theo loại cha, hint mới, validation và giữ form.
- `src/components/admin/properties/room-workspace-ui.tsx`: bộ chọn tầng trong tạo phòng hàng loạt hỗ trợ tầng trực thuộc.
- `src/components/admin/invoices/invoice-form-pages.tsx`: bộ chọn tầng hóa đơn theo đúng phạm vi, không thay đổi tính tiền.
- `src/hooks/use-admin-properties.ts`, `src/services/admin-property.service.ts`: gửi tầng theo API nhà trọ, dãy tùy chọn; tái sử dụng invalidation hiện có.
- `src/types/admin-property.ts`, `src/types/admin-invoice.ts`, `src/types/admin-maintenance.ts`: kiểu dữ liệu cha nullable/propertyId/tầng trực tiếp.
- `scripts/property-structure.test.cjs`: 15 kiểm thử handler component cách ly, không gọi API thật.

Ghi chú quy trình: `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`, báo cáo này. Giữ nguyên các thay đổi đổi mật khẩu, trang nhà trọ và ghi chú từ lượt trước.

## Kiểm chứng

- Backend `mvnw.cmd -q -Dfloors.mysql=true test` với giới hạn JVM: **1104 tổng, 299 chạy đạt, 805 opt-in bỏ qua, 0 failure/error**. Có 3 controller test và 3 integration test mới (một test bao gồm toàn bộ bốn mô hình).
- MySQL 8.0.46 cách ly: V48→V49 đạt, snapshot giữ nguyên, FK/mã trùng/phân quyền/bộ chọn liên quan đạt. Test đồng thời đã tái hiện lỗi consistent-read snapshot và xác nhận sửa bằng `FOR UPDATE`. Schema cuối: `floor_structure_test_61ecefa2f0f04fc385a0c2ff1d3552fd`.
- Frontend `node --test scripts/property-structure.test.cjs`: **15/15**. TypeScript đạt; ESLint đạt, 0 lỗi/2 cảnh báo cũ tại scripts/checkouts-browser.test.cjs:497 và scripts/integrations-browser.cjs:116.
- Frontend `npm.cmd run build -- --webpack`: **exit 0, 128 trang**, NEXT_AUDIT_DIST_DIR=.next-audit-property-floors, NODE_OPTIONS=--max-old-space-size=2048. Đã hoàn nguyên tsconfig do Next tự thêm đường dẫn audit; không thay đổi cấu hình dự án.
- Prettier check và git diff --check đạt. MySQL test đã shutdown riêng qua cổng 13319, giữ nguyên datadir/schema. Chưa kiểm thử bằng trình duyệt/tài khoản thật; các handler component và service/repository/API được kiểm tra cách ly.

Giới hạn bộ nhớ dùng khi chạy Maven: `MAVEN_OPTS=-Xms32m -Xmx256m -XX:ReservedCodeCacheSize=48m -XX:TieredStopAtLevel=1`, Surefire `-DargLine=-Xms32m -Xmx384m -XX:ReservedCodeCacheSize=48m -XX:TieredStopAtLevel=1`. Không thay đổi cấu hình dự án để né lỗi.

## Thử thủ công trên localhost sau khi Database kiểm thử đã có V49

1. Dùng Backend nối Database kiểm thử; đăng nhập Owner hoặc Manager được phân công. Không khởi động Backend mới với cấu hình Database ứng dụng trước khi được phép migrate.
2. Tạo phòng theo bốn mô hình: Nhà trọ→Phòng; Nhà trọ→Tầng→Phòng; Nhà trọ→Dãy→Phòng; Nhà trọ→Dãy→Tầng→Phòng.
3. Không chọn dãy: nút thêm tầng khả dụng, hộp thoại mặc định trực thuộc nhà trọ, danh sách chỉ có tầng trực tiếp của đúng nhà trọ. Chọn dãy: danh sách chỉ có tầng trong dãy đó.
4. Nhập tên/mã/giá/ảnh phòng rồi thêm tầng/dãy; kiểm tra giữ nguyên nội dung và tự chọn ID vừa tạo. Đổi nhà trọ/dãy kiểm tra reset các ID phụ.
5. Thử trùng mã/tên trong cùng phạm vi, cùng mã ở phạm vi khác, nhập dãy của nhà trọ khác; API phải từ chối thao tác sai. Kiểm tra Manager không được phân công và Accountant không tạo được cấu trúc.
6. Mở lại chi tiết/chỉnh sửa phòng và panel nhà trọ; kiểm tra tên tầng, tổng tầng, bộ lọc phòng, bộ chọn tầng hóa đơn; kiểm tra màn hình nhỏ không tràn ngang.

## Trước khi áp dụng vào Database đang sử dụng — chưa thực hiện

- Cần xác nhận riêng của người dùng; sao lưu đầy đủ schema/data/routines/triggers/events bằng công cụ quản trị có sẵn, bảo vệ file backup và kiểm tra khôi phục trên instance cách ly trước khi migrate.
- Kiểm tra phiên bản hiện tại là V48, checksum hợp lệ, không có floor mồ côi hoặc phòng tham chiếu floor thuộc nhà trọ khác. Nếu phát hiện dữ liệu không nhất quán, dừng và báo cáo; không tự sửa liên kết.
- Chạy V49 một lần trong cửa sổ bảo trì đã thống nhất, rồi phát hành Backend/Frontend đồng bộ. MySQL DDL không rollback toàn bộ như transaction DML; không khởi động bản Backend mới với auto-Flyway trên DB thật trước bước xác nhận/sao lưu.
- Không dùng Clean, xóa schema hoặc reset dữ liệu để xử lý lỗi. Không commit/push/deploy trong lượt này.
