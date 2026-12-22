
Cập nhật23/12: DynamicUpdate đã được người dùng duyệt và áp dụng. Test MySQL quyền Maintenance/Normal10/10; SQL chỉ đổi metadata khi login, flush/commit thực đạt. Backend mới PID21808/8080, frontend25152/3000 giữ build tương thích Zwg (BUILD_ID đầy đủ ở bảng artifact). Production105checks và38trang/5vai trò đạt, ghi nghiệp vụ vẫn khóa chờ Git/Vercel/Normal. Source/JWT/Cookie/CORS/migration56 giữ nguyên phạm vi, không migrate/restore production thêm. Frontend rebuild kiểm chứng BUILD_IDtt5OMMVUhtuVAHWHcK3RO; live frontend vẫnZwg7UXubo9KZmdzw5zXMI do520nguồn runtime không đổi. Một ca Chrome lọc giá phòng racy đã rerun nguyên source đạt20/20; log lần lỗi đầu giữ. Các mục hold phía dưới ghi nhận diễn biến trước patch; trạng thái mới nhất theo đoạn cập nhật này và bàn giao cuối.
# Vận hành, triển khai và rollback V56

**Hiện tại giữ Maintenance, Database56, chưa mở ghi.** Gate login500/MySQL1143 đang chờ người dùng quyết định, xem [báo cáo tạm dừng](V56_RELEASE_HOLD_2026-12-22.md). Không tự chuyển Normal hoặc rollback production.

[Nghiệm thu V56](QA_V56_RELEASE_2026-12-22.md) · [Allowlist](V56_RELEASE_FILES_2026-12-22.json) · [Bản local giả lập trước phát hành](PREVENTIVE_MAINTENANCE_LOCAL_RUNBOOK.md).

## Các điều kiện bắt buộc

Chỉ triển khai theo phê duyệt phát hành V56 ngày22/12/2026, sau khi các gate nghiệm thu đều đạt. Dừng khi một gate không đạt; không tự restore/rollback production. Giữ nguyên MySQL3306, cổng8080/3000, JWT/Cookie Secure/CORS, `.env`, Tailscale và Vercel environment.

Migration56 SHA-256 `550370CD0F3649AB66278D71D133A058C7451FD235E4CE9DD2154418F5CE071F`; không sửa V1–V56, không tạo57, clean/reset/repair hoặc xóa dữ liệu. Kế hoạch cũ mặc định không tự sinh việc. Chu kỳ và lịch09:00/60phút được mô tả trong báo cáo chức năng; chỉ bật auto qua thao tác được cấp quyền, không bật hàng loạt bằng SQL.

## Cutover có kiểm soát

1. Đối chiếu source/config/artifact, branch/index/remote, PID/cổng và bản V55 thật; lưu nguyên quyền Database. Các thay đổi ngoài allowlist giữ nguyên.
2. Xác minh không có writer/DB event; dừng đúng PID Frontend/Backend V55. Không kill theo tên Java/Node/MySQL. Giới hạn quyền app: SELECT; INSERT/UPDATE refresh_tokens; INSERT security_audit_logs; UPDATE chỉ `last_login_at`, `failed_login_attempts`, `locked_until`, `updated_at` trên users để phục vụ đăng nhập. Chặn hồ sơ/role/tài chính/kế hoạch. Xác minh quyền bằng câu lệnh zero-row, không tạo dữ liệu thử thật.
3. Tạo **backup V55 cutover mới** sau khóa ghi; giữ riêng backup nghiệm thu. Restore vào datadir mới13337; đối chiếu toàn cột/hàng/BLOB trước khi migrate. Nếu khác thì dừng.
4. Diễn tập56/rerun0 trên bản cutover mới. Kiểm tra writer0, appconnection0, identity/UUID/datadir, source và backup SHA trước khi áp dụng đúng56 lên3306. Snapshot cột cũ sau migration phải khớp, giữ đóng ghi nếu lỗi; không tự rollback.
5. Chạy JAR/build V56 bằng launcher **Maintenance**, 8080/3000. Flyway/Hibernate validate, không migration mới lúc startup; scheduler/billing/recovery/mail tạm tắt bằng cờ runtime. Không đổi `.env` hoặc giảm bảo mật.
6. Chỉ stage file allowlist, không `git add .`; commit `feat: release V56 preventive maintenance scheduling and lifecycle`, push develop không force. Theo dõi Vercel tới success và kiểm tra domain chính/bundle/commit cùng V56.
7. Smoke READ ONLY năm vai trò, refresh/cookie/scope, các màn định kỳ và nghiệp vụ V55, đối chiếu dữ liệu. Thử ghi chỉ trên bộ giả lập; không tạo/assign/duyệt chi hoặc thanh toán thật để demo.
8. Đo localhost/Tailscale/Funnel/Vercel, console/network, tối thiểu100 GET và30–60phút. Chỉ khôi phục đúng quyền gốc và Normal khi mọi gate đạt. Nếu mạng chưa ổn định, ghi số liệu và giữ trạng thái an toàn để người dùng quyết định, không tự thay tunnel/DNS/IP/timeout.

