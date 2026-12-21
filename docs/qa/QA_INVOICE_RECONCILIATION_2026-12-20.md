# Nghiệm thu hóa đơn, minh chứng và đối soát thanh toán

Ngày thực hiện: 20/12/2026. Baseline mã nguồn `52836b23318e1887f1a8f1bc05cc64d16866d6f5`; production được xác minh đang ở V54. Thay đổi này chuẩn bị schema V55, **chưa triển khai**. Không commit, push, gửi email thật hoặc ghi dữ liệu nghiệp vụ production.

## 1. Kết luận điều tra dữ liệu thật

Chỉ truy vấn bằng transaction READ ONLY với consistent snapshot. Bằng chứng chi tiết chứa dữ liệu tài chính được lưu riêng trong `D:/DATN/test-data/artifacts/invoice-reconciliation/20261220/private`, không đưa vào Git.

| Đối tượng | Kết quả kiểm tra |
|---|---|
| Hóa đơn 9 | Nhà trọ 9, phòng P101, trạng thái ISSUED; tổng 4.570.000đ, đã thanh toán 0đ, còn thu 4.570.000đ |
| Minh chứng 1 | Liên kết đúng hóa đơn 9, người thuê và phiên thanh toán 6; PENDING |
| Tệp minh chứng | JPEG, 23.169 byte; kích thước BLOB khớp metadata, có SHA-256 đối chiếu |
| Khoản thu | Chưa có payment cho hóa đơn này; không có bằng chứng về khoản thu đã bị ghi trùng |
| Lịch sử | Có PAYMENT_PROOF_SUBMITTED; việc lưu ảnh đã thành công, không phải chỉ lưu sự kiện |
| Thông báo | Không có notification gắn hóa đơn 9; các delivery có cùng số source_id được kiểm tra theo source_type, không suy diễn thành thông báo minh chứng |
| Nhân sự đối soát | Không có phân công Kế toán cho nhà trọ 9; không tự cấp quyền hoặc tạo nhân sự |
| Chính sách hợp đồng | Hợp đồng thực tế bắt đầu 01/11/2026, giá phòng 4.000.000đ, FULL_MONTH; không phải giả định bắt đầu 20/12/2026 |
| Đối chiếu cuối | 9 dòng bằng chứng trước/sau giống nhau, gồm trạng thái, số tiền, BLOB hash, lịch sử và thông tin liên quan; production vẫn V54, không có migration lỗi |

Không xác nhận tiền thật thay Chủ nhà. Không sửa hóa đơn đã phát hành, mã chứng từ, hợp đồng, proof hoặc lịch sử. Minh chứng cũ sẽ hiện trong giao diện mới sau triển khai đồng bộ; người có quyền vẫn phải kiểm tra ngân hàng và quyết định.

## 2. Nguyên nhân gốc và cách sửa

