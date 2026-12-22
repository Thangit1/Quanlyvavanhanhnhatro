# Hoàn thiện bảo trì định kỳ — kiểm chứng local ngày 22/12/2026

Tài liệu này ghi nhận lần kiểm tra local kết thúc19:04 ngày22/12. Yêu cầu phát hành tiếp theo và kết quả nghiệm thu đầy đủ được ghi riêng tại [QA_V56_RELEASE_2026-12-22.md](QA_V56_RELEASE_2026-12-22.md); trạng thái V55 bên dưới là tại thời điểm kiểm tra lịch sử.

## Kết quả và phạm vi

Đã hoàn thiện luồng kế hoạch → phát sinh công việc → kỹ thuật thực hiện → Chủ nhà/Quản lý nghiệm thu → cập nhật tài sản và kỳ tiếp theo. Chỉ chạy trên MySQL giả lập cổng **13334**, Backend **18086**, Frontend **3005**. Không commit, push, deploy hoặc migrate Database vận hành.

Đây là phần phát triển local theo yêu cầu mới, chưa phải bản phát hành thay thế V55 phục vụ bảo vệ. V55 vẫn chạy JAR/build đã nghiệm thu trên 8080/3000, MySQL 3306 ở migration 55. Migration mới mang số **56** vì đã đối chiếu phiên bản thực tế; chưa áp dụng production, chưa đặt tên một bản phát hành mới.

## Nguyên nhân và hiện trạng trước khi sửa

| Thành phần | Đã có | Thiếu trước yêu cầu này |
|---|---|---|
| Kế hoạch | Bảng `preventive_maintenance_plans`; API `/api/admin/maintenance/plans` đọc/tạo đơn giản; trang `/admin/maintenance/preventive` với form tối giản | Điểm truy cập từ trang bảo trì/tài sản; form đầy đủ, liên kết thiết bị, cập nhật/lifecycle, thống kê và lọc |
| Scheduler | Cơ chế scheduling chung của ứng dụng | Chưa có scheduler sinh công việc định kỳ, khóa chu kỳ và liên kết kế hoạch–công việc |
| Lịch | Danh sách công việc có lịch thực hiện | Chưa có tháng/tuần/danh sách, chưa thể hiện kỳ kế hoạch chưa phát sinh công việc |
| Kỹ thuật | API lấy kế hoạch theo người được phân công; quy trình công việc/checklist/ảnh/vật tư/chi phí/hoàn thành | Kế hoạch chỉ là các hàng dữ liệu, chưa tự sinh công việc để thực hiện và chưa nối nghiệm thu với kỳ tiếp theo |
| Tài sản | CRUD, lịch sử, liên kết công việc sửa chữa | Thiếu thao tác lập kế hoạch trực tiếp cho thiết bị |

Vì vậy vấn đề bao gồm cả giao diện khó tìm/chưa đủ và nghiệp vụ Backend chưa triển khai; thêm một nút đơn lẻ không giải quyết được luồng định kỳ. Giữ API kế hoạch cũ để tương thích, mở rộng bảng hiện hữu và tái sử dụng `maintenance_requests` cùng quy trình sửa chữa đang có.

## Chức năng đã bổ sung

- Trang bảo trì có nút **Bảo trì định kỳ**; từng tài sản có **Lập lịch bảo trì**, truyền sẵn nhà/phòng/thiết bị vào form. Đã sửa lỗi mất nhà trọ điền sẵn khi dữ liệu phạm vi tải chậm.
- Trang kế hoạch có tạo, chi tiết, cập nhật, tạm dừng, tiếp tục, kết thúc; yêu cầu lý do khi đổi trạng thái và kiểm tra phiên bản để tránh ghi đè. Giữ lịch sử, không xóa kế hoạch.
- Form có tên, nhà, phòng/khu chung, thiết bị, loại/nội dung/checklist, chu kỳ ngày/tuần/tháng/năm, khoảng lặp, ngày bắt đầu/kỳ tiếp theo/ngày kết thúc tùy chọn, kỹ thuật phụ trách, ưu tiên, dự toán, số ngày nhắc trước, trạng thái và tự sinh việc. Giữ tương thích chu kỳ quý cũ.
- Thống kê tổng/sắp đến hạn/quá hạn/kết thúc và số công việc đã hoàn tất; tìm kiếm và lọc nhà/phòng/thiết bị/kỹ thuật/trạng thái. Có loading, rỗng, lỗi, thành công; dùng component hiện hữu, nhãn tiếng Việt và giao diện responsive.
- Lịch tháng/tuần/danh sách, lọc nhà và loại công việc, phân biệt sự cố/định kỳ, hiển thị thiết bị/phòng/người thực hiện/trạng thái, mở chi tiết trực tiếp. Kỳ kế hoạch đang hoạt động chưa có việc cũng xuất hiện. Việc có giờ kết thúc đã qua trong hôm nay được tính quá hạn.
- Cổng kỹ thuật thể hiện kế hoạch được giao, công việc liên kết, lịch sử và kỳ sắp tới. Dùng lại tiếp nhận/tiến độ/checklist/ảnh trước-sau/đề xuất vật tư–chi phí/báo hoàn thành. Kỹ thuật không được tự nghiệm thu hoặc phê duyệt chi phí.

