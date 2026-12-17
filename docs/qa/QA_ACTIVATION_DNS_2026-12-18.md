# Kích hoạt tài khoản: DNS Tunnel và chẩn đoán proxy — 18/12/2026

## 1. Kết luận và bằng chứng thực tế

**Website Vercel chưa được khắc phục hạ tầng và chưa triển khai bản sửa.** Đã sửa mã nguồn, chạy kiểm thử tập trung, xác định hostname upstream người dùng xác nhận trong Vercel không phân giải được DNS tại thời điểm kiểm tra.

Đã đọc AGENTS, bộ nhớ, QA_ACTIVATION_PUBLIC_2026-12-15 và QA_ACTIVATION_PROXY_RECOVERY_2026-12-16 trước khi sửa. Hai file bộ nhớ đã có thay đổi từ trước và được giữ lại.

| Kiểm tra bằng dữ liệu an toàn | Kết quả |
| --- | --- |
| GET localhost:8080/api/v1/health | 200 |
| POST localhost:8080/api/auth/password-setup, body `{}` | 400 VALIDATION_ERROR |
| POST localhost:3000/api/backend/auth/password-setup, body `{}`, X-Auth-Request:1 | 400 VALIDATION_ERROR |
| POST https://quanlyvavanhanhnhatro-ten.vercel.app/api/backend/auth/password-setup, cùng body/header | 502 BACKEND_UNREACHABLE |
| GET trang activate-account Vercel không token | 200, tải 15 script nội bộ |
| DNS loan-cohen-score-manufacturing.trycloudflare.com qua hệ thống | ENOTFOUND |
| DNS hostname đó qua 1.1.1.1 | ENOTFOUND |
| DNS hostname đó qua 8.8.8.8 | ENOTFOUND |
| HTTPS GET health và POST setup `{}` trực tiếp tới hostname đó | fetch TypeError, cause.code=ENOTFOUND |

Người dùng cung cấp `AUTH_PROXY_BACKEND_URL=https://loan-cohen-score-manufacturing.trycloudflare.com/api`. Địa chỉ có đúng một `/api`, nhưng hostname không phân giải được nên chưa tới bước TLS, HTTP hay Spring Boot. Điều này giải thích lỗi kết nối với upstream đã xác nhận. Chưa có quyền đọc Vercel Environment/Runtime Logs để độc lập xác minh deployment hiện hành dùng đúng URL đó, hoặc đối chiếu cause của chính request Vercel.

Phản hồi `BACKEND_UNREACHABLE` trong mã hiện tại phát sinh ở catch của proxy, khác với `AUTH_PROXY_UNAVAILABLE` 503 khi cấu hình thiếu/sai và `CSRF_REJECTED` 403 khi marker/origin sai. Không có bằng chứng lỗi mật khẩu/token là nguyên nhân của 502 này. Probe local400 chỉ chứng minh kết nối và validation, không chứng minh kích hoạt/đăng nhập thực tế thành công hoặc mọi truy vấn MySQL đều khỏe.

Local `.env.local` đang có NEXT_PUBLIC_API_BASE_URL=/api/backend và AUTH_PROXY_BACKEND_URL=http://localhost:8080/api; không có AUTH_PROXY_ALLOWED_ORIGINS trong các giá trị local đã kiểm tra. Không sửa file môi trường.

## 2. onboarding.js

Không tìm thấy file onboarding.js trong source dự án hoặc tham chiếu onboarding.js trong HTML và 15 script được HTML trang Vercel khai báo trực tiếp. Bundle công khai có endpoint `/auth/password-setup`, marker X-Auth-Request và base `/api/backend`.

**Chưa xác định chính xác nguồn onboarding.js.** Chưa có URL nguồn/stack trace từ browser đang lỗi; kết quả trên không loại trừ chunk tải động, script bên thứ ba hoặc extension. Cần mở liên kết `onboarding.js:48` trong DevTools và ghi URL nguồn/stack (che token/password). Nếu URL là chrome-extension:// hoặc moz-extension:// thì xác định extension; không sửa ứng dụng vì giả định đó. HTTP502 đã được tái hiện bằng Node không có extension nên lỗi kết nối tồn tại độc lập.

## 3. Luồng kích hoạt đã đối chiếu

