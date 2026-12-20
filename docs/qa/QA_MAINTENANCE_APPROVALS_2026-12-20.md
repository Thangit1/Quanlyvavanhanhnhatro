# Phê duyệt vật tư, chi phí và hoàn thành bảo trì — 20/12/2026

Đã sửa mã nguồn và kiểm thử Backend/Frontend. **Chưa triển khai, chưa áp dụng V54 lên Database thật, chưa xét duyệt hoặc sửa bản ghi nghiệp vụ thật.** Chính sách Chủ nhà được tự duyệt trong phạm vi mình sở hữu, có xác nhận/lý do/lịch sử, đã được người dùng xác nhận trong phiên làm việc.

## 1. Nguyên nhân đã xác minh

Truy vấn đúng mã `BT-20261220-61343` trong transaction `READ ONLY`, không tải thông tin đăng nhập ra log:

| Dữ liệu | Giá trị |
| --- | --- |
| Công việc / nhà trọ / Chủ nhà | ID 5 / property 9 / owner 16 |
| Phòng | room 19, mã thực tế **P101** |
| Trạng thái / version | WAITING_APPROVAL / 14 |
| Dự kiến / phát sinh đã ghi nhận | 200.000đ / 100.000đ |
| Đề xuất #1, #2 | Mỗi bản ghi 0đ, người đề xuất ID 33, PENDING |
| Đề xuất #3 | 0đ, người đề xuất ID 16, PENDING |
| Đề xuất #4 | 200.000đ = nhân công 100.000đ + vật tư 100.000đ; người đề xuất ID 16, PENDING |
| Chi phí kế toán liên kết | Cả bốn chưa có expense_id |

- **Lỗi quyền thực tế:** `OperationsWorkspaceService.reviewCost()` đã tìm đúng property từ `maintenance_request_id`, kiểm tra đúng Chủ nhà, sau đó chặn `proposed_by == actor`. Nhánh này dùng chung `denied()` với lỗi phạm vi, nên thông báo gây hiểu nhầm. Không tìm thấy nguyên nhân lấy ID “Tất cả” làm property trong API duyệt: request duyệt hiện hữu chỉ gồm ID đề xuất, version, approve và reason. Quan hệ công ty không phải nguồn cấp quyền của công việc này.
- **Đề xuất trùng/0đ:** DTO cho đơn giá 0 và hai luồng tạo chi phí không kiểm tra tổng dương; handler kỹ thuật không có khóa gửi. Version ngăn lặp cùng version nhưng chưa chặn gửi lại cùng nội dung sau khi tải version mới. Các bản ghi cùng mã BT là nhiều đề xuất con của một công việc, không phải bốn công việc BT khác nhau. Không đủ dữ liệu chi tiết cũ để tự kết luận mọi đề xuất cùng mã/số tiền là trùng.
- **Mất nội dung:** luồng kỹ thuật chỉ lưu tổng nhóm chi phí, bỏ tên, số lượng, đơn giá và lý do từng dòng. Không thể khôi phục chính xác thông tin chưa từng được lưu; giao diện mới nói rõ giới hạn của bản ghi cũ.
- **Sai số liệu:** đề xuất mới ghi đè `estimated_cost`, dù đây là chi phí dự kiến ban đầu. `actual_cost` được cộng khi ghi nhận vật tư sử dụng, không phải tiền đã thanh toán. Không được cộng dự kiến 200.000 + phát sinh 100.000 + đề xuất 200.000 thành tổng chi 500.000đ: đây là các số liệu có ý nghĩa khác nhau, có thể chồng lặp nội dung vật tư.
- **Phòng #19:** query chi phí/vật tư không trả room_code nên UI dùng ID thay mã phòng.
- **Điều hướng:** link chỉ trỏ `/admin/maintenance/assets`; page luôn khởi tạo tab assets và không đọc task filter.
- **Hoàn thành bị kẹt:** xét duyệt chỉ cho bản tổng mới nhất, kể cả khi muốn từ chối bản cũ; sau một lần duyệt lại chuyển IN_PROGRESS dù còn đề xuất khác. Hoàn thành kiểm tra chi phí PENDING nhưng chưa kiểm tra vật tư PENDING; checklist FAILED bị xem là đã hoàn tất; một số lỗi trả về chung như xung đột version.

## 2. Cách sửa và các quy tắc giữ nguyên

