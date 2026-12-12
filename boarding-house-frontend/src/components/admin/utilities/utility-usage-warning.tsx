import { AlertTriangle } from "lucide-react";
import { utilityUsageComparison } from "@/lib/utility-workspace";

/** Rule-based guidance only: no requests, AI generation or changes to business data. */
export function UtilityUsageWarning({
  warning,
  type,
  previousConsumption,
  currentConsumption,
  highMultiplier,
  unit,
  draft,
}: {
  warning: string;
  type: string;
  previousConsumption: unknown;
  currentConsumption: unknown;
  highMultiplier: unknown;
  unit?: string;
  draft: boolean;
}) {
  if (!warning) return null;
  const comparison = utilityUsageComparison(
    previousConsumption,
    currentConsumption,
    highMultiplier,
  );
  const format = (value: number) =>
    value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
  const amount = (value: number | null) =>
    value == null
      ? "Chưa có dữ liệu"
      : `${format(value)}${unit ? ` ${unit}` : ""}`;
  const change = comparison.changePercent;
  const zero = comparison.current === 0;
  return (
    <aside
      aria-label="Cảnh báo tiêu thụ điện nước"
      className="space-y-3 rounded-lg border border-warning-border bg-warning-muted p-3 text-xs text-foreground"
    >
      <p className="flex items-start gap-2 font-semibold text-warning">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
        Cảnh báo tiêu thụ {type === "WATER" ? "nước" : "điện"}
      </p>
      <p>{warning}</p>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-muted-foreground">Kỳ trước đã chốt</dt>
          <dd className="break-words font-semibold">
            {amount(comparison.previous)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">
            {draft ? "Kỳ hiện tại (đang nhập)" : "Kỳ hiện tại (đã chốt)"}
          </dt>
          <dd className="break-words font-semibold">
            {amount(comparison.current)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Thay đổi so kỳ trước</dt>
          <dd className="break-words font-semibold">
            {change == null
              ? "Không tính được"
              : `${change > 0 ? "+" : ""}${format(change)}%`}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Mức tiêu thụ so kỳ trước</dt>
          <dd className="break-words font-semibold">
            {comparison.ratio == null
              ? "Không tính được"
              : `${format(comparison.ratio)} lần`}
          </dd>
        </div>
      </dl>
      {comparison.previous == null || comparison.previous === 0 ? (
        <p className="text-muted-foreground">
          {comparison.previous === 0
            ? "Kỳ trước bằng 0 nên không tính tỷ lệ thay đổi hoặc ngưỡng sản lượng tăng cao."
            : "Chưa có lượng dùng kỳ trước đã chốt nên chưa đủ dữ liệu so sánh."}
        </p>
      ) : null}
      <p>
        <span className="font-semibold">Ngưỡng tăng cao: </span>
        {comparison.multiplier == null ? (
          "Chưa có ngưỡng từ dữ liệu nguồn."
        ) : (
          <>
            Lớn hơn {format(comparison.multiplier)} lần kỳ trước
            {comparison.threshold == null
              ? "."
              : `, tương ứng trên ${amount(comparison.threshold)}.`}
          </>
        )}
        {zero &&
          " Cảnh báo hiện tại do không phát sinh tiêu thụ, độc lập với ngưỡng tăng cao."}
      </p>
      <div>
        <p className="mb-1 font-semibold">Hướng dẫn kiểm tra theo quy tắc</p>
        <ul className="list-disc space-y-1 pl-4">
          <li>
            Đối chiếu ảnh/chứng từ với chỉ số, mã công tơ và ngày ghi của hai
            kỳ.
          </li>
          <li>
            Kiểm tra mốc bàn giao và biên bản thay công tơ; không tự sửa số để
            bỏ cảnh báo.
          </li>
          <li>
            {zero
              ? "Đối chiếu tình trạng sử dụng thực tế của phòng và kiểm tra công tơ có ghi nhận tiêu thụ không."
              : type === "WATER"
                ? "Kiểm tra vòi, van, dấu hiệu rò rỉ và thay đổi số người sử dụng."
                : "Đối chiếu thiết bị mới, thời gian sử dụng tăng; nhờ người có chuyên môn kiểm tra công tơ khi cần."}
          </li>
        </ul>
      </div>
      <p className="text-muted-foreground">
        Đây là hướng dẫn theo quy tắc, không phải kết quả AI. Chỉ xác nhận sau
        khi đã đối chiếu thực tế và có chứng từ.
      </p>
    </aside>
  );
}
