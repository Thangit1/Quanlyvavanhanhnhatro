# Đồng bộ email nghiệp vụ — 2026-12-15

## Nguyên nhân gốc

1. `ContractDeliveryService.send()` lấy `ObjectProvider<EmailService>.getIfAvailable()`. `EmailService` chỉ tồn tại khi có `spring.mail.host`. Trong khi CHECK tại Trung tâm tích hợp tạo JavaMailSenderImpl từ IntegrationCenter/IntegrationVault/PlatformDefaults qua IntegrationAdapters, không phụ thuộc bean này. Do đó CHECK trả SMTP_CONNECTION_AUTHENTICATED vẫn có thể không có transport mà luồng hợp đồng cũ đòi hỏi, hoặc luồng hợp đồng dùng sai cấu hình hệ thống thay vì SMTP Chủ nhà vừa kiểm tra.
2. Email mặc định trong `PlatformDefaults.merge()` trước đây luôn gắn environment=TEST (trừ PAYMENT). Ngay cả Backend production cũng bị giới hạn người nhận TEST. Đã sửa riêng EMAIL: mặc định PRODUCTION khi profile prod/production, TEST ở các profile khác; có thể giữ TEST bằng cấu hình máy chủ PLATFORM_EMAIL_ENVIRONMENT. Không sửa biến môi trường đang dùng.
3. UI hiển thị mã lỗi kỹ thuật và chưa có đồng hồ 60 giây. Gửi lại vẫn có kiểm tra phía server nhưng người dùng không thấy thời gian còn lại.

CHECK chỉ xác thực kết nối SMTP, không chứng minh một email đã được máy chủ chấp nhận hoặc vào hộp thư. Bản sửa không đổi CHECK thành gửi thử và không biến queue thành trạng thái SENT giả.

## Luồng sau sửa

`ExternalCommunicationWorker` claim/commit delivery → `ContractDeliveryService.send()` → kiểm tra lại source/property/version/recipient → `IntegrationCenter.config(owner của nhà trọ, EMAIL)` → cấu hình CUSTOM hoặc PLATFORM theo chính sách hiện có → `IntegrationAdapters.emailPreflight()` → tạo token nếu là kích hoạt → `IntegrationAdapters.sendEmail()` → `EmailService.sendConfigured()` dùng chung.

- Không còn phụ thuộc EmailService bean cấp hệ thống cho email hợp đồng/kích hoạt. Không tạo cơ chế SMTP hoặc kho mật khẩu mới; tái sử dụng Vault, Center, TLS/host policy và transport hiện có.
- Chủ nhà lấy từ nhà trọ của hợp đồng đã được kiểm tra lại; không lấy từ actor gửi lại, recipient hay nhà trọ khác người nhận đang ở. Guard bổ sung ngăn trường hợp scope/phiên bản/người nhận thay đổi giữa hai lần đọc.
- Preflight kiểm tra enabled/complete, mailbox, giới hạn người nhận local/dev/TEST, cấu hình SMTP và yêu cầu không có transaction đang mở trước khi cấp token. Gửi thật chỉ diễn ra sau commit như trước.
- InitialPasswordService không đổi: một setup theo user, token ngẫu nhiên chỉ lưu hash, hạn 24 giờ, dùng một lần; resend không cấp token trong request HTTP mà worker mới cấp khi gửi kích hoạt. Không tạo lại user, contract hoặc setup record. Setup đã dùng không enqueue kích hoạt mới. Khi gửi lại kích hoạt thành công, liên kết mới nhất được sử dụng theo chính sách token hiện có.
- Không fallback âm thầm sang SMTP khác khi cấu hình owner tắt/hỏng. Giữ app.mail.business-delivery-enabled. Không tự bật cấu hình hoặc notification preferences.
- Email onboarding là email nghiệp vụ giao dịch với người nhận đã xác minh theo hợp đồng, giữ chính sách người nhận của ContractDeliveryService trước đây. Hóa đơn/thông báo thông thường vẫn qua IntegrationChannelRouter và giữ notification_preferences, cùng lựa chọn owner/platform và cùng adapter. Không sửa tiền/hóa đơn hoặc luồng thông báo nội bộ.
- PasswordRecoveryService giữ nguyên ObjectProvider<EmailService> cấp hệ thống, opt-in recovery và recipient fence riêng; không gọi IntegrationCenter và không dùng credential SMTP Chủ nhà. @ConditionalOnProperty của EmailService được giữ cho mục đích này.

## Gửi lại và giao diện