ContractDeliveryService → integration EMAIL của owner → InitialPasswordService.issueSetupToken → email `/activate-account#token=...` → page đọc fragment vào memory → authService.setupPassword → publicAuthClient → BFF POST → InitialPasswordController → InitialPasswordService.completeSetup.

- Token ngẫu nhiên 32 byte, base64url43 ký tự, database chỉ giữ SHA-256. Issue giữ hạn 24 giờ; không lưu raw token vào DB/log.
- Public client có JSON/X-Auth-Request:1, không bearer/interceptor refresh/session epoch. Public AuthProvider/ManagementScope đã sửa ở lượt trước; giữ nguyên.
- Backend permitAll và JWT filter skip đúng ba POST token công khai; CSRF marker/origin, CORS, rate limits, role/business guards giữ nguyên. AccountPasswordService phục vụ đổi mật khẩu có phiên, không dùng để kích hoạt.
- User phải ACTIVE và không khóa. Tài khoản đã ACTIVE khi được tạo với must_change_password; kích hoạt hoàn tất credential bằng BCrypt và bỏ must_change_password, không tự mở tài khoản bị vô hiệu hóa.
- completeSetup có @Transactional: khóa user, current locking read trạng thái token, conditional consume với consumed_at IS NULL/expires_at>UTC_TIMESTAMP, cập nhật hash/mốc mật khẩu rồi audit. Rollback transaction nếu encode/update/audit ném lỗi. Giữ điều kiện consume để chặn đua thời hạn và dùng lại; không có migration mới.
- Trang giữ khóa useRef chống double submit, lỗi không xóa token, thành công xóa token/password rồi hiện thông báo và chuyển login?switchAccount=1 sau 1,5 giây. Nút đăng nhập hiện có vẫn hoạt động.
- Memory-only giữ nguyên: reload thật sau khi fragment đã xóa không khôi phục token từ storage. Người dùng phải mở lại link gốc trong email. Đây là giới hạn còn lại có chủ đích của cơ chế lưu token hiện tại, không báo đã đáp ứng việc giữ token qua F5. Không thêm lưu raw token vào browser storage hoặc analytics để khắc phục DNS.

## 4. File thay đổi và mục đích

| File | Thay đổi |
| --- | --- |
| boarding-house-frontend/src/lib/backend-proxy.ts | Phân biệt DNS502/TLS502/timeout504/disconnected502; nhận diện HTML lỗi gateway Cloudflare; config503; log allowlist và X-Request-Id, không exception message/stack/query/body/header; không retry hoặc follow redirect |
| boarding-house-frontend/src/services/api-client.ts | Public client timeout30s, đủ nhận deadline25s của BFF; private/refresh client giữ10s |
| boarding-house-frontend/src/lib/api-error.ts | Timeout nói rõ chưa biết thao tác hoàn tất hay chưa, kiểm tra trạng thái trước khi gửi lại |
| boarding-house-frontend/src/app/activate-account/page.tsx | Chuyển trang đăng nhập sau thành công, cleanup timer khi rời trang/đổi link; giữ bố cục |
| boarding-house-backend/src/main/java/com/thangit/boardinghouse/service/InitialPasswordService.java | Mismatch/weak/expired/used có mã/thông báo riêng, đọc token FOR UPDATE dưới khóa user; giữ conditional consume và cùng transaction |
| boarding-house-frontend/scripts/activation-proxy.test.cjs | DNS/TLS/timeout/disconnected/Cloudflare/config, không log secret, không retry; giữ transport qua actual handler |
| boarding-house-frontend/scripts/activation-public.test.cjs | Double submit, lỗi mạng không auto retry/redirect, chuyển login chỉ sau thành công |
| boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/InitialPasswordSetupUnitTest.java | Lỗi token/password riêng và Spring transaction proxy rollback khi BCrypt thất bại |
| scripts/check-activation-connectivity.mjs | Probe chỉ GET health/POST `{}`, kiểm tra DNS nhiều resolver tùy chọn; không nhận token/credential/query/fragment, không in raw response |
| docs/bo-nho/ke-hoach.md, docs/bo-nho/dang-lam.md, báo cáo này | Checklist, bằng chứng và giới hạn triển khai |

Route handler POST, auth.service, next.config, login-form, providers, SecurityConfig/JWT filter, EmailService, GlobalExceptionHandler và ContractDeliveryService đã đối chiếu; không sửa lại những phần đang đúng. Không sửa nghiệp vụ auth để che lỗi DNS.

