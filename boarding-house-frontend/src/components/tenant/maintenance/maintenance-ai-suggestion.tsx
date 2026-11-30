"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  useMaintenanceAiAvailability,
  useMaintenanceAiSuggestion,
} from "@/hooks/use-tenant-maintenance";
import { apiErrorMessage } from "@/lib/api-error";
import { categories } from "@/constants/tenant-maintenance";
import type { MaintenanceAiSuggestion } from "@/types/tenant-maintenance";

const priorityLabels: Record<string, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  URGENT: "Khẩn cấp",
};

/** Giải thích các mã lỗi hay gặp bằng lời thường (mã giữ nguyên để tra log). */
const hints: Record<string, string> = {
  AI_FEATURE_DISABLED: "Chủ nhà chưa bật AI gợi ý phân loại.",
  AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED:
    "Hãy bỏ số điện thoại, email hoặc số giấy tờ khỏi tiêu đề/mô tả và tick ô đồng ý.",
  AI_DAILY_LIMIT_REACHED: "Bạn đã dùng hết 20 lượt gợi ý hôm nay.",
  AI_MONTHLY_LIMIT_REACHED: "Nhà trọ đã dùng hết lượt AI của tháng này.",
  AI_PROVIDER_BUSY: "AI đang quá tải, thử lại sau ít phút.",
  AI_PROVIDER_UNAVAILABLE:
    "AI không phản hồi kịp (thường do quá tải), thử lại sau.",
  AI_RESPONSE_INVALID: "AI trả kết quả không hợp lệ, hãy thử lại.",
};

export function MaintenanceAiSuggestion({
  enabled,
  roomId,
  title,
  description,
  onApply,
}: {
  enabled: boolean;
  roomId: number;
  title: string;
  description: string;
  onApply: (value: {
    category: string;
    reportedPriority: string;
    safetyRisk: boolean;
  }) => void;
}) {
  const availability = useMaintenanceAiAvailability(enabled);
  const suggestion = useMaintenanceAiSuggestion();
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<MaintenanceAiSuggestion | null>(null);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);
  if (!availability.data?.available) return null;
  const ready =
    roomId > 0 &&
    title.trim().length >= 5 &&
    description.trim().length >= 10 &&
    consent;

  async function ask() {
    setError("");
    setResult(null);
    setApplied(false);
    try {
      const value = await suggestion.mutateAsync({
        roomId,
        title,
        description,
        consent,
      });
      if (value.status === "SUGGESTED") setResult(value);
      else
        setError(
          hints[value.resultCode] ??
            `Không lấy được gợi ý (${value.resultCode}).`,
        );
    } catch (failure) {
      const message = apiErrorMessage(failure);
      const code = /Mã: ([A-Z0-9_]+)/.exec(message)?.[1];
      setError(code && hints[code] ? hints[code] : message);
    }
  }

  const categoryLabel = (code: string | null) =>
    categories.find((x) => x[0] === code)?.[1] ?? code ?? "—";

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="size-4" /> AI gợi ý loại sự cố và mức ưu tiên
      </div>
      <p className="text-xs text-muted-foreground">
        Chỉ gửi tiêu đề và mô tả bạn vừa nhập. AI có thể sai — bạn xem lại và tự
        quyết định trước khi gửi yêu cầu.
      </p>
      <label className="flex items-start gap-2 text-xs">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        Nội dung không chứa số điện thoại, email hay số giấy tờ; tôi đồng ý gửi
        tiêu đề + mô tả tới AI của nhà trọ.
      </label>
      <button
        type="button"
        disabled={!ready || suggestion.isPending}
        onClick={() => void ask()}
        className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {suggestion.isPending ? "Đang phân tích…" : "Gợi ý bằng AI"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="space-y-2 rounded-lg bg-card p-3 text-sm">
          <p>
            Loại sự cố: <b>{categoryLabel(result.category)}</b> · Mức ưu tiên:{" "}
            <b>{priorityLabels[result.priority ?? ""] ?? result.priority}</b>
            {result.safetyRisk && (
              <span className="ml-2 font-semibold text-danger">
                · Có nguy cơ an toàn
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Trả lời bởi {result.mode}
          </p>
          {result.reason && (
            <p className="text-muted-foreground">{result.reason}</p>
          )}
          {applied ? (
            <p className="text-xs font-semibold">
              Đã áp dụng. Bạn vẫn có thể sửa lại ở các bước trước/sau.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!result.category || !result.priority) return;
                onApply({
                  category: result.category,
                  reportedPriority: result.priority,
                  safetyRisk: result.safetyRisk,
                });
                setApplied(true);
              }}
              className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Áp dụng gợi ý
            </button>
          )}
        </div>
      )}
    </div>
  );
}
