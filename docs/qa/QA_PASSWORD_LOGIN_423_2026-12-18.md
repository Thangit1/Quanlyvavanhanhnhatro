# Đăng nhập sau thiết lập/đổi mật khẩu — 18/12/2026

## Kết luận về sự cố thực tế

Người dùng đã xác nhận **đăng nhập được bằng tài khoản vừa khởi tạo** trong lượt kiểm tra này. Trợ lý không dùng mật khẩu người dùng cung cấp để đăng nhập, không sửa dữ liệu tài khoản thật và không restart/deploy. Vì vậy không quy thành công này cho các bản sửa mới chưa được áp dụng vào JVM/Vercel.

Response người dùng cung cấp: POST `/api/backend/auth/login`, HTTP423, `PASSWORD_SETUP_EXPIRED`, timestamp `2026-12-17T18:31:37.7115055Z` (01:31:37 ngày18/12 giờ Việt Nam). Ban đầu người dùng chọn “Đổi mật khẩu khởi tạo”, sau đó làm rõ là **thiết lập lần đầu qua link kích hoạt email**. Hai luồng đã được kiểm tra riêng.

Điều kiện phát sinh423 trong AuthServiceImpl.login:

- status khác ACTIVE: ACCOUNT_LOCKED hoặc ACCOUNT_INACTIVE;
- status ACTIVE nhưng locked_until còn hiệu lực: ACCOUNT_LOCKED;
- must_change_password=true, initial_password_expires_at khácNULL và không sau thời điểm hiện tại: PASSWORD_SETUP_EXPIRED.

Nhánh hạn khởi tạo chạy **trước kiểm tra mật khẩu và vai trò**. Do đó response423 không chứng minh mật khẩu mới đúng, cũng không chứng minh tài khoản có vai trò Owner chỉ vì form chọn Owner.

Đối chiếu chỉ đọc trên MySQL mà JVM8080 kết nối:

- Email người dùng cung cấp khớp tài khoản nội bộ37, **ACTIVE/TENANT**, must_change_password=0, initial_password_expires_at=NULL.
- password_changed_at tương ứng 01:24:52 ngày18/12 giờ Việt Nam; token setup consumed cùng thời điểm; audit ACCOUNT_PASSWORD_SETUP_COMPLETED/SUCCESS ghi khoảng01:24:53. Không đọc/in hash hoặc raw token của tài khoản thật.
- Các tài khoản có vai trò OWNER được kiểm tra cũng không còn cờ/hạn khởi tạo. Có các tài khoản TENANT khác còn cờ/hạn hết hạn; không sửa chúng.
- Trạng thái tài khoản37 hiện tại **không phù hợp với việc trả PASSWORD_SETUP_EXPIRED từ mã login hiện tại**. Không có trace của đúng request01:31:37 để chứng minh nguyên nhân lịch sử là cache, upstream khác, dữ liệu trước đó hay một phiên bản khác. Không đưa các giả thuyết này thành kết luận.
- Tài khoản37 cần chọn **Khách thuê**, không phải Chủ nhà. Kiểm thử chứng minh sau kích hoạt, chọn Owner trả403 ROLE_NOT_ALLOWED; chọn Tenant trả200. Sai vai trò tự nó **không giải thích được423**.

## Runtime và đường đi request

LoginForm → AuthProvider.login → authService.login → apiClient POST `/auth/login` với base `/api/backend` → Next Route Handler POST → proxyBackend chuyển nguyên POST/body/header tới backend `/api/auth/login` → Spring Security/CSRF/rate limit/JWT → AuthController.login → AuthServiceImpl.login → UserRepository khóa user khi xác thực → MySQL.

423/errorCode của backend được BFF giữ nguyên, không chuyển thành405 hoặc lỗi mạng. Interceptor không tự refresh/retry auth/login khi trả401/423.

Đọc metadata JVM21328 đang giữ8080: main class BoardingHouseBackendApplication, working directory đúng boarding-house-backend, classpath đầu tiên là target/classes; khởi động khoảng01:09 ngày18/12. Không chạy JAR ngày15/12. Bytecode User.changePassword trên đĩa trước lúc khởi động có thao tác xóa cờ/hạn đúng source; không có bằng chứng lỗi do JAR cũ ở JVM này. Kết nối JDBC của PID đó tới schema boarding_house_management trên3306 được đối chiếu bằng metadata connection, không đọc query chứa dữ liệu nhạy cảm.

Tailscale `funnel status --json` chỉ đọc xác nhận hostname công khai đang proxy tới127.0.0.1:8080. Link người dùng gửi sau đó là trang quản lý/cho phép Funnel, không phải giá trị backend API; không dùng nó để đổi cấu hình. Chưa đọc trực tiếp Vercel Production Environment/Runtime Logs để xác minh upstream của đúng request lịch sử. Không thay cấu hình Tailscale/Vercel/.env.

