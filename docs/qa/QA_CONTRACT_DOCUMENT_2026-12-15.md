# Hiển thị văn bản hợp đồng từ snapshot — 2026-12-15

## Nguyên nhân và nguồn dữ liệu

`ContractConfirmationProgress` trước đây hiển thị nguyên `contractVersion.content` trong `<pre>`, đồng thời ghép thêm thời hạn/giá/dịch vụ/điều khoản từ `draft`, `monthlyRent`, `utilityRates`, `services`, `terms` hiện tại. Vì vậy người đọc thấy key Database và có thể thấy nội dung hiện tại khác phiên bản đang xác nhận.

Đã đối chiếu Backend `ContractOnboardingService.java` dòng 425–429 và 493–494: snapshot là văn bản có header, các trường general, bốn nhóm Đơn giá điện nước/Dịch vụ/Điều khoản/Service snapshot v1; dòng trong mỗi nhóm được sort theo key, newline và backslash trong giá trị được escape. Nhóm mở rộng dịch vụ bổ sung vào các dịch vụ đã chọn theo code, không phải dịch vụ mới. Không cần sửa Backend hoặc tạo lại snapshot.

## Triển khai

- Parser chỉ đọc **contractVersion.content**; giải escape đúng thứ tự, tách từng dòng dữ liệu trong nhóm, ghép extension theo code snapshot. Không dùng catalogue hoặc dữ liệu hợp đồng hiện tại để bù vào bản cũ.
- Component dùng chung hiển thị quốc hiệu/tiêu ngữ, tiêu đề, mã và phiên bản, thông tin hai bên, tám điều theo yêu cầu, thông tin xác nhận của hai bên. Bản văn trắng/chữ đen, Times New Roman, tối đa rộng 210 mm, chiều cao tối thiểu A4 trên màn hình lớn; xuống dòng trên điện thoại.
- Định dạng VND, ngày dd/MM/yyyy; dịch enum chu kỳ/phương thức/cách tính/trạng thái. Có cả các dịch vụ không áp dụng kèm nhãn rõ ràng; giữ mô tả, ghi chú, số lượng, đơn vị, ngày hiệu lực/kết thúc, prorate nếu snapshot lưu. Không tính lại tổng phí hoặc thay công thức.
- Các điều khoản đã thỏa thuận giữ nguyên văn và thứ tự trong mục Điều 6; Điều 7 hiển thị báo trước nếu có, các mục còn thiếu chỉ ghi nhận giới hạn dữ liệu, không tạo điều khoản phạt, quyền, nghĩa vụ, gia hạn hoặc hiệu lực mới. Văn bản cũ dạng prose được giữ nguyên.
- Không hiển thị id/room_id/tenant_profile_id/catalog_service_id, raw field names, header kỹ thuật Service snapshot hoặc hash nội bộ. Không render HTML trong nội dung; React escape nguyên văn.
- Định dạng máy không nhận diện hoặc có trường chưa hỗ trợ: thông báo không thể trình bày đầy đủ, khóa checkbox/nút xác nhận mới để không xác nhận nội dung bị bỏ sót; không sửa hoặc hủy xác nhận cũ.
- Giữ callback xác nhận nhận **chính object phiên bản gốc**; không ghi lại content, không regenerate/hash/snapshot. Giữ key theo user/role/content_hash của component cha, reset việc đọc khi đổi phiên bản. Thông tin xác nhận trong văn bản lọc theo hash phiên bản và party. Không gọi API xác nhận tự động.
- Nêu rõ xác nhận nội bộ, không mô tả là chữ ký điện tử được chứng nhận. Không đổi đặt cọc/bàn giao/kích hoạt hoặc phân quyền.

## Giới hạn dữ liệu hiện có

Snapshot Backend hiện tại **không lưu payment_method**, thông tin liên hệ/giấy tờ đầy đủ của bên cho thuê hoặc giấy tờ người thuê. Giao diện ghi “Chưa được lưu trong phiên bản này”, không lấy thông tin live hoặc tự chọn tiền mặt/chuyển khoản. Nếu sau này snapshot có phương thức được hỗ trợ, renderer hiển thị nhãn tương ứng. Các kiểm thử phương thức dùng snapshot fixture, không khẳng định API hiện tại đã lưu trường đó.

Một phiên bản cũ thiếu thông tin giá, dịch vụ mở rộng hoặc điều khoản không thể được biến thành bản đầy đủ hơn bằng cách lấy dữ liệu hiện tại; lần chỉnh sửa này chủ động giữ giới hạn đó và không tạo nghĩa vụ mới.