- Chủ nhà có thể duyệt đề xuất do mình tạo **sau kiểm tra sở hữu property thật của công việc**. UI bắt buộc mở hộp xác nhận và nhập lý do; Backend bắt buộc lý do, lưu quyết định, người duyệt, thời gian, history và audit hành động `MAINTENANCE_COST_SELF_REVIEWED`. Audit giữ nguyên lý do tối đa 1.000 ký tự; mô tả lịch sử có tiền tố được giới hạn để không tràn cột. Không bỏ scope/role/version, không cấp quyền công ty hoặc toàn hệ thống.
- Quyền hiện hữu: Chủ nhà duyệt chi phí; Quản lý thuộc property duyệt vật tư nhưng không duyệt chi phí; Kế toán xem tài chính theo phân công nhưng không duyệt đề xuất này; Kỹ thuật không duyệt. Cấm Quản lý tự duyệt vật tư mình đề xuất vẫn được giữ. Chủ nhà tự duyệt vật tư trong phạm vi sở hữu theo lựa chọn đã xác nhận.
- Gửi đề xuất giữ version và khóa task trong transaction; bổ sung fingerprint chuẩn hóa nội dung cho chi phí mới, so sánh yêu cầu vật tư đang chờ, chặn tổng 0đ/âm và sai độ chính xác số tiền. UI khóa gửi bằng ref và trạng thái pending. Các khoản mới khác nội dung được giữ độc lập, kể cả cùng số tiền; khoản đã từ chối có thể gửi lại có chủ đích.
- V54 **bổ sung** bảng `maintenance_cost_items` và metadata `proposal_kind/submission_fingerprint`. Không sửa V1–V53, không xóa/backfill đổi nghĩa lịch sử. Bản cũ là `LEGACY_TOTAL`; khoản mới là `ADDITIONAL`. Chỉ bản tổng cũ mới nhất đủ điều kiện mới được duyệt; các bản cũ/0đ có thể từ chối riêng để lưu lịch sử. Khoản độc lập mới được duyệt từng khoản, version ngăn duyệt hai lần.
- Giữ chi phí dự kiến và phát sinh đã ghi nhận; trả/hiển thị riêng từng đề xuất, tổng đã duyệt và thực chi từ phiếu đã PAID. Không cộng mọi trạng thái đề xuất; query phiếu chi không nhân bản đề xuất khi có nhiều phiên bản phiếu. Báo cáo tài chính hiện hữu dùng `management_expense_events`, không cộng `actual_cost` thêm vào expense đã duyệt.
- Duyệt chi phí OWNER tiếp tục tạo chứng từ expense APPROVED theo nghiệp vụ hiện hữu và kỳ kế toán mở; **không tạo phiếu đã thanh toán, không thay actual_cost, không xuất kho**. Chi phí TENANT/SHARED vẫn theo quy trình quyết toán hiện hữu; không tự chuyển trách nhiệm sang Chủ nhà.
- Duyệt/từ chối từng đề xuất; trạng thái chi phí chỉ trở về IN_PROGRESS khi không còn chi phí PENDING. Phải xét duyệt hết chi phí/vật tư trước khi báo hoàn thành/nghiệm thu. Checklist bắt buộc phải PASSED hoặc NOT_APPLICABLE, có chẩn đoán/nhật ký/ảnh kết quả theo luồng kỹ thuật. Backend trả nguyên nhân cụ thể; không tự nghiệm thu sau khi duyệt tiền.
- Khu vực **Phê duyệt vật tư và chi phí** trong chi tiết: danh sách chờ, phân trang, tên/mã phòng, người/thời gian, dòng vật tư/chi phí, trạng thái tiếng Việt, duyệt/từ chối, lý do và xác nhận. Hai nơi dùng chung API `POST /admin/operations/{costs|material-requests}/{id}/review`.
- Link mở đúng `?tab=costs|approvals&maintenanceId=...`; Backend thêm filter tùy chọn vào GET hiện hữu, giao với phạm vi property/organization/room. Bộ lọc tổng hợp được chuẩn hóa ở Frontend; thao tác xét duyệt không gửi property/organization tổng hợp.
- Cache chi tiết, danh sách tập trung, thống kê, công việc/thông báo/yêu cầu vật tư kỹ thuật được cập nhật; các phiên khác tiếp tục polling hiện hữu. Bổ sung lỗi tiếng Việt/chặn gửi trùng khi kỹ thuật xác nhận nhận vật tư.

## 3. File thay đổi của nhiệm vụ

Đường dẫn tương đối từ repository chính; không tính hai file upload ảnh đã tồn tại chưa commit và được giữ nguyên.

Backend (11):

1. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/controller/OperationsWorkspaceController.java`
2. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/dto/response/maintenance/TechnicianResponses.java`
3. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/AdminMaintenanceRepository.java`
4. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/TechnicianPortalRepository.java`
5. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/OperationsWorkspaceService.java`
6. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/MaintenanceProposalRules.java` (mới)
7. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/AdminMaintenanceServiceImpl.java`
8. `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/TechnicianPortalServiceImpl.java`
9. `boarding-house-backend/src/main/resources/db/migration/V54__Preserve_maintenance_cost_proposal_details.sql` (mới)
10. `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/MaintenanceApprovalsMysqlTest.java` (mới)
11. `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/OperationsWorkspaceMysqlTest.java` (xác nhận thông báo chặn cụ thể thay cho kết quả update=0)

Frontend (13):

1. `boarding-house-frontend/src/app/admin/maintenance/assets/page.tsx`
2. `boarding-house-frontend/src/components/admin/maintenance/maintenance-detail-page.tsx`
3. `boarding-house-frontend/src/components/admin/maintenance/maintenance-resource-pages.tsx`
4. `boarding-house-frontend/src/components/admin/maintenance/operations-workspace.tsx`
5. `boarding-house-frontend/src/components/admin/maintenance/maintenance-proposals.tsx` (mới)
6. `boarding-house-frontend/src/components/technician/technician-task-detail.tsx` (giữ nguyên luồng upload của nhiệm vụ trước)
7. `boarding-house-frontend/src/components/technician/technician-resource-pages.tsx`
8. `boarding-house-frontend/src/hooks/use-technician.ts`
9. `boarding-house-frontend/src/hooks/use-maintenance-proposals.ts` (mới)
10. `boarding-house-frontend/src/lib/maintenance-proposals.ts` (mới)
11. `boarding-house-frontend/src/services/maintenance-proposals.service.ts` (mới)
12. `boarding-house-frontend/src/types/technician.ts`
13. `boarding-house-frontend/scripts/maintenance-proposals.test.cjs` (mới)

Tài liệu: báo cáo này, `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`.

## 4. Kiểm chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Maven verify / JDK21 / JAR | 1.259 tổng, **431 PASS**, 828 SKIP theo cờ opt-in, 0 FAIL/ERROR; BUILD SUCCESS |
| MaintenanceApprovalsMysqlTest | **22/22 PASS**, gồm Controller/Service/SQL thật qua MockMvc với principal kiểm thử và lý do đủ 1.000 ký tự |
| Hồi quy liên quan | Operations39 + MaintenanceWorkflow11 + AdminUnit6 + TechnicianUnit6 PASS; các kiểm thử khác theo verify |
| Node Frontend | **49/49 PASS**, gồm service/hook/cache, URL/tab/task, ID tổng hợp, render dữ liệu và hồi quy ảnh/phân công/session |
| Chrome | **39/39 PASS**, không runtime exception; component và CSS production thật, response mô phỏng cách ly |
| Responsive | 320/390/768/1280 px không tràn trang; ảnh chụp phần phê duyệt ở 1280/390 và luồng ảnh |
| TypeScript / build webpack | PASS, 128 trang; build riêng `.next-audit-maintenance-approvals`; cấu hình TS được phục hồi byte sau build |
| Lint / Prettier / diff check | 0 lỗi; 2 cảnh báo cũ ở checkouts-browser.test.cjs:497 và integrations-browser.cjs:116 |
| Bản ghi thật trước/sau | Nội dung truy vấn và SHA-256 bằng nhau; không thay dữ liệu BT |
| Dịch vụ kiểm thử | MySQL riêng13329 đã dừng, 12 schema tổng hợp và datadir giữ lại; Chrome đã dừng |

Các ca bắt buộc đã thực hiện: Chủ nhà duyệt đúng property; ngoài scope bị chặn; all/specific property; Manager/Accountant/Technician theo quyền; lặp cùng version, lặp sau refresh, đồng thời; hai khoản độc lập cùng tiền; duyệt/từ chối/duyệt lại; Chủ nhà tự duyệt có audit; 0đ không sinh bản ghi mới; legacy0đ chỉ từ chối/không xóa; giữ dự kiến/phát sinh/chi tiết dòng; không tạo thực chi; thiếu phê duyệt trả nguyên nhân; đủ chẩn đoán/nhật ký/ảnh → complete → inspect → RESOLVED và đồng bộ vai trò.

Bằng chứng riêng: `D:/DATN/test-data/artifacts/maintenance-approvals/20261220/` — `backend-verify-final.log`, `frontend-tests.log`, `frontend-build-final.log`, `lint.log`, `browser-result.json`, ảnh `approval-detail-*`, `production-record-preserved.json`, `source-files.json`, `summary.json`. Tools dưới `test-data/tools/maintenance-approvals/20261220`; registry `maintenance-approvals-20261220.json` và `maintenance-approvals-browser-20261220.json`.

## 5. Giới hạn và bàn giao vận hành

- Các kiểm thử HTTP dùng principal được gán trong SecurityContext, không đăng nhập JWT hoặc ghi production. Browser dùng response mô phỏng; kết quả lưu Database được chứng minh riêng bởi MySQL/MockMvc thật.
- Không khôi phục giả tạo tên/số lượng/đơn giá của đề xuất cũ đã bị luồng cũ bỏ mất. UI hiển thị breakdown tổng nhóm và thông báo bản ghi cũ thiếu chi tiết.
- Không tự xử lý bốn bản ghi thật: sau khi triển khai đúng Backend/Frontend và V54, Chủ nhà cần xét duyệt từng bản ghi; từ chối bản 0đ/cũ với lý do phù hợp và xem lại đề xuất 200.000đ trước khi phê duyệt. Việc này không được thay bằng tự động xóa lịch sử.
- V54 chỉ đã chạy trên MySQL kiểm thử13329. Runtime thật vẫn giữ Database V53 và code đang chạy; **cần triển khai V54 cùng Backend/Frontend mới theo quy trình vận hành trước khi dùng tính năng**. Không restart dịch vụ chính, commit, push/deploy, sửa .env/cấu hình bảo mật hoặc migration V1–V53.
