# Nghiệm thu và chuẩn bị triển khai V55

Hoàn tất ngày 21/12/2026; nhiệm vụ bắt đầu ngày 20/12. Baseline Git `52836b23318e1887f1a8f1bc05cc64d16866d6f5`. **Gói mã nguồn, kiểm thử và diễn tập Database đạt; chưa commit/push/deploy hoặc áp V55 lên production.**

**Điều kiện vận hành cần xử lý trước triển khai:** Frontend chính cổng 3000/PID 3492 không còn chạy khi kiểm tra trước cleanup. Không tự khởi động lại vì chưa được phép. Backend chính 8080/PID16848 và MySQL3306/PID7344 giữ nguyên, Backend health200. Không tuyên bố ba dịch vụ chính đều còn nguyên. Chưa đủ nhật ký để kết luận nguyên nhân Frontend dừng; log hiện hữu được giữ riêng, không phát hiện lỗi fatal trong đoạn cuối đã đọc. Cần xác minh/khôi phục phiên V54 theo phê duyệt riêng trước cửa sổ triển khai.

## 1. Phạm vi và bảo toàn

- Giữ nguyên toàn bộ 61 file ứng dụng V55 đã được chấp thuận; so sánh SHA-256 với manifest nghiệm thu trước: 0 khác biệt.
- Thêm đúng hai file kiểm thử: `InvoiceProofWorkflowHttpTest.java` và `scripts/v55-invoice-live-browser.test.cjs`. Không sửa logic nghiệp vụ để làm xanh ca mới.
- Không sửa migration V1–V55, không tạo V56. Kiểm tra đủ 55 file nguồn và SHA đã chốt; 54 hàng lịch sử Flyway cũ giữ nguyên trên bản migrate.
- Không sửa .env, Cookie Secure, SecurityConfig, Tailscale hoặc Vercel. Thay đổi CORS chỉ nằm trong fixture mới, giới hạn hai origin localhost của Frontend thử.
- Nhãn phòng song ngữ, upload bảo trì, phân công kỹ thuật, phê duyệt vật tư/chi phí, hợp đồng và đặt cọc được bảo toàn cả mã nguồn và các suite hồi quy.
- Không duyệt proof thật, không ghi nhận thanh toán production, không gửi email/Zalo/WebPush thật. Không xóa/reset Database hoặc bằng chứng cũ; các instance mới dùng datadir mới có kiểm tra đích.

## 2. Kết quả kiểm thử thực tế

### Backend

| Nhóm bổ sung được yêu cầu | Số ca trước đây SKIP | Kết quả |
|---|---:|---|
| MeterEvidenceMysqlTest, bridge trình duyệt | 1 | Đạt; toàn class 12/12 |
| PasswordRecoveryMysqlTest, trình duyệt thật | 1 | Đạt; toàn class 20/20 |
| Prompt17WorkflowHttpTest | 19 | 19/19, HTTP/JWT/MySQL và Mailpit cách ly |
| PropertyImageHttpTest | 2 | 2/2 |
| RoomImageHttpTest | 5 | 5/5 |
| **Tổng bổ sung** | **28** | **28/28 đạt** |

Kết quả XML cuối từng class: **1.296 tổng / 1.293 đạt / 3 SKIP / 0 failure / 0 error**. Bao gồm full regression 1.295 ca, chạy lại hai class bridge có 32 ca và thêm một ca HTTP/Frontend xuyên suốt mới. Không cộng lại các lần retry; không mô tả đây là một lệnh full-suite duy nhất cuối đã xanh.

Ba SKIP giữ nguyên theo yêu cầu:

1. `EmailServiceTest.sendTestEmail`: cần MAIL_SMOKE_TEST, có thể gửi email thật, không bật.
2. `Prompt17BaselineHttpTest`: kiểm tra hành vi baseline lịch sử, không phải chuẩn chấp nhận V55.
3. `V53RestoreRehearsalTest`: diễn tập V52→V53 cũ; thay bằng diễn tập backup V54→V55 và rollback thực tế của nhiệm vụ này.

Hồi quy bao gồm MaintenanceApprovalsMysqlTest, các class bảo trì/phân công, SecurityMysqlIntegrationTest/SystemAcceptanceMysqlTest, MonthlyBilling/PaymentModule, FinanceWorkspace/ReportsWorkspace, hợp đồng, onboarding, đặt cọc và chứng từ. Danh sách class, số lượng, thời điểm và lý do SKIP nằm trong `junit-final.json` và snapshot XML riêng.