## Quy tắc Backend và dữ liệu

API mới: `/api/admin/maintenance/preventive-plans` có GET danh sách, POST tạo, GET `/{id}`, PUT `/{id}`, POST `/{id}/pause`, `/resume`, `/finish`, `/generate`; GET `/calendar` đọc các kỳ chưa có công việc. API cũ `/api/admin/maintenance/plans` giữ nguyên.

- OWNER/MANAGER phải có phạm vi nhà trọ hợp lệ; nhân viên được giao phải là kỹ thuật với phân công đang hoạt động, có quyền cập nhật tại đúng nhà. Kỹ thuật chỉ thấy kế hoạch/công việc của mình trong phạm vi hợp lệ. Quyền đọc/ghi tài chính kiểm tra riêng, dự toán được che khi thiếu quyền đọc.
- Scheduler dùng cơ chế sẵn có, giao dịch riêng cho từng kế hoạch. Chỉ kế hoạch ACTIVE, đến hạn, bật tự động mới sinh việc. Kế hoạch cũ mặc định `auto_create=false` để tránh tự phát sinh hàng loạt khi nâng cấp.
- Khóa hàng kế hoạch kết hợp unique key `(preventive_plan_id, preventive_due_date)` chống trùng ở Database. Lệnh sinh thủ công trả lại công việc cùng kỳ nếu đã có. Luồng nghiệm thu khóa kế hoạch trước công việc để thống nhất thứ tự khóa; đọc khóa hiện thời tránh snapshot cũ dưới InnoDB Repeatable Read.
- Công việc loại PREVENTIVE liên kết kế hoạch/tài sản, chụp checklist tại lúc sinh, dùng luồng giao việc/lịch sử/thông báo hiện hữu. Lịch mặc định **09:00, 60 phút**, điều chỉnh qua quy trình lịch công việc hiện có. Thông báo nhắc trước có dấu mốc theo kỳ để không gửi lặp mỗi lượt quét.
- Sau nghiệm thu đạt: kiểm tra checklist bắt buộc/ảnh sau, cập nhật lịch sử và ngày bảo trì thiết bị bằng luồng hiện hữu, tính kỳ tiếp theo đúng một lần trong cùng giao dịch. Nghiệm thu không đạt không tiến kỳ.
- Chu kỳ giữ mốc gốc cho ngày cuối tháng/năm nhuận. Nghiệm thu trễ bỏ qua các kỳ đã lỡ, chọn kỳ sau ngày hiện tại và ngày đến hạn; không tạo dồn công việc bù. Hết ngày kết thúc thì kết thúc kế hoạch khi đủ điều kiện.
- Tạm dừng chặn việc mới, không xóa việc đang làm. Hoàn tất việc trong lúc tạm dừng cập nhật kỳ nhưng không tự tiếp tục kế hoạch. Kế hoạch đã kết thúc không được tiếp tục. Công việc đã hủy vẫn giữ khóa kỳ, không tự sinh việc thứ hai cùng kỳ.
- Sau khi đã có việc, không đổi nhà/phòng/tài sản; đang có việc chưa đóng thì không đổi chu kỳ/ngày/người phụ trách. Thay checklist tương lai không sửa checklist của việc đã sinh.
- Tạo kế hoạch/sinh việc không tạo thực chi. Kiểm thử xác nhận phê duyệt đề xuất không tự tạo thanh toán/phiếu chi đã trả hoặc tăng `actual_cost`; quy trình vật tư/duyệt chi hiện hữu được giữ.

