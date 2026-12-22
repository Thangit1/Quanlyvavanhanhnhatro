Đây là báo cáo hold lịch sử. Ngày23/12, patch đã được duyệt, test10/10 và production5vai trò/105checks/38trang đạt dưới cùng quyền Maintenance. Xem QA_V56_RELEASE_2026-12-22.md cho trạng thái phát hành tiếp theo.

# Tạm dừng phát hành V56 — gate đăng nhập trong Maintenance

## Trạng thái thực tế

Quy trình dừng theo điều kiện của người dùng: **“Nếu bất kỳ điều kiện kiểm soát nào không đạt, dừng tại trạng thái an toàn và báo cáo để tôi quyết định.”** Gate đăng nhập đủ năm vai trò chưa đạt. Chưa commit/stage/push V56, chưa triển khai V56 lên Vercel, chưa mở lại nghiệp vụ ghi hoặc Normal. Không rollback/restore Database production.

Database production đã ở **V56**; Backend **20488/8080** và Frontend **25152/3000** là artifact V56, đang **Maintenance**, health trực tiếp/BFF200. MySQL80 vẫn PID7208/3306. App chỉ có quyền đọc cùng các quyền kỹ thuật xác thực hạn chế; ghi nghiệp vụ vẫn khóa. Worker/scheduler/billing/email/recovery vẫn tạm dừng bằng cờ runtime. Các phiên hợp lệ có thể refresh/đọc; đăng nhập mới hiện trả500. Cần quyết định xử lý trước khi sử dụng môi trường này để trình diễn.

HEAD/origin/develop vẫn `5509b5817a3b09f7ee4383d8fa16c4706b3e980f`. Vercel chưa được cập nhật trong đợt này. Source bảo trì định kỳ còn local; nguồn xác thực `User.java`/`AuthServiceImpl.java` chưa sửa. `.env`, JWT/Cookie Secure/CORS, cổng mặc định và tunnel giữ nguyên. Launcher V55/artifact dự phòng được giữ; không tự dùng launcher V55 để chạy với schema56.

## Gate không đạt và nguyên nhân gốc

Smoke production ghi nhận **34 checks:30 đạt,4 không đạt**;13 trang Chủ nhà đọc đạt, bao gồm kế hoạch, lịch và tài sản. Bốn login MANAGER/ACCOUNTANT/TECHNICIAN/TENANT đều HTTP500/`INTERNAL_SERVER_ERROR`. Phiên Chủ nhà16 có sẵn refresh/auth-me200, CookieSecure/HttpOnly/Lax. Không có request ghi nghiệp vụ hoặc gửi thử ra ngoài trong browser smoke.

Backend log lúc21:55:29–30 ngày22/12 xác nhận MySQL **1143, SQLSTATE42000**, từ chối UPDATE cột **`users.avatar_url`** cho app principal trong Maintenance. Request đầu: `844fd3b8-780a-4b36-b04f-982bb646ed26`.

`AuthServiceImpl.login()` gọi `user.registerSuccessfulLogin(now)` để đổi `last_login_at`, `failed_login_attempts`, `locked_until`. Entity `User` hiện không dùng dynamic update; Hibernate mặc định phát sinh UPDATE gồm các cột hồ sơ còn lại, dù giá trị không thay đổi. Quyền Maintenance chỉ cho UPDATE bốn cột metadata kỹ thuật, nên câu UPDATE bị từ chối khi transaction flush. Dòng log “Login succeeded” xuất hiện trước flush, không chứng minh HTTP/login transaction đã thành công.

Refresh hoạt động vì luồng này ghi refresh token, không làm entity User dirty. Các ca nghiệm thu trước triển khai dùng quyền app đầy đủ trên Database giả lập nên đạt; probe khóa ghi đã kiểm tra đúng quyền SQL nhưng chưa mô phỏng đăng nhập Hibernate với chính quyền đó. Đây là thiếu sót trong diễn tập cơ chế khóa ghi được áp dụng cho cutover; chưa phải bằng chứng lỗi nghiệp vụ bảo trì định kỳ.

## Những bước đã đạt

