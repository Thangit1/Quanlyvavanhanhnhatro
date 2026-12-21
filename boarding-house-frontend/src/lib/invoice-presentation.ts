import { formatCurrency } from "./format";

export const invoiceStateLabels: Record<string, string> = {
  DRAFT: "Bản nháp",
  PENDING_REVIEW: "Chờ kiểm tra",
  ISSUED: "Đã phát hành",
  UNPAID: "Chưa thanh toán",
  PENDING: "Chờ xác nhận thanh toán",
  PROOF_SUBMITTED: "Chờ xác nhận thanh toán",
  AWAITING_TRANSFER: "Chờ chuyển khoản",
  PARTIALLY_PAID: "Đã thanh toán một phần",
  PAID: "Đã thanh toán",
  OVERDUE: "Quá hạn",
  CANCELLED: "Đã hủy",
  APPROVED: "Minh chứng đã xác nhận",
  REJECTED: "Minh chứng bị từ chối",
  CONFIRMED: "Đã xác nhận",
  FAILED: "Không thành công",
  REVERSED: "Đã đảo giao dịch",
  REFUNDED: "Đã hoàn tiền",
  COMPLETED: "Đã hoàn tất",
  RECONCILED: "Đã đối soát",
  EXPIRED: "Đã hết hạn",
  ADJUSTED: "Đã điều chỉnh",
  SIMULATED: "Mô phỏng, không ghi thu thật",
  SUCCESS: "Thành công",
  UNKNOWN: "Chưa xác định kết quả",
  PROCESSING: "Đang xử lý",
};
export const paymentMethodLabels: Record<string, string> = {
  BANK_TRANSFER: "Chuyển khoản / VietQR",
  CASH: "Tiền mặt",
  CARD: "Thẻ",
  EWALLET: "Ví điện tử",
  OTHER: "Phương thức khác",
  VNPAY: "VNPay",
  MOMO: "MoMo",
  SIMULATED: "MoMo mô phỏng",
  MOMO_MOCK: "MoMo mô phỏng",
  MANUAL: "Ghi nhận trực tiếp",
};
export const invoiceEventLabels: Record<string, string> = {
  CREATED_AND_ISSUED: "Đã tạo và phát hành hóa đơn",
  CREATED: "Đã tạo hóa đơn",
  CREATED_DRAFT: "Đã tạo hóa đơn nháp",
  DRAFT_CREATED: "Đã tạo hóa đơn nháp",
  DRAFT_RECALCULATED: "Đã tính lại hóa đơn nháp",
  UPDATED: "Đã cập nhật hóa đơn",
  ISSUED: "Đã phát hành hóa đơn",
  PAYMENT_RECORDED: "Đã ghi nhận thanh toán",
  PAYMENT_CONFIRMED: "Đã xác nhận thanh toán",
  PAYMENT_REJECTED: "Đã từ chối thanh toán",
  PAYMENT_PROOF_SUBMITTED: "Người thuê đã gửi minh chứng chuyển khoản",
  PAYMENT_PROOF_APPROVED: "Đã xác nhận minh chứng chuyển khoản",
  PAYMENT_PROOF_REJECTED: "Đã từ chối minh chứng chuyển khoản",
  PAYMENT_PROOF_RESUBMITTED: "Người thuê đã gửi lại minh chứng",
  PARTIALLY_PAID: "Đã thanh toán một phần",
  PAID: "Đã thanh toán đầy đủ",
  REMINDER_SENT: "Đã gửi nhắc thanh toán",
  OVERDUE: "Hóa đơn quá hạn thanh toán",
  ADJUSTMENT_CREATED: "Đã tạo chứng từ điều chỉnh",
  ADJUSTED: "Đã điều chỉnh hóa đơn",
  CANCELLED: "Đã hủy hóa đơn",
  REFUNDED: "Đã hoàn tiền",
  PAYMENT_REVERSED: "Đã đảo giao dịch thanh toán",
  TENANT_REVIEW_REQUESTED: "Người thuê yêu cầu rà soát hóa đơn",
  RECALCULATED: "Đã tính lại hóa đơn",
  BATCH_DRAFT_CREATED: "Đã tạo nháp từ đợt lập hóa đơn",
};
export function invoiceState(code?: string | null) {
  return code
    ? (invoiceStateLabels[code] ?? "Trạng thái đang cập nhật")
    : "Chưa ghi trạng thái";
}
export function paymentMethod(code?: string | null) {
  return code
    ? (paymentMethodLabels[code] ?? "Phương thức thanh toán khác")
    : "Chưa ghi phương thức";
}
export function invoiceEvent(code?: string | null) {
  return code
    ? (invoiceEventLabels[code] ?? "Đã cập nhật thông tin hóa đơn")
    : "Đã cập nhật thông tin hóa đơn";
}
export function invoiceEventTone(code: string) {
  if (/REJECT|CANCEL|FAIL/.test(code)) return "danger";
  if (/SUBMIT|REMIND|OVERDUE/.test(code)) return "warning";
  if (/PAID|CONFIRM|APPROV|PAYMENT_RECORDED/.test(code)) return "success";
  if (/CREAT|UPDAT|ISSU|RECALCULAT/.test(code)) return "info";
  return "muted";
}
export function billingDescription(value?: string | null) {
  if (!value) return "";
  const labels: Record<string, string> = {
    FULL_MONTH: "Tính trọn tháng",
    ACTUAL_DAYS: "Tính theo ngày thực tế",
    PRORATED: "Tính theo ngày",
    FIXED: "Phí cố định",
    PER_PERSON: "Theo số người",
    PER_ROOM: "Theo phòng",
    METERED: "Theo chỉ số",
    ROOM_RENT: "Tiền phòng",
    ELECTRICITY: "Tiền điện",
    WATER: "Tiền nước",
    SERVICE: "Dịch vụ",
  };
  return value.replace(
    /\b[A-Z][A-Z_]+\b/g,
    (code) =>
      labels[code] ?? (code.includes("_") ? "Thông tin tính phí" : code),
  );
}
export function invoiceMoney(value: number) {
  return formatCurrency(Math.round(value) === 0 ? 0 : value);
}
export function invoiceDateTime(value?: string | null) {
  if (!value) return "Chưa ghi thời gian";
  const normalized = value.replace(" ", "T"),
    date = new Date(
      /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
        ? normalized
        : normalized + "+07:00",
    );
  if (!Number.isFinite(date.getTime())) return "Chưa ghi thời gian";
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return `${p("hour")}:${p("minute")} - ${p("day")}/${p("month")}/${p("year")}`;
}
/** Old issued codes remain intact. A readable label is not used as an identifier or search key. */
export function invoiceCodeLabel(
  code: string | undefined,
  id: number,
  kind = "Hóa đơn",
) {
  return !code || code.length > 35 ? `${kind} #${id}` : code;
}
