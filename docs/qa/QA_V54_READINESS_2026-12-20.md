# Nghiệm thu và chuẩn bị V54 — 20/12/2026

**Kết luận: đủ bằng chứng để trình duyệt triển khai có kiểm soát; chưa triển khai.** Production vẫn V53, các dịch vụ chính giữ nguyên PID. Không commit, stage, push, restart dịch vụ chính, gửi email thật hoặc xét duyệt/xóa đề xuất thật. Quyết định cho Chủ nhà tự duyệt trong phạm vi sở hữu có xác nhận/lý do/lịch sử đã được người dùng chấp thuận trước nhiệm vụ này.

## 1. Kết quả kiểm thử

| Kiểm tra | Kết quả cuối |
| --- | --- |
| Backend: tổng hợp XML cuối theo từng class, không cộng lặp các lần chạy lại | **1.260 ca: 1.257 PASS, 3 SKIP, 0 FAIL/ERROR** |
| Backend mở rộng | Đã bật 38 cờ MySQL opt-in phù hợp; thêm HTTP ảnh phòng/nhà trọ, Prompt17 workflow và hai cầu nối Chrome–Backend/MySQL |
| Luồng bảo trì có xác thực | PASS qua MockMvc + bộ lọc Security + JWT/session thật của fixture + MySQL thật; không chỉ gọi service với principal giả |
| Hai suite bổ sung MeterEvidence/PasswordRecovery | **32/32 PASS**, gồm Chrome làm việc với Backend/MySQL cách ly, SMTP loopback |
| Frontend Node | **228/228 PASS**, không skip |
| Chrome: 13 suite giao diện với API fixture cách ly | **183/183 PASS**; gồm bảo trì/upload39, nhãn phòng13, phòng20, vận hành15, tài khoản13, tài chính14, người thuê12, báo cáo13, thông báo13, trả phòng11, onboarding4, bàn giao4, nhập số12 |
| TypeScript | PASS `tsc --noEmit --incremental false`; không thay tsconfig |
| ESLint | 0 lỗi; hai cảnh báo cũ tại checkouts-browser.test.cjs:497, integrations-browser.cjs:116 |
| Build Backend / Frontend | Maven verify/JAR PASS; Next webpack production PASS, 128 trang |
| Git diff/check và rà soát bí mật | PASS; không thay V1–V53, không phát hiện bí mật trong danh sách file đề xuất |

Ba SKIP có chủ đích: EmailServiceTest cần `MAIL_SMOKE_TEST` và có thể gửi SMTP thật; Prompt17BaselineHttpTest cần JAR V44 cũ để tái hiện lỗi lịch sử, không kiểm chứng release V54; V53RestoreRehearsalTest là diễn tập V52→V53 cũ. Khả năng restore đã được kiểm chứng bằng **backup production V53 thực tế → restore MySQL cách ly → V54** trong nhiệm vụ này. Không bật các ca này để chạy sai mục đích. Mailpit và SMTP tự dựng chỉ nhận dữ liệu tổng hợp `@test.invalid`, không cấu hình relay ra ngoài.

Các lượt chạy đầu có lỗi fixture/harness và được giữ log, không che kết quả: fixture hoàn thành thiếu ảnh AFTER, kiểm thử lịch sử V53 vô tình migrate lên latest, cấu hình recovery/mail chưa cô lập, fixture upload thiếu quyền property, nhãn PLATFORM mới, payload multipart phòng và dependency giao diện bằng chứng chưa được browser harness nạp. Chỉ sửa fixture/assertion theo hợp đồng API hiện tại; không nới scope hay điều kiện hoàn thành. Có lần thiếu cờ cổng MySQL bị hàng rào chặn **trước khi chạm 3306**. Lần TypeScript sandbox bị chặn ghi cache được chạy lại với incremental=false và thành công.

Tổng Backend là hợp nhất kết quả **cuối từng class** sau sửa/rerun, không phải tuyên bố một lần Maven duy nhất đã chạy 1.257 ca liên tục. XML đã đóng băng ở `junit-final`; các lượt full/targeted/verify có log riêng.

## 2. Luồng bảo trì và lỗi bổ sung đã sửa

Ca `SecurityMysqlIntegrationTest.v54AuthenticatedMaintenanceFromIntakeThroughApprovalsAndInspection` kiểm chứng:

1. Tạo/tiếp nhận yêu cầu, phân công, kỹ thuật nhận và bắt đầu công việc.
2. Đề xuất vật tư và chi phí có dòng chi tiết; gọi lặp bị chặn; kiểm tra bộ lọc một/tất cả nhà trọ.
3. Chủ nhà ngoài phạm vi, Quản lý/Kế toán/Kỹ thuật duyệt chi phí bị chặn; Chủ nhà hợp lệ duyệt với lý do. Quản lý duyệt vật tư theo quyền hiện hữu.
4. Phê duyệt không tự thanh toán hoặc xuất kho; nhận và sử dụng vật tư theo thao tác riêng.
5. Chưa đủ điều kiện thì complete bị chặn; có chẩn đoán, nhật ký, ảnh AFTER hợp lệ mới báo hoàn thành; Chủ nhà nghiệm thu; kỹ thuật mở lại thấy RESOLVED.
6. Dự kiến, phát sinh, đề xuất, chứng từ được đối chiếu riêng; không tự tạo giao dịch thanh toán.