Migration `V56__Complete_preventive_maintenance_cycles.sql` chỉ bổ sung cột/FK/index cho bảng kế hoạch và yêu cầu, unique key theo kỳ và bảng `preventive_plan_events`. Không sửa migration đã áp dụng, không reset/seed dữ liệu production. Kiểm thử nâng cấp V55→56 so sánh mọi cột cũ của các bảng trước nâng cấp, giữ nguyên dữ liệu; chạy migrate lại không phát sinh migration.

## Kết quả kiểm thử

| Nhóm | Kết quả | Phạm vi |
|---|---|---|
| Backend chọn theo thay đổi | **75/75**, 0 fail/error/skip | 51 ca hồi quy bảo trì/vật tư/chi phí/kỹ thuật; 23 ca mới và 1 fixture trình duyệt |
| MySQL nghiệp vụ định kỳ | **18/18** trong tổng trên | CRUD/lifecycle, phạm vi, kỹ thuật không hợp lệ/bị thu quyền, tự sinh việc, nhắc/thông báo, rollback, nghiệm thu, checklist/ảnh/tài sản, không thực chi |
| Đồng thời/idempotency | Đạt | 8 luồng cùng sinh một kỳ, gọi lặp, đọc qua service mới; chỉ một công việc |
| Khởi động lại JVM thật | Đạt | 4 kỳ trước/sau restart, mỗi kỳ vẫn đúng 1 công việc; scheduler thực chạy 2 giây trong môi trường giả lập |
| Chu kỳ/validation/nâng cấp | **5/5** trong tổng trên | Cuối tháng/năm nhuận, validation tiếng Việt, V55→56 và rerun |
| Frontend Node | **38/38** | Bộ định kỳ mới và hồi quy material proposal/photo/numeric |
| Chrome + BFF + JWT + MySQL thật | **41/41**, 7 ảnh | Tạo/cập nhật/pause/resume/manual duplicate/auto scheduler, lịch 3 chế độ, mobile, kỹ thuật checklist/ảnh/hoàn thành, cấm tự nghiệm thu, Chủ nhà tiến kỳ, scope MANAGER, chặn TENANT/ACCOUNTANT |
| TypeScript / production build | Đạt | Bản frontend local r3; Backend package Java 21 đạt |
| ESLint | 0 lỗi, 2 cảnh báo cũ | `checkouts-browser.test.cjs` unused `fill`; `integrations-browser.cjs` unused expression |

Đếm XML cuối của đúng 10 test class được chọn, không cộng retry, không tuyên bố đã chạy lại toàn bộ test Backend của dự án. Một lỗi thực tế về điền sẵn nhà đã được sửa và kiểm chứng lại; lỗi kỳ vọng upload 200 thay vì 201 và payload validation thiếu primitive thuộc bộ kiểm thử đã được chỉnh đúng hợp đồng API. Log lần lỗi vẫn được giữ.

## Đối chiếu môi trường vận hành

- HEAD và origin/develop vẫn `5509b5817a3b09f7ee4383d8fa16c4706b3e980f`; thay đổi mới còn local, chưa staging/commit/push.
- Backend V55 PID **21916**, Frontend V55 PID **13904**, MySQL PID **7208**, cổng **8080/3000/3306** không đổi. Hai health trực tiếp/BFF trả 200.
- JAR V55 SHA-256 `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A`; frontend V55 BUILD_ID `iXjGAriQjYFfkjeC3vBh9` giữ nguyên. `.env`, `.env.local`, cấu hình bảo mật/build và hash migration gốc V1–V55 không đổi.
- Flyway production **55**, 0 migration failed. Fingerprint 184 bảng/1408 dòng tại **17:15:30 và 18:58:18 ngày 22/12** cùng `07D1994DBCB6BC1DFC36EAE801350CB63D1E36505C63E6C488238C0A73B86E89`, theo danh sách loại trừ phiên/audit/metadata đăng nhập/last-scan ghi trong JSON.
- So với mốc của nhiệm vụ bảo vệ trước đó, có một hàng `meter_evidence_files` đã khác trước mốc 17:15; không quy thay đổi này cho kiểm thử hiện tại và không phục hồi dữ liệu. Các thao tác trên production của nhiệm vụ này chỉ đọc; toàn bộ tạo/cập nhật/upload/nghiệm thu thử dùng dữ liệu giả lập.

## Danh sách 31 file ứng dụng thay đổi

Backend (`boarding-house-backend/src/`):

