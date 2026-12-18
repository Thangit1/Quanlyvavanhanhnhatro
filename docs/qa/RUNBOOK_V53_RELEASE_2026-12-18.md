# Runbook triển khai đồng bộ V53 — chỉ là phương án, chưa thực hiện

## Điểm kiểm soát

Baseline `5c0c010`, release working tree theo [manifest cuối](V53_FINAL_SOURCE_MANIFEST_2026-12-18.json). [Báo cáo rà soát](V53_FINAL_READINESS_2026-12-18.md) ghi đủ build/test/backup/restore ; numeric baseline đã xử lý và 126/126 Node regression đạt. [Chốt numeric/allowlist/lệnh Git](V53_NUMERIC_RELEASE_2026-12-18.md) có kết quả mới nhất.

Người dùng chưa cấp phép thay đổi DB thật, restart dịch vụ chính, commit/push/deploy. Không chạy test bằng cách đổi port gate sang 3306, không dùng V53RestoreRehearsalTest làm production runner. Không tự repair Flyway, sửa V1–V52, hạ kiểm tra ảnh/consent hoặc thay .env/Tailscale/Vercel.

## Chuẩn bị trước cửa sổ

1. Xác nhận kết quả numeric 126/126 và allowlist release 44 file (39 mã/test/migration + 5 tài liệu release). Review staged diff theo `V53_RELEASE_COMMIT_ALLOWLIST_2026-12-18.txt`, không stage toàn bộ các tài liệu QA cũ hoặc file untracked ngoài danh sách. Tuyệt đối loại secret, .env, dump, ảnh cá nhân, profile và JAR QA khỏi Git. Kiểm tra branch develop và commit/source tương ứng artifact.
2. Xác nhận artifact Backend mới và production build Frontend. JAR đã smoke có SHA-256 `79A06E5E07D05FD369EAD4FD9157D84C9C8E8C7E7D3F43E525858FEFF0C4DE8B`. Nếu source/build lại, phải tạo manifest/hash mới và kiểm tra lại; không coi tên file là bằng chứng cùng phiên bản.
3. Preflight read-only thật: Flyway V52, checksum V1–V52, V53 namespace trống, MySQL/version/FK types/generated column, quyền DDL/DML đã khai báo, dung lượng DB/backup, max_allowed_packet, transaction/metadata locks và các instance đang dùng.
4. Xác nhận backup đủ mới và restore đã kiểm chứng. Backup lượt rà soát ở test-data có đầy đủ BLOB, 180 bảng, 2 routines, 26 triggers; không mặc định còn mới nếu phát sinh nghiệp vụ sau đó. Duy trì ACL riêng, hash backup, manifests và nhật ký thời điểm snapshot. Không gửi credential qua command line hoặc Git.
5. Restore rehearsal vào instance riêng với event scheduler/jobs/email/gateway tắt, xác minh toàn bộ cột gốc và BLOB; áp đúng V53 rồi đối chiếu lại. Lượt hiện tại đã thực hiện thành công, phải chạy lại nếu backup/schema/migration thay đổi.

## Trình tự triển khai sau khi được duyệt

| Bước | Thao tác | Điều kiện đi tiếp |
|---|---|---|
| 1 | Xác nhận backup và restore đạt, đủ mới; kiểm tra hash artifact/manifest | Có người chịu trách nhiệm xác nhận và bản restore đọc được BLOB |
| 2 | Thông báo bảo trì, tạm ngừng thao tác ghi; đợi request đang xử lý hoàn tất; dừng Backend chính có kiểm soát sau phê duyệt | Không còn job/request ghi; ghi nhận PID/JAR/port trước dừng và thời điểm freeze |
| 3 | Nếu snapshot cũ đã lỗi thời, tạo backup bổ sung sau freeze và kiểm chứng trước DDL | Có phương án khôi phục đúng điểm trước V53 |
| 4 | Dùng runner Flyway production được duyệt, đúng schema và target53, áp V53 sau V52 | Chỉ đúng V53 pending, checksum khớp manifest; tuyệt đối không chạy nhầm runner test |
| 5 | Kiểm tra history success, FK/index/check/5 bảng mới, dữ liệu gốc và BLOB | 179 bảng nghiệp vụ cũ nguyên vẹn, 52 hàng Flyway cũ không đổi, một V53 success |
| 6 | Khởi động Backend mới từ artifact release bất biến | Boot/health/ddl-auto validate đạt; version đúng; không khởi động nhầm JAR cũ |
| 7 | Commit và push Frontend mới lên develop sau staged review; đồng thời chốt version nguồn Backend/V53 tương ứng artifact theo quy trình release | Commit allowlist đúng; không có secret/backup; không chỉ lưu nguồn Backend mới ở working tree không định danh |
| 8 | Chờ Vercel deployment của đúng commit thành công | Build log thành công, URL/commit/version đúng; không dùng preview cũ để kết luận production |
| 9 | Kiểm tra Vercel → Tailscale → Backend → MySQL và smoke V53/luồng cũ | Các kiểm tra bên dưới đạt; không dùng trang đăng nhập Tailscale làm upstream API |
| 10 | Đối soát và mở lại nghiệp vụ sau xác nhận | Không lỗi mới, không sai lệch số dư; ghi người phê duyệt/thời điểm mở |

Chưa có cơ chế maintenance/read-only mới được thêm vào ứng dụng. Việc ngừng ghi phải theo quy trình vận hành thực tế; dừng Backend trong cửa sổ được duyệt ngăn cả request và scheduler ghi. Không giả định có một cờ read-only chưa tồn tại.

Frontend cũ thiếu ảnh sẽ bị Backend mới từ chối. Giữ thông báo bảo trì cho tới khi deployment mới sẵn sàng, yêu cầu refresh phiên bản trình duyệt. Không tạo bypass ảnh để phục vụ client cũ.

