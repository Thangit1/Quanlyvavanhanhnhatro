# Validation Số tầng (tùy chọn) — 2026-12-15

## Hành vi

- Thêm tầng trực tiếp hoặc theo dãy và sửa số tầng dùng chung `PropertyStructureCreateDialog` và `isValidFloorNumber`.
- `type=number`, `min=0`, `step=1`, inputMode numeric; giữ giới hạn Integer hiện có 2147483647. Chuỗi rỗng hợp lệ, 0 là tầng trệt.
- Chặn ký tự không phải chữ số khi gõ (giữ phím tắt/navigation), chặn paste sai; kiểm tra raw draft, native badInput và khi submit. Lỗi tô viền đỏ, aria-invalid, thông báo chính xác: “Số tầng phải là số nguyên lớn hơn hoặc bằng 0.” Nút Lưu bị vô hiệu hóa và handler cũng chặn gửi.
- Sửa sai về giá trị hợp lệ hoặc xóa trống sẽ bỏ lỗi. Không tự biến -1 thành 1 hoặc 1.5 thành 1.
- Backend dùng @Min(0) và deserializer riêng cho trường số tầng để từ chối số âm, token decimal (kể cả 1.0/1e2), chuỗi/ký tự/boolean, vượt Integer; null/omitted hợp lệ. Không đổi Jackson toàn cục hoặc các trường số nghiệp vụ khác.

## Chỉnh sửa số tầng

Mã trước lượt này không có form/API sửa tầng. Để áp dụng validation cả thêm/sửa, bổ sung thao tác **Sửa số tầng** tại mỗi tầng trong panel cấu trúc nhà trọ (chi tiết/chỉnh sửa nhà trọ), cho cả tầng trực tiếp và tầng thuộc dãy.

- Dùng chung dialog, khóa tên/mã/dãy, chỉ cho sửa số tầng.
- PATCH `/api/admin/floors/{id}/number`, body `{ "floorNumber": 0 }` hoặc null để bỏ số tầng.
- Service lấy property của tầng ở server, xác minh Owner/Manager đúng phạm vi, khóa nhà trọ và chỉ UPDATE floor_number, ghi activity. Không đổi ID, tên, cha hoặc dữ liệu phòng/hợp đồng/hóa đơn/điện nước.
- Hook invalidate theo cơ chế hiện có để tải lại panel sau lưu; null không bị đổi thành 0.
- Hai API tạo tầng cũ/mới giữ nguyên đường dẫn và hợp đồng ngoài validation trường số tầng.

## File thay đổi trong lượt này

Frontend dưới `boarding-house-frontend/`:

- `src/lib/floor-number.ts`: quy tắc/chuỗi thông báo dùng chung.
- `src/components/admin/properties/property-structure.tsx`: input validation, sửa số tầng dùng cùng dialog và nút trên panel.
- `src/services/admin-property.service.ts`: PATCH chỉ số tầng.
- `src/hooks/use-admin-properties.ts`: mutation cập nhật và refresh hiện có.
- `scripts/property-structure.test.cjs`: hồi quy thêm/sửa, gõ/paste/submit, 0/blank, viền đỏ, dữ liệu sai, phạm vi và bốn mô hình.

Backend dưới `boarding-house-backend/src/`:

- `main/java/com/thangit/boardinghouse/common/validation/FloorNumberDeserializer.java`.
- `main/java/com/thangit/boardinghouse/dto/request/property/AdminPropertyRequests.java`.
- `main/java/com/thangit/boardinghouse/controller/AdminPropertyController.java`.
- `main/java/com/thangit/boardinghouse/service/AdminPropertyService.java`.
- `main/java/com/thangit/boardinghouse/service/impl/AdminPropertyServiceImpl.java`.
- `main/java/com/thangit/boardinghouse/repository/AdminPropertyRepository.java`.
- `test/java/com/thangit/boardinghouse/controller/PropertyFloorControllerTest.java`.
- `test/java/com/thangit/boardinghouse/dto/request/FloorNumberValidationTest.java`.
- `test/java/com/thangit/boardinghouse/service/FloorNumberServiceTest.java`.

Ghi chú: docs/bo-nho/ke-hoach.md, docs/bo-nho/dang-lam.md và báo cáo này. Các thay đổi V49 và những lượt trước được giữ nguyên, không chỉnh migration/schema/.env, không chạy DB, không commit/push/deploy.

## Kiểm chứng

- `node --test scripts/property-structure.test.cjs`: 19/19 đạt.
- Maven `-Dtest=PropertyFloorControllerTest,FloorNumberValidationTest,FloorNumberServiceTest test`: 10/10 đạt (6 controller, 1 DTO, 3 service), không gọi Database; kiểm tra cả tạo theo nhà trọ/dãy và PATCH sửa số tầng, validation và phân quyền.
- TypeScript noEmit đạt. ESLint đạt, 0 lỗi/2 cảnh báo cũ tại scripts/checkouts-browser.test.cjs:497 và scripts/integrations-browser.cjs:116.
- `npm.cmd run build -- --webpack`: exit 0, 128 trang; NEXT_AUDIT_DIST_DIR=.next-audit-floor-validation, NODE_OPTIONS=--max-old-space-size=2048. Hoàn nguyên tsconfig do Next tự thêm đường dẫn audit. Prettier check và git diff --check đạt.
- Chưa chạy kiểm thử trình duyệt với tài khoản thật, chưa gọi API ghi dữ liệu thật. Test handler component, MockMvc và Mockito cách ly.

## Kiểm tra thủ công trên môi trường kiểm thử đã có V49

1. Đăng nhập Owner/Manager đúng phạm vi. Thêm tầng trực tiếp và tầng theo dãy: để trống, nhập 0, nhập 12 đều hợp lệ.
2. Thử gõ/dán -1, 1.5, 1e2, chữ cái; kiểm tra viền đỏ, thông báo chính xác và không lưu được. Sửa thành 1 hoặc xóa trống để bỏ lỗi.
3. Tại chi tiết nhà trọ → Cấu trúc dãy/tòa và tầng → Sửa số tầng, lặp lại các trường hợp trên cho cả tầng trực tiếp và theo dãy. Tên/mã/cha không được chỉnh trong thao tác này.
4. Lưu 0, mở lại thấy 0; lưu trống, mở lại thấy trống. Kiểm tra số tầng cập nhật sau refresh; phòng đã nhập không bị thay đổi vị trí hoặc nội dung.
5. Chỉ gửi request ghi trên Database kiểm thử. Database đang sử dụng vẫn chờ xác nhận riêng cho V49, không khởi động Backend mới có auto-migration vào DB đó.