| Vấn đề | Nguyên nhân | Cách xử lý |
|---|---|---|
| Chủ nhà không thấy ảnh hoặc thao tác | Luồng gửi lưu proof và history nhưng DTO/trang quản trị không tải proof; API cũ tập trung ở cổng Kế toán | Service đối soát dùng chung, API theo hóa đơn và panel cho Chủ nhà/Quản lý/Kế toán được cấp quyền |
| Không có thông báo gửi minh chứng | Đường ghi proof không tạo delivery qua cơ chế thông báo hiện có | Ghi outbox cùng transaction; worker hiện có gửi IN_APP và kênh ngoài đã cấu hình, kiểm tra lại quyền lúc gửi |
| Chi tiết proof Kế toán bị thiếu | Thiếu GET detail tương ứng với trang chi tiết | Bổ sung GET detail, dùng chung kiểm tra phạm vi và dữ liệu |
| Nguy cơ xét duyệt lặp hoặc ghi trùng | Luồng cũ thiếu liên kết proof→payment, CAS/version và đối soát kết quả retry | Khóa hóa đơn trước proof, kiểm tra version, Idempotency-Key, liên kết payment duy nhất; toàn bộ quyết định và sổ tiền một transaction |
| Không phân biệt khai báo với thực nhận | Quyết định cũ dựa chủ yếu vào số tiền trên proof | Bắt buộc xác nhận đã kiểm tra ngân hàng, nhập thực nhận/thời gian/tham chiếu/ghi chú; hỗ trợ một phần, chặn vượt nợ theo quy tắc hiện có |
| Nguy cơ nhập tay cùng khoản đang chờ | Chưa đối chiếu reference với proof chờ xử lý | Chặn bank reference đang được proof giữ; cảnh báo ở UI; vẫn cho khoản độc lập hợp lệ như tiền mặt |
| Trạng thái chậm cập nhật | Kế toán invalidation sai prefix cache; các trang không tải proof | Invalidate cache nghiệp vụ chung và polling 10 giây cho dữ liệu liên quan, không cần đăng nhập lại |
| File giả dạng ảnh | Kiểm tra đuôi/MIME/magic chưa đủ xác minh ảnh giải mã được | Tái sử dụng bộ kiểm tra ảnh Backend hiện có, browser decode ảnh, giới hạn 5 MB của minh chứng thanh toán |
| Mã kỹ thuật/lịch sử khó đọc | Render enum trực tiếp, bố cục lịch sử phẳng và mã cũ dài | Ánh xạ tiếng Việt dùng chung, timeline, nhãn mã ngắn và xem mã gốc đầy đủ |
| Bước xem trước không tự tính | Cần bấm tính thủ công và chưa ràng buộc nguồn đã xem | Tự preview chính thức, hủy request cũ, kiểm tra source hash trước lưu/phát hành, có xác nhận phát hành |
| Nguy cơ trả tiền qua nhiều luồng | Phiên gateway/proof chờ chưa được kiểm tra chung ở điểm khởi tạo | Chặn khởi tạo luồng chồng nhau khi đã có giao dịch thật/proof chờ, giữ nguyên xử lý callback và chữ ký của provider |

## 3. Quy trình trước và sau

Trước: người thuê gửi ảnh → lưu BLOB/history → Chủ nhà chỉ thấy chưa có khoản thu, không có nơi đối soát ngay trên hóa đơn. Cổng Kế toán có luồng riêng và thiếu một phần API, UI và chống lặp.

Sau: gửi proof hợp lệ → lưu ảnh/metadata/history/outbox, **chưa ghi tiền** → nhân sự đúng quyền nhận tác vụ/thông báo → xem ảnh riêng tư và đối chiếu ngân hàng → xác nhận thực nhận → tái sử dụng service ghi nhận thanh toán hiện có → payment/allocation/sổ quỹ/chứng từ nếu chọn/lịch sử/trạng thái được ghi nguyên tử → thông báo kết quả và làm mới dữ liệu các cổng.

Từ chối cần lý do và version; lưu người/thời gian/lý do, không thay đổi khoản đã thanh toán. Cho phép gửi lại theo điều kiện phiên hiện hữu, giữ proof cũ. Xác nhận thiếu quyền, sai hóa đơn, sai version, kỳ đã khóa, vượt nợ hoặc reference trùng đều bị từ chối và rollback toàn bộ.

Invoice ISSUED/OVERDUE/PARTIALLY_PAID và proof PENDING là các trạng thái độc lập. Nhãn “Chờ xác nhận thanh toán” là lớp hiển thị bổ sung; không tạo enum hóa đơn mới. Chỉ payment CONFIRMED hợp lệ được tính vào tiền đã thu. Duyệt proof khác xác nhận thanh toán chỉ qua redirect, khác dữ liệu mô phỏng.

## 4. API và tương thích

