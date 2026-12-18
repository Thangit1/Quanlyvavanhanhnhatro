# Rà soát cuối V53 — baseline 5c0c010

## Kết luận

**V53 đã đạt build, đóng gói, hồi quy Backend, backup/restore và migration rehearsal. Numeric baseline đã được sửa theo phê duyệt: 126/126 Node regression đạt, 19/19 ca quản lý cấu trúc đạt, thao tác browser thật và production build Frontend mới đều đạt.** Backend/V53/JAR giữ nguyên. Chi tiết chốt release, allowlist và lệnh Git: [V53_NUMERIC_RELEASE_2026-12-18.md](V53_NUMERIC_RELEASE_2026-12-18.md). Chưa triển khai chính thức.

Không áp V53 lên 3306; không restart Backend/Frontend chính; không sửa V1–V52, .env, Tailscale/Vercel; không commit/push/deploy, xóa hoặc di chuyển workspace. HEAD vẫn `5c0c0105f452fc8fa5765d6395f518a2a6d5d611`, branch `develop`. Chỉ mã nghiệp vụ trong repository chính được sửa.

Kế hoạch vận hành và phương án lỗi: [RUNBOOK_V53_RELEASE_2026-12-18.md](RUNBOOK_V53_RELEASE_2026-12-18.md).

## Rà soát mã và lỗi đã sửa

Đối chiếu 22 file của manifest V53 trước đó: 18 file giữ nguyên, 4 file được sửa tiếp là DepositLedgerService, DepositEvidenceService, DepositEvidenceRepository và ManualDepositMysqlTest. Không thêm tính năng. Tổng phạm vi so baseline hiện là **39 file mã/test/migration**, gồm 36 file ở lượt rà soát Backend và 3 file numeric (component, fixture selector, browser test). Danh sách và SHA-256 từng file: [V53_FINAL_SOURCE_MANIFEST_2026-12-18.json](V53_FINAL_SOURCE_MANIFEST_2026-12-18.json). Manifest 22 file cũ được giữ làm bằng chứng lịch sử, không dùng làm manifest release cuối.

### Đọc snapshot cũ khi thu tiền đồng thời

- Tái hiện trước sửa bằng hai transaction REPEATABLE READ đã mở snapshot trước khi chờ khóa tài chính. Sau chờ, sổ cọc FOR UPDATE thấy balance mới nhưng SUM giao dịch vẫn là snapshot cũ, gây `DEPOSIT_LEDGER_MISMATCH` dù dữ liệu đúng.
- Sửa các phép đối soát, pending refund, replay idempotency và kiểm tra reference dùng current locking reads; các entry point ghi tài chính dùng READ_COMMITTED, giữ nguyên khóa phạm vi/chủ nhà/sổ và điều kiện nghiệp vụ. Locking reads vẫn bảo vệ khi service được gọi bên trong một transaction REPEATABLE READ bên ngoài.
- Ca mới kiểm tra hai khoản thu một phần hợp lệ cùng thành công, số dư đúng; retry chung key trả cùng transaction, chỉ cộng một lần. Ca trước sửa thất bại, sau sửa đạt.

### Retry tải ảnh gặp unique error sai

- Tái hiện hai upload chung key cùng mở snapshot cũ: lần thứ hai không thấy ảnh đã commit và INSERT đụng unique retry.
- Dùng current reads cho retry/quota và READ_COMMITTED cho upload transport; không bỏ unique constraint, giới hạn ảnh hoặc kiểm tra ownership. Hai retry trả cùng ảnh, một bản ghi staging, không thay số dư.

Giữ nguyên phân quyền Owner/Manager/Accountant/Tenant, quyền tài chính theo khu, reference tùy chọn, bắt ảnh/consent, actualAmount, atomic ledger/evidence/audit/refund, khóa kỳ, công nợ, tranh chấp, dữ liệu cũ và yêu cầu onboarding. Không tự ACTIVE, không thêm bank verification.

### Fixture hồi quy

Fixture tiền cọc nay tạo PNG tổng hợp có bytes riêng, tải qua DepositEvidenceService với đúng actor/deposit rồi gửi `reconciled=true` và evidenceIds. Các ca từ chối consent/ảnh vẫn bị từ chối. Ca bank reference đã được cấp ảnh hợp lệ và kiểm tra đúng `DEPOSIT_REFERENCE_DUPLICATE`, tránh vượt test chỉ vì lỗi thiếu ảnh xảy ra trước.

