// Read-only projection of ContractOnboardingService.content()/field()/appendRows().
// Never regenerate, normalize or write the original confirmation content/hash.
export type ContractSnapshotRow = Record<string, string>;
export type ContractDocumentSnapshot = {
  fields: ContractSnapshotRow;
  utilities: ContractSnapshotRow[];
  services: ContractSnapshotRow[];
  terms: ContractSnapshotRow[];
  legacyText?: string;
  readable: boolean;
};
const sections = [
  "Đơn giá điện nước",
  "Dịch vụ",
  "Điều khoản",
  "Service snapshot v1",
] as const;
const generalKeys = new Set([
  "id",
  "code",
  "room_id",
  "room_code",
  "property_name",
  "address",
  "landlord_name",
  "tenant_profile_id",
  "tenant_name",
  "tenant_phone",
  "start_date",
  "end_date",
  "agreed_monthly_rent",
  "deposit_amount",
  "payment_cycle",
  "payment_due_day",
  "notice_period_days",
  "initial_payment_required",
  "management_fee",
  "fixed_service_fee",
  "discount_amount",
  "expected_checkin_date",
  "note",
  "payment_method",
]);
const sectionKeys = [
  new Set([
    "code",
    "name",
    "calculation_method",
    "unit_price",
    "unit",
    "effective_date",
  ]),
  new Set([
    "code",
    "name",
    "calculation_method",
    "unit_price",
    "effective_date",
  ]),
  new Set(["title", "content"]),
  new Set([
    "code",
    "catalog_service_id",
    "description",
    "unit",
    "quantity",
    "billing_cycle",
    "end_date",
    "status",
    "note",
    "prorate",
  ]),
];
function unescapeField(value: string) {
  return value.replace(/\\(\\|n|r)/g, (_, escaped: string) =>
    escaped === "n" ? "\n" : escaped === "r" ? "\r" : "\\",
  );
}
export function parseContractDocument(
  content: string,
): ContractDocumentSnapshot {
  const result: ContractDocumentSnapshot = {
    fields: {},
    utilities: [],
    services: [],
    terms: [],
    readable: true,
  };
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "NỘI DUNG HỢP ĐỒNG — XÁC NHẬN NỘI BỘ") {
    // Historical prose can be read verbatim; unknown machine payloads must not
    // silently turn into a seemingly complete contract or expose internal keys.
    result.readable =
      !!content.trim() && !/^[\s]*[\[{]|^[a-z][a-z0-9_]*:\s/m.test(content);
    if (result.readable) result.legacyText = content;
    return result;
  }
  const rows: ContractSnapshotRow[][] = [[], [], [], []];
  let section = -1;
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const index = sections.indexOf(line as (typeof sections)[number]);
    if (index >= 0) {
      section = index;
      continue;
    }
    const match = /^([a-z][a-z0-9_]*): ?(.*)$/.exec(line);
    if (!match) {
      result.readable = false;
      continue;
    }
    const [, key, raw] = match;
    const value = unescapeField(raw);
    if (section < 0) {
      if (!generalKeys.has(key) || Object.hasOwn(result.fields, key))
        result.readable = false;
      result.fields[key] = value;
    } else {
      if (!sectionKeys[section].has(key)) result.readable = false;
      let row = rows[section].at(-1);
      if (!row || Object.hasOwn(row, key)) {
        row = {};
        rows[section].push(row);
      }
      row[key] = value;
    }
  }
  result.utilities = rows[0];
  result.terms = rows[2];
  // Extension rows contain extra fields for the SAME selected services, not
  // additional services. Match by snapshot code without consulting live catalog.
  const extensions = [...rows[3]];
  result.services = rows[1].map((row) => {
    const index = extensions.findIndex((extra) => extra.code === row.code);
    return index < 0 ? row : { ...row, ...extensions.splice(index, 1)[0] };
  });
  if (extensions.length) result.readable = false;
  if (!Object.hasOwn(result.fields, "code")) result.readable = false;
  return result;
}
export const contractMissing = "Chưa được lưu trong phiên bản này";
export const contractValue = (value?: string | number | boolean | null) =>
  value === undefined || value === null || value === ""
    ? contractMissing
    : String(value);
export function contractMoney(value?: string) {
  if (
    value === undefined ||
    !/^-?\d+(?:\.\d+)?$/.test(value) ||
    !Number.isFinite(Number(value))
  )
    return contractMissing;
  return (
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(
      Number(value),
    ) + " VND"
  );
}
export function contractDate(value?: string | null) {
  if (!value) return contractMissing;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(value);
  if (!match) return contractMissing;
  const [, year, month, day] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== `${year}-${month}-${day}`
  )
    return contractMissing;
  return `${day}/${month}/${year}`;
}
const labels: Record<string, string> = {
  MONTHLY: "Hàng tháng",
  QUARTERLY: "Hàng quý",
  HALF_YEARLY: "Sáu tháng một lần",
  YEARLY: "Hàng năm",
  ANNUALLY: "Hàng năm",
  ON_USAGE: "Theo sử dụng thực tế",
  ONCE: "Một lần",
  METER: "Theo chỉ số công tơ",
  FIXED: "Cố định theo phòng",
  PER_PERSON: "Theo số người",
  QUANTITY: "Theo số lượng",
  USAGE: "Theo sử dụng thực tế",
  ACTIVE: "Áp dụng",
  INACTIVE: "Không áp dụng",
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản ngân hàng",
  TRANSFER: "Chuyển khoản",
  VNPAY: "Thanh toán qua VNPay",
  MOMO: "Thanh toán qua ví MoMo",
  BANK: "Chuyển khoản ngân hàng",
  true: "Có",
  false: "Không",
  "1": "Có",
  "0": "Không",
};
export function contractLabel(value?: string) {
  return !value
    ? contractMissing
    : (labels[value] ?? "Giá trị đã lưu chưa có bản dịch");
}
export function contractCycle(value?: string) {
  return value && /^\d+$/.test(value) && Number(value) > 0
    ? `${Number(value)} tháng/lần`
    : contractLabel(value);
}