Lượt full đầu có hai tiến trình Node bridge thoát với mã Windows bất thường. Đã chạy lại riêng sau khi bỏ preload thử nghiệm và dừng hai instance phục hồi không còn cần thiết: cả hai class đạt. Không kết luận một nguyên nhân Windows duy nhất khi chưa đủ bằng chứng. Các lỗi trong các lượt đầu của ca mới là kỳ vọng/selector/cấu hình fixture: API trùng kỳ trả 400/INVOICE_PERIOD_EXISTS, nhãn/roleHome dùng chung, origin localhost và dialog HTML native. Đã sửa fixture theo mã nguồn thực tế, giữ log mọi lượt thất bại.

### Tích hợp xuyên suốt thực tế

`InvoiceProofWorkflowHttpTest` chạy Backend thật tại 18086, Frontend build thật tại3004 qua BFF, đăng nhập HTTP để nhận JWT hợp lệ và MySQL tổng hợp13319. **Không intercept hoặc mock phản hồi API.** Ca mới có 15 bước browser/API và các assertion Database sau cùng:

- Đăng nhập JWT bốn vai trò; dùng giao diện Khách thuê và Chủ nhà, API Kế toán và negative access Kỹ thuật.
- Preview tiền chính thức, tạo nháp, phát hành; trùng phòng/kỳ bị chặn đúng mã nghiệp vụ.
- Người thuê chọn/tải PNG thật được tạo bằng ImageIO, xem trạng thái chờ; paid vẫn0 và chưa có khoản thu.
- Chủ nhà xem ảnh riêng tư từ Backend trong dialog thật, từ chối có lý do; người thuê gửi lại, giữ proof bị từ chối.
- Chủ nhà xác nhận thực nhận400đ rồi600đ trên hóa đơn **tổng hợp 1.000đ**; trạng thái một phần rồi PAID, công nợ về0.
- Đúng2 payment CONFIRMED, tổng1.000đ; đúng2 financial_receipts ISSUED;3 proof gồm1 REJECTED và2 APPROVED liên kết payment. Kích thước/SHA BLOB cả3 proof hợp lệ.
- Hai biên nhận thật tải được qua API có quyền; Kế toán thấy cùng quyết định, Kỹ thuật bị403; Người thuê thấy trạng thái mới và thông báo IN_APP từ worker hiện hữu.

Các điều kiện sổ tiền, allocation, báo cáo, kỳ khóa, overpay, retry/đồng thời và quyền Manager được kiểm chứng thêm trong các suite API/MySQL hiện hữu; không giả định proof tự làm tăng thu. Không thử chuyển tiền thật hoặc merchant production.

### Frontend

- Node: **244/244 đạt**.
- Browser fixture: **187/187 đạt**, 11 nhóm: hóa đơn24, tài chính14, báo cáo13, thông báo13, tài khoản13, vận hành15, phòng20, khách thuê12, trả phòng11, bảo trì39, nhãn phòng13. Đây là kiểm tra UI với fixture tổng hợp, tách biệt với15 bước tích hợp thật ở trên.
- Hai bridge browser điện nước/khôi phục mật khẩu đạt trong hai class Backend đã nêu; không cộng số ca Java thành số bước Chrome.
- TypeScript source check đạt qua config QA riêng; build Next.js kiểm tra types và đủ128 trang đạt. Không sửa output `.next` mặc định để vượt kiểm tra.
- Lint cuối:0 lỗi,2 cảnh báo cũ tại checkouts-browser và integrations-browser; không thêm cảnh báo từ hai file mới.
- tsconfig.json và next-env.d.ts được Next dev sinh lại trong smoke rồi khôi phục nguyên byte; mã nguồn baseline không khác sau cleanup.

## 3. Backup V54 và migration trên bản phục hồi

Backup mới dùng `mysqldump --single-transaction --skip-lock-tables --hex-blob --routines --events --triggers`, kiểm tra tất cả bảng InnoDB. Không khóa ghi hoặc dừng dịch vụ chính để nghiệm thu. Các snapshot nguồn trước/sau backup khớp nhau.

| Thuộc tính | Kết quả |
|---|---|
| Phiên bản nguồn | V54,0 migration lỗi |
| Bảng | 186 |
| Dung lượng dump | 3.584.230 byte |
| SHA-256 dump | `66D9227BBE9A08F200CAE8CAEBE404B9E393D317B7D1A91621194E6F342A4BED` |
| Bảo vệ | Thư mục private-secure, ACL ADMIN/SYSTEM, ngoài Git |
| Restore migration | MySQL loopback13332, datadir riêng, events OFF |
| Migration | V55 chạy đúng1 lần; validate55 thành công |
| Rerun | migrationsExecuted=0, validate thành công |

So sánh SHA-256 **mọi hàng và mọi cột gốc** của cả186 bảng, bao gồm BLOB, NULL, tiền, payment, receipt, allocation/ledger, lịch sử hóa đơn/bảo trì và54 hàng Flyway cũ: khớp hoàn toàn. Hàng Flyway55 mới được loại riêng khỏi phép so sánh hàng cũ. Các trường bổ sung trên proof lịch sử giữ version0/các liên kết và hash mới NULL; không tự backfill hoặc xác nhận proof chờ.

