# Mở lại bản bảo trì định kỳ local để review

Đây là bộ thử lịch sử trước phát hành. Trạng thái phát hành/vận hành hiện tại xem [nghiệm thu V56](QA_V56_RELEASE_2026-12-22.md) và [runbook V56](RUNBOOK_V56_DEPLOYMENT_ROLLBACK.md). Không suy ra phiên bản production hiện tại từ mô tả V55 tại lần kiểm tra local bên dưới.

Bản này chỉ dùng dữ liệu giả lập, không thay V55 đang chạy tại `http://localhost:3000`. Báo cáo: [QA_PREVENTIVE_MAINTENANCE_2026-12-22.md](QA_PREVENTIVE_MAINTENANCE_2026-12-22.md).

## Các cổng và dữ liệu

| Dịch vụ | Cổng | Dữ liệu/bản build |
|---|---|---|
| MySQL giả lập | 13334, chỉ loopback | `D:/DATN/test-data/mysql/preventive-maintenance/20261222-164634/data` |
| Backend mới Java 21 | 18086 | JAR local, Flyway target56, schema tổng hợp có tên trong `browser-fixture.json` |
| Frontend mới | 3005 | `.next-audit-preventive-local-r3`, BUILD_ID `oP9UeJIv45aP4qyk6okmS` |
| V55 hiện hành | 3306/8080/3000 | Không dùng cho kiểm thử ghi |

Không khởi tạo lại datadir đã giữ. Không chạy `start-mysql.ps1` trên datadir cũ: script đó cố ý từ chối. Dùng script resume, trong **cửa sổ PowerShell riêng** để biến môi trường giả lập không ảnh hưởng các terminal khác:

```powershell
& 'D:\DATN\test-data\tools\preventive-maintenance\20261222-164634\resume-mysql.ps1'
& 'D:\DATN\test-data\tools\preventive-maintenance\20261222-164634\start-local.ps1'
```

Nếu một cổng đã bị chiếm hoặc nhận dạng PID/schema không khớp, script dừng; xác minh trước, không kill hàng loạt. Launcher local dùng thư mục làm việc ngoài repo để không nạp `.env` production; chỉ bật scheduler định kỳ trên dữ liệu giả lập, chặn email/recovery và mô phỏng thanh toán. Cookie vẫn Secure/HttpOnly/Lax. Thông số scheduler 2 giây dùng cho kiểm thử, không phải đề xuất cấu hình production.

Mở `http://localhost:3005/login`. Tài khoản tổng hợp trong `browser-fixture.json`, mật khẩu chỉ trong fixture kiểm thử local; không sử dụng tài khoản thật trên bộ thử này và không đưa bí mật vào báo cáo/slide.

## Kịch bản review

1. Chủ nhà mở `/admin/maintenance`, chọn **Bảo trì định kỳ**. Kiểm tra lọc và form; từ `/admin/maintenance/assets` chọn **Lập lịch bảo trì** để kiểm tra điền sẵn.
2. Tạo một kế hoạch giả lập đến hạn có kỹ thuật hợp lệ, bật tự động; kiểm tra chỉ một công việc mỗi kỳ. Thử tạm dừng/tiếp tục và xem lịch sử.
3. Mở `/admin/maintenance/calendar`: tháng, tuần, danh sách; xem công việc sự cố, công việc định kỳ và kỳ chưa sinh việc.
4. Đăng nhập kỹ thuật, mở `/technician/preventive-maintenance` và công việc liên kết: tiếp nhận, checklist, ảnh trước/sau, báo hoàn thành. Không có quyền tự nghiệm thu/duyệt chi phí.
5. Chủ nhà/Quản lý có quyền nghiệm thu: xác nhận lịch sử tài sản và ngày tiếp theo, không phát sinh khoản thanh toán tự động.

Tất cả bước ghi trên chỉ được thực hiện ở **3005/18086/13334**, không trên bộ V55 chính. Dữ liệu các lần kiểm thử trước được giữ, không xóa để làm sạch màn hình.

## Dừng riêng môi trường test

```powershell
& 'D:\DATN\test-data\tools\preventive-maintenance\20261222-164634\stop-local.ps1'
```

Script đối chiếu PID/cổng/đường dẫn, chỉ dừng Backend/Frontend thử, đóng Chrome headless của bộ thử nếu còn và shutdown MySQL13334. Không đụng MySQL80 hoặc bộ V55. Không xóa dữ liệu/log/artifact.

## Giữ môi trường bảo vệ V55

Tiếp tục dùng launcher V55 Normal đã nghiệm thu, JAR V55 và frontend production build V55. Source hiện có migration56 local chưa phát hành: **không chạy Backend source với `.env` đang trỏ MySQL3306**, vì Flyway có thể áp dụng migration mới ngoài ý muốn. Hai lệnh dev vẫn giữ nguyên cú pháp `.\mvnw.cmd spring-boot:run` và `npm.cmd run dev`; muốn dùng source mới phải cấu hình Database cách ly ở phiên terminal riêng và tránh cổng8080/3000 đang được dùng. Không sửa `.env` chính để demo.

Muốn đưa tính năng mới lên môi trường thật cần phê duyệt và kế hoạch triển khai riêng. Không dùng rollback Database để xóa thử nghiệm hoặc mất dữ liệu mới.