## Lỗi mã nguồn đã tái hiện và sửa

Hai ca dưới đây **đã thất bại trước sửa trên MySQL cách ly**, sau sửa đạt; chưa chứng minh là nguyên nhân của lần423 trên Vercel:

1. InitialPasswordService.change xét initial_password_expires_at kể cả must_change_password=false. Mật khẩu đã chính thức nhưng còn mốc hạn cũ bị403 PASSWORD_SETUP_EXPIRED khi đổi tiếp. Sửa điều kiện hạn chỉ áp dụng khi must_change_password=true. Đồng thời đọc/khóa user có điều kiện ACTIVE và không đang bị khóa, chặn việc thay mật khẩu sau khi trạng thái đã bị thu hồi; không xóa khóa thực sự.
2. TechnicianPortalRepository.changePassword chỉ cập nhật hash/thời gian, bỏ sót cờ/hạn khởi tạo. Bổ sung must_change_password=FALSE và initial_password_expires_at=NULL trong cùng UPDATE, dùng UTC_TIMESTAMP(6). Không thêm reset failed_attempts/locked_until, không mở khóa tài khoản hoặc thay quyền cổng Kỹ thuật viên.

Các luồng khác đã đúng và giữ nguyên:

- AccountPasswordService.change và TenantAccountServiceImpl.changePassword gọi User.changePassword trong transaction JPA; entity xóa must_change_password/initial_password_expires_at cùng cập nhật hash/password_changed_at.
- InitialPasswordService.completeSetup giữ token SHA-256, TTL24h, khóa user, conditional consume rồi cập nhật hash/cờ/hạn và audit trong cùng transaction. Khóa/tài khoản không ACTIVE bị chặn.
- PasswordRecoveryService.reset tiêu thụ token một lần trong TransactionTemplate, cập nhật hash/cờ/hạn/security_version và thu hồi phiên trong cùng transaction. Không chuyển tài khoản LOCKED/INACTIVE sang ACTIVE; giữ chính sách recovery hiện có.
- AccountProvisioningService.reset là nghiệp vụ cấp lại credential tạm được phân quyền: cố ý bật cờ và cấp lại hạn48h. Không nhầm với reset qua email hoặc sửa nó thành mật khẩu chính thức.
- Schema đã có đủ trường ở V5/V15/V34/V48; không thêm hoặc sửa migration.

## METHOD_NOT_ALLOWED và Promise

Probe vô danh an toàn trên backend8080 và BFF3000:

| Request | Kết quả cả hai tầng |
| --- | --- |
| GET auth/login | 405 METHOD_NOT_ALLOWED, Allow: POST |
| POST auth/login với JSON `{}` và marker | 400 VALIDATION_ERROR |

Đây là bằng chứng method không đúng gây405; **chưa có URL/method của request METHOD_NOT_ALLOWED mà người dùng đã thấy**, nên không khẳng định nó chính là GET/login của probe. Backend bổ sung log method/route/status/code chỉ cho danh sách auth path cố định, bỏ query/body/header/exception để đối chiếu lần sau. Nhánh hết hạn login cũng log423/code/userId, không email/password/token.

LoginForm vốn có try/catch quanh await login; regression test bốn trường hợp rejected promise đều được xử lý, không tự retry/redirect hoặc reject ra ngoài. Chưa có URL nguồn/stack của `Uncaught (in promise) undefined`, nên **chưa xác định lỗi đó thuộc dự án, thư viện hay extension**; không thêm global handler để nuốt Promise. Sửa phần hiển thị fallback dùng apiErrorMessage chung để METHOD_NOT_ALLOWED, timeout, lỗi mạng được phân biệt với hết hạn/khóa; giữ thông báo rõ cho các code423 và credentials/role.

## File chỉnh sửa

- boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/InitialPasswordService.java — điều kiện hạn và kiểm tra trạng thái user dưới khóa.
- boarding-house-backend/src/main/java/com/thangit/boardinghouse/repository/TechnicianPortalRepository.java — cập nhật đồng bộ trạng thái credential cùng hash.
- boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/impl/AuthServiceImpl.java — chỉ thêm log chẩn đoán423 an toàn, không nới điều kiện login.
- boarding-house-backend/src/main/java/com/thangit/boardinghouse/common/exception/GlobalExceptionHandler.java — log routing405 cho auth path cố định; giữ response và Allow.
- boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/PasswordRecoveryMysqlTest.java — regression HTTP/DB/rollback; hỗ trợ MySQL loopback cách ly initialize-insecure khi không cấp test password, vẫn bắt buộc port riêng khác3306 và schema mới.
- boarding-house-frontend/src/components/auth/login-form.tsx — dùng thông báo lỗi API chung ở fallback.
- boarding-house-frontend/scripts/activation-public.test.cjs — cập nhật harness và kiểm tra xử lý rejected promise/thông báo423/405/401 gắn METHOD_NOT_ALLOWED.
- docs/bo-nho/ke-hoach.md, docs/bo-nho/dang-lam.md và báo cáo này — cập nhật bằng chứng; giữ các sửa tài liệu có từ trước.