| API | Thay đổi |
|---|---|
| `GET /api/admin/invoices/payment-proofs?propertyId=...` | Tổng số chờ và tối đa 100 dòng trong phạm vi được cấp; bỏ propertyId nghĩa là các nhà trọ hợp lệ, không dùng ID tổng hợp |
| `GET /api/admin/invoices/{invoiceId}/payment-proofs` | Metadata theo hóa đơn, các trạng thái và quyền approve/reject thực tế; không chứa BLOB hoặc khóa nội bộ |
| `POST /api/admin/invoices/{invoiceId}/payment-proofs/{id}/approve` | Idempotency-Key, version, receivedVerified, receivedAmount, receivedAt, referenceCode, note, issueReceipt |
| `POST /api/admin/invoices/{invoiceId}/payment-proofs/{id}/reject` | version và reason bắt buộc; không ghi tiền |
| Cổng Kế toán `/payment-proofs/{id}` | Thêm GET còn thiếu; approve/reject cũ chuyển qua service chung, giữ kiểm tra scope/capability |
| API gửi proof Người thuê hiện hữu | Thêm Idempotency-Key tùy chọn cho tương thích; UI mới luôn gửi key; kiểm tra retry, session/reference và tệp thật |
| API tải proof hiện hữu | Vẫn authenticated, kiểm tra tenant/property scope; không công khai URL tĩnh, cache riêng tư/no-store |
| `GET /api/admin/invoices/{id}/payments/{payment}/receipt` | Biên nhận HTML riêng tư, đúng liên kết hóa đơn và chứng từ ISSUED của payment CONFIRMED |
| Preview/lưu hóa đơn hiện hữu | Trả subtotal/discount/total chính thức; nhận calculationHash để phát hiện thay đổi dữ liệu nguồn |

DTO cũ có constructor tương thích cho mã Java hiện hữu. **Client HTTP duyệt proof phải gửi receivedVerified=true sau xác nhận thực tế**; bỏ trường sẽ bị validation từ chối. Cần phát hành Backend/Frontend đồng bộ cùng V55, không chạy Backend mới với schema V54.

## 5. Database và mã chứng từ

Migration mới duy nhất: `V55__Link_payment_proof_reviews_to_receipts.sql`. Bổ sung version, payment_id nullable/FK/unique, submission_key/fingerprint, file_sha256, review_key/note, tăng rejection_reason và index truy vấn trạng thái. Không chỉnh V1–V54; không backfill hay tự suy đoán liên kết khoản thu cũ.

Migration được thử từ schema V54 tổng hợp có proof PENDING/APPROVED/REJECTED, so sánh cột cũ và BLOB hash, lịch sử Flyway và công nợ. Chạy lại không thực thi migration lần nữa. Đây là **kiểm thử dữ liệu tổng hợp**, không phải restore bản sao production mới nhất.

Chỉ hóa đơn/khoản thu mới dùng mã HD-yyyyMM-id và PT-yyyyMMdd-id dựa ID tự tăng duy nhất. Mã đã phát hành giữ nguyên. Mã hợp đồng theo quy ước hợp đồng hiện hữu, không đổi khóa hoặc cắt UUID làm định danh. Mã cũ quá dài được trình bày bằng “Hóa đơn #id”/“Hợp đồng #id”, mã nguyên bản vẫn xem được và được giữ trong tra cứu/chứng từ. Nhãn hiển thị không phải mã thay thế trong Database/API.

## 6. Giao diện và phân quyền

- Chi tiết hóa đơn: thông tin/chi tiết khoản thu/tổng tiền → panel minh chứng → lịch sử khoản thu → timeline → thao tác nghiệp vụ theo quyền/trạng thái.
- Upload: vùng nhấn/kéo thả, preview/tên/dung lượng, đổi/xóa, tiến trình, chống nhấn lặp, retry cùng key, chỉ báo thành công khi API đã lưu. JPEG/PNG/WebP và PDF theo chính sách thanh toán hiện hữu, tối đa 5 MB; không thay đổi upload bảo trì 10 MB.
- Proof: ảnh/PDF tải bằng Blob qua API có quyền, zoom/download và thu hồi object URL. Dialog duyệt phân biệt tiền khai báo/thực nhận/còn nợ dự kiến; từ chối có xác nhận/lý do.
- Dashboard hiển thị tác vụ chờ trong scope; deep link đến đúng hóa đơn và `#payment-proofs`, tự cuộn tới panel.
- Chủ nhà: chỉ nhà trọ sở hữu. Quản lý: scope được phân công và quyền tài chính phù hợp. Kế toán: đúng assignment, can_review_proof; duyệt ghi tiền cần thêm can_record_payment. Kỹ thuật không được truy cập tài chính. Người thuê chỉ xem/gửi tài liệu của mình.
- Timeline mới nhất trước, 10 dòng mỗi trang, loading/error/retry/empty; ngày giờ Việt Nam một lần chuyển múi giờ. Không suy đoán tên/vai trò hệ thống khi dữ liệu không có; nội dung ghi chú lịch sử giữ nguyên.
- Tiền tệ Việt Nam, không -0đ; nhãn FULL_MONTH/FIXED được dịch ở phần mô tả tính phí. Gộp nút In/Lưu PDF bằng bản in HTML tiếng Việt và chức năng trình duyệt.

