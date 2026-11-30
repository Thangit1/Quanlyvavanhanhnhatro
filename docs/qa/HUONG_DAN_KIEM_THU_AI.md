# Hướng dẫn kiểm thử AI theo vai trò (thủ công trên giao diện)

Cập nhật: 2026-11-29. Môi trường: local (`http://localhost:3000`), dữ liệu từ `database/seed-local-full.sql`.

## Chuẩn bị (1 lần)
1. Chạy MySQL → backend profile `local` → frontend (xem `CLAUDE.md`).
2. Nạp seed: đổi `@user1_email` ở đầu file thành email tài khoản thật của bạn rồi chạy file.
3. Cấp quyền demo (đã làm trên máy dev; máy mới làm lại bằng tài khoản chủ nhà → *Tài khoản nhân sự → Phân quyền*):
   - `manager@smarthome.vn`: nhà trọ SH-CG-01, SH-TX-01, quyền **Xem tài chính (FINANCE_READ)**.
   - `accountant@smarthome.vn`: giao nhà trọ **SH-CG-01**.
4. Chủ nhà `owner@smarthome.vn` cấu hình AI (Cài đặt → Tích hợp → **Trí tuệ nhân tạo** → Cấu hình):
   provider **GEMINI**, model **gemini-3-flash-preview**, dán API key, tick **FAQ**, **Gợi ý thông báo**,
   **Gợi ý phân loại yêu cầu sửa chữa**, **Bất thường điện nước**, giới hạn **100**/tháng, tick **Bật tích hợp** → Lưu → **CHECK**
   → khung "Kết quả gần nhất" hiện *Kết nối đã xác minh · AI_MODEL_VERIFIED*.

> Gemini miễn phí: **20 lượt/ngày cho mỗi model**. Hết lượt → đổi model (vd `gemini-3-flash-preview` ↔ `gemini-3.6-flash`).
> Kiểm tra nhanh toàn bộ bằng API: `$env:SMOKE_DEMO_PASSWORD='Password@123'; node scripts/smoke-ai-roles.mjs` (tốn ~5 lượt).

Mật khẩu chung các tài khoản demo: `Password@123`. Khi đăng nhập chọn đúng **vai trò**.

## 1. Chủ nhà — `owner@smarthome.vn` (vai trò Chủ nhà)
**A. Gợi ý nội dung**
1. Cài đặt → **Tích hợp** → kéo xuống **"Thử gợi ý nội dung"**.
2. Mục đích: *Gợi ý thông báo*; nội dung: `Viết thông báo nhắc đóng tiền phòng trước ngày 5`.
3. Tick ô xác nhận → **Tạo gợi ý**.
- ✅ Kỳ vọng: `GEMINI · AI_GENERATION_COMPLETED` + đoạn thông báo tiếng Việt đầy đủ.
- 🔎 Ca biên: thêm `0912345678` vào nội dung → bị chặn (*không chứa số điện thoại, email hay số giấy tờ*).

**B. Giải thích bất thường điện nước**
1. Menu **Điện nước và dịch vụ** → nhà trọ **Nhà trọ SmartHome Cầu Giấy**, kỳ **tháng hiện tại** → tab **Ghi chỉ số**.
2. Chọn **Điện · kWh** → dòng **P101** có cảnh báo *"Sản lượng hơn 3 lần kỳ trước"* → bấm **AI giải thích**.
- ✅ Kỳ vọng: tóm tắt + ≤3 *Nguyên nhân có thể* + ≤3 *Nên kiểm tra*; chỉ số/hóa đơn không đổi.
3. Chọn **Nước · m³** → cảnh báo *"Không phát sinh tiêu thụ"* → **AI giải thích** → gợi ý phòng trống/đồng hồ kẹt/nhập trùng.
- 🔎 Ca biên: bỏ tick **Bất thường điện nước** trong cấu hình AI → nút **AI giải thích** biến mất.

## 2. Quản lý — `manager@smarthome.vn` (vai trò Quản lý)
1. Làm như **1B** (cùng màn **Điện nước và dịch vụ**).
- ✅ Kỳ vọng: giống chủ nhà.
- 🔎 Ca biên: quản lý **không** thấy/không gọi được *Thử gợi ý nội dung* (AI riêng của chủ nhà → 403).

## 3. Kế toán — `accountant@smarthome.vn` (vai trò Kế toán)
- Cổng kế toán **chưa có màn hình** điện nước → kiểm bằng API: `node scripts/smoke-ai-roles.mjs`
  (dòng *ACCOUNTANT › Giải thích bất thường điện nước* phải ✅).

## 4. Người thuê — `tenant@smarthome.vn` (vai trò Người thuê)
1. **Sửa chữa** → **Tạo yêu cầu**.
2. Bước 1: chọn phòng **P101**, khu vực **Phòng**. Bước 2: chọn tạm loại **Khác**.
3. Bước 3: tiêu đề `Ổ cắm bốc khói`; mô tả `Ổ cắm cạnh giường bốc khói và có mùi khét khi cắm sạc điện thoại.`
4. Khung **"AI gợi ý loại sự cố và mức ưu tiên"** → tick đồng ý → **Gợi ý bằng AI**.
- ✅ Kỳ vọng: *Điện · Khẩn cấp · Có nguy cơ an toàn* + lý do → bấm **Áp dụng gợi ý** → loại & mức ưu tiên trong form đổi theo; người thuê vẫn sửa lại được trước khi gửi.
- 🔎 Ca biên: thêm SĐT vào mô tả → bị chặn; chủ nhà bỏ tick **Gợi ý phân loại yêu cầu sửa chữa** → khung AI biến mất.

