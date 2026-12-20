# QA tải ảnh bảo trì — 20/12/2026

Đã thay input tệp mặc định tại **Checklist & ảnh → Ảnh hiện trường và kết quả** bằng component chọn/kéo thả ảnh. Nguyên nhân cảnh báo cũ là input file có `required`: trình duyệt chặn submit trước handler của ứng dụng. Handler cũ còn gọi `e.currentTarget.reset()` sau `await`; bản mới giữ tham chiếu form trước khi gửi.

## Thay đổi

- Vùng nét đứt, ImagePlus, toàn vùng là nút có thể dùng bàn phím, nội dung “Nhấn để chọn ảnh hoặc kéo thả ảnh vào đây”. Input file ẩn, bỏ `required`, form dùng `noValidate`.
- Xem trước qua Blob URL; tên tệp tự xuống dòng, dung lượng MB/byte, đổi/xóa ảnh; hủy hộp chọn giữ ảnh hiện tại. Thu hồi Blob URL khi thay/xóa/unmount.
- JPEG/JPG, PNG, WebP; 1 byte–10 MiB (10 × 1024 × 1024, cùng giới hạn Backend). Chặn MIME/phần mở rộng không hỗ trợ, ảnh rỗng/quá lớn, ảnh không giải mã được và nhiều ảnh mỗi lần. Backend vẫn kiểm tra chữ ký tệp thực tế.
- Nút tải chỉ mở khi có ảnh hợp lệ. Trong lúc tải khóa điều khiển và chặn submit trùng bằng ref; hiển thị spinner và “Đang tải ảnh…”. Lỗi hiển thị tiếng Việt theo `apiErrorMessage`, giữ ảnh để thử lại. Thành công xóa lựa chọn/reset form, thông báo thành công.
- Giữ API upload, version, loại ảnh, mô tả và hook mutation hiện hữu. `onSuccess` của hook hiện có invalidates danh sách/chi tiết/evidence hai phía; danh sách tệp cập nhật không reload trang.
- Tìm toàn bộ mã nguồn: tiêu đề này chỉ xuất hiện tại chi tiết công việc kỹ thuật. Component áp dụng chung cho mọi phiên được phép truy cập luồng tải ảnh hiện hữu; không mở thêm quyền/vai trò hoặc thay điều kiện Backend. Không sửa giới hạn 5 MB của ảnh phòng/khu trọ.

## File ứng dụng và kiểm thử

1. `boarding-house-frontend/src/components/technician/maintenance-photo-upload.tsx` — component và validator ảnh.
2. `boarding-house-frontend/src/components/technician/technician-task-detail.tsx` — sử dụng component, giữ hook/API/danh sách tệp hiện có.
3. `boarding-house-frontend/scripts/maintenance-photo-upload.test.cjs` — validator định dạng, ảnh rỗng, đúng 10 MiB và quá 1 byte.

Tài liệu: báo cáo này, `docs/bo-nho/ke-hoach.md`, `docs/bo-nho/dang-lam.md`.

## Kết quả

- Node: **42/42 PASS**, gồm 5 ca mới và hồi quy maintenance workflow, room/property images, session security, owner-manager assignment.
- Chrome: **29/29 PASS**, không có runtime exception. Kiểm tra chọn/kéo thả, preview, đổi/xóa/hủy, ảnh sai/quá lớn/hỏng, nhiều ảnh, lỗi API/thử lại, pending/chặn trùng, thành công/cập nhật danh sách và hồi quy tiếp nhận → phân công → kỹ thuật xử lý → nghiệm thu.
- Responsive: 320, 390, 768, 1280 px không tràn trang; ảnh chụp preview, đang tải, thành công được lưu riêng.
- TypeScript, lint, Prettier, `git diff --check`: PASS; lint còn 2 cảnh báo cũ ở `scripts/checkouts-browser.test.cjs:497` và `scripts/integrations-browser.cjs:116`.
- Build webpack: dùng `.next-audit-maintenance-upload` riêng; giữ nguyên `.next` runtime. `tsconfig.json` và `next-env.d.ts` được phục hồi byte sau build.

Bằng chứng: `D:/DATN/test-data/artifacts/maintenance-image-upload/20261220/` (`tests.log`, `lint.log`, `build-final.log`, `browser-result.json`, ảnh chụp). Script Chrome: `D:/DATN/test-data/tools/maintenance-image-upload/20261220/browser.cjs`. Registry: `D:/DATN/test-data/registry/maintenance-image-upload-browser-20261220.json`, trạng thái stopped.

Giới hạn: Chrome chạy component thật và CSS production mới với query/mutation mô phỏng trong fixture cách ly; không phải phiên đăng nhập/API production thật. Không chạy lại Backend/MySQL vì không sửa Backend; đã đối chiếu giới hạn và kiểm tra chữ ký ảnh của service upload hiện tại. Không sửa Database, migration, bảo mật, API/service/hook; không restart dịch vụ chính, commit, push hoặc deploy.