Fingerprint toàn bộ dữ liệu gốc trước/sau: `F0856B1C43A3F3EDA8E0EB399F0D8CA62CD747E6F4B537508E3D72ED1AE9C92D`.

Đối chiếu production cuối vẫn V54, không bảng tài chính nào đổi so với snapshot nghiệm thu. Chỉ communication_rules có khác biệt khi dịch vụ chính tiếp tục chạy; không đánh đồng fingerprint production sống với fingerprint bản restore được giữ tĩnh. Hóa đơn9 vẫn ISSUED, tổng4.570.000đ, paid0, remaining4.570.000đ,1 proof đang chờ. Không duyệt thay Chủ nhà.

**Backup nghiệm thu này không thay thế backup mới tại thời điểm khóa ghi để triển khai.**

## 4. Diễn tập rollback

Không chạy down migration, repair/clean hoặc xóa cột/lịch sử. Giữ nguyên bản migrate V55 trên13332, phục hồi cùng dump V54 vào **instance rollback mới13333**, không ghi đè schema/datadir đã tồn tại. Toàn bộ hàng/cột, BLOB và lịch sử trên bản rollback khớp backup; Flyway ở54.

Build Backend/Frontend rollback từ cùng HEAD V54 đã commit, trong workspace tham chiếu bất biến riêng, không mang .env vào đó. JAR V54 khởi động trên bản rollback với Hikari read-only, scheduler/mail/recovery tắt, Flyway/Hibernate validate thành công, health200; dừng JVM thử rồi đối chiếu lại fingerprint vẫn khớp. Frontend rollback build128 trang đạt. Đây là gói rebuild từ HEAD, không tuyên bố chụp lại JVM/Vercel deployment đang chạy.

## 5. Build chính thức và allowlist

| Artifact | Định danh |
|---|---|
| V55 JAR SHA-256 | `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A` |
| V55 Frontend BUILD_ID | `iXjGAriQjYFfkjeC3vBh9` |
| Rollback V54 JAR SHA-256 | `AE4184C9100C039DD3BFF680CB62FAFE173D66A7EA2FB043CE14F128E19332D1` |
| Rollback V54 Frontend BUILD_ID | `IhL5uJgtVLXE1hRjShnG_` |

Gói tại `D:/DATN/test-data/artifacts/v55-readiness/20261220-234117/release`. Có release-manifest và manifest SHA từng file Frontend, bỏ cache/diagnostics. Giữ một bản JAR V55 phát hành; không sao chép thêm toàn bộ build Frontend. Backend `verify` thành công sau ca tích hợp mới; Frontend chính thức/rollback đều build đủ128 trang.

Danh sách commit dự kiến: **63 file ứng dụng/kiểm thử +4 tài liệu/metadata =67 file**, chi tiết tại [V55_RELEASE_FILES_2026-12-21.json](V55_RELEASE_FILES_2026-12-21.json). Hai file bộ nhớ đang có thay đổi cũ: chỉ review hunk V55 tương ứng, không stage toàn bộ tự động. Chưa stage/commit file nào. Không phát hiện literal bí mật thật trong các file app thay đổi khi đối chiếu các .env đang dùng; không đưa dump/profile/build/.env hoặc tatus/tài liệu cũ ngoài scope vào allowlist.

## 6. Hai lệnh chạy và trạng thái kết thúc

Đã chạy nguyên lệnh `mvnw.cmd spring-boot:run` và `npm.cmd run dev` với biến môi trường chỉ của tiến trình để dùng schema tổng hợp/cổng18088 và3006/dist riêng. Backend health, Frontend login và BFF đều HTTP200. Lượt smoke đầu dùng password rỗng không phù hợp cách Windows xử lý env; đã tạo tài khoản test chỉ có quyền trên schema smoke và chạy lại đạt. Không đổi credentials thật hoặc .env.

Sau triển khai schema tương thích, lệnh người dùng vẫn là:

```powershell
# boarding-house-backend
.\mvnw.cmd spring-boot:run
# boarding-house-frontend
npm.cmd run dev
```

Chỉ một phiên cho mỗi cổng mặc định, kiểm tra launcher trước khi chạy. Không chạy Backend mã nguồn V55 với .env production V54 khi chưa phê duyệt migration.

Đã dừng tất cả listener kiểm thử đã đăng ký, giữ57 schema tổng hợp cùng4 schema hệ thống, hai datadir phục hồi/rollback riêng, dump, profile và log. Backend/MySQL chính không đổi PID; Frontend chính3000 đã vắng trước cleanup và không được tự restart. Ghi trạng thái này thành điều kiện vận hành cần xác nhận, không che bằng health của Frontend thử3004/3006.

