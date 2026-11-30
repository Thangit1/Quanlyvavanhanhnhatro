"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useUtilityAiExplanation } from "@/hooks/use-utility-anomaly-ai";
import { apiErrorMessage } from "@/lib/api-error";
import type {
  UtilityAiExplanation as Explanation,
  UtilityPortal,
} from "@/services/utility-workspace.service";

/** Giải thích các mã lỗi hay gặp bằng lời thường. */
const hints: Record<string, string> = {
  AI_FEATURE_DISABLED: "Chủ nhà chưa bật AI giải thích bất thường điện nước.",
  AI_NO_ACTIVE_WARNING:
    "Dòng này không còn bị cảnh báo theo quy tắc nhà trọ (có thể chỉ số đã được sửa).",
  AI_DAILY_LIMIT_REACHED: "Bạn đã dùng hết 50 lượt giải thích hôm nay.",
  AI_MONTHLY_LIMIT_REACHED: "Nhà trọ đã dùng hết lượt AI của tháng này.",
  AI_PROVIDER_BUSY: "AI đang quá tải, thử lại sau ít phút.",
  AI_PROVIDER_UNAVAILABLE: "AI không phản hồi kịp, thử lại sau.",
  AI_QUOTA_EXCEEDED: "Vượt hạn mức gọi AI của nhà cung cấp, thử lại sau.",
  AI_RESPONSE_INVALID: "AI trả kết quả không hợp lệ, hãy thử lại.",
};

export function UtilityAiExplanation({
  propertyId,
  contractId,
  period,
  type,
  consumption,
  portal,
}: {
  propertyId: number;
  contractId: number;
  /** Dạng YYYY-MM */
  period: string;
  type: "ELECTRICITY" | "WATER";
  consumption: number;
  portal: UtilityPortal;
}) {
  const explain = useUtilityAiExplanation(portal);
  const [result, setResult] = useState<Explanation | null>(null);
  const [error, setError] = useState("");

  async function ask() {
    setError("");
    setResult(null);
    try {
      const value = await explain.mutateAsync({
        propertyId,
        contractId,
        period: `${period}-01`,
        type,
        currentConsumption: consumption,
      });
      if (value.status === "EXPLAINED") setResult(value);
      else
        setError(
          hints[value.resultCode] ??
            `Không lấy được giải thích (${value.resultCode}).`,
        );
    } catch (failure) {
      const message = apiErrorMessage(failure);
      const code = /Mã: ([A-Z0-9_]+)/.exec(message)?.[1];
      setError(code && hints[code] ? hints[code] : message);
    }
  }

  return (
    <div className="mt-1 space-y-1">
      <button
        type="button"
        disabled={explain.isPending}
        onClick={() => void ask()}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-semibold disabled:opacity-50"
      >
        <Sparkles className="size-3" />
        {explain.isPending ? "Đang phân tích…" : "AI giải thích"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      {result && (
        <div
          role="status"
          className="space-y-1 rounded-md bg-muted p-2 text-xs text-foreground"
        >
          <p className="font-semibold">{result.summary}</p>
          {result.likelyCauses.length > 0 && (
            <div>
              <span className="text-muted-foreground">Nguyên nhân có thể:</span>
              <ul className="list-disc pl-4">
                {result.likelyCauses.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {result.suggestedChecks.length > 0 && (
            <div>
              <span className="text-muted-foreground">Nên kiểm tra:</span>
              <ul className="list-disc pl-4">
                {result.suggestedChecks.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-muted-foreground">
            Trả lời bởi {result.mode}. AI chỉ gợi ý — hãy đối chiếu ảnh đồng
            hồ/thực tế trước khi chốt.
          </p>
        </div>
      )}
    </div>
  );
}
