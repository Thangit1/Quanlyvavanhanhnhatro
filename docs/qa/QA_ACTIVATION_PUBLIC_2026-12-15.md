# Kích hoạt tài khoản bằng token email độc lập phiên đăng nhập

## Nguyên nhân từ mã nguồn

1. RootLayout bọc mọi trang bằng AuthProvider và ManagementScopeProvider. AuthProvider luôn gọi refreshAccessToken khi mount, kể cả `/activate-account`.
2. ManagementScopeProvider trước đây chỉ bỏ scope nghiệp vụ ở forgot/reset password, bỏ sót activate-account. ScopeSession có key theo user/role/sessionEpoch; bootstrap thất bại làm đổi key, remount trang con sau khi trang đã lấy token vào state và xóa fragment. Lần mount sau không còn fragment để đọc. Nếu đang có Owner trong context, scope còn chạy options/organizations không liên quan.
3. 401 của request nghiệp vụ dùng chung Axios dẫn tới refresh và auth:expired → chuyển login?reason=expired. Đây là lỗi phiên JWT, không phải bằng chứng token email đã hết hạn.
4. Activation dùng chung Axios nên có thể mang JWT của tài khoản khác trong cùng trình duyệt. JwtAuthenticationFilter tuy nằm trước endpoint permitAll vẫn có thể chặn PASSWORD_CHANGE_REQUIRED theo principal đó. Public request cũng bị gắn với sessionEpoch, có thể bị hủy khi phiên thay đổi.
5. Activation ném lỗi local khi thiếu token/mật khẩu không khớp, nhưng apiErrorMessage chỉ hiểu Axios error nên thay lỗi này bằng thông báo chung “liên kết có thể đã dùng hoặc hết hạn”.

## Đối chiếu Backend và layout

- Endpoint thật là **InitialPasswordController → InitialPasswordService.completeSetup**, POST `/api/auth/password-setup`. AccountPasswordService phục vụ đổi mật khẩu của người đã đăng nhập, không phải endpoint kích hoạt.
- SecurityConfig đã permitAll cho password-setup/forgot-password/reset-password; không cần mở thêm quyền. AuthController giữ các API login/refresh/recovery hiện tại.
- Token setup do issueSetupToken tạo có hạn 24 giờ, chỉ lưu hash. completeSetup kiểm tra token 43 ký tự, mật khẩu, tài khoản ACTIVE/không khóa; consume có điều kiện consumed_at IS NULL và expires_at>UTC_TIMESTAMP, cập nhật mật khẩu encode và must_change_password=false. Không thay đổi logic đó hoặc tự kích hoạt tài khoản bị khóa.
- `/activate-account` không nằm trong layout `/admin`, `/owner` hoặc RoleGate của nghiệp vụ. Không tìm thấy middleware/proxy điều hướng trang nào cần sửa; backend-proxy là BFF chuyển tiếp API và không tự refresh. QueryProvider chỉ tạo query cache/listener; nguồn truy vấn quản trị là ManagementScopeProvider.

## Thay đổi trực tiếp

Frontend:

1. `src/services/api-client.ts`: nhận diện ba trang token công khai; publicAuthClient cùng baseURL nhưng không có JWT/session/refresh interceptors. Chặn request nghiệp vụ khi đang ở trang token, bỏ side effect hết phiên từ response private đến muộn ở trang này.
2. `src/services/auth.service.ts`: setupPassword, forgotPassword, resetPassword dùng publicAuthClient; login/me/logout/changePassword giữ client riêng như trước.
3. `src/providers/auth-provider.tsx`: không bootstrap refresh/me ở trang token, không chuyển hướng/clear phiên do event hết hạn/đổi mật khẩu tại đó; chặn callback bootstrap đến muộn sau điều hướng. Public context là anonymous/ready nhưng giữ state phiên Owner bên trong, không tự logout Owner khi đọc email.
4. `src/providers/management-scope.tsx`: trả thẳng children trên public auth pages, không mount ScopeSession hoặc đổi key theo epoch tại đó; không tải options/organizations. AuthProvider vẫn tồn tại ở Root để giữ phiên nền, nhưng ở public mode không thực hiện luồng yêu cầu đăng nhập. Không thay layout HTML/CSS.
5. `src/app/activate-account/page.tsx`: dùng service đúng endpoint; giữ token trong memory/xóa fragment, nhận link mới qua hashchange nếu mở vào tab hiện tại; không tự submit. Hiển thị đúng lỗi local hoặc Backend, không quy lỗi mạng/phiên thành hết hạn token. Nút thành công dẫn đến login?switchAccount=1.
6. `src/app/reset-password/page.tsx`: không đợi bootstrap hoặc discard phiên tài khoản khác sau reset. Backend vẫn thu hồi các phiên thuộc đúng tài khoản được reset theo chính sách hiện có; không thay logic server. Link đăng nhập dùng switchAccount=1.
7. `src/components/auth/login-form.tsx`: chỉ bỏ auto-redirect dashboard khi người dùng chủ động tới login?switchAccount=1; đăng nhập bình thường giữ auto-redirect như cũ. Không thay yêu cầu mật khẩu hoặc kiểm tra role trên server.

Backend:

8. `src/main/java/com/thangit/boardinghouse/security/JwtAuthenticationFilter.java`: chỉ bỏ xử lý JWT ở POST của ba endpoint password-setup/forgot-password/reset-password đã là permitAll. Token email vẫn phải được service xác thực; CSRF/CORS/rate-limit và toàn bộ JWT/role/password-change guard nghiệp vụ giữ nguyên. JWT của Owner khác không xen vào request kích hoạt.

Kiểm thử mới:

