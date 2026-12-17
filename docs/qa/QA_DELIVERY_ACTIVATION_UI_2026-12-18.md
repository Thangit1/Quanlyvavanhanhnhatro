# Thu gọn lịch sử gửi và xem mật khẩu kích hoạt — 18/12/2026

Đã sửa Frontend và kiểm tra bằng fixture, không gọi API nghiệp vụ thật. Giữ các thay đổi Backend/proxy/kích hoạt có từ lượt trước.

## Giao diện

- ContractDeliveryStatus dùng chung tại trang chi tiết hợp đồng của Chủ nhà/Quản lý. Mặc định tối đa3bản ghi, ưu tiên bản mới nhất theo loại thông báo và kênh; nếu chưa đủ3 thì bổ sung những bản mới còn lại. Sắp xếp id giảm dần đúng thứ tự API, không thay đổi mảng dữ liệu gốc.
- Trên3bản ghi có nút Xem lịch sử gửi(n) + ChevronDown; mở thành Thu gọn + ChevronUp. aria-expanded/aria-controls phản ánh trạng thái, danh sách mở có max-height300px, cuộn dọc và nhận focus để cuộn bằng bàn phím.
- Hai nút sao chép/gửi lại ở dưới, bên ngoài vùng cuộn. Giữ trạng thái nghiệp vụ, lỗi SMTP, cooldown, idempotency và refetch sau resend; dữ liệu mới không tự mở danh sách.
- API đã trả finished_at/created_at nên chỉ bổ sung kiểu dữ liệu optional và hiển thị bằng formatDate sẵn có. Ưu tiên thời điểm hoàn tất; khi chưa có thì ghi Yêu cầu lúc để không gọi bản ghi đang chờ là đã gửi.
- API hiện giới hạn50bản ghi. Mở rộng hiển thị toàn bộ dữ liệu API trả về, không thể lấy lịch sử cũ hơn khi không thay Backend/API. Không xóa hoặc gộp lịch sử trong DB.
- Trang activate-account dùng hai instance PasswordInput đã có ở login, mặc địnhẩn, state độc lập, Eye/EyeOff, typebutton, nhãn Hiện/Ẩn mật khẩu và aria-controls riêng. Dùng cùng style mặc định login, padding phải48px và biểu tượng căn giữa; không sửa PasswordInput dùng chung, không thay validation/token/service/redirect.

## File thay đổi trong lượt này

1. boarding-house-frontend/src/components/admin/contracts/contract-delivery-status.tsx — trạng thái thu gọn/mở rộng, vùng cuộn, nút toggle, thời gian.
2. boarding-house-frontend/src/lib/contract-delivery.ts — chọn3bản ghi ưu tiên loại/kênh mới nhất; mở rộng giữ đầy đủ dữ liệu.
3. boarding-house-frontend/src/services/contract-delivery.service.ts — chỉ thêm kiểu optional created_at/finished_at; endpoint và request không đổi.
4. boarding-house-frontend/src/app/activate-account/page.tsx — thay hai input bằng PasswordInput dùng chung và id riêng.
5. boarding-house-frontend/scripts/contract-delivery.test.cjs — kiểm tra lựa chọn, toggle, timestamp, cuộn, refetch không auto mở; điều chỉnh kỳ vọng thứ tự mới.
6. boarding-house-frontend/scripts/activation-public.test.cjs — harness nhận diện PasswordInput để giữ regression về public activation trước đó; hành vi eyes được kiểm tra bằng browser thực bên dưới.
7. docs/bo-nho/ke-hoach.md và docs/bo-nho/dang-lam.md — checklist và bằng chứng lượt này.
8. docs/qa/QA_DELIVERY_ACTIVATION_UI_2026-12-18.md — báo cáo này.

Công cụ kiểm tra ngoài repository: D:/DATN/local-operations/delivery-activation-ui-browser.cjs. Fixture cục bộ dùng actual React, component TSX đã transpile, Lucide thật và CSS dev hiện có; giả query/auth service/navigation, không có tài khoản hoặc email thật. Không thay output .next hoặc chạy Next build.

## Kết quả kiểm tra

- `node --test scripts/contract-delivery.test.cjs scripts/activation-public.test.cjs`: **18/18 đạt**. Giữ các ca cooldown, khóa gửi lặp, Retry-After/idempotency, status labels, activation độc lập JWT, token và redirect; bổ sung collapse/expand/count/timestamps/refetch.
- Chromium fixture: **4/4 nhóm kiểm tra đạt**, **0browsererror**. Owner/Manager cùng component;30bản ghi mở/thu, cuộn300px, actions ngoài danh sách; resend cập nhật31bản ghi vẫn thu3; Desktop1280/Tablet768/Mobile390 không tràn ngang; hai mắt độc lập, đúng typebutton/aria-label, căn giữa/padding, không mất value/validation và không submit; cuối cùng submit rõ ràng vẫn nhận đúng token giả trong memory.
- TypeScript `tsc --noEmit --incremental false`: đạt.
- ESLint và Prettier các6file Frontend/test liên quan, git diff --check: đạt.
- Test harness lần đầu chưa resolve PasswordInput và còn kỳ vọng thứ tự cũ, đã điều chỉnh và chạy lại18/18. Browser sandbox chặn kết nối CDP, chạy lại được phép ngoài sandbox và đạt.

Không kiểm tra gửi email/kích hoạt account thật. Không thay Backend, Database, API, thời hạn/cơ chế token, .env, Vercel; không restart dịch vụ, build/fullsuite, commit/push/deploy. Các sửa trước lượt này được giữ nguyên.