## 7. Kiểm thử và build

Kết quả Backend cuối: **1.295 tổng / 1264 đạt / 31 bỏ qua / 0 failure / 0 error**, tổng hợp XML cuối từng class; xem phụ lục về lần full và rerun. Không coi một lần chạy có lỗi fixture/assertion là đạt. Không cộng các lần rerun thành ca mới.

Các nhóm đã chạy và có log tại `D:/DATN/test-data/artifacts/invoice-reconciliation/20261220`:

- Frontend Node: **244/244 đạt**, gồm bộ invoice-reconciliation 16 ca và các bộ hồi quy hiện hữu.
- Chrome fixture: **77/77 đạt** (hóa đơn 24, tài chính 14, báo cáo 13, thông báo 13, tài khoản 13). Dùng component/API contract thật với dữ liệu tổng hợp; không gọi API production. Kiểm tra 320/390/768/1280px, preview/upload/retry/double click/idempotency, ảnh, vai trò, duyệt/từ chối/refresh, preview hóa đơn tự động không ghi dữ liệu.
- TypeScript đạt với config kiểm tra riêng trỏ vào src; không sửa output dev đang chạy. Build Next.js webpack đầy đủ **128 trang** đạt và kiểm tra type trong build đạt; BUILD_ID `gcL1p3MoDT878IpSES0vG`, dist `.next-audit-invoice-release`.
- ESLint **0 lỗi**, còn 2 cảnh báo có từ trước trong checkouts-browser/integrations-browser. Cấu hình tsconfig/next-env được trả lại nguyên byte sau build; npm scripts không đổi.
- Backend dùng MySQL loopback 13319, datadir riêng và dữ liệu tổng hợp. API integration dùng Spring Security/JWT/MockMvc thật, không bypass quyền. Các bộ provider kiểm tra cấu hình, callback, chữ ký đúng/sai và chống callback lặp bằng mô phỏng, không chuyển tiền thật.
- Git diff check đạt; 171 tệp bảo vệ khớp SHA-256, gồm migration V1–V54, maintenance/upload, nhãn phòng và cấu hình. Không phát hiện literal bí mật từ các tệp môi trường trong danh sách 61 file ứng dụng thay đổi; chưa stage file nào.

## 8. Ma trận nghiệm thu thủ công

Thực hiện ở môi trường cách ly đã migrate V55, bằng tài khoản thực được cấp quyền ở môi trường đó. Không dùng hóa đơn 9 để diễn tập ghi tiền.

| Vai trò | Thao tác và kết quả cần thấy |
|---|---|
| Chủ nhà | Tạo nháp → bước 4 tự tính → đổi dữ liệu tự tính lại → xác nhận phát hành; trùng kỳ bị chặn; xem/chọn proof đúng nhà trọ; kiểm tra bank thật ở môi trường thử rồi duyệt một phần/toàn bộ, biên nhận nếu chọn |
| Quản lý | Xem scope được phân công, thử đủ/thiếu quyền tài chính; ngoài scope bị chặn tại API, không chỉ ẩn nút |
| Kế toán | Với/không can_review_proof và can_record_payment; notification/detail hoạt động; chỉ giao dịch đúng assignment; tài khoản thiếu quyền không được ghi tiền |
| Người thuê | Chọn ảnh thật, sai định dạng, quá dung lượng; xem/đổi/xóa trước gửi; ngắt mạng/retry, nhấn lặp; sau gửi vẫn chưa ghi thu, thấy chờ và cảnh báo không chuyển thêm; xem kết quả/lý do, gửi lại theo chính sách |
| Kỹ thuật/khác nhà trọ | GET list/detail/file và POST quyết định bị từ chối; không để lộ ảnh hoặc nội dung tài chính |
| Hai người xét duyệt | Mở cùng version, duyệt/duyệt hoặc duyệt/từ chối đồng thời: một quyết định thắng, một bị xung đột; retry cùng key trả kết quả cũ, không tăng tiền lần hai |
| Tài chính | Đối chiếu khoản CONFIRMED với allocation, payment, receipt tùy chọn, ledger và báo cáo; proof chờ/từ chối/mô phỏng không cộng thu; thử kỳ khóa, vượt nợ, reference trùng và khoản tiền mặt độc lập |
| Thông báo | Chuông/trang công việc/dashboard đúng người, bấm vào panel; thay quyền trước worker thì delivery bị chặn; kênh ngoài lỗi không mất proof, retry được theo worker hiện hữu |
| Các phương thức khác | Provider test config rõ ràng; redirect không xác nhận tiền, callback sai không ghi thu, callback lặp không cộng lần hai; không dùng merchant production để kiểm thử |