- Giữ POST `/api/admin/contracts/{id}/delivery/resend`, khóa contract, Idempotency-Key, replay no-op và không enqueue nếu đang có email QUEUED/SCHEDULED/DISPATCHING.
- Giới hạn vẫn 60 giây theo audit Database, không chỉ phía UI. GET/status trả thêm resendAfterSeconds. HTTP 429 của giới hạn gửi lại trả Retry-After và thông báo tiếng Việt có số giây.
- UI đếm ngược dựa trên metadata Backend và thời điểm nhận query; tồn tại qua reload bằng cách đọc lại status. Không tạo POST tự động khi về 0. Double click khóa, lỗi mạng giữ key để retry không tạo trùng; 429 đọc header hoặc đồng bộ lại status nếu browser không đọc được header qua CORS.
- Việt hóa SMTP_NOT_CONFIGURED, BUSINESS_EMAIL_DISABLED, SMTP_AUTH_FAILED, TEST_RECIPIENT_NOT_ALLOWED và các lỗi liên quan; HTTP 429 có thông báo tiếng Việt.
- “Đã gửi” chỉ cho SENT; “Đã thông báo” cho DELIVERED trong hộp thông báo. QUEUED/FAILED/UNKNOWN không hiển thị thành công. UI giải thích SENT là SMTP chấp nhận, chưa chứng minh inbox. Các bản ghi lỗi cũ vẫn là lịch sử thật, không sửa lại thành SENT.

## Tên miền và cấu hình khởi động

- Hợp đồng, activation và recovery đều lấy cơ sở URL từ app.frontend-url, đang map từ FRONTEND_PUBLIC_URL trong application.yml; không lấy từ Host/Origin request và không hardcode tên miền triển khai.
- ContractDeliveryService kiểm tra URL ngay khi Spring khởi tạo: profile prod/production phải dùng HTTPS và không được là localhost/loopback mặc định. Cấu hình thiếu URL production không còn âm thầm gửi liên kết localhost.
- Tests khởi tạo business bean khi không có spring.mail.host; tests profile local/dev và prod xác minh mapping business flag và SMTP hệ thống/TLS. Không đọc hoặc in giá trị credential.
- Khi kiểm tra cổng 8080 trong lượt này không có listener. Không khởi động Backend chính và không kiểm tra live integration_configs/credential của tài khoản thật. Việc xác nhận CHECK thành công của Chủ nhà là thông tin người dùng cung cấp; không coi đó là kiểm thử gửi thực tế do trợ lý thực hiện.

## File thay đổi trong lượt này

Backend:

- `src/main/java/com/thangit/boardinghouse/service/ContractDeliveryService.java`: chọn SMTP qua Center/Adapter, preflight trước token, scope guard, URL production, metadata cooldown và 429.
- `src/main/java/com/thangit/boardinghouse/service/integration/IntegrationAdapters.java`: dùng chung emailPreflight; giữ một transport gửi SMTP.
- `src/main/java/com/thangit/boardinghouse/service/integration/PlatformDefaults.java`: environment đúng cho EMAIL production; giữ override TEST và các nhóm khác.
- `src/main/java/com/thangit/boardinghouse/service/EmailService.java`: tái sử dụng kiểm tra mailbox qua validAddress, giữ SMTP hệ thống/recovery như cũ.
- `src/main/java/com/thangit/boardinghouse/common/exception/AuthException.java`, `GlobalExceptionHandler.java`: metadata Retry-After tùy chọn cho 429, không đổi response các lỗi cũ.
- `src/main/resources/application-prod.yml`: chỉ sửa chú thích, không sửa giá trị cấu hình.
- `src/test/java/com/thangit/boardinghouse/service/ContractDeliveryEmailTest.java` (mới): unit/context/mock DB+SMTP, resend, owner scope, URL.
- `src/test/java/com/thangit/boardinghouse/service/EmailServiceUnitTest.java`: recovery vẫn dùng system sender và fence khi business off.
- `src/test/java/com/thangit/boardinghouse/service/integration/IntegrationEmailPolicyTest.java`: preflight mailbox, không DNS trong test.
- `src/test/java/com/thangit/boardinghouse/service/integration/PlatformDefaultsTest.java`: local/prod/TEST override.
- `src/test/java/com/thangit/boardinghouse/service/Prompt17WorkflowHttpTest.java`: cập nhật constructor và mock ranh giới integration; suite opt-in Mailpit tiếp tục chỉ dùng SMTP loopback được định nghĩa trong test. Suite này chỉ được compile, không chạy trong lượt này.

Frontend:

- `src/components/admin/contracts/contract-delivery-status.tsx`: đồng hồ, khóa resend đang xử lý, dịch lỗi, trạng thái thật và thông báo kết quả.
- `src/services/contract-delivery.service.ts` (mới): status/resend qua API hiện có, giữ Idempotency-Key.
- `src/lib/contract-delivery.ts` (mới): nhãn tiếng Việt và tính số giây còn lại.
- `src/lib/api-error.ts`: HTTP 429 tiếng Việt.
- `scripts/contract-delivery.test.cjs` (mới): state/handler/idempotency/countdown/mock response.

Tài liệu: báo cáo này, docs/bo-nho/ke-hoach.md, docs/bo-nho/dang-lam.md. Giữ nguyên các thay đổi hiển thị văn bản hợp đồng đã tồn tại trước lượt này; không tính chúng là sửa email.

## Kết quả kiểm thử

