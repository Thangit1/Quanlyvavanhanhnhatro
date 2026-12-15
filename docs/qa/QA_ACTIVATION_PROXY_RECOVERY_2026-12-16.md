# Kích hoạt qua BFF và recovery scheduler — 16/12/2026

## Kết luận và giới hạn bằng chứng

Người dùng xác nhận kiểm tra localhost, chưa deploy. Không sửa môi trường, Database, migration hoặc gửi email thật. Không khởi động lại Backend, build/package hoặc chạy toàn bộ suite. Các chỉnh sửa email nghiệp vụ, hợp đồng và public activation từ lượt trước được giữ nguyên.

### 1. Thiết lập mật khẩu

Lỗi xác định trong mã nguồn: `boarding-house-frontend/src/services/api-client.ts` tạo publicAuthClient nhưng thiếu `X-Auth-Request: 1`. `src/lib/backend-proxy.ts` bắt buộc marker này cho POST để chống CSRF. Đây là thiếu sót của lần sửa trước; kết quả trực tiếp là **403 CSRF_REJECTED**, không phải 401 hoặc METHOD_NOT_ALLOWED. Đã bổ sung marker, không gắn JWT hoặc interceptor refresh vào public client.

Luồng đúng: activate-account submit → auth.service.setupPassword → POST /auth/password-setup với base /api/backend → Route Handler POST → proxy → POST /api/auth/password-setup → InitialPasswordController → InitialPasswordService.completeSetup. Handler đã hỗ trợ POST và chuyển nguyên body; proxy đã kiểm tra backend base pathname /api, không cần đổi endpoint/controller/security.

Probe local chỉ dùng body rỗng/không có token, không cập nhật tài khoản:

| Request | Backend 8080 | BFF 3000 |
| --- | --- | --- |
| GET password-setup | 405 METHOD_NOT_ALLOWED | 405 METHOD_NOT_ALLOWED |
| POST password-setup, JSON {} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR |
| POST auth/refresh, không cookie | 401 MISSING_REFRESH_TOKEN | 401 MISSING_REFRESH_TOKEN |

GlobalExceptionHandler trả 405 cho method không hỗ trợ; proxy giữ status upstream. Không có bằng chứng cùng request activation POST tại runtime hiện tại trả đồng thời 401 và METHOD_NOT_ALLOWED. Cần URL/Method/Status cụ thể nếu lỗi cũ còn tái hiện; không quy thành token hết hạn. Bổ sung forward header Allow và thông báo tiếng Việt riêng cho METHOD_NOT_ALLOWED, kể cả upstream gắn sai status 401.

Thông báo chung có câu “liên kết có thể đã dùng hoặc hết hạn” không còn ở component hiện tại. Local frontend đang chạy dev, không phải next start; khả năng tab/runtime cũ cần kiểm tra bằng reload và Network, chưa đủ chứng cứ kết luận phiên bản cũ. Không có kiểm tra phiên bản Vercel vì người dùng chưa deploy.

Giữ token setup 24 giờ, hash/consume một lần và JWT guard nghiệp vụ. Không kiểm tra token thật hoặc đăng nhập Tenant trên Database chính; thành công của mock Controller/BCrypt không thay thế kiểm thử tài khoản thật.

### 2. PasswordRecoveryScheduler

`PasswordRecoveryService.dispatchOne()` trước đây gọi transport() trước khi kiểm tra queue. Transport có thể ném AuthException **PASSWORD_RECOVERY_UNAVAILABLE** ngay cả khi queue rỗng. Scheduler bắt lỗi chung, chỉ in tên class và lặp sau 2 giây nên không thể nhìn thấy nguyên nhân cấu hình.

Transport cần recovery enabled, bean EmailService, sender/credential hệ thống hợp lệ theo canSendRecovery(), và frontend URL hợp lệ. Không yêu cầu SecurityContext. EmailService có điều kiện spring.mail.host; SMTP Chủ nhà trong IntegrationCenter không tự tạo bean này và không được dùng thay SMTP hệ thống cho quên mật khẩu.

Kiểm tra metadata cấu hình local (không đọc/in giá trị credential): PASSWORD_RECOVERY_ENABLED bật; MAIL_USERNAME/PASSWORD có; MAIL_TEST_RECIPIENT và SPRING_MAIL_HOST không có; FRONTEND_PUBLIC_URL có; SPRING_PROFILES_ACTIVE không có. Process Backend không truyền profile rõ ràng. application.yml mặc định dev; dev không cấu hình spring.mail.host, local mới cấu hình SMTP và ánh xạ credential. Điều này phù hợp với thiếu bean SMTP hệ thống; chưa xác minh toàn bộ Spring Environment runtime/OS override hoặc xác thực SMTP thật, nên không khẳng định credential đúng chỉ vì biến tồn tại.

Đã sửa:

- Kiểm tra queue còn PENDING trong thời hạn trước khi lấy SMTP; queue rỗng không báo lỗi cấu hình.
- Transport không khả dụng có reason enum an toàn: RECOVERY_DISABLED, SYSTEM_SMTP_NOT_CONFIGURED, SYSTEM_SMTP_CREDENTIALS_MISSING, FRONTEND_URL_INVALID. API vẫn trả thông báo chung để tránh lộ cấu hình; log scheduler chỉ code/reason/retry interval, không message/stack chứa dữ liệu nhạy cảm.
- Backoff 5, 10, 20, 40, 80, 160, tối đa 300 giây; tự thăm dò lại, thành công reset backoff. Không tắt scheduler hoặc retry mù sau SMTP đã có thể nhận thư.
- Khi cấu hình hỏng, không claim queue, sinh token hoặc đổi trạng thái yêu cầu. Chính sách cũ vẫn giữ: yêu cầu chỉ đủ điều kiện trong 15 phút, cleanup đánh EXPIRED sau hạn; metadata hoàn tất giữ 7 ngày. Không kéo dài yêu cầu cũ hoặc xóa pending để che lỗi.