## 5. Kiểm thử và giới hạn

- Frontend: **32/32** test qua activation-proxy, activation-public, auth-recovery, session-security. Proxy thực gọi HTTP backend giả; các lỗi mạng/TLS/Cloudflare được inject, page/providers dùng hook harness. Không coi đây là browser E2E trên Vercel.
- Backend: **36 ca khác nhau đạt qua 6 lớp**. Lượt đầu 35/35: InitialPasswordSetupUnitTest7, JwtPublicTokenFilterTest2, ContractDeliveryEmailTest17, PasswordRecoveryConfigurationTest3, PasswordRecoveryDispatchAvailabilityTest3, PasswordRecoverySchedulerTest3. Sau thêm test rollback, chạy lại riêng InitialPasswordSetupUnitTest **8/8** đạt. Không cộng thành43 ca khác nhau.
- Test rollback dùng Spring transaction interceptor/manager mock: xác nhận gọi rollback sau conditional consume khi encoder lỗi, không commit/không update password. **Không chứng minh rollback/concurrency trên MySQL thật.** Không dùng DB ứng dụng3306 hoặc account/token thật.
- TypeScript noEmit/incremental=false, ESLint các file Frontend liên quan, Prettier và git diff --check được chạy. Không Next build/Maven package/fullsuite theo yêu cầu. Maven có compile cần thiết cho test, không boot ứng dụng. Một lần sandbox không truy cập dependency và offline không thấy cache, đã chạy lại ngoài sandbox được phép và đạt.
- Probe script local thực tế: health200, backend setup400, BFF setup400. Probe Vercel và DNS dùng request ẩn danh không token, không tài khoản, không email thật.

| Ca yêu cầu | Bằng chứng/giới hạn |
| --- | --- |
| 1 Token/mật khẩu hợp lệ | Mock Controller/service thành công; BCrypt matches |
| 2 Hết hạn | Unit state EXPIRED, không consume/update |
| 3 Đã dùng | Unit state USED và conditional consume chặn lần hai |
| 4 Không hợp lệ | Sai định dạng, token bị thay/không còn row bị từ chối |
| 5 Không khớp | UI và service báo lỗi riêng, không ghi DB |
| 6 Yếu | UI và service kiểm tra hoa/thường/số/độ dài/byte |
| 7 Đang có Owner | Public client/provider/scope tests không JWT/refresh/redirect |
| 8 Mất kết nối | Mock refused/reset, DNS/TLS/timeout; thực tế Tunnel ENOTFOUND |
| 9 Đăng nhập bằng mật khẩu mới | BCrypt matches đạt; chưa HTTP login trên DB thật |
| 10 Nhấn nhiều lần | Pending promise, chỉ một lần gọi service |
| 11 Localhost | Endpoint kết nối400 và mock activation thành công; chưa E2E account thật |
| 12 Vercel | Còn502, không thể kiểm chứng activation khi DNS hỏng; chưa redeploy |
| 13 Vai trò khác | Session regression/JWT private guard tests; chưa đăng nhập thật từng role |
| 14 Recovery | Recovery/session/email tests mock đạt; chưa gửi/reset email thật |

## 6. Cấu hình Vercel cần thiết

Chỉ người vận hành áp dụng khi được xác nhận; không có giá trị bí mật trong ví dụ:

```dotenv
NEXT_PUBLIC_API_BASE_URL=/api/backend
AUTH_PROXY_BACKEND_URL=https://your-working-backend-host/api
AUTH_PROXY_ALLOWED_ORIGINS=https://quanlyvavanhanhnhatro-ten.vercel.app
AUTH_PROXY_COOKIE_NAME=refresh_token
```

Backend URL phải HTTPS công khai, đúng một `/api`, không credential/query/fragment; tuyệt đối không dùng localhost trong Vercel. ALLOWED_ORIGINS là các frontend origin tin cậy phân cách dấu phẩy, không thêm backend hostname, không wildcard. Nếu request origin trùng request.url thì không cần origin bổ sung; biến này phục vụ alias/reverse proxy. Chỉ thêm Preview origin khi có nhu cầu và tin cậy rõ ràng.