9. `boarding-house-frontend/scripts/activation-public.test.cjs`.
10. `boarding-house-backend/src/test/java/com/thangit/boardinghouse/security/JwtPublicTokenFilterTest.java`.
11. `boarding-house-backend/src/test/java/com/thangit/boardinghouse/service/InitialPasswordSetupUnitTest.java`.

Tài liệu: báo cáo này, docs/bo-nho/ke-hoach.md và docs/bo-nho/dang-lam.md. Các sửa SMTP/văn bản hợp đồng có trước lượt này được giữ nguyên, không phải thay đổi mới của lượt kích hoạt.

## Giới hạn và bảo mật

- Public client không tự gắn Authorization hoặc xử lý session epoch, không refresh/cấp token giả. withCredentials=false ngăn gửi cookie cross-origin; cookie same-origin có thể vẫn được trình duyệt gửi, nhưng endpoint setup không dùng refresh cookie và JWT filter không áp principal cho ba POST này.
- Mở link kích hoạt không đổi vai trò, không logout hay thay refresh cookie Owner. Khi người dùng chủ động đăng nhập Tenant sau đó, cookie đăng nhập của trình duyệt được thay theo hành vi login hiện có. Muốn dùng hai tài khoản đồng thời độc lập thì dùng profile/cửa sổ riêng; không triển khai cơ chế đa tài khoản cookie mới.
- Token chỉ trong memory. F5 sau khi fragment đã được xóa không tự khôi phục token từ storage: cần mở lại link gốc trong email. Link còn hạn/chưa dùng có thể mở lại, không cần gửi email mới chỉ vì lỗi UI trước đó. Token thật đã dùng/hết hạn vẫn bị Backend từ chối; không phục hồi hay kéo dài thời hạn.
- Không ghi token/password vào log, không đọc token thật hoặc dữ liệu cá nhân từ trình duyệt người dùng.

## Kiểm thử đã chạy

- **25/25 Frontend tests tập trung**: activation-public 8, session-security/auth-recovery 17. Kiểm tra public request không JWT/refresh, sống qua epoch thay đổi, lỗi Backend tiếng Việt, local mismatch không gọi là hết hạn, không truy vấn quản trị, private 401 đến muộn không clear Owner, scope không remount child, submit đúng endpoint qua authService, mở link mới cùng tab, đăng nhập switch-account không bị Owner auto-redirect; auto-redirect login bình thường vẫn giữ.
- **5/5 Backend tests** với DB mock: 2 JWT filter tests và 3 setup tests. Public token POST không parse bearer của tài khoản khác; nghiệp vụ vẫn kiểm JWT và chặn đổi mật khẩu bắt buộc; setup encode mật khẩu bằng BCrypt, matches mật khẩu mới, consume một lần, điều kiện hết hạn/đã dùng không update password, payload sai bị chặn trước DB.
- TypeScript `tsc --noEmit --incremental false`: đạt. ESLint đúng các file Frontend sửa/test mới: 0 lỗi/cảnh báo. Prettier các file đó và git diff --check: đạt.
- Không chạy Next build, Maven package hoặc toàn bộ suite. Maven chỉ chạy hai lớp test được chọn (có compile cần thiết), không boot ứng dụng. Không migration, DB thật, SMTP, email thật hoặc đăng nhập tài khoản thật. Kiểm thử thành công là unit/state/transport mock, chưa phải xác nhận Tenant đã đăng nhập trên Database chính.

## Áp dụng và kiểm tra thủ công

1. Nạp mã Frontend mới bằng dev server đang dùng. Backend có thay filter, cần người vận hành khởi động lại từ mã nguồn vào thời điểm phù hợp; trợ lý không khởi động vì worker email có thể xử lý queue thật theo cấu hình hiện có.

```powershell
cd D:\DATN\Quanlyvavanhanhnhatro\boarding-house-backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

Không chạy build/package theo yêu cầu, vì vậy JAR đóng gói trước lượt này chưa chứa sửa filter; dùng lệnh chạy mã nguồn ở trên. Không cần migration hoặc sửa .env.

2. Mở lại link **gốc** của email đang có (có fragment token); không chỉ F5 tab `/activate-account` đã mất fragment. Có thể dùng tab mới, hoặc mở lại link vào tab đang có; không chia sẻ token/payload mật khẩu.
3. Ở Network, lúc mở trang không được có auth/refresh, admin/properties/options hoặc owner/organizations do trang kích hoạt tạo ra. Điền mật khẩu hợp lệ và xác nhận → phải có POST `/api/backend/auth/password-setup` khi dùng BFF, tương ứng Backend `/api/auth/password-setup`; không cần đăng nhập trước.
4. Nếu Backend trả 400/PASSWORD_SETUP_INVALID, đọc đúng thông báo đó; không coi 401 refresh cũ là lỗi token email. Sau thành công, chọn Đến trang đăng nhập, chọn vai trò Khách thuê và đăng nhập bằng thông tin tài khoản/mật khẩu vừa thiết lập. Không tự xác nhận hợp đồng hoặc nhận phòng.
5. Kiểm tra lại khi đang đăng nhập Owner/Manager trong cùng trình duyệt: mở kích hoạt không tự gọi scope quản trị, không tự đổi vai trò/logout. Chỉ khi chủ động đăng nhập tài khoản khác mới chuyển phiên. Dùng role/API nghiệp vụ cũ để xác minh guard vẫn hoạt động.
6. Bản Vercel chưa được build/deploy trong lượt này; sửa mã local không tự thay phiên bản đang online.

Không sửa SMTP, .env, Database/migration, Vercel hoặc Cloudflare; không commit/push/deploy.