Fixture nền không đọc `.env` production nữa; yêu cầu port không phải 3306 và credentials thử rõ ràng. Datadir/artifact root chuyển theo nhiệm vụ. ManualDepositMysqlTest kiểm tra datadir dưới test-data. Không thay nghiệp vụ để thích nghi fixture.

Test email mặc định ban đầu thất bại vì host có biến canonical `APP_MAIL_BUSINESS_DELIVERY_ENABLED`, ưu tiên hơn giá trị YAML lấy từ `MAIL_BUSINESS_DELIVERY_ENABLED`. Fixture EmailDotenvConfigurationTest giờ tắt cả canonical application property trong test. Assertion giữ nguyên; không sửa EmailService, .env hoặc trạng thái gửi mail thật.

Các file fixture bổ sung so với 22 file ban đầu, dưới backend:

- controller/DepositLedgerControllerTest.java.
- service/DepositLedgerMysqlTest.java, CheckoutSettlementMysqlTest.java, CheckoutWorkspaceMysqlTest.java, ContractChangeMysqlTest.java.
- service/ManagementFinanceMysqlTest.java, OwnerAccountsMysqlTest.java, RoomLifecycleMysqlTest.java, SystemAcceptanceMysqlTest.java, Prompt17WorkflowHttpTest.java.
- service/HandoverEvidenceMysqlTest.java, MeterEvidenceMysqlTest.java, EmailDotenvConfigurationTest.java.
- service/V53RestoreRehearsalTest.java mới: gate port/datadir/manifest restore trước khi migrate; xác nhận chỉ pending V53, validate checksum đã áp, migrate đúng một lần và validate lại.

Các lớp HTTP/SystemAcceptance chưa được bật toàn bộ trong lượt hồi quy này; đã cập nhật chỗ dùng Cash và biên dịch cùng toàn bộ test sources. Không tuyên bố tất cả suite opt-in đã chạy.

## Frontend và generated output

- File main `.next/dev/types/validator.ts:804` có một phần đuôi bị nối dư sau khối route hợp lệ, bắt đầu `ort("../../../src/app/admin/reports/maintenance/page.js")`. Parser xác nhận 1 lỗi cú pháp. Không có bằng chứng đủ để xác định tiến trình nào đã ghi ra phần đuôi này; không quy kết do mã V53.
- Không chỉnh sửa generated file, không xóa cache hoặc restart dev server chính. Snapshot source/config không có `.env` được tạo tại `test-data/workspaces/v53-final/20261218-151844/frontend`; dependencies dùng junction tới node_modules hiện có.
- Chạy chuẩn `next typegen`, `tsc --noEmit --incremental false`, `npm run build -- --webpack`. Generated `.next/types/validator.ts` mới có 0 lỗi parser; TypeScript đầy đủ và production build đạt, 128 trang static. Build ID `NYbJGAVPqLxvuf4YShz02`.
- `npm run lint`: đạt, 0 error, 2 warning baseline trong scripts/checkouts-browser.test.cjs và integrations-browser.cjs. Prettier toàn source/config đạt khi dùng `.gitignore` gốc để bỏ generated output. Không format file generated.
- Node hồi quy 20 file: **126/126 đạt** sau sửa numeric đã được duyệt. property-structure dùng IntegerInput hiện có; 63 assertion cũ giữ nguyên, numeric-input.test.cjs không đổi. Thêm 19/19 ca cấu trúc và browser thật kiểm tra blank/0/max/invalid/clear/retype/quyền/scopes.
- Các test transport cọc, BFF, handover và meter trong bộ Node vẫn đạt. Frontend chỉ sửa numeric và fixture/test liên quan trong lượt chốt mới; toàn bộ Backend/test Backend/migration/JAR không thay đổi thêm.

Cache main vẫn được giữ nguyên để tránh tác động dev server đang chạy. Build production mới đã chứng minh source/type generation hợp lệ; việc tái tạo cache main sẽ thuộc cửa sổ bảo trì được duyệt, không sao chép `.next` của snapshot sang main.

## Backend build và kiểm thử

Output Maven được chuyển bằng POM QA riêng trong test-data, vẫn đọc source/resources chính; không ghi đè JAR của Backend đang chạy. Không sửa pom.xml nghiệp vụ.