## 9. Giới hạn và điều kiện triển khai

- Chưa có UAT ngân hàng/merchant thật, email/Zalo/WebPush thật hoặc E2E đăng nhập production nhiều vai trò; dữ liệu thật chỉ kiểm tra READ ONLY. Không khẳng định đã nhận tiền cho hóa đơn 9.
- Proof lịch sử chưa lưu snapshot đầy đủ tài khoản ngân hàng nhận, file hash hoặc payment link mới. Không tự dựng lại dữ liệu không có. Chỉ proof mới ghi metadata bổ sung; xét duyệt proof cũ vẫn phải đối soát ngân hàng.
- Endpoint PDF nhị phân tối giản cũ chưa được thay bằng bộ dựng PDF Unicode. UI In/Lưu PDF sử dụng HTML tiếng Việt/browser print; đây không phải khẳng định mọi client PDF cũ đã được nâng cấp.
- Dashboard chờ trả tối đa 100 dòng và tổng số thực; khi có nhiều hơn, mở danh sách hóa đơn để xử lý. Polling 10 giây không phải push realtime.
- Không chạy suite cần gửi email thật hoặc phụ thuộc baseline cũ không phù hợp; danh sách skip thực tế được ghi từ XML cuối. Lỗi kênh ngoài được thử bằng sender không cấu hình.
- Production còn V54; cần duyệt gói V55 + Backend + Frontend và backup/restore mới trước triển khai. Xem `RUNBOOK_INVOICE_RECONCILIATION_V55.md`.

## 10. Danh sách file và ánh xạ

Danh sách file ứng dụng cùng SHA-256: `test-data/artifacts/invoice-reconciliation/20261220/source-review.json` (61 file; danh sách cụ thể ở phụ lục bên dưới). Không đưa test-data, credentials, bản build, dữ liệu MySQL, browser profile, tài liệu cũ không liên quan hoặc tệp `tatus` vào commit dự kiến.

<!-- GENERATED_INVOICE_APPENDIX -->

### File ứng dụng được chỉnh sửa hoặc bổ sung