## File thay đổi

1. `boarding-house-frontend/src/lib/contract-document.ts` (mới): parser snapshot, định dạng tiền/ngày/enum.
2. `boarding-house-frontend/src/components/shared/contract-document.tsx` (mới): văn bản A4 dùng chung, dữ liệu hoàn toàn từ snapshot và metadata xác nhận đúng hash.
3. `boarding-house-frontend/src/components/shared/contract-confirmation-progress.tsx`: thay `<pre>` và các dòng live bằng ContractDocument; giữ luồng đọc/checkbox/callback; chặn xác nhận mới khi định dạng không đọc đầy đủ được.
4. `boarding-house-frontend/scripts/contract-document.test.cjs` (mới): parser/render và bất biến dữ liệu.
5. `boarding-house-frontend/scripts/contract-document-browser.test.cjs` (mới): Chromium, CSS build thật, ba vai trò, responsive và hai bên xác nhận độc lập.
6. `boarding-house-frontend/scripts/contract-confirmation-progress.test.cjs`: loader hỗ trợ component/lib mới, giữ các test xác nhận trước đây.
7. Báo cáo này, `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`.

## Kết quả kiểm chứng

- 23/23 Node tests đạt: 8 parser/document mới, 4 confirmation progress, 11 service/editor hồi quy. Bao gồm snapshot cũ không extension, nhiều dịch vụ có extension sai thứ tự, nhiều dòng/backslash, khoản tiền 0, thiếu dữ liệu, dịch vụ không áp dụng, các phương thức/chu kỳ, chống HTML injection, hash/content/object không đổi, xác nhận khác hash không hiển thị như đã xác nhận phiên bản hiện tại.
- Chromium 4/4, 0 lỗi trình duyệt: ba vai trò hiển thị article giống nhau dù dữ liệu live cố tình khác; CSS build thật ở 1280/768/390 px không tràn ngang, nền trắng/chữ đen/font Times New Roman, rộng không quá 210 mm; hai bên phải mở và tích đọc riêng, callback trả nguyên content/version/hash; phiên bản mới reset đọc/đồng ý và giữ nguyên các callback cũ.
- Browser dùng React component thật và CSS build thật, dữ liệu fixture, **không đăng nhập tài khoản thật hoặc gọi API/Database**. Kiểm thử giao diện không thay thế kiểm thử toàn bộ Backend xác nhận; Backend không thay đổi trong lượt này.
- TypeScript noEmit đạt. ESLint 0 lỗi/2 cảnh báo cũ tại checkouts-browser.test.cjs:497, integrations-browser.cjs:116. Prettier các file Frontend thay đổi đạt.
- `npm run build -- --webpack`: exit 0, 128 trang, `.next-audit-contract-document`, heap 2 GB. Hoàn nguyên tsconfig do Next tự thêm đường dẫn audit. `git diff --check` đạt.

## Kiểm tra thủ công

1. Mở cùng hợp đồng ở Chủ nhà/Quản lý và Người thuê → mục Đọc đầy đủ nội dung hợp đồng. Đối chiếu mã/phiên bản và các nội dung trong article.
2. Kiểm tra hợp đồng có/không dịch vụ, mô tả nhiều dòng, trạng thái không áp dụng và phiên bản cũ. Không mong đợi thông tin chưa từng có trong snapshot được tự điền.
3. So sánh thời hạn, giá, tiền cọc, dịch vụ với **phiên bản đã lưu**, không dùng trang chỉnh sửa hiện tại làm nguồn thay thế. Kiểm tra tiền VND, ngày dd/MM/yyyy và không còn raw ID/field dump.
4. Trên phiên bản đang được phép xác nhận, mỗi bên mở nội dung, tích đồng ý và xác nhận bằng tài khoản riêng. Chỉ thực hiện với hợp đồng mà người dùng thực sự muốn xác nhận; không dùng dữ liệu thật để tạo xác nhận thử. Đổi sang phiên bản mới phải đọc/đồng ý lại.
5. Kiểm tra lại hợp đồng đã xác nhận: xác nhận cũ vẫn hiện, không bị yêu cầu xác nhận lại chỉ vì thay giao diện; dùng màn hình nhỏ và dark mode để kiểm tra trang văn bản vẫn trắng/chữ đen.

Không sửa Backend, Database/migration, `.env`, Vercel/Cloudflare; không gọi AI, không commit/push/deploy. Giữ nguyên các thay đổi tài liệu đã tồn tại trước lượt này.