| Kiểm tra | Kết quả cuối |
|---|---|
| Maven `package`, test mặc định | Thành công; 1.215 ca được phát hiện, 348 chạy đạt, 867 opt-in bị skip; không lỗi |
| Hồi quy MySQL/Flyway 13 lớp | 383 ca, 382 chạy đạt, 1 browser opt-in skip; không lỗi |
| Hậu kiểm fixture reference/Controller | 5/5 đạt sau bổ sung ảnh hợp lệ và assertion mã lỗi chính xác |
| JAR executable | Tạo thành công, 86.043.878 byte |
| Boot JAR trên restore V53 | Thành công; Hibernate ddl-auto=validate đạt |
| Production Next start → BFF → JAR → MySQL thử | `/login` 200; `/api/backend/v1/health` 200 |

JAR: `test-data/workspaces/v53-final/20261218-151844/backend-package/boarding-house-backend-0.0.1-SNAPSHOT-exec.jar`.

SHA-256: `79A06E5E07D05FD369EAD4FD9157D84C9C8E8C7E7D3F43E525858FEFF0C4DE8B`.

Hồi quy đã bật và chạy: CheckoutSettlement 49, ContractChange 54, ContractOnboarding 60, DepositLedger 35, HandoverEvidence 11, InvoicePaymentAudit 9, ManagementFinance 47, ManualDeposit 13, MeterEvidence 11 chạy/1 skip, MonthlyBilling 51, RoomLifecycle 35, RoomMeterManagement 6, V53RestoreRehearsal 1. Bao phủ hợp đồng, xác nhận/nhận phòng, bàn giao, điều chuyển, trả phòng/hoàn cọc, meter replacement/điện nước, thanh toán, khóa kỳ, phân quyền, idempotency, rollback và concurrency.

Smoke JAR dùng 18053 và Next production dùng 30053, chỉ nối 13319; Flyway startup, scheduler, billing cron, recovery và business mail bị tắt bằng tham số riêng của tiến trình QA. Không đăng nhập hay tạo giao dịch trên bản restore thật, chỉ boot/validate/health. Không có outbound mail/gateway thực.

## Production read-only, backup và restore

- Đầu và cuối lượt: DB 3306 ở **V52**, 0 migration thất bại, chưa có 5 bảng V53. Checksum Flyway V1–V52 khớp toàn bộ 52 script nguồn; không sửa script đã áp.
- Hậu kiểm aggregate: 0 verified ledger mismatch, 0 số dư âm, 0 sổ cần đối soát, 0 verified contract requirement mismatch.
- SHOW GRANTS của principal migration khai báo SELECT/INSERT/UPDATE/DELETE/CREATE/ALTER/INDEX/REFERENCES/TRIGGER; chỉ kiểm tra metadata, **không thử DDL/DML trên production**.
- Backup đầy đủ bằng mysqldump single-transaction, skip-lock-tables, hex-blob, routines/events/triggers, no-tablespaces, GTID purge OFF. Credentials chỉ trong memory/process environment tạm; không nằm trong command line, Git hoặc báo cáo.
- File private: `D:/DATN/test-data/artifacts/v53-final/20261218-151844/full-v52-private.sql`, 1.793.624 byte; SHA-256 `242A0EFA6EAA6484234ACD16F0AFDB3F67ED220FB927EEADFEE3EA5DB4461ED7`.
- Thư mục artifacts/datadir/workspace có ACL riêng cho owner ADMIN, sandbox thực thi, SYSTEM và Administrators; không public access. Không copy .env vào workspace build. Dump và manifests chứa thông tin hệ thống/dữ liệu giữ ngoài Git.
- Snapshot mỗi hàng theo toàn bộ cột gốc (hash từng giá trị, gồm BLOB) được lấy trong transaction read-only nhất quán. Fingerprint trước/sau backup bằng nhau. Restore lên MySQL mới 13319 khớp **180/180 bảng**, gồm đủ mã hợp đồng, số dư/giao dịch lịch sử, ảnh và cấu trúc liên quan.
- Đối chiếu source trước/sau backup không thay thế freeze nghiệp vụ lúc rollout: backup này phản ánh thời điểm sao lưu, phải kiểm tra lại độ mới trước triển khai thật.

## Migration rehearsal trên restore

Chỉ instance 13319/datadir `test-data/mysql/v53-final/20261218-151844/data` được dùng. Event scheduler OFF; không log bin, không sao chép service credentials production vào MySQL thử.