- Backend **1320 test:1317 PASS/0 FAIL/0 ERROR/3 SKIP** theo XML cuối, gồm workflow hóa đơn chạy riêng. Frontend Node250/250; Chrome định kỳ41/41 và hóa đơn thực15/15;21 bộ Chrome fixture hồi quy đều đạt. Java21 package, TypeScript và production build đạt; lint0lỗi/2cảnhbáocũ. Git pre-commit `format:check` chưa chạy vì chưa thực hiện commit, còn là gate trước push.
- Backup nghiệm thu V55:186 bảng/3.638.911byte/SHA `CD38580647C07FD8A8D5516E491EAF8CCB7E1C58C1A8C4B27FDF048EED02A8DA`. Restore/migrate56/rerun0/validate và cặp artifact rollback55 trên instance riêng đạt, dữ liệu gốc/BLOB/tiền/history giữ nguyên.
- Backup cutover **mới** sau khóa ghi:186 bảng/3.639.175byte/SHA `CAFA1F9C9DE54654521A94E6C4AF98DFF9F37E5F17A6782322AA8D22CF0778AB`. Restore13337 khớp mọi hàng/cột; diễn tập56/rerun0 đạt trước migration3306.
- Production migrate56 đúng1 lần, rerun0, Flyway/Hibernate validate đạt. Hash mọi cột/hàng cũ ngay trước/sau migration cùng `C23D8B63D9758463905D5EE00E613497E6CA76DB8FF3273F5F041170F16F3975`. V1–V55 giữ nguyên, migration56 SHA `550370CD0F3649AB66278D71D133A058C7451FD235E4CE9DD2154418F5CE071F` không đổi.
- Sau smoke: đối chiếu **các cột nghiệp vụ gốc V55** của184 bảng/1408 dòng tại22:02 với mốc19:14 cùng hash `07D1994DBCB6BC1DFC36EAE801350CB63D1E36505C63E6C488238C0A73B86E89`. Loại trừ riêng phiên/audit, metadata đăng nhập/last-scan và dòng Flyway56; không so trực tiếp hash hai schema khác nhau. Chưa có kế hoạch/plan event thật được tạo (0/0).
- JAR V56 SHA `FE23C3EB8F6982C670A77AB4347582DFDF181666F0B1612282CB4A3EE9C83E08`; frontend local BUILD_ID `Zwg7UXubo9KZmdzw5zXMI`. 31 file ứng dụng vẫn đúng manifest, không thêm sửa ngoài phạm vi;36 file allowlist mới chỉ được review, chưa stage.

## Đề xuất cần quyết định

Khuyến nghị bổ sung một sửa đổi tương thích quyền Maintenance: **thêm `@org.hibernate.annotations.DynamicUpdate` tại entity `User`**, để Hibernate chỉ UPDATE các cột thực sự thay đổi; giữ nguyên quyền khóa ghi hiện tại. Chưa áp dụng sửa đổi này. Bản patch đề xuất có thể review tại `D:/DATN/test-data/artifacts/preventive-maintenance/20261222-191130/PROPOSED_AUTH_DYNAMIC_UPDATE.patch`.

Nếu được duyệt, thêm test tích hợp MySQL/HTTP cho login và refresh đủ5vai trò trên quyền hạn chế giống production, kiểm tra sai mật khẩu/lock counter và chặn sửa hồ sơ/role/mật khẩu trong Maintenance. Kiểm tra cả quyền Normal trên instance cách ly. Sau đó chạy lại hồi quy đầy đủ, format/lint/TypeScript, build/hash/source manifest/allowlist; restart đúng Backend Maintenance, smoke lại rồi mới tiếp tục GitHub/Vercel và mở quyền gốc khi đủ gate. Không đổi migration56, không tạo57, không nới quyền UPDATE cả bảng users, không sửa `.env` hoặc restore production.

Đây là thay đổi vào mã xác thực ngoài31 file bảo trì đã chốt, nên cần người dùng chấp thuận riêng sau gate failure. Phương án điều chỉnh thứ tự mở quyền gốc hoặc dùng đủ các phiên hợp lệ sẵn có cũng phải được người dùng quyết định; hiện chưa thực hiện và không coi đó là nghiệm thu đăng nhập mới.

## Phần còn lại

Chưa hoàn thành smoke năm vai trò, commit/push, deployment Vercel, xác minh domain V56,100request/30–60phút, kiểm tra Normal và khôi phục quyền gốc. Chưa có bằng chứng mới để tuyên bố hết BACKEND_TIMEOUT/502/504 qua Funnel/Vercel. Không thay DNS/IP/timeout/tunnel để che lỗi.

Không tự chạy dev hoặc Normal trong trạng thái đang giữ gate. Cú pháp hai lệnh dev vẫn nguyên, nhưng việc chuyển chế độ chỉ thực hiện khi quyền Database và các gate tương ứng được xác nhận. Tài liệu [runbook V56](RUNBOOK_V56_DEPLOYMENT_ROLLBACK.md) và [nghiệm thu](QA_V56_RELEASE_2026-12-22.md) cần đọc cùng báo cáo tạm dừng này.

Bằng chứng: `D:/DATN/test-data/artifacts/preventive-maintenance/20261222-191130/`, gồm `production-migration-proof.json`, `localhost-smoke-corrected.json`, `hold-data-proof.json`, `release-hold.json`. Backup/grant gốc/log thô và phiên lưu riêng ngoài Git có ACL. Toàn bộ artifact, schema/datadir và profile được giữ; các tiến trình thử được dừng riêng. Dịch vụ production V56 vẫn ở Maintenance để chờ quyết định.
