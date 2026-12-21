# Triển khai và rollback đối soát thanh toán V55

Trạng thái cutover ngày 21/12/2026: **đã được chấp thuận triển khai chính thức; production đã migrate V55 và Backend V55 khỏe, đang hoàn tất Git/Vercel/Frontend và smoke READ ONLY**. Nghiệp vụ ghi vẫn khóa, chờ Chủ nhà xác nhận riêng trước khi mở lại. Các bước dưới đây là quy trình chuẩn; kết quả thực thi được ghi tại mục Nhật ký cutover và bằng chứng ngoài Git.

Kết quả và điều kiện vận hành: [QA_V55_READINESS_2026-12-21.md](QA_V55_READINESS_2026-12-21.md). Backend1293PASS/3SKIP/0FAIL-ERROR theo XML cuối từng class, Node244, UI fixture187 và15 bước HTTP/Frontend thật đạt; backup/restore/migrate/rerun/rollback cách ly đạt. Frontend chính cổng3000 không còn chạy khi kiểm tra trước cleanup; chưa đủ bằng chứng xác định nguyên nhân và không tự restart. Phải xác minh/khôi phục phiên V54 theo phê duyệt riêng trước cửa sổ triển khai; không dùng Frontend thử thay cho dịch vụ chính.

Backup nghiệm thu V54 gồm186 bảng, SHA-256 `66D9227BBE9A08F200CAE8CAEBE404B9E393D317B7D1A91621194E6F342A4BED`; **không thay thế backup mới tại thời điểm khóa ghi**. V55 JAR SHA `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A`, Frontend `iXjGAriQjYFfkjeC3vBh9`. Gói rollback V54 được rebuild cùng HEAD52836, JAR `AE4184C9100C039DD3BFF680CB62FAFE173D66A7EA2FB043CE14F128E19332D1`, Frontend `IhL5uJgtVLXE1hRjShnG_`; đây không phải ảnh chụp JVM/Vercel đang chạy.

## Điều kiện phê duyệt

Đọc báo cáo chức năng `QA_INVOICE_RECONCILIATION_2026-12-20.md`, nghiệm thu `QA_V55_READINESS_2026-12-21.md`, allowlist `V55_RELEASE_FILES_2026-12-21.json` và release manifest ngoài Git. Xác nhận Backend/Frontend cùng nguồn nội dung đã chốt và V55 chưa xung đột với migration mới phát sinh. Không sửa hoặc repair V1–V55, không tạo V56 trong phạm vi này.

V55 hiện là dirty workspace có manifest SHA từng file, chưa có commit V55; HEAD52836 là baseline V54. Chỉ tạo commit khi được duyệt riêng, đối chiếu đủ67 file allowlist; hai file bộ nhớ chỉ review hunk V55, không stage cả thay đổi cũ. Không dùng tên HEAD V54 thay cho bằng chứng nội dung V55.

Backend mới yêu cầu schema V55. Frontend mới gửi receivedVerified và version khi duyệt; client duyệt cũ thiếu xác nhận ngân hàng sẽ bị từ chối. Không triển khai rời rạc rồi mở thao tác đối soát.

## Chuẩn bị sau khi được duyệt

1. Kiểm kê phiên bản đang chạy, PID/cổng/launcher, cấu hình bảo mật hiện hành, Git HEAD và các thay đổi chưa commit. Không reset hoặc ghi đè workspace. Tạo commit/release chỉ khi có chấp thuận riêng, chỉ lấy allowlist đã rà soát; không đưa .env/test-data/build vào Git.
2. Thống nhất cửa sổ bảo trì/khóa ghi có xác minh; phối hợp người dùng và worker để không phát sinh thanh toán, proof hoặc nghiệp vụ đồng thời trong lúc backup/migrate. Không tự thay cấu hình bảo mật hoặc gửi thông báo thật khi chưa được giao.
3. Backup **V54 mới tại thời điểm khóa ghi**, cả schema/data/routines/triggers theo quy trình vận hành hiện có. Ghi SHA-256, phiên bản MySQL, migration checksum, tổng tiền/payment/receipt/ledger và row/BLOB fingerprint. Bảo vệ dump và credentials ngoài Git.
4. Restore backup mới trên MySQL khác cổng/datadir, xác minh endpoint trước mọi thao tác. Không dùng backup V53 từ nhiệm vụ cũ thay cho backup V54 hiện tại.
5. Trên bản restore, chạy V55 bằng Flyway hiện hữu; kiểm tra lịch sử cũ/checksum nguyên, không thay proof cũ/status/BLOB/tiền/payment/receipt/history. Rerun không chạy thêm migration. Đối chiếu đầy đủ snapshot trước/sau và thử rollback bằng bản restore riêng.
6. Build lại từ đúng source manifest đã duyệt, chạy smoke tích hợp có ghi trên database thử. Ghi hash JAR, frontend build ID và gói rollback V54. Không tái sử dụng kết quả synthetic như bằng chứng restore production.

## Thực hiện khi có chấp thuận triển khai riêng

1. Xác nhận khóa ghi còn hiệu lực và backup đã phục hồi thử thành công. Kiểm tra version production vẫn V54 và V55 đúng checksum trong gói được duyệt.
2. Dừng/khởi động dịch vụ chính chỉ bằng launcher/quy trình vận hành đã được duyệt; không taskkill hàng loạt theo tên hoặc cổng. Áp dụng V55 và Backend/Frontend đồng bộ.
3. Kiểm tra Flyway success, không lỗi schema/security, health Backend/BFF, version và hash đúng. Giữ nguyên cấu hình Tailscale/Vercel/.env/credentials và các kiểm tra quyền.
4. Smoke READ ONLY dữ liệu cũ: hóa đơn 9 hiển thị proof đang chờ, ảnh đúng quyền, paid/remaining giữ nguyên; không tự duyệt minh chứng thật. Kiểm tra scope từng vai trò bằng phiên được cấp hợp lệ.
5. Nếu cần UAT ghi tiền, phải có phạm vi dữ liệu và người thực hiện được phê duyệt riêng. Không dùng dữ liệu thật để giả lập thanh toán hoặc gửi email kiểm thử.
6. Chỉ mở lại nghiệp vụ sau khi Chủ nhà chấp thuận kết quả; ghi thời điểm, health và audit. Theo dõi lỗi duyệt, duplicate key, outbox retry, scope và đối chiếu ledger; không sửa trực tiếp SQL để che lỗi.