| File | Thay đổi |
|---|---|
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/common/validation/FinancialDocumentCodes.java` | Mới |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/controller/AccountantPortalController.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/controller/AdminInvoiceController.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/controller/InvoicePaymentProofController.java` | Mới |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/controller/TenantInvoiceController.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/dto/request/accountant/AccountantRequests.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/dto/request/invoice/AdminInvoiceRequests.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/dto/response/invoice/AdminInvoiceResponses.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/dto/response/invoice/TenantInvoiceResponses.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/AccountantPortalRepository.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/AdminInvoiceRepository.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/InvoicePaymentProofRepository.java` | Mới |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/TenantInvoiceRepository.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/AdminInvoiceService.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/CommunicationJobs.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/CommunicationService.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/InvoiceDocuments.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/InvoicePaymentProofService.java` | Mới |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/MonthlyBillingService.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/TenantInvoiceService.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/AccountantPortalServiceImpl.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/AdminInvoiceServiceImpl.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/TenantInvoiceServiceImpl.java` | Sửa |
| `boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/integration/GatewayPayments.java` | Sửa |
| `boarding-house-backend/src/main/resources/db/migration/V55__Link_payment_proof_reviews_to_receipts.sql` | Mới |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/AccountantPortalServiceImplTest.java` | Sửa |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/DemoRuntime.java` | Sửa |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/InvoiceProofMigrationMysqlTest.java` | Mới |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/InvoiceProofMysqlTest.java` | Mới |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/SystemAcceptanceMysqlTest.java` | Sửa |
| `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/TenantInvoicePaymentServiceImplTest.java` | Sửa |
| `boarding-house-frontend/scripts/invoice-proof-browser-fixture.cjs` | Mới |
| `boarding-house-frontend/scripts/invoice-reconciliation.test.cjs` | Mới |
| `boarding-house-frontend/scripts/invoices-browser.test.cjs` | Sửa |
| `boarding-house-frontend/scripts/monthly-payment-ui.test.cjs` | Sửa |
| `boarding-house-frontend/src/components/accountant/accountant-pages.tsx` | Sửa |
| `boarding-house-frontend/src/components/admin/admin-dashboard.tsx` | Sửa |
| `boarding-house-frontend/src/components/admin/invoices/invoice-detail-page.tsx` | Sửa |
| `boarding-house-frontend/src/components/admin/invoices/invoice-form-pages.tsx` | Sửa |
| `boarding-house-frontend/src/components/admin/invoices/invoice-list-page.tsx` | Sửa |
| `boarding-house-frontend/src/components/shared/invoice-proof-panel.tsx` | Mới |
| `boarding-house-frontend/src/components/shared/invoice-timeline.tsx` | Mới |
| `boarding-house-frontend/src/components/shared/pending-invoice-proofs.tsx` | Mới |
| `boarding-house-frontend/src/components/shared/private-proof-viewer.tsx` | Mới |
| `boarding-house-frontend/src/components/tenant/invoices/invoice-detail-page.tsx` | Sửa |
| `boarding-house-frontend/src/components/tenant/invoices/invoice-list-page.tsx` | Sửa |
| `boarding-house-frontend/src/components/tenant/invoices/invoice-payment-page.tsx` | Sửa |
| `boarding-house-frontend/src/components/tenant/invoices/invoice-ui.tsx` | Sửa |
| `boarding-house-frontend/src/components/tenant/invoices/payment-proof-form.tsx` | Mới |
| `boarding-house-frontend/src/components/tenant/invoices/payment-proof-history.tsx` | Mới |
| `boarding-house-frontend/src/hooks/use-accountant.ts` | Sửa |
| `boarding-house-frontend/src/hooks/use-admin-invoices.ts` | Sửa |
| `boarding-house-frontend/src/hooks/use-invoice-proofs.ts` | Mới |
| `boarding-house-frontend/src/hooks/use-tenant-invoices.ts` | Sửa |
| `boarding-house-frontend/src/lib/invoice-presentation.ts` | Mới |
| `boarding-house-frontend/src/services/admin-invoice.service.ts` | Sửa |
| `boarding-house-frontend/src/services/invoice-proof.service.ts` | Mới |
| `boarding-house-frontend/src/services/tenant-invoice.service.ts` | Sửa |
| `boarding-house-frontend/src/types/admin-invoice.ts` | Sửa |
| `boarding-house-frontend/src/types/invoice-proof.ts` | Mới |
| `boarding-house-frontend/src/types/tenant-invoice.ts` | Sửa |

### Ánh xạ trạng thái, sự kiện và phương thức

Giữ nguyên mã API/Database; các nhãn sau dùng cho hiển thị. Có fallback tiếng Việt cho mã chưa biết. Một số nhãn tương thích được khai báo nhưng không tự tạo ra sự kiện hay luồng nghiệp vụ mới.

#### Trạng thái

| Mã | Nhãn |
|---|---|
| DRAFT | Bản nháp |
| PENDING_REVIEW | Chờ kiểm tra |
| ISSUED | Đã phát hành |
| UNPAID | Chưa thanh toán |
| PENDING | Chờ xác nhận thanh toán |
| PROOF_SUBMITTED | Chờ xác nhận thanh toán |
| AWAITING_TRANSFER | Chờ chuyển khoản |
| PARTIALLY_PAID | Đã thanh toán một phần |
| PAID | Đã thanh toán |
| OVERDUE | Quá hạn |
| CANCELLED | Đã hủy |
| APPROVED | Minh chứng đã xác nhận |
| REJECTED | Minh chứng bị từ chối |
| CONFIRMED | Đã xác nhận |
| FAILED | Không thành công |
| REVERSED | Đã đảo giao dịch |
| REFUNDED | Đã hoàn tiền |
| COMPLETED | Đã hoàn tất |
| RECONCILED | Đã đối soát |
| EXPIRED | Đã hết hạn |
| ADJUSTED | Đã điều chỉnh |
| SIMULATED | Mô phỏng, không ghi thu thật |
| SUCCESS | Thành công |
| UNKNOWN | Chưa xác định kết quả |
| PROCESSING | Đang xử lý |