1. `main/java/com/thangit/boardinghouse/config/PreventiveMaintenanceScheduler.java`
2. `main/java/com/thangit/boardinghouse/controller/PreventiveMaintenanceController.java`
3. `main/java/com/thangit/boardinghouse/dto/response/maintenance/PreventiveMaintenanceModels.java`
4. `main/java/com/thangit/boardinghouse/dto/response/maintenance/AdminMaintenanceResponses.java`
5. `main/java/com/thangit/boardinghouse/dto/response/maintenance/TechnicianResponses.java`
6. `main/java/com/thangit/boardinghouse/repository/PreventiveMaintenanceRepository.java`
7. `main/java/com/thangit/boardinghouse/repository/AdminMaintenanceRepository.java`
8. `main/java/com/thangit/boardinghouse/repository/TechnicianPortalRepository.java`
9. `main/java/com/thangit/boardinghouse/service/PreventiveMaintenanceService.java`
10. `main/java/com/thangit/boardinghouse/service/impl/AdminMaintenanceServiceImpl.java`
11. `main/resources/db/migration/V56__Complete_preventive_maintenance_cycles.sql`
12. `test/java/com/thangit/boardinghouse/service/PreventiveMaintenanceMysqlTest.java`
13. `test/java/com/thangit/boardinghouse/service/PreventiveRecurrenceTest.java`
14. `test/java/com/thangit/boardinghouse/service/PreventiveUpgradeMysqlTest.java`
15. `test/java/com/thangit/boardinghouse/service/PreventiveModelValidationTest.java`
16. `test/java/com/thangit/boardinghouse/service/PreventiveBrowserFixtureTest.java`

Frontend (`boarding-house-frontend/`):

1. `src/app/admin/maintenance/preventive/page.tsx`
2. `src/components/admin/maintenance/preventive-plans-page.tsx`
3. `src/components/admin/maintenance/maintenance-calendar.tsx`
4. `src/components/admin/maintenance/maintenance-list-page.tsx`
5. `src/components/admin/maintenance/maintenance-resource-pages.tsx`
6. `src/components/admin/maintenance/operations-workspace.tsx`
7. `src/components/technician/technician-resource-pages.tsx`
8. `src/hooks/use-preventive-maintenance.ts`
9. `src/services/preventive-maintenance.service.ts`
10. `src/lib/preventive-maintenance.ts`
11. `src/types/preventive-maintenance.ts`
12. `src/types/admin-maintenance.ts`
13. `src/types/technician.ts`
14. `scripts/preventive-maintenance.test.cjs`
15. `scripts/preventive-maintenance-browser.test.cjs`

Tài liệu bàn giao riêng: báo cáo này, [runbook local](PREVENTIVE_MAINTENANCE_LOCAL_RUNBOOK.md), ghi chú checklist bảo vệ và hai file bộ nhớ. Các thay đổi tài liệu có từ nhiệm vụ trước được giữ, không nhận là thay đổi tính năng hiện tại.

## Bằng chứng, giới hạn và bước tiếp theo

Gói bằng chứng: `D:/DATN/test-data/artifacts/preventive-maintenance/20261222-164634/`: `backend-final-summary.json`, `frontend-node-final.log`, `browser-results.json`, `screenshots/`, `restart-proof.json`, `protected-final.json`, `production-readonly-baseline.json`, `production-readonly-final.json`, `changed-files.json` và log build/test. Không lưu mật khẩu/token trong báo cáo.

Chưa kiểm thử tải dài hạn hoặc gửi email/SMS thật. Thông báo nội bộ được kiểm thử trên dữ liệu giả lập; không đồng nghĩa đã nghiệm thu kênh thư bên ngoài. Không tạo thanh toán hoặc gửi thông báo thử đến người dùng thật. Chưa triển khai migration/API/giao diện mới lên V55/Vercel; phiên người dùng trên 3000 vẫn thấy tính năng V55 cũ.

Môi trường test được dừng riêng sau kiểm thử, giữ nguyên datadir, schema, artifact, profile và log. Có thể mở lại để review theo runbook. Trước bất kỳ triển khai thật nào cần phê duyệt riêng, backup mới, kiểm thử bản sao dữ liệu thực, duyệt quy tắc ngày/giờ sinh việc và phối hợp Backend–Frontend–migration; không bật auto hàng loạt cho kế hoạch cũ. Trước buổi bảo vệ ưu tiên giữ V55 đã nghiệm thu.