Activation dùng account_password_setups/24 giờ; recovery dùng password_recovery_mail và password_reset_tokens/15 phút. Scheduler lỗi không trực tiếp làm token activation hết hạn. ContractDelivery vẫn dùng SMTP theo Chủ nhà/phạm vi tích hợp như lượt trước, không đổi trong lượt này.

## File thay đổi trong lượt này

- Frontend: src/services/api-client.ts (marker BFF); src/lib/backend-proxy.ts (Allow); src/lib/api-error.ts (thông báo method); scripts/activation-proxy.test.cjs (test actual Axios → actual Next handler → actual proxy → backend giả cách ly).
- Backend: src/main/java/com/thangit/boardinghouse/service/PasswordRecoveryService.java (queue-first, safe reason); config/PasswordRecoveryScheduler.java (backoff, safe diagnostic).
- Test Backend: config/PasswordRecoverySchedulerTest.java; service/PasswordRecoveryDispatchAvailabilityTest.java; service/InitialPasswordSetupUnitTest.java (thêm test Controller POST/body và GET405).
- Tài liệu: báo cáo này; docs/bo-nho/ke-hoach.md và dang-lam.md.

## Kiểm thử hoàn tất

- Frontend: 27/27 tests tập trung đạt (activation-proxy, activation-public, auth-recovery, session-security). Test proxy chạy backend HTTP giả, không gọi API nghiệp vụ thật.
- Backend: 15/15 tests đạt qua 5 lớp PasswordRecoverySchedulerTest, PasswordRecoveryDispatchAvailabilityTest, PasswordRecoveryConfigurationTest, InitialPasswordSetupUnitTest, JwtPublicTokenFilterTest; DB và SMTP mock. Bao gồm POST Controller với body hợp lệ, BCrypt khớp mật khẩu mới và GET405; queue rỗng không lấy SMTP; lỗi cấu hình không claim pending; backoff/cap/recovery và không log exception message.
- TypeScript noEmit/incremental=false, ESLint và Prettier các file Frontend liên quan: đạt. git diff --check: đạt; Git có cảnh báo chuẩn hóa CRLF/LF ở một số file cũ.
- Không chạy build/package/full suite, không migration/SMTP thật hoặc ghi dữ liệu thử. Không xác nhận đăng nhập tài khoản thực tế; hướng dẫn dưới đây dành cho người vận hành.

## Áp dụng và cấu hình cần kiểm tra

1. Dừng Backend cũ bằng Ctrl+C ở terminal đang chạy; người vận hành khởi động mã nguồn với profile local:

```powershell
cd D:\DATN\Quanlyvavanhanhnhatro\boarding-house-backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

Không dùng JAR cũ vì không chạy package. Khi khôi phục SMTP, queue thật còn hạn có thể được gửi theo chính sách hiện có; trợ lý không khởi động dịch vụ hoặc gửi thử email.

2. Kiểm tra PASSWORD_RECOVERY_ENABLED, SPRING_PROFILES_ACTIVE, spring.mail.host (SPRING_MAIL_HOST khi profile dùng biến này), MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM, MAIL_TEST_RECIPIENT và FRONTEND_PUBLIC_URL/app.frontend-url. Chỉ người vận hành xác minh giá trị; không gửi credential trong chat. MAIL_TEST_RECIPIENT có thể chuyển email tới hộp thư kiểm thử theo chính sách hiện có.
3. Frontend local: nạp lại mã dev, hoặc Ctrl+C rồi `npm run dev -- --port 3000` nếu cần; tránh hai tiến trình tranh cổng. Kiểm tra NEXT_PUBLIC_API_BASE_URL=/api/backend, AUTH_PROXY_BACKEND_URL có đúng một /api; AUTH_PROXY_ALLOWED_ORIGINS nếu dùng domain/proxy ngoài localhost. Không tự đổi env trong lượt này.
4. Mở lại link gốc trong email, vì fragment đã bị xóa khỏi URL sau khi đọc. Submit mật khẩu: Network phải thấy POST /api/backend/auth/password-setup có marker X-Auth-Request, không Authorization/refresh hoặc scope quản trị do trang public tạo ra. Token hợp lệ phải nhận thành công; sai/hết hạn nhận đúng thông báo Backend. Sau thành công chủ động đăng nhập Tenant/nhân viên bằng mật khẩu mới; không gửi token/password hoặc ảnh Network chứa chúng.
5. Kiểm tra quên/reset mật khẩu bằng quy trình có phép gửi email riêng: khi cấu hình hệ thống sai, thông báo unavailable; khi có pending và lỗi cấu hình, log reason/backoff; khi cấu hình phục hồi, worker xử lý yêu cầu còn hạn. Không dùng SMTP Chủ nhà thay hệ thống để vượt chính sách.
6. Vercel hiện chưa được cập nhật. Khi được phép triển khai sau này, cần frontend chứa marker mới và Backend chứa sửa tương ứng; kiểm tra NEXT_PUBLIC_API_BASE_URL lúc build và AUTH_PROXY_BACKEND_URL phía server trỏ đúng Backend /api, URL frontend công khai đúng tên miền. Không commit/push/deploy hoặc thay cấu hình Vercel trong lượt này.
