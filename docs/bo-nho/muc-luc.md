# Mục lục Sổ ghi chép (`docs/bo-nho`)

Hệ thống bộ nhớ 3 ngăn của dự án **SmartHome AI** (theo quy trình 1000 Giờ):

1. **Ngăn 1 — Sổ tay quy định:** [AGENTS.md](../../AGENTS.md) (luôn giữ `< 50` dòng) và [CLAUDE.md](../../CLAUDE.md).
2. **Ngăn 2 — Sổ ghi chép quyết định:** Thư mục `docs/bo-nho/ghi-chu/` (liệt kê bên dưới).
3. **Ngăn 3 — Việc đang làm:** [dang-lam.md](dang-lam.md) (cập nhật sau mỗi tác vụ quan trọng hoặc trước khi kết thúc phiên).

## Danh sách ghi chú đã chốt

| Ghi chú | Nội dung chính | Cập nhật |
| --- | --- | --- |
| [kien-truc-va-quy-uoc.md](ghi-chu/kien-truc-va-quy-uoc.md) | Stack, portals, luồng dữ liệu, bảo mật/auth, thanh toán/email/Zalo và lệnh kiểm thử Windows | 2026-11-27 |
| [kiem-tra-tich-hop.md](ghi-chu/kiem-tra-tich-hop.md) | Script kiểm tra API tích hợp, Swagger Authorize, master key, hiện trạng Email/Thanh toán/AI, cạm bẫy seed & profile `local` | 2026-11-28 |
| [16-bai-hoc-1000-gio-claude.md](ghi-chu/16-bai-hoc-1000-gio-claude.md) | Cẩm nang quy trình làm việc với AI Agent (kế hoạch, bộ nhớ 3 ngăn, 4 nấc Eval) mà dự án áp dụng | 2026-11-28 |

## Tài liệu tham chiếu gốc trong `docs/`

- Kiến trúc tổng quát & vòng đời thuê: [architecture.md](../02-analysis-design/architecture.md), [tingtong-domain-mapping.md](../02-analysis-design/tingtong-domain-mapping.md)
- Thiết kế DB & lịch sử migration: [03-database/README.md](../03-database/README.md)
- Onboarding hợp đồng → nhận phòng: [PROMPT17_CONTRACT_ONBOARDING.md](../PROMPT17_CONTRACT_ONBOARDING.md)
- Triển khai & Auth Recovery: [06-deployment/README.md](../06-deployment/README.md), [PASSWORD_RECOVERY.md](../06-deployment/PASSWORD_RECOVERY.md)
- Kiểm thử & QA gần nhất: [05-testing/README.md](../05-testing/README.md), [QA_DEPLOY_2026-11-25.md](../qa/QA_DEPLOY_2026-11-25.md), [QA_AUTH_RECOVERY_2026-11-26.md](../qa/QA_AUTH_RECOVERY_2026-11-26.md)

## Quy ước ghi chép mới

- Chỉ ghi các **quyết định đã chốt kèm lý do**, hợp đồng API/DB quan trọng hoặc lỗi/cạm bẫy môi trường đã xử lý.
- Mỗi chủ đề lớn tách thành 1 file ngắn trong `docs/bo-nho/ghi-chu/` và thêm 1 dòng vào bảng trên.