**Lỗi thực tế mới:** sau khi dùng vật tư, mở chi tiết kỹ thuật có thể 500 vì `TechnicianPortalRepository.material()` ép `(Long) getObject("material_id")`. MySQL BIGINT UNSIGNED có thể trả BigInteger. Đã đổi sang đọc số bằng `getLong` có kiểm tra NULL; ca toàn luồng phát hiện lỗi trước sửa và PASS sau sửa. Đây là thay đổi mã nghiệp vụ duy nhất bổ sung trong nhiệm vụ chuẩn bị release, ngoài các thay đổi V54 đã được chấp thuận trước đó.

160 ca liên quan Security/Approvals/Operations/Maintenance/Admin/Technician được chạy lại sau sửa và Maven verify tạo JAR thành công. Các ca API ảnh dùng nội dung ảnh thật trong fixture. Browser bảo trì39 kiểm tra chọn/xem trước/đổi/xóa/upload/thông báo, phê duyệt, phân công và responsive; fixture UI không thay thế bằng chứng lưu Database thật của kiểm thử API.

## 3. Backup, phục hồi và migration

| Nội dung | Bằng chứng |
| --- | --- |
| Nguồn backup | Database production V53; mysqldump single-transaction, không khóa ghi bảng; truy vấn kiểm chứng READ ONLY |
| Backup | 2.196.700 byte; **185 bảng**, có routines/events/triggers/BLOB |
| SHA-256 dump | `A077CB651E23941196C9455AB0ACF2D6CFB2B32696D2468CA20DD036442D49C9` |
| Tính nhất quán backup | Hash từng hàng trên toàn bộ cột gốc trước/sau backup bằng nhau |
| Phục hồi | MySQL riêng13332, đúng datadir nhiệm vụ, events OFF; không khởi động application trên bản có dữ liệu production |
| Migration | Kiểm tra checksum V1–V53 khớp history; runner ghim SHA54 file, chỉ chấp nhận endpoint13332; chạy đúng một migration V54 |
| Sau migration | 185→186 bảng; toàn bộ cột/hàng gốc và 53 history Flyway cũ không đổi; bảng maintenance_cost_items mới rỗng, chi phí cũ LEGACY_TOTAL/fingerprint NULL |
| Đối soát | Chi phí, chứng từ kế toán, lịch sử bảo trì và tất cả bảng cũ được bao phủ bằng hash; ledger mismatch0, số dư âm0, BLOB hash hợp lệ |
| Chạy lại migration | Runner từ chối rerun trước DDL; validate V54 PASS |

Fingerprint dữ liệu gốc: `EAF10FD659015BD26D45A465C47AD2893944DEA50E3FB1844B8E3F98168C62A0`.

**Sai khác production trong thời gian hệ thống vẫn hoạt động:** lần kiểm chứng cuối production còn V53. So với snapshot có 104 dòng `communication_rules` đổi **duy nhất `last_scanned_at`**, đã đối chiếu từng cột với clone và truy nguyên `CommunicationJobs.scan()`. Không có thay đổi ở các bảng khác, bao gồm bảo trì/chi phí/chứng từ. Không tuyên bố fingerprint toàn production giữ nguyên suốt thời gian nghiệm thu. Không tự tắt scheduler chính để làm kết quả trông giống nhau.

Dump, dữ liệu clone và đối chiếu chi tiết chứa dữ liệu thật được giữ trong thư mục ACL hạn chế ADMIN/SYSTEM; không đưa vào Git. Hai MySQL13319/13332 đã dừng, giữ nguyên mọi schema/datadir, kể cả schema bootstrap thất bại; không reset/drop. Registry clone ghi rõ chứa bản phục hồi dữ liệu production.

## 4. Bản build, tương thích và lệnh chạy

Bản Backend chính thức:

`D:/DATN/test-data/artifacts/v54-readiness/20261220/release/boarding-house-backend-0.0.1-SNAPSHOT-exec.jar`

- 86.056.538 byte; SHA-256 `374b24a3a7ad26559ac05f0bbb9b1e6fb9fd4b84db2bc6444dcde0638a828a16`.
- Frontend production: `boarding-house-frontend/.next-audit-v54-release`, BUILD_ID `sxUtQ667MgsfXRTR3gDk5`; manifest2298 file, không tính cache/diagnostics. Không ghi đè `.next` của dịch vụ chính.
- Backend dự phòng build từ HEAD `19a995b93b311a7e59a8c5ba805411e25b663ad7` (V53), SHA `e3a180d1e85905abb7c82c38cef3a6de5cd0f054f8a3fa36fa7b73b67228cb5e`. Đây là artifact build lại từ HEAD, **không phải trích xuất binary JVM đang chạy**.
- Frontend dự phòng trước V54 `.next-audit-maintenance-upload`, BUILD_ID `UPjfEXGd8UojWipMN0xpc`; đã giữ nhãn phòng/upload. SHA từng file trong release manifest, không sao chép thêm toàn bộ build.
- Build Frontend chính thức đã được phục vụ bằng `next start` trong ca recovery với Backend cách ly hiện tại; đăng nhập/cookie/reload/logout/reset đều PASS. Các UI fixture dùng component/CSS thật và API giả lập; chưa kiểm thử đăng nhập hay ghi nghiệp vụ trên production.

