# Lắp công tơ ban đầu theo từng loại — 2026-12-15

## Nguyên nhân xác nhận từ mã nguồn

`InitialRoomMeterForm.submit()` luôn gọi `setOpen(false)` sau POST thành công. Do đó form đóng ngay cả khi API trả về phòng vẫn thiếu loại công tơ còn lại. Mã cũ không có thông tin rõ loại còn được lắp và không reset toàn bộ trường nhập theo lần lưu; người dùng phải tự mở lại form.

Backend `RoomMeterService.management()` đã lấy các `meter_type` đăng ký theo phòng, tính `installableTypes` bằng cách loại từng loại đã tồn tại và đặt `canInstall = !allowed.isEmpty()`. Không tìm thấy lỗi gộp hai loại thành một điều kiện ở Backend hiện tại. `install()` khóa phòng, kiểm tra phạm vi/quyền và phòng đang sử dụng trước khi truy vấn công tơ theo **room_id + meter_type**; giữ nguyên chống lắp lại cả công tơ INACTIVE và retry cùng yêu cầu không tạo thêm bản ghi. Không nới lỏng điều kiện để che lỗi giao diện.

## Thay đổi

- Form gọi service qua mutation/hook hiện có. Sau thành công, refresh các query phòng và nghiệp vụ liên quan, giữ form mở nếu cha vẫn cho phép lắp; loại đã có biến mất khỏi lựa chọn theo dữ liệu Backend.
- Reset form và ảnh đang hiển thị theo phòng/loại/lần lưu để không mang mã vật lý, chỉ số hoặc mã ảnh đã gắn sang công tơ tiếp theo. Không xóa ảnh BOUND hoặc dữ liệu công tơ đã lưu.
- Hiển thị rõ loại còn thiếu được phép lắp. Khi Backend báo đủ hai loại hoặc có chặn nghiệp vụ/phân quyền, form ẩn và dùng reason của Backend.
- Sửa câu thông báo đủ công tơ của Backend cho rõ “cả công tơ điện và nước”. Không đổi endpoint, DTO, schema, migration, công thức điện nước hoặc quy trình bàn giao/thay thế.

| Trạng thái đăng ký | Lựa chọn khi phòng và tài khoản đủ điều kiện |
| --- | --- |
| Chưa có điện/nước | Điện và nước |
| Chỉ có điện | Nước |
| Chỉ có nước | Điện |
| Có cả hai | Ẩn form lắp ban đầu |

## File sửa