Kiểm tra Environment=Production, deployment hiện hành và nhánh Production có phải develop như mô tả; chưa có quyền kiểm tra độc lập những mục này. NEXT_PUBLIC_* cần được đưa vào build; thay environment cần deployment mới để có hiệu lực theo quy trình Vercel. Backend CORS/FRONTEND_URL và FRONTEND_PUBLIC_URL phải trỏ frontend công khai đúng tên; không đổi trong lượt này.

Log mới: tìm `backend_proxy_failure` trong Runtime Logs, đối chiếu X-Request-Id của response; reason CONFIG_MISSING/CONFIG_INVALID/BACKEND_DNS_ERROR/BACKEND_TLS_ERROR/BACKEND_TIMEOUT/BACKEND_UNREACHABLE/BACKEND_TUNNEL_UNAVAILABLE cùng upstreamHost/upstreamProtocol/upstreamStatus. Các mã DNS/TLS là classification từ cause; Cloudflare classification cần status gateway và header server=cloudflare, không khẳng định mọi lỗi đó đều là connector chết. Log không có request path/query/body/cookie/JWT/token/password hoặc nội dung exception.

## 7. Chạy và kiểm tra lại

Ở root repository:

```powershell
node scripts/check-activation-connectivity.mjs
node scripts/check-activation-connectivity.mjs --backend https://your-working-backend-host/api --frontend https://quanlyvavanhanhnhatro-ten.vercel.app --public-dns
```

Mong đợi hostname phân giải được, backend health200, POST rỗng trực tiếp và qua Vercel đều400 VALIDATION_ERROR. Script không gửi email, mật khẩu hoặc token. HTTP400 ở đây là tín hiệu kết nối đúng; không đổi probe sang token thật để làm nó thành200.

Nếu cần chạy local từ mã nguồn, mở hai terminal riêng, tránh trùng tiến trình đang giữ cổng:

```powershell
cd D:\DATN\Quanlyvavanhanhnhatro\boarding-house-backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

```powershell
cd D:\DATN\Quanlyvavanhanhnhatro\boarding-house-frontend
npm.cmd run dev
```

Không tự restart Backend trong lượt này: worker có thể xử lý hàng đợi email thật sau restart. Maven test không tạo JAR mới; JAR đang chạy trước lượt này không chứa sửa service. Cấu hình MySQL/.env đang có được giữ nguyên, không copy đè ví dụ.

## 8. Phương án hạ tầng và các bước sau xác nhận

Quick Tunnel là URL tạm, đổi hostname khi tạo phiên mới và không có cam kết uptime. Với Production nên dùng Cloudflare Tunnel có hostname cố định và connector chạy service, hoặc triển khai Backend lên hosting có HTTPS cố định. Nguồn: [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

Phương án demo tạm: người vận hành chạy `cloudflared tunnel --url http://localhost:8080`, lấy hostname mới, **kiểm tra DNS/health/POST rỗng trước**. Không coi log connector kết nối là bằng chứng hostname đã có DNS. Không tắt TLS verification, không hardcode hostname vào source, không dùng tunnel frontend3000 cho backend URL.

Sau khi người dùng xác nhận triển khai:

1. Chọn hostname ổn định hoặc khởi tạo Quick Tunnel mới; xác minh DNS, health và POST rỗng200/400 từ ngoài máy. Giữ connector/backend/MySQL hoạt động.
2. Review thay đổi mã, triển khai Backend bản mới trong cửa sổ vận hành đã thống nhất; xem xét queue email trước restart. Không cần migration.
3. Cập nhật đúng Vercel Environment, kiểm tra Production branch và triển khai frontend có bản sửa; kiểm tra POST rỗng qua BFF400, log chẩn đoán nếu lỗi. Không tự commit/push/redeploy.
4. Khi được phép dùng dữ liệu thử/gửi thư, tạo account thử an toàn, gửi email thử, kích hoạt → login Tenant → xem/xác nhận hợp đồng theo đúng quyền; kiểm tra link dùng lại/hết hạn và các role/recovery. Không dùng account/token thật chưa được phép.

Chưa làm: thay env, cấu hình tunnel/DNS, đọc Runtime Logs Vercel, restart, email thật, DB mutation, commit/push/redeploy. Nguyên nhân DNS đã có bằng chứng; chưa báo website kích hoạt thành công.