#### Sự kiện

| Mã | Nhãn |
|---|---|
| CREATED_AND_ISSUED | Đã tạo và phát hành hóa đơn |
| CREATED | Đã tạo hóa đơn |
| CREATED_DRAFT | Đã tạo hóa đơn nháp |
| DRAFT_CREATED | Đã tạo hóa đơn nháp |
| DRAFT_RECALCULATED | Đã tính lại hóa đơn nháp |
| UPDATED | Đã cập nhật hóa đơn |
| ISSUED | Đã phát hành hóa đơn |
| PAYMENT_RECORDED | Đã ghi nhận thanh toán |
| PAYMENT_CONFIRMED | Đã xác nhận thanh toán |
| PAYMENT_REJECTED | Đã từ chối thanh toán |
| PAYMENT_PROOF_SUBMITTED | Người thuê đã gửi minh chứng chuyển khoản |
| PAYMENT_PROOF_APPROVED | Đã xác nhận minh chứng chuyển khoản |
| PAYMENT_PROOF_REJECTED | Đã từ chối minh chứng chuyển khoản |
| PAYMENT_PROOF_RESUBMITTED | Người thuê đã gửi lại minh chứng |
| PARTIALLY_PAID | Đã thanh toán một phần |
| PAID | Đã thanh toán đầy đủ |
| REMINDER_SENT | Đã gửi nhắc thanh toán |
| OVERDUE | Hóa đơn quá hạn thanh toán |
| ADJUSTMENT_CREATED | Đã tạo chứng từ điều chỉnh |
| ADJUSTED | Đã điều chỉnh hóa đơn |
| CANCELLED | Đã hủy hóa đơn |
| REFUNDED | Đã hoàn tiền |
| PAYMENT_REVERSED | Đã đảo giao dịch thanh toán |
| TENANT_REVIEW_REQUESTED | Người thuê yêu cầu rà soát hóa đơn |
| RECALCULATED | Đã tính lại hóa đơn |
| BATCH_DRAFT_CREATED | Đã tạo nháp từ đợt lập hóa đơn |

#### Phương thức

| Mã | Nhãn |
|---|---|
| BANK_TRANSFER | Chuyển khoản / VietQR |
| CASH | Tiền mặt |
| CARD | Thẻ |
| EWALLET | Ví điện tử |
| OTHER | Phương thức khác |
| VNPAY | VNPay |
| MOMO | MoMo |
| SIMULATED | MoMo mô phỏng |
| MOMO_MOCK | MoMo mô phỏng |
| MANUAL | Ghi nhận trực tiếp |

### Kết quả Backend cuối theo từng class

Bộ đầy đủ đầu tiên: 1.295 ca, 1 assertion sai kỳ vọng HTTP, 44 skip. Sau sửa assertion và chạy lại toàn bộ nhóm proof/migration 35 ca, chạy thêm IntegrationMysqlTest 13 ca bằng Mailpit, kết quả XML cuối từng class là **1295 tổng / 1264 đạt / 31 bỏ qua / 0 lỗi kiểm tra / 0 lỗi thực thi**. Đây là tổng hợp lần chạy cuối của mỗi class, không phải tuyên bố một lệnh full-suite cuối đã xanh hoặc cộng các lần retry thành ca mới.

35/35 ca mới đạt gồm upload thật/SHA/private file, idempotency/concurrent review, partial/full, scope/capabilities/revoked role, receipt tùy chọn, công nợ/ledger/report, rollback kỳ khóa, retry outbox, preview chính thức không ghi và migration V54→V55 giữ nguyên dữ liệu cũ. 13/13 IntegrationMysqlTest đạt qua HTTP/Security/MySQL/SMTP Mailpit; Zalo/AI/provider ngoài được mô phỏng rõ ràng.