## 5. Kỹ thuật viên — `technician@smarthome.vn` (vai trò Kỹ thuật viên)
- ✅ Kỳ vọng: **không** có chức năng AI nào; gọi API AI bị chặn 403 (đã có trong `smoke-ai-roles.mjs`).

## 6. Trợ lý AI hỏi đáp (người thuê, chủ nhà, quản lý)
Nút tròn hình robot ở góc phải dưới, có trên **mọi trang** của người thuê (TenantShell), chủ nhà và quản lý (AdminShell).

| Chế độ | Khi nào | Dòng phụ trong khung chat |
| --- | --- | --- |
| Theo quy tắc | Chưa bật ô **Trợ lý AI hỏi đáp** trong cấu hình AI | "Trả lời theo quy tắc · chỉ đọc…" |
| AI | Đã bật ô đó + có API key | "AI (Gemini, dự phòng OpenRouter) · chỉ đọc" |

| Hướng dẫn sử dụng | Người thuê **chưa có phòng** đang thuê | "Hướng dẫn sử dụng · bạn chưa có phòng đang thuê" |

AI lỗi/hết lượt → tự trả lời theo quy tắc, dưới câu trả lời ghi "AI tạm thời không phản hồi…" (hết hạn mức ngày/tháng: "Đã hết lượt AI…").

**Function calling (chế độ AI):** ngoài ảnh chụp dữ liệu nạp sẵn, mô hình được gọi các công cụ chỉ đọc khi cần dữ liệu cũ hoặc đầy đủ hơn.
Phạm vi do backend khóa theo phiên (người thuê = hợp đồng của mình; quản lý không có quyền tài chính không xem được tiền); mỗi câu tối đa 3 vòng gọi.

| Vai trò | Công cụ |
| --- | --- |
| Người thuê | `tra_hoa_don(ky)`, `lich_su_dien_nuoc(so_ky)`, `lich_su_thanh_toan(so_giao_dich)` |
| Chủ nhà / quản lý | `danh_sach_phong(trang_thai)`, `hoa_don_theo_ky(ky)`, `cong_no()`, `doanh_thu_theo_thang(so_thang)`, `yeu_cau_sua_chua(chi_dang_mo)` |

Kiểm chứng mô hình đã gọi công cụ: log backend có dòng `Assistant tool <tên> role=<vai trò>` (không ghi tham số/kết quả).
Câu thử: người thuê "Lịch sử thanh toán của mình?", "Liệt kê chỉ số điện nước các kỳ gần đây"; chủ nhà "Doanh thu 6 tháng gần nhất?", "Yêu cầu sửa chữa nào chưa xong?".
Chế độ quy tắc (chưa bật AI hoặc hết lượt) dùng chung các công cụ này cho câu hỏi về kỳ cũ/lịch sử, ví dụ "Hóa đơn tháng 10/2026?", "Tiền điện nước 3 tháng gần đây", "Doanh thu 6 tháng gần nhất?", "Danh sách yêu cầu sửa chữa chưa xong".
Hạn mức AI tháng (mặc định 100, tính chung mọi tính năng AI) chỉ là bộ đếm trong app, nâng lên không mất tiền; key Gemini không bật billing thì không bao giờ bị tính phí.
Model miễn phí trên OpenRouter không hỗ trợ công cụ → tự trả lời không dùng công cụ. Mỗi vòng gọi công cụ tốn thêm 1 lượt gọi API Gemini.

1. Người thuê: bấm gợi ý "Tháng này mình phải trả bao nhiêu?" → 4.150.000đ, quá hạn; "Vì sao tiền điện tháng này cao?" → 405 kWh × 3.800đ, so với 95 kWh kỳ trước.
2. Người thuê hỏi "Phòng P102 đang nợ bao nhiêu?" → **từ chối**, chỉ xem được phòng P101.
3. Chủ nhà: "Hiện còn những phòng nào trống, giá bao nhiêu?" → P102 3.200.000đ, P103 3.800.000đ; "Phòng nào đang nợ tiền?" → P101 4.150.000đ (không nêu tên người thuê).
4. Quản lý **không** có quyền Xem tài chính hỏi "Doanh thu tháng này?" → báo không có quyền, không có số tiền.
5. Kế toán, kỹ thuật viên: không thấy nút trợ lý; API trả 403.
6. Người thuê chưa có phòng: hỏi "Cách thanh toán hóa đơn?" → hướng dẫn mục Hóa đơn; hỏi "Tháng này trả bao nhiêu?" → báo chưa gắn phòng. Không gọi AI.
7. Script: `$env:SMOKE_DEMO_PASSWORD=Password@123; node scripts/smoke-assistant.mjs` (chế độ AI tốn ~10 lượt).

## Ghi chú
- `admin@smarthome.vn` **không đăng nhập được**: hệ thống không có vai trò quản trị đăng nhập.
- AI chỉ gợi ý; không tự sửa dữ liệu. Không gửi tên/phòng/SĐT/email/CCCD cho AI.
- Lỗi thường gặp: `AI_PROVIDER_BUSY`/`AI_QUOTA_EXCEEDED` (Gemini quá tải/hết lượt) → thử lại sau hoặc đổi model.