## Rollback

- **Trước khi mở ghi:** dừng gói mới theo quy trình được phép, phục hồi backup V54 đã thử, đưa cả Backend/Frontend về bộ V54 tương ứng; đối chiếu dữ liệu và schema, kiểm tra health rồi mới mở. Không chạy down migration, DROP COLUMN, clean/repair hoặc sửa lịch sử Flyway.
- **Sau khi đã có ghi V55:** không restore đè backup cũ vì sẽ mất giao dịch/proof/audit mới. Khóa ghi có phối hợp, backup trạng thái hiện tại, kiểm kê các phát sinh, ưu tiên forward fix. Mọi phương án phục hồi hoặc chạy mã V54 với schema V55 phải được kiểm chứng trên bản sao và phê duyệt riêng.
- Không xóa đề xuất/minh chứng/payment để giải quyết xung đột. Mọi điều chỉnh/đảo giao dịch phải qua nghiệp vụ và quyền hiện hữu, giữ chứng từ/audit.

## Lệnh phát triển sau triển khai đồng bộ

Backend, tại `boarding-house-backend`:

```powershell
.\mvnw.cmd spring-boot:run
```

Frontend, tại `boarding-house-frontend`:

```powershell
npm.cmd run dev
```

Scripts và cấu hình cổng mặc định không đổi. Mỗi thư mục chỉ chạy một phiên dev; nếu launcher đang giữ 8080/3000, kiểm tra PID và dừng đúng dịch vụ theo thẩm quyền trước khi chạy phiên khác. Không đổi cổng/cấu hình production để né xung đột. Dist kiểm thử `.next-audit-invoice-release` độc lập với output dev; không thay thế `.next` đang dùng.

Các lệnh trên chỉ dùng với database đã migrate tương thích. Chưa có chấp thuận production thì tiếp tục dùng dịch vụ V54 đang chạy, không chạy mã Backend mới với .env production.


## Nhật ký cutover production 21/12/2026

Người dùng đã phê duyệt riêng triển khai, restart đúng dịch vụ, commit/push develop và Vercel; chưa phê duyệt mở ghi sau smoke. Frontend V54 BUILD_ID `IhL5uJgtVLXE1hRjShnG_` đã phục hồi trên3000 và kiểm tra với Backend thật8080 trước cửa sổ bảo trì. Không đủ bằng chứng kết luận nguyên nhân tiến trình Frontend cũ dừng.

Khóa ghi nghiệp vụ bằng quyền tạm thời trên tài khoản DB ứng dụng: SELECT toàn schema và INSERT/UPDATE chỉ refresh_tokens để duy trì phiên hợp lệ; credentials/.env/Cookie Secure không đổi. Backend/Frontend cũ được dừng theo đúng PID đã xác minh, không còn writer hoặc DB event nghiệp vụ. Quyền gốc được lưu riêng có ACL, chỉ khôi phục khi Chủ nhà cho phép mở ghi. Worker/scheduler và gửi mail thực tạm dừng bằng cờ runtime theo chế độ bảo trì.

Backup cutover V54 mới có186 bảng, SHA-256 `93923770EB65496FFE5F037932CDC7666C74A46ECC0C34E24BAE540BC5E3C420`; restore MySQL cách ly13332 khớp mọi hàng/cột/BLOB. JAR rollback V54 hash `AE4184C9100C039DD3BFF680CB62FAFE173D66A7EA2FB043CE14F128E19332D1` chạy health200/Hibernate/Flyway54 trên bản restore mới. Rehearsal V55 thực thi1 migration, rerun0, validate đạt; toàn dữ liệu cũ giữ nguyên, chỉ thêm dòng Flyway55. Backup này khác backup nghiệm thu.

Production đã áp dụng đúng V55: migrate1/rerun0, Flyway validate và Hibernate validate đạt, JAR V55 đúng `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A`. Fingerprint dữ liệu cũ trước/sau `2F9EA350EF868EFA51EA0EE17654BADE71BFF62F7E4532635CD8F1E46D62640D` khớp, không tự xét duyệt proof, payment hoặc chứng từ. Phiên Chủ nhà16 do người dùng đăng nhập thật refresh thành công, JWT /auth/me200, cookie Secure/HttpOnly/Lax giữ nguyên; token chỉ trong bộ nhớ. Sau smoke, thay đổi kỹ thuật refresh_tokens do duy trì phiên phải được tách khỏi đối chiếu dữ liệu nghiệp vụ.

Bằng chứng triển khai ngoài Git: `D:/DATN/test-data/artifacts/v55-deploy/20261221-152639`, backup/raw data trong private có ACL ADMIN/SYSTEM; launcher/record V55 tại `D:/DATN/local-operations/v55-production`, không thay launcher V53. Commit/Vercel/smoke cuối được ghi vào báo cáo bàn giao sau khi thực thi; mục này không tuyên bố đã mở ghi hoặc hoàn tất các bước còn lại. Hai lệnh phát triển không đổi; cần dừng đúng dịch vụ đang giữ8080/3000 trước khi chạy dev. Không tự rollback production.