Flyway validate các version đã áp, xác nhận pending đúng V53, migrate đúng 1 version, validate lại toàn bộ 53 thành công. Lần gọi explicit validate đầu tiên của harness từ chối pending V53 như cơ chế Flyway chuẩn; đã sửa harness để chấp nhận đúng migration pending đã xác nhận, không bỏ checksum validation. Không sửa SQL V53 để vượt diễn tập.

| Đối chiếu sau V53 và sau smoke | Kết quả |
|---|---|
| 179 bảng nghiệp vụ cũ, mọi cột gốc/mọi hàng | Không đổi |
| 52 hàng Flyway cũ | Không đổi; chỉ thêm một hàng V53 success |
| Ảnh điện nước | 8 bản ghi, 185.941 byte BLOB, 0 hash sai |
| Ảnh bàn giao | 1 bản ghi, 38.002 byte BLOB, 0 hash sai |
| Routine/trigger/event | 2 / 26 / 0, giữ nguyên; không thiếu definer trên instance thử |
| Năm bảng mới V53 | Rỗng; không backfill hoặc tạo giao dịch thử trên dữ liệu restore |

## Runtime và bằng chứng giữ lại

Task root: `v53-final/20261218-151844` dưới các nhóm test-data/tools, artifacts, workspaces, mysql, browsers. Bản source frontend QA chỉ phục vụ build, không phải repository phát triển thay thế. POM QA và log ở test-data; chỉnh sửa mã/test đều thực hiện trong repository chính.

Sau smoke đã dừng đúng QA Frontend 30053, Backend 18053 và MySQL 13319, giữ nguyên dump/datadir/schema/workspace/log. Registry:

- `test-data/registry/v53-final-current.json`.
- `test-data/registry/v53-final-backend-smoke.json`.
- `test-data/registry/v53-final-frontend-smoke.json`.

Snapshot trước/sau dừng QA giữ nguyên các listener chính: 8080 PID21172, 3306 PID7444, 3000 PID4512. Đây là kiểm chứng ở bước hoàn tất, không suy diễn thành lịch sử uptime toàn phiên. Không có lệnh restart/stop dịch vụ chính.

Log/bằng chứng private gồm backup-manifest, original-column snapshots, migration-checksums, restore/rehearsal verified, test XML/text, package log, frontend build evidence, node regression log, packaged-smoke và runtime safety. Không đưa dữ liệu riêng tư này vào Git.

## Nội dung còn phải chốt trước triển khai

1. Numeric baseline đã xử lý, bộ Node được yêu cầu đạt 126/126; không còn yêu cầu ngoại lệ cho lỗi này. Không suy diễn các suite opt-in chưa chạy thành đã đạt.
2. Đã kiểm thử trên MySQL 8.0.46 của máy; preflight production cùng dòng 8.0 theo metadata private. Kiểm tra lại phiên bản, quyền, dung lượng, khóa DDL và schema history ngay cửa sổ triển khai; không dùng kết quả cũ nếu môi trường đổi.
3. Chốt release manifest/commit và giữ artifact Backend đúng hash. Mọi nguồn Backend/V53/Frontend hiện còn thay đổi chưa commit; dùng manifest cuối 39 file và allowlist 44 file; không chỉ dựa vào manifest lịch sử.
4. Cần backup đủ mới, quy trình freeze, phê duyệt DDL/restart/push/deploy và smoke qua **Vercel/Tailscale production**. Smoke lượt này chỉ là localhost trên artifact production; không chứng minh upload production đã chạy thành công.
5. Các suite opt-in/HTTP khác ngoài nhóm đã liệt kê vẫn chưa chạy toàn bộ. Không có kiểm thử giao dịch tài chính trên DB thật trong lượt này.

**Chờ người dùng phê duyệt riêng trước triển khai chính thức V53.**

## Cập nhật Frontend numeric sau phê duyệt

Workspace mới `test-data/workspaces/v53-numeric/20261218-220831/frontend`, build ID `AAgnBUnVfRm42mbl_2i_g`: next typegen, TypeScript, ESLint 0 error/2 warning baseline, Prettier và production build128static đều đạt. Không chỉnh generated main; không restart dịch vụ chính. JAR Backend đúng SHA đã ghi ở trên, không build lại. [Báo cáo numeric và lệnh Git](V53_NUMERIC_RELEASE_2026-12-18.md) là kết quả chốt mới nhất.
