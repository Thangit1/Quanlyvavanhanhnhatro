/** Calendar dates stay unchanged; legacy instants are interpreted in the app's Vietnam timezone. */
export function dateInputValue(value: string | null | undefined) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
      ? value
      : "";
  }
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return "";
  if (!dateInputValue(value.slice(0, 10))) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function formatDateOnly(value: string | null | undefined) {
  const day = dateInputValue(value);
  return day
    ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`
    : "—";
}

export function formatCurrency(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return (
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(
      Number(value),
    ) + "đ"
  );
}
export function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(
    "vi-VN",
    withTime
      ? { dateStyle: "short", timeStyle: "short" }
      : { dateStyle: "short" },
  ).format(date);
}

const labels: Record<string, string> = {
  VACANT: "Phòng trống",
  READY: "Sẵn sàng cho thuê",
  CLEANING: "Đang vệ sinh",
  RESERVED: "Đang giữ chỗ",
  OCCUPIED: "Đang thuê",
  MAINTENANCE: "Đang sửa chữa",
  INACTIVE: "Ngừng sử dụng",
  UNPAID: "Chưa thanh toán",
  PARTIALLY_PAID: "Thanh toán một phần",
  PAID: "Đã thanh toán",
  OVERDUE: "Quá hạn",
  ISSUED: "Chờ thanh toán",
  SUBMITTED: "Đã gửi",
  CANCELLED: "Đã hủy",
  ACTIVE: "Đang hiệu lực",
  EXPIRED: "Đã hết hạn",
  PENDING_CONFIRMATION: "Chờ xác nhận",
  EXPIRING: "Sắp hết hạn",
  TERMINATION_REQUESTED: "Đang yêu cầu chấm dứt",
  TERMINATED: "Đã chấm dứt",
  SETTLING: "Đang quyết toán tài chính",
  SETTLEMENT: "Đã lập quyết toán, chờ đóng tài chính",
  NEW: "Mới tiếp nhận",
  ASSIGNED: "Đã phân công",
  IN_PROGRESS: "Đang xử lý",
  WAITING_PARTS: "Chờ linh kiện",
  COMPLETED: "Đã hoàn thành",
  URGENT: "Khẩn cấp",
  HIGH: "Cao",
  NORMAL: "Bình thường",
  LOW: "Thấp",
  IMPORTANT: "Quan trọng",
  ATTENTION: "Cần chú ý",
  INFO: "Thông tin",
  METER: "Theo công tơ",
  PER_PERSON: "Theo người",
  FIXED: "Cố định",
  MONTHLY: "Hàng tháng",
  NOT_DECLARED: "Chưa khai báo",
  DECLARED: "Đã khai báo",
  APPROVED: "Đã phê duyệt",
  PENDING: "Đang chờ xử lý",
  NOTICE: "Sắp trả phòng",
  CHECKED_OUT: "Đã trả phòng",
  NO_DEBT: "Không nợ",
  WITH_DEBT: "Còn công nợ",
  CLOSED: "Đã đóng",
  RESOLVED: "Đã xử lý",
  REPRESENTATIVE: "Người đại diện thuê",
};
export function statusLabel(value: string | null | undefined) {
  return value ? (labels[value] ?? value) : "—";
}

const roomOptionLabels: Record<string, string> = {
  OCCUPIED: "Đang có người thuê",
  MAINTENANCE: "Đang bảo trì",
  RESERVED: "Đã giữ phòng",
};

/** Keep API status codes visible alongside room-specific Vietnamese labels. */
export function roomStatusOptionLabel(value: string | null | undefined) {
  if (!value) return "—";
  const translation = Object.hasOwn(roomOptionLabels, value)
    ? roomOptionLabels[value]
    : statusLabel(value);
  return translation === value ? value : `${value} (${translation})`;
}