Không sửa package scripts, Maven wrapper, cấu hình bảo mật, `.env`, migration V1–V53 hoặc launcher V53. Đã smoke `mvnw.cmd spring-boot:run` trên18085/schema tổng hợp và `npm.cmd run dev -- --port 3004` trên3004, cả hai trả200. Test dùng biến môi trường của tiến trình và dist riêng; cấu hình TS được trả về đúng byte ban đầu.

Sau triển khai được duyệt, tại đúng thư mục vẫn chạy:

```powershell
# boarding-house-backend
.\mvnw.cmd spring-boot:run
# boarding-house-frontend, cửa sổ riêng
npm.cmd run dev
```

Cần chỉ có một tiến trình mỗi ứng dụng ở8080/3000. Runbook có bước dừng đúng phiên bản cũ **sau phê duyệt**, không mở thêm phiên trùng cổng. Không chạy Backend mới trên production trước điểm cho phép V54; Flyway có thể tự migrate khi khởi động.

## 5. Bảo toàn nguồn và danh sách commit dự kiến

Baseline1073 file được băm trước nhiệm vụ. RoomSelect, hàm nhãn trong lib/format, component upload, kiểm thử upload và technician-task-detail giữ nguyên so với baseline nhiệm vụ này. Không sửa mã Frontend nghiệp vụ thêm trong giai đoạn chuẩn bị. Các khác biệt test được rà soát, không stage hoặc commit.

Danh sách **từng file + SHA** ở `source-review.json` và `commit-files.txt` trong bằng chứng; đây là allowlist đề xuất, không dùng `git add .`. Bao gồm bộ sửa V54 đã chấp thuận, component/kiểm thử upload chưa commit từ nhiệm vụ trước, sửa mapper, các test Backend và harness Frontend, hai báo cáo chức năng trước đó và báo cáo/runbook này. Nhãn phòng đã nằm trong HEAD nên không cần tạo diff giả.

Các test bổ sung/điều chỉnh Backend: DepositLedgerMysqlTest, IntegrationMysqlTest, ManualDepositMysqlTest, Prompt17BaselineHttpTest, Prompt17WorkflowHttpTest, PropertyImageHttpTest, RoomImageHttpTest, SecurityMysqlIntegrationTest, SystemAcceptanceMysqlTest. OperationsWorkspaceMysqlTest/MaintenanceApprovalsMysqlTest thuộc bộ V54 trước đó. Các harness Frontend: accounts, auth, communications, finance, handover-document, onboarding, operations, rooms.

Rà soát diff, mẫu private key/PAT và so khớp bí mật `.env` đủ dài trong bộ file đề xuất: không phát hiện; không in giá trị bí mật. Đây không phải bảo đảm tuyệt đối cho toàn lịch sử Git. Loại khỏi commit: `.env`, dump, private evidence, datadir, browser profile, JAR/build, các báo cáo vận hành lịch sử không thuộc release và bộ nhớ làm việc. Các file/chỉnh sửa cũ ngoài phạm vi được giữ nguyên.

## 6. Bàn giao

Runbook: [RUNBOOK_V54_DEPLOYMENT_ROLLBACK.md](RUNBOOK_V54_DEPLOYMENT_ROLLBACK.md). Chờ phê duyệt cửa sổ triển khai, tạo backup mới tại thời điểm đóng ghi và triển khai Backend/Frontend/V54 cùng đợt. Không coi backup nghiệm thu đang có là đủ mới cho một đợt triển khai về sau.

Bằng chứng: `D:/DATN/test-data/artifacts/v54-readiness/20261220/`. Chính: `backend-final-results.json`, `junit-final/`, `backend-regression.log`, `backend-workflow-release.log`, `backend-browser-bridges-final.log`, `frontend-node-final.log`, `browser-final-results.json`, `migration-proof.json`, `production-drift-explained.json`, `command-smoke.json`, `release-manifest.json`, `source-review.json`, `runtime-final.json`. Log lần đầu thất bại vẫn được giữ để truy vết. Công cụ tương ứng ở `test-data/tools/v54-readiness/20261220`, registry ghi trạng thái dừng.

Giới hạn vận hành: chưa tập dượt chuyển lưu lượng/restart production, chưa gửi email thật, chưa kiểm thử Tailscale/Vercel bằng thay đổi triển khai; các thành phần này không bị sửa. Không tự xử lý bốn đề xuất thật của BT-20261220-61343. Rollback không được xóa lịch sử Flyway hoặc tự đảo migration sau khi đã có ghi mới.
