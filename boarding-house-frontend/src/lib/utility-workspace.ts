import type {
  UtilityDraft,
  UtilityRow,
} from "@/services/utility-workspace.service";

export type UtilityIssue = {
  field:
    | "electricity"
    | "water"
    | "reference"
    | "reason"
    | "confirmWarnings"
    | "version"
    | "source";
  message: string;
};

export function utilityDraftFor(row: UtilityRow): UtilityDraft {
  return {
    version: Number(row.detail?.reading?.version ?? 0),
    electricity: String(row.detail?.reading?.electricity_current ?? ""),
    water: String(row.detail?.reading?.water_current ?? ""),
    reference: String(row.detail?.reading?.evidence_reference ?? ""),
    reason: String(row.detail?.reading?.verification_reason ?? ""),
    confirmWarnings: false,
  };
}

/** Validate the whole contract, including metered utilities hidden by the type selector. */
export function utilityDraftIssues(
  row: UtilityRow,
  draft: UtilityDraft,
  estimates: Partial<
    Record<"ELECTRICITY" | "WATER", ReturnType<typeof readingEstimate> | null>
  >,
  warnings: readonly string[],
): UtilityIssue[] {
  const issues: UtilityIssue[] = [];
  if (row.error) issues.push({ field: "source", message: row.error });
  if (!row.canWrite || row.locked)
    issues.push({
      field: "source",
      message: row.locked
        ? "Nguồn đã khóa; không được chốt lại chỉ số tại đây."
        : "Không có quyền chốt dòng này hoặc kỳ/hợp đồng không cho phép ghi số.",
    });
  if (!Number.isSafeInteger(draft.version) || draft.version < 0)
    issues.push({
      field: "version",
      message:
        "Phiên bản bản nháp không hợp lệ; cần tải lại và đối chiếu dữ liệu nguồn.",
    });
  else if (draft.version !== Number(row.detail?.reading?.version ?? 0))
    issues.push({
      field: "version",
      message:
        "Dữ liệu nguồn đã đổi phiên bản. Cần đối chiếu bản nháp với dữ liệu mới trước khi chốt; không tự nâng phiên bản.",
    });
  const metered =
    row.policies?.filter(
      (p) =>
        p.calculation_method === "METER" &&
        ["ELECTRICITY", "WATER"].includes(p.code),
    ) ?? [];
  if (!metered.length)
    issues.push({
      field: "source",
      message: "Không có chính sách điện/nước theo công tơ để chốt.",
    });
  for (const policy of metered) {
    const type = policy.code as "ELECTRICITY" | "WATER";
    const field = type === "ELECTRICITY" ? "electricity" : "water";
    const label = type === "ELECTRICITY" ? "Điện" : "Nước";
    const estimate = estimates[type];
    if (!draft[field].trim())
      issues.push({
        field,
        message: `${label}: Chưa nhập chỉ số mới. Hợp đồng yêu cầu đủ các loại chỉ số tính theo công tơ.`,
      });
    else if (estimate?.error)
      issues.push({ field, message: `${label}: ${estimate.error}` });
    else if (
      estimate?.consumption == null ||
      !Number.isFinite(estimate.consumption)
    )
      issues.push({
        field,
        message: `${label}: Chưa đủ dữ liệu để tính mức tiêu thụ hợp lệ.`,
      });
    if (
      !row.detail?.meters.some(
        (m) => m.meter_type === type && m.status === "ACTIVE",
      )
    )
      issues.push({
        field,
        message: `${label}: Thiếu công tơ đang hoạt động; cần đối soát dữ liệu nguồn.`,
      });
  }
  if (!draft.reference.trim())
    issues.push({
      field: "reference",
      message:
        "Chứng từ: Thiếu mã ảnh/chứng từ đối chiếu. Ảnh xem trước không thay thế mã chứng từ.",
    });
  else if (draft.reference.length > 500)
    issues.push({ field: "reference", message: "Chứng từ: Tối đa 500 ký tự." });
  if (!draft.reason.trim())
    issues.push({
      field: "reason",
      message: "Lý do: Chưa nhập lý do xác nhận.",
    });
  else if (draft.reason.length > 1000)
    issues.push({ field: "reason", message: "Lý do: Tối đa 1000 ký tự." });
  if (warnings.length && !draft.confirmWarnings)
    issues.push({
      field: "confirmWarnings",
      message: `Cần tích rà soát cảnh báo trước khi chốt: ${warnings.join("; ")}`,
    });
  return issues;
}

export type UtilityEvent = {
  removed_reading: number | string | null;
  new_reading: number | string | null;
};

/** Display-only comparison; warning detection and save validation remain with the existing workflow. */
export function utilityUsageComparison(
  previous: unknown,
  current: unknown,
  highMultiplier: unknown,
) {
  const quantity = (value: unknown): number | null => {
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && !value.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const before = quantity(previous);
  const now = quantity(current);
  const multiplier = quantity(highMultiplier);
  const finite = (value: number) => (Number.isFinite(value) ? value : null);
  return {
    previous: before,
    current: now,
    multiplier: multiplier != null && multiplier > 1 ? multiplier : null,
    ratio:
      before != null && before > 0 && now != null ? finite(now / before) : null,
    changePercent:
      before != null && before > 0 && now != null
        ? finite(((now - before) / before) * 100)
        : null,
    threshold:
      before != null && before > 0 && multiplier != null && multiplier > 1
        ? finite(before * multiplier)
        : null,
  };
}

export function validUtilityDrafts(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (
    Object.entries(value).length <= 500 &&
    Object.entries(value).every(([key, row]) => {
      if (!/^\d+$/.test(key) || !row || typeof row !== "object") return false;
      const r = row as Record<string, unknown>;
      return (
        Number.isInteger(r.version) &&
        Number(r.version) >= 0 &&
        ["electricity", "water", "reference", "reason"].every(
          (field) => typeof r[field] === "string",
        ) &&
        typeof r.confirmWarnings === "boolean"
      );
    })
  );
}
export function readingEstimate(
  previous: unknown,
  current: string,
  price: unknown,
  events: UtilityEvent[] = [],
) {
  if (previous == null || previous === "" || !Number.isFinite(Number(previous)))
    return { error: "Thiếu mốc kỳ trước/bàn giao; cần đối soát." };
  if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(current))
    return { error: "Nhập chỉ số không âm, tối đa 2 số thập phân." };
  let cursor = Number(previous),
    used = 0;
  for (const e of events) {
    if (
      e.removed_reading == null ||
      e.new_reading == null ||
      !Number.isFinite(Number(e.removed_reading)) ||
      !Number.isFinite(Number(e.new_reading)) ||
      Number(e.removed_reading) < cursor ||
      Number(e.new_reading) < 0
    )
      return { error: "Đoạn thay công tơ cần đối soát." };
    used += Number(e.removed_reading) - cursor;
    cursor = Number(e.new_reading);
  }
  if (Number(current) < cursor)
    return { error: "Chỉ số mới nhỏ hơn đầu đoạn đồng hồ hiện tại." };
  used += Number(current) - cursor;
  return {
    consumption: used,
    amount:
      price == null || !Number.isFinite(Number(price))
        ? null
        : used * Number(price),
  };
}