- Backend: 54 tests đạt qua 9 suite: ContractDeliveryEmailTest 17; IntegrationEmailPolicyTest 6; PlatformDefaultsTest 6; EmailServiceUnitTest 12; PasswordRecoveryConfigurationTest 3; BusinessMailEnvironmentConfigurationTest 1; ProductionEmailConfigurationTest 1; EmailConfigurationTest 1; IntegrationSecurityTest 7. Không failure/error/skip trong các suite đã chọn. Sau guard scope cuối đã chạy lại toàn bộ 17 tests ContractDeliveryEmailTest, đạt.
- Bao gồm gửi hợp đồng/activation không có system EmailService bean; SMTP riêng/mặc định qua Center thật với DB mock; owner tắt/global tắt; SMTP sai/preflight recipient; scope giữa Owner/Manager và recipient; setup đã dùng/version thay đổi; callback SMTP UNKNOWN không tự retry; request replay/pending/429/Retry-After/resend contract cũ không tạo user/contract/token trong HTTP request.
- Unit transport có hóa đơn HTML tiếng Việt/BCC và failure retry policy; recovery giữ sender hệ thống. Không có smoke gửi thật, không kết nối hoặc ghi MySQL; log SENT/CONNECTED trong unit test là mock.
- Maven `package -DskipTests` thành công sau các test. JAR executable mới ở target/boarding-house-backend-0.0.1-SNAPSHOT-exec.jar; không chạy JAR hoặc spring-boot:run trong lượt này.
- Frontend: 6/6 delivery tests, 17/17 auth/session/recovery tests đạt. TypeScript noEmit và TypeScript trong build đạt; ESLint 0 lỗi/2 cảnh báo cũ tại checkouts-browser.test.cjs:497, integrations-browser.cjs:116; Prettier đạt. Build webpack exit0, 128 trang, .next-audit-business-email, heap2GB; hoàn nguyên tsconfig audit tự sinh, git diff --check đạt.
- Không kiểm thử gửi email thật, inbox/deliverability hoặc bấm resend ID12 trên Database chính. Không tự tạo ảnh minh họa thành công. Không thay token/account/contract thật, không sửa .env/migration/Vercel/Cloudflare, không commit/push/deploy.

## Khởi động lại và gửi lại hợp đồng hiện có (ID 12)

1. Chỉ khởi động khi người vận hành sẵn sàng cho worker xử lý email thật theo cấu hình đang bật. Dừng Backend cũ bằng Ctrl+C trong terminal của nó nếu còn chạy; không chạy hai Backend cùng cổng 8080.
2. Chạy trong terminal Backend:

```powershell
cd D:\DATN\Quanlyvavanhanhnhatro\boarding-house-backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

3. Đối chiếu profile trong log. Với triển khai online phải dùng cấu hình production và FRONTEND_PUBLIC_URL là tên miền HTTPS Vercel đã được người vận hành cấu hình. Không cần migration mới. Trợ lý không tự sửa biến cấu hình.
4. Chủ nhà đúng phạm vi → Trung tâm tích hợp → Email: kiểm tra lựa chọn mặc định/cấu hình riêng, bật email, trạng thái đã lưu và CHECK. Đảm bảo business flag máy chủ đã bật như trước. **local/dev vẫn yêu cầu địa chỉ nhận thuộc MAIL_TEST_RECIPIENT hoặc INTEGRATION_TEST_RECIPIENTS**, kể cả cấu hình owner ghi PRODUCTION; không gỡ fence để gửi thử thật trái phép. Production không bị fence local, nhưng config TEST vẫn có fence.
5. Mở `/admin/contracts/12` bằng Owner hoặc Manager có CONTRACT_APPROVE đúng nhà trọ. Nếu hợp đồng còn PENDING_CONFIRMATION và hết cooldown, nhấn **Gửi lại email** một lần; không tạo lại hợp đồng hay tài khoản. Nếu đã có yêu cầu QUEUED/SCHEDULED/DISPATCHING, chờ worker xử lý thay vì bấm thêm.
6. Worker thông thường chạy theo app.communications.delay-ms (mặc định 60.000 ms); app.scheduling.enabled phải không bị tắt. Quiet hours, hạn mức gửi trong ngày và chặn source thay đổi vẫn được giữ. Đọc trạng thái mới thực tế, không chỉ thông báo POST đã ghi yêu cầu.
7. Kết quả khi SMTP thực sự chấp nhận: Gửi hợp đồng · Email → Đã gửi; Gửi hợp đồng · Thông báo nội bộ → Đã thông báo. Kích hoạt tài khoản · Email chỉ → Đã gửi nếu tài khoản còn setup chưa dùng và SMTP chấp nhận; tài khoản đã kích hoạt không bị đặt lại mật khẩu hoặc ép gửi kích hoạt mới.
8. Kiểm tra inbox/spam và đúng miền của liên kết trước khi dùng; nếu FAILED đọc thông báo tiếng Việt, nếu UNKNOWN kiểm tra hộp thư trước khi resend. Dùng link kích hoạt mới nhất theo cơ chế hiện có. Không xóa audit hoặc sửa trạng thái lỗi cũ để làm đẹp kết quả.