## Kiểm thử

- **22/22 Backend** ở lượt kiểm tra tổng hợp tập trung: 10 MySQL lifecycle +8 InitialPasswordSetupUnitTest +2 AuthServiceImplTest +2 JwtPublicTokenFilterTest.
- Thêm ca MySQL riêng cho Tenant vừa kích hoạt chọn Owner: **1/1 đạt**, kiểm tra403 ROLE_NOT_ALLOWED và200 khi chọn Tenant. Tổng cộng **23 ca Backend khác nhau đạt**, gồm11ca MySQL và12unit.
- **33/33 Frontend** qua activation-public, activation-proxy, auth-recovery, session-security. Không full suite.
- TypeScript noEmit/incremental=false, ESLint/Prettier file Frontend liên quan và git diff --check đã kiểm tra.

Các ca MySQL dùng Spring Boot HTTP thật, JPA/JDBC và BCrypt thật trên MySQL8.0.46,127.0.0.1:13319, schema mới ngẫu nhiên; SMTP chỉ nối fake inbox loopback, không gửi ra Gmail. Không dựa riêng vào mock để kết luận transaction:

| Trường hợp | Bằng chứng |
| --- | --- |
| Đổi mật khẩu khởi tạo → login mới, từ chối cũ | Đạt cho OWNER/MANAGER/ACCOUNTANT/TECHNICIAN/TENANT |
| Mật khẩu khởi tạo còn cờ nhưng hết hạn | Login423, đổi qua phiên đã có bị403, không thay hash/cờ |
| Mật khẩu chính thức với mốc hạn cũ | Login được; đổi tiếp được và xóa mốc cũ |
| Setup qua email → login | Consume token + update đồng bộ, login200 |
| Recovery qua email → login | Fake SMTP/token thật trên DB thử; reset/login200 |
| LOCKED/INACTIVE hoặc khóa tạm còn hiệu lực | Login423; service đổi khởi tạo không bỏ qua khóa/trạng thái |
| Lỗi ghi mật khẩu | Trigger chỉ trong schema thử gây lỗi trước UPDATE password; ordinary change, initial change, setup và recovery đều rollback |
| Token sau lỗi ghi | consumed_at/used_at vẫnNULL, có thể dùng thành công sau bỏ trigger thử |
| Không vô tình thu hồi phiên khi rollback | Ordinary change lỗi rồi dùng lại chính access token đó để đổi thành công |

Hai regression nguồn được chạy đỏ trước sửa. Fixture trigger ban đầu dùng SQLSTATE45000 nên đi vào guard tài chính409, đã đổi lỗi giả lập sang HY000 và chạy lại đạt; không sửa guard tài chính thật.

Datadir thử: D:/DATN/local-operations/auth423-mysql-20261218; schema được giữ lại. Lượt22/22 giữ schema auth_recovery_test_81bd2eb58de74ad8b72a1f045baf98ff. Instance thử được dừng sau khi hoàn tất, không xóa dữ liệu thử. Không chạy test trên3306;3306 chỉ được truy vấn READ ONLY để đối chiếu metadata trạng thái, không lấy hash/credential/token.

## Trạng thái áp dụng và phần còn thiếu

Người dùng đã xác nhận login thực tế thành công. Các sửa mã mới ở workspace đã compile qua Maven test, **chưa restart JVM8080, chưa package JAR hoặc deploy frontend**. Khi áp dụng cần restart Backend từ source ở thời điểm được thống nhất (worker có thể gửi queue thật), và triển khai frontend sau review/xác nhận; không tự thực hiện trong lượt này. Không cần DB repair hoặc migration cho tài khoản37 hiện đã đúng trạng thái.

Không kết luận nguyên nhân lịch sử423 là sai vai trò, stale JAR hoặc transaction hỏng vì chưa có bằng chứng; không báo rằng sửa mới đã chữa request Vercel trước đó. Chưa xác định chính xác request METHOD_NOT_ALLOWED cũ hoặc nguồn Promise undefined. Log an toàn mới và Network method/URL/stack sẽ giúp đối chiếu nếu tái diễn. Không ghi mật khẩu người dùng gửi vào code, log, báo cáo hoặc test.