## Launcher V56

Gói vận hành ngoài Git: `D:/DATN/local-operations/v56-production/Start-V56.ps1`. Kiểm tra trước khi chạy, không dừng tiến trình khác ngầm:

```powershell
& 'D:\DATN\local-operations\v56-production\Start-V56.ps1' -Mode Maintenance -CheckOnly
& 'D:\DATN\local-operations\v56-production\Start-V56.ps1' -Mode Maintenance
```

Sau khi gate Normal được xác nhận và quyền gốc đã khôi phục:

```powershell
& 'D:\DATN\local-operations\v56-production\Start-V56.ps1' -Mode Normal -CheckOnly
& 'D:\DATN\local-operations\v56-production\Start-V56.ps1' -Mode Normal
```

Launcher xác minh schema56, nguồn/artifact/cấu hình, PID và mode. Nếu đang chạy mode khác hoặc cổng thuộc tiến trình khác, script từ chối; người vận hành phải xác minh/dừng đúng PID theo thẩm quyền. Không tự migrate Database khi bật launcher. Launcher V55 giữ nguyên để tham khảo/dự phòng, không ép nó chạy với schema không tương thích hoặc bỏ gate HEAD/schema của nó.

## Phát triển sau triển khai đồng bộ

Khi Database đã migrate56 tương thích và đã dừng đúng dịch vụ đang giữ cổng, cú pháp không đổi:

Backend, trong `boarding-house-backend`:

```powershell
.\mvnw.cmd spring-boot:run
```

Frontend, trong `boarding-house-frontend`:

```powershell
npm.cmd run dev
```

Không chạy dev song song8080/3000 với launcher production. Không đổi scripts hoặc cổng mặc định. Kiểm thử ghi tiếp tục dùng Database giả lập cách ly; không chạy bộ test MySQL lên3306. Sau khi phát hành thành công, source đóng băng phục vụ bảo vệ24/12, không phát triển chức năng mới.

## Rollback và sự cố

Cặp V55 đã diễn tập: JAR SHA `D48F23208E682AA4D578160966F5A5ACAFA816367316CC703BCDE0B89FB1F90A`, frontend BUILD_ID `iXjGAriQjYFfkjeC3vBh9`. Cặp V56: JAR `D8D02387A0ED02A9A7E79955138B1CB893139FA9922DDA4C3C40EA903D551D91`, frontend local `Zwg7UXubo9KZmdzw5zXMI`; build Vercel có BUILD_ID riêng, đối chiếu commit và bundle.

Nếu cutover lỗi: giữ đóng ghi/mode Maintenance, giữ backup và mọi dữ liệu sau migration, báo người dùng. Không tự restore Database production, không down migration/DROP cột hoặc sửa Flyway history. Quyết định phục hồi phải được duyệt riêng; diễn tập thành công không phải quyền tự rollback.

Sau khi có ghi V56, restore backup55 sẽ mất dữ liệu mới: phải backup trạng thái hiện tại và kiểm kê phát sinh, ưu tiên phương án bảo toàn dữ liệu. Khi chỉ Internet/Vercel lỗi nhưng localhost khỏe, dùng localhost làm dự phòng; không tăng timeout/ghim IP để tạo cảm giác đã hết lỗi.