## Checklist sau triển khai

- Health qua `/api/backend/v1/health` trên domain Vercel, rồi kiểm tra đúng Backend/schema/version. Kiểm tra lỗi DNS/TLS/timeout được phân biệt với 401/403/423/405.
- Đăng nhập các vai trò được cấp; kích hoạt/đổi mật khẩu đúng trạng thái, không tự mở khóa account.
- Tenant gửi CASH/BANK_TRANSFER, không reference, số tiền một phần; ảnh/gửi yêu cầu không tăng số dư hoặc cấp PTC. Tenant không tự duyệt.
- Owner/Manager/Accountant đúng quyền và khu được ghi thực thu hoặc actualAmount; sửa nội dung phải tích lại checkbox. Thiếu quyền, ảnh, checkbox hoặc ảnh khác sổ bị chặn ở API.
- Partial/full tính từ sổ; thu vượt thiếu và chi vượt balance/nghĩa vụ bị chặn. Retry cùng key, nhấn kép, duyệt đồng thời không cộng hai lần.
- Refund APPROVED chưa giảm tiền; actual payout có ảnh/consent, PCC và paid_amount đúng; pending/partial/full tách biệt.
- PTC/PCC/DCC/ANH-COC đúng ngày Việt Nam, số thứ tự tăng; DCC hai leg cân bằng. Tìm mã cũ/mới và reference theo scope; lịch sử/ảnh actor/time đúng.
- Tải JPG/PNG/WEBP với ảnh nhỏ, >1 MiB và 4–5 MiB qua Vercel/Tailscale; từng phần ≤1 MiB, đủ bytes/hash, size/nosniff giữ nguyên, preview/zoom/thay/xóa trước chốt. Kiểm tra desktop/tablet/mobile.
- Không có trạng thái ngân hàng thật xác minh đối với tiền cọc thủ công hoặc TEST/DEMO. Không tự ACTIVE khi chỉ đủ tiền; thiếu xác minh hồ sơ, xác nhận hợp đồng/handover/đầu kỳ vẫn bị chặn.
- Hồi quy V51 mã/tìm kiếm, V50 ảnh điện nước, V52 ảnh/mã bàn giao, nhận phòng, meter replacement và hóa đơn/thanh toán, trả phòng/thanh lý/hoàn cọc, khóa kỳ/công nợ/tranh chấp.
- Đối soát balance với ledger, refund paid_amount, audit và thông báo. Giữ nguyên lịch sử cũ và ảnh đã bound.

Giao dịch smoke trên production chỉ thực hiện sau khi được cho phép rõ tài khoản/khu trọ QA và cách xử lý số tiền thử. Không tự chọn tenant/hợp đồng thật hoặc dùng mật khẩu đã từng gửi trong chat. Không dùng callback giả để gắn nhãn ngân hàng thật đã xác minh.

## Xử lý thất bại

| Tình huống | Cách xử lý |
|---|---|
| Validate/checksum/namespace sai trước DDL | Dừng, giữ maintenance; kiểm tra đúng source/schema/backup, không repair hoặc sửa migration cũ |
| V53 lỗi giữa chừng | MySQL DDL có implicit commit: giữ đóng ghi, lưu log/history/schema đã tạo. Kiểm kê trước phương án sửa tiến hoặc restore được duyệt; không drop bảng/counter hoặc chạy lại mù |
| Backend mới không boot | Giữ đóng ghi, kiểm tra datasource/schema/permissions/ddl-auto/code version và log riêng. Không phục vụ ghi bằng Backend cũ thiếu chuẩn ảnh. Nếu chưa có giao dịch V53, chỉ restore V52 theo phê duyệt và backup đủ mới |
| Vercel build/deployment thất bại | Backend V53 giữ kiểm tra ảnh/consent; giữ maintenance. Sửa đúng lỗi build hoặc redeploy đúng commit/artifact V53 đã kiểm chứng theo phê duyệt; không coi deployment cũ là đã đồng bộ |
| Frontend mới không nối được Tunnel | Xem riêng DNS/TLS/timeout/status/upstream health; không sửa token/quyền để che lỗi hạ tầng. Không đổi Tailscale/Vercel/.env khi chưa được duyệt |
| Sai số dư/trùng giao dịch hoặc upload production lỗi | Dừng ghi, giữ request IDs/audit/chứng từ/hash và snapshot read-only. Đối soát trước khi sửa tiến; không xóa/ghi đè transaction confirmed hoặc reset mã |
| Muốn rollback sau khi đã có giao dịch V53 | Kiểm kê mọi giao dịch kể từ backup, giữ backup hậu sự cố và lịch sử chứng từ; ưu tiên sửa tiến. Không restore làm mất giao dịch thật hoặc quay lại Backend cho phép thu thiếu ảnh |

Nếu được phép rollback DB khi chưa có giao dịch V53, phải xác nhận không có tiền phát sinh sau freeze và thực hiện theo restore rehearsal đã kiểm chứng. Mã đã phát hành/commit không được reset, giảm hoặc tái dùng. Không xóa workspace/backup để giải phóng dung lượng trong lúc xử lý sự cố.

## Nhật ký cần giữ

Người duyệt và người thao tác; timestamp freeze/migration/start/push/deploy/open; commit/hash JAR/checksum V53; backup hash/restore proof; snapshot số lượng/fingerprint/BLOB; PID/port/datadir; deployment URL/commit; smoke results và mọi ngoại lệ được duyệt. Chỉ metadata đã lược bí mật được đưa vào Git.

**Toàn bộ thao tác ở phần triển khai chính thức vẫn đang chờ phê duyệt.**