1. `boarding-house-frontend/src/components/shared/initial-room-meter-form.tsx`: giữ mở/reset sau lưu, dùng hook và nút submit tường minh.
2. `boarding-house-frontend/src/components/shared/room-meter-management.tsx`: mô tả loại còn thiếu và key theo phòng.
3. `boarding-house-frontend/src/hooks/use-admin-properties.ts`: mutation installMeter, tái sử dụng refresh query phòng hiện có.
4. `boarding-house-frontend/src/services/admin-property.service.ts`: typed InitialMeterInstall và POST API hiện có.
5. `boarding-house-frontend/scripts/room-meters-browser-fixture.cjs`: trạng thái fixture lưu qua reload; tùy chọn lấy dữ liệu thật từ test bridge.
6. `boarding-house-frontend/scripts/room-meters-browser.test.cjs`: hai thứ tự, tự tiếp tục form, reset dữ liệu, reload và tùy chọn bridge service/MySQL thật.
7. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/RoomMeterService.java`: làm rõ câu reason khi đủ hai loại, giữ điều kiện cũ.
8. `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/MeterEvidenceMysqlTest.java`: hai thứ tự với ảnh V50 thật, chống trùng/idempotency, bảo toàn công tơ đầu tiên, chặn phòng occupied/vai trò không được phép; browser đọc lại dữ liệu MySQL.
9. Báo cáo này và `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`.

## Kiểm thử

- Backend: 21/21 đạt, 0 failure/error/skip: MeterEvidenceMysqlTest 12, MeterEvidenceControllerTest 3, PropertyImageStorageTest 6. JDK/Maven và test heap giới hạn để tránh thiếu bộ nhớ; không sửa cấu hình dự án.
- MySQL riêng **127.0.0.1:13319**, schema mới `meter_evidence_test_b8471cafeb2b4479ab3594f10b974d6d`, giữ để kiểm tra. Không dùng MySQL ứng dụng 3306. Không sửa migration; test chạy V49→V50 như suite ảnh có sẵn.
- Cả điện→nước và nước→điện với ảnh thực: sau lần đầu allowed chỉ còn loại thứ hai; sau lần hai allowed rỗng, canInstall=false. Retry không thêm bản ghi; yêu cầu khác cùng loại bị từ chối; giá trị công tơ đầu vẫn 12.5; ảnh liên kết BOUND đúng event; không tạo hóa đơn hoặc thanh toán.
- Chromium thực: 4/4 ca fixture đạt, 0 browser error; gồm tài sản không mất dữ liệu, native file picker/readonly mã/zoom/delete ảnh giữ mã vật lý, điện→nước và nước→điện qua reload.
- Chromium + MySQL thật: `browserSequentialInstallAndReloadWithPersistedData` đạt. Test-only HTTP bridge do JUnit mở trên loopback/cổng ngẫu nhiên gọi **RoomMeterService thật trong transaction**, browser render component React thật, POST từng loại và GET lại trạng thái từ SQL sau reload ở cả hai thứ tự. Bridge ánh xạ ID phòng fixture sang phòng của schema test; không thêm API vào ứng dụng và không tác động xác thực/phân quyền ứng dụng. Đây không phải kiểm thử đăng nhập và toàn bộ trang Next.js trên tài khoản sản xuất.
- Frontend Node: 9/9 đạt (transport multipart Axios và uploader V50).
- TypeScript noEmit đạt; ESLint 0 lỗi, 2 cảnh báo cũ tại checkouts-browser.test.cjs:497 và integrations-browser.cjs:116. Prettier toàn bộ file Frontend sửa đạt; git diff --check đạt.
- Build Frontend: `npm run build -- --webpack` exit 0, 128 trang, ở thư mục riêng `.next-audit-initial-meters`, heap 2 GB. Hoàn nguyên thay đổi tsconfig do Next tự thêm đường dẫn audit. MySQL kiểm thử đã dừng sau khi hoàn tất, giữ schema và datadir; không để lại Backend/Frontend kiểm thử chiếm cổng 3000.

## Kiểm tra thủ công trên localhost

1. Chạy Backend bản mã nguồn hiện tại và Frontend; nếu terminal dev đang ở 3001, Ctrl+C rồi `npm run dev -- --port 3000` khi cổng 3000 trống. Không cần chạy migration mới.
2. Đăng nhập Owner hoặc Manager đúng nhà trọ, có quyền CONTRACT_APPROVE. Chọn phòng chưa sử dụng, chưa đăng ký công tơ; mở Chỉnh sửa phòng → Quản lý công tơ.
3. Lắp điện với mã vật lý thực tế, chỉ số/căn cứ hợp lệ và ảnh hoặc mã biên bản. Sau lưu, kiểm tra thẻ điện, form còn mở với duy nhất nước; các trường nhập và ảnh của lần trước đã reset.
4. F5: thẻ điện vẫn có và nút lắp ban đầu vẫn cho chọn nước. Lắp nước, kiểm tra hai thẻ rồi F5: không còn form lắp ban đầu.
5. Trên phòng kiểm thử khác được phép ghi, làm ngược nước trước điện sau. Không tạo nghiệp vụ giả trên Database chính chỉ để thử. Phòng đang sử dụng phải giữ chặn lắp ban đầu và đi đúng quy trình thay thế theo kỳ.

Không ghi dữ liệu thử vào DB chính, không sửa `.env`, cấu hình Vercel/Cloudflare, không commit/push/deploy.