## 7. Điều kiện còn lại trước production

1. Phê duyệt triển khai riêng và xác minh/khôi phục Frontend V54 đang dừng; không dùng task nghiệm thu để restart chính.
2. Chốt đúng source manifest/allowlist, đối chiếu phiên bản/migration hiện tại và gói rollback với môi trường triển khai thực tế. Chưa commit/push/deploy.
3. Khi được phép khóa ghi: tạo backup mới, restore/kiểm tra trước triển khai; không dùng backup nghiệm thu thay backup cutover.
4. Triển khai đồng bộ V55 + Backend + Frontend; smoke READ ONLY proof9, không tự duyệt tiền thật. UAT merchant/email/Zalo/WebPush thật cần phạm vi và phê duyệt riêng.
5. Trước mở ghi có thể quay về backup/pair V54 đã thử. Sau có ghi V55 phải backup mới, đối soát và ưu tiên forward fix, không restore đè làm mất phát sinh.

Runbook: [RUNBOOK_INVOICE_RECONCILIATION_V55.md](RUNBOOK_INVOICE_RECONCILIATION_V55.md). Chi tiết chức năng/ánh xạ/API: [QA_INVOICE_RECONCILIATION_2026-12-20.md](QA_INVOICE_RECONCILIATION_2026-12-20.md).

Bằng chứng: source-review.json, test-flags.json, junit-full/junit-final và XML, browser-results.json, invoice-live-browser-result.json, migration-rollback-proof.json, production-postflight.json, command-smoke.json, runtime-health-final.json; dữ liệu thô nhạy cảm chỉ trong private-secure.


## Nhật ký cutover production 21/12/2026

Người dùng đã phê duyệt riêng triển khai, restart đúng dịch vụ, commit/push develop và Vercel; chưa phê duyệt mở ghi sau smoke. Frontend V54 BUILD_ID `IhL5uJgtVLXE1hRjShnG_` đã phục hồi trên3000 và kiểm tra với Backend thật8080 trước cửa sổ bảo trì. Không đủ bằng chứng kết luận nguyên nhân tiến trình Frontend cũ dừng.

Khóa ghi nghiệp vụ bằng quyền tạm thời trên tài khoản DB ứng dụng: SELECT toàn schema và INSERT/UPDATE chỉ refresh_tokens để duy trì phiên hợp lệ; credentials/.env/Cookie Secure không đổi. Backend/Frontend cũ được dừng theo đúng PID đã xác minh, không còn writer hoặc DB event nghiệp vụ. Quyền gốc được lưu riêng có ACL, chỉ khôi phục khi Chủ nhà cho phép mở ghi. Worker/scheduler và gửi mail thực tạm dừng bằng cờ runtime theo chế độ bảo trì.

Backup cutover V54 mới có186 bảng, SHA-256 `93923770EB65496FFE5F037932CDC7666C74A46ECC0C34E24BAE540BC5E3C420`; restore MySQL cách ly13332 khớp mọi hàng/cột/BLOB. JAR rollback V54 hash `AE4184C9100C039DD3BFF680CB62FAFE173D66A7EA2FB043CE14F128E19332D1` chạy health200/Hibernate/Flyway54 trên bản restore mới. Rehearsal V55 thực thi1 migration, rerun0, validate đạt; toàn dữ liệu cũ giữ nguyên, chỉ thêm dòng Flyway55. Backup này khác backup nghiệm thu.

Production đã áp dụng đúng V55: migrate1/rerun0, Flyway validate và Hibernate validate đạt, JAR V55 đúng `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A`. Fingerprint dữ liệu cũ trước/sau `2F9EA350EF868EFA51EA0EE17654BADE71BFF62F7E4532635CD8F1E46D62640D` khớp, không tự xét duyệt proof, payment hoặc chứng từ. Phiên Chủ nhà16 do người dùng đăng nhập thật refresh thành công, JWT /auth/me200, cookie Secure/HttpOnly/Lax giữ nguyên; token chỉ trong bộ nhớ. Sau smoke, thay đổi kỹ thuật refresh_tokens do duy trì phiên phải được tách khỏi đối chiếu dữ liệu nghiệp vụ.

Bằng chứng triển khai ngoài Git: `D:/DATN/test-data/artifacts/v55-deploy/20261221-152639`, backup/raw data trong private có ACL ADMIN/SYSTEM; launcher/record V55 tại `D:/DATN/local-operations/v55-production`, không thay launcher V53. Commit/Vercel/smoke cuối được ghi vào báo cáo bàn giao sau khi thực thi; mục này không tuyên bố đã mở ghi hoặc hoàn tất các bước còn lại. Hai lệnh phát triển không đổi; cần dừng đúng dịch vụ đang giữ8080/3000 trước khi chạy dev. Không tự rollback production.