| Suite bị bỏ qua | Số ca | Lý do/điều kiện chưa bật |
|---|---|---|
| EmailServiceTest | 1 | Environment variable [MAIL_SMOKE_TEST] does not exist |
| MeterEvidenceMysqlTest | 1 | System property [meters.browser] does not exist |
| PasswordRecoveryMysqlTest | 1 | System property [auth.recovery.browser] does not exist |
| Prompt17BaselineHttpTest | 1 | System property [prompt17.baseline] does not exist |
| Prompt17WorkflowHttpTest | 19 | System property [prompt17.http] does not exist |
| PropertyImageHttpTest | 2 | System property [propertyImages.http] does not exist |
| RoomImageHttpTest | 5 | System property [roomImages.http] does not exist |
| V53RestoreRehearsalTest | 1 | System property [v53.rehearsal] does not exist |

### Build, bảo toàn và bằng chứng bàn giao

- Backend `verify` thành công sau 35/35 ca; JAR phát hành riêng SHA-256 `4E5EFE2C58820D3D8A93C29D958F33626E14F6948D33732D7F8DFF82D09E4FEB`.
- Frontend build `gcL1p3MoDT878IpSES0vG`, manifest 2303 tệp ngoài cache/diagnostics; không sao chép thêm toàn bộ build.
- Gói thử ở `D:/DATN/test-data/artifacts/invoice-reconciliation/20261220/release`; `release-manifest.json`, `source-review.json`, `protected-source-sha256.json`, `final-verification.json` ghi bản nguồn và kết quả. Log cũ thất bại được giữ để truy vết.
- Rà soát source: 61 file ứng dụng, 171 file bảo vệ nguyên vẹn, 0 secret literal phát hiện, Git index trống; không commit/push/deploy.
- Các tài liệu mới của nhiệm vụ: báo cáo này và RUNBOOK_INVOICE_RECONCILIATION_V55.md. Chỉ cập nhật thêm block công việc tương ứng trong docs/bo-nho, giữ nguyên thay đổi trước nhiệm vụ.

<!-- INVOICE_RUNTIME_FINAL -->
### Kết thúc môi trường kiểm thử

Next3004, API test18084, Mailpit1025/8025 và MySQL13319 đã dừng; kiểm tra đúng PID/command line/datadir trước khi dừng. Giữ lại toàn bộ **96 schema tổng hợp và 4 schema hệ thống**, datadir, profile và bằng chứng, không DROP/reset/delete. Registry được cập nhật trạng thái stopped; các profile chẩn đoán sớm không có PID lịch sử được ghi rõ, không suy đoán PID.

Backend chính8080 PID16848, Frontend3000 PID3492 và MySQL3306 PID7344 không đổi. Health Backend và trang login Frontend HTTP200. Không restart dịch vụ chính. Bằng chứng: runtime-final.json, runtime-health-final.json, browser-retention.json và test-data/registry/invoice-reconciliation-*.json.

## Cập nhật nghiệm thu mở rộng ngày 21/12/2026

Kết quả ở trên là snapshot hoàn tất sửa chức năng ngày20/12. Đã thực hiện nghiệm thu tiếp theo được người dùng chấp thuận: [QA_V55_READINESS_2026-12-21.md](QA_V55_READINESS_2026-12-21.md), allowlist [V55_RELEASE_FILES_2026-12-21.json](V55_RELEASE_FILES_2026-12-21.json).

28 ca bổ sung đều đạt; Backend XML cuối1296 tổng/1293PASS/3SKIP/0FAIL-ERROR, Node244, UI fixture187 và15 bước xuyên suốt Frontend/HTTP/JWT/MySQL thật đạt. 61 file ứng dụng đã nghiệm thu và V1–V55 nguyên vẹn, thêm2 file test. Backup V54 mới186 bảng, restore/migrateV55/rerun0/rollbackV54 và bảo toàn mọi hàng/cột/BLOB/history đạt. Hai lệnh dev nguyên bản đã smoke qua HTTP200 trên cổng cách ly.

Trạng thái runtime mới nhất khác snapshot cũ: Frontend chính3000/PID3492 đã vắng trước cleanup nghiệm thu mở rộng; chưa xác định được nguyên nhân và không tự restart. Backend8080 và MySQL3306 giữ nguyên PID, production vẫnV54, hóa đơn9/proof chờ/paid0 không đổi. Gói phát hành và runbook đã chuẩn bị; chưa commit/push/deploy. Backup nghiệm thu không thay backup cutover mới sau khóa ghi.
