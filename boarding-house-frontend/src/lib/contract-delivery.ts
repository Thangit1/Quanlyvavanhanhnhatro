import type { ContractDeliveryRow } from "@/services/contract-delivery.service";

/** The API orders by monotonically increasing delivery id, newest first. */
export function deliveryHistory(
  rows: ContractDeliveryRow[],
  expanded: boolean,
) {
  const sorted = [...rows].sort((a, b) => b.id - a.id);
  if (expanded) return sorted;
  const kinds = new Set<string>();
  const selected = new Set<number>();
  for (const row of sorted) {
    const kind = `${row.source_key.split(":")[1] ?? row.source_key}:${row.channel}`;
    if (!kinds.has(kind)) {
      kinds.add(kind);
      selected.add(row.id);
    }
    if (selected.size === 3) break;
  }
  for (const row of sorted) {
    if (selected.size === 3) break;
    selected.add(row.id);
  }
  return sorted.filter((row) => selected.has(row.id));
}

export function deliveryErrorLabel(code?: string) {
  if (!code) return "";
  return (
    (
      {
        SMTP_NOT_CONFIGURED:
          "Chủ nhà chưa bật email hoặc cấu hình SMTP chưa đầy đủ. Kiểm tra Trung tâm tích hợp.",
        EMAIL_NOT_CONFIGURED:
          "Email chưa được bật hoặc cấu hình SMTP chưa đầy đủ trong Trung tâm tích hợp.",
        BUSINESS_EMAIL_DISABLED:
          "Máy chủ đang tắt gửi email nghiệp vụ. Liên hệ quản trị viên để bật tính năng.",
        SMTP_CREDENTIALS_MISSING: "Cấu hình SMTP thiếu thông tin xác thực.",
        SMTP_AUTH_FAILED:
          "Máy chủ SMTP từ chối xác thực. Kiểm tra tài khoản và mật khẩu SMTP.",
        SMTP_CONNECTION_FAILED:
          "Không kết nối được máy chủ SMTP. Kiểm tra host, cổng và TLS.",
        SMTP_TIMEOUT:
          "SMTP hết thời gian chờ; chưa xác định đã gửi hay chưa. Kiểm tra hộp thư trước khi gửi lại.",
        TEST_RECIPIENT_NOT_ALLOWED:
          "Địa chỉ nhận chưa được cho phép trong môi trường kiểm thử. Quản trị viên cần kiểm tra danh sách email thử nghiệm.",
        RECIPIENT_EMAIL_MISSING:
          "Tài khoản người nhận chưa có địa chỉ email hợp lệ.",
        RECIPIENT_CHANNEL_DISABLED: "Người nhận đang tắt nhận email thông báo.",
        SOURCE_OR_SCOPE_CHANGED:
          "Hợp đồng hoặc phạm vi người nhận đã thay đổi; yêu cầu gửi cũ không còn phù hợp.",
        CREDENTIAL_UNREADABLE:
          "Máy chủ không đọc được cấu hình SMTP đã lưu. Liên hệ quản trị viên.",
        CONTRACT_RESEND_LIMIT:
          "Gửi lại quá nhanh. Vui lòng chờ đủ thời gian đếm ngược.",
        SMTP_SEND_UNCONFIRMED:
          "Chưa xác định được kết quả gửi. Kiểm tra hộp thư trước khi gửi lại.",
        SMTP_OUTCOME_UNCONFIRMED:
          "Chưa xác định được kết quả gửi. Kiểm tra hộp thư trước khi gửi lại.",
      } as Record<string, string>
    )[code] ??
    "Chưa gửi được email. Kiểm tra cấu hình và liên hệ quản trị viên nếu lỗi tiếp diễn."
  );
}
export function resendRemaining(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
