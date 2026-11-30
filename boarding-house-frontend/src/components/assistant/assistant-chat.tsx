"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, X } from "lucide-react";
import {
  useAssistantAvailability,
  useAssistantChat,
} from "@/hooks/use-assistant";
import { apiErrorMessage } from "@/lib/api-error";
import type { AssistantTurn } from "@/services/assistant.service";
import { useAuth } from "@/providers/auth-provider";
import {
  bindAssistantUser,
  setAssistantOpen,
  updateThread,
  useAssistantOpen,
  useAssistantThread,
} from "@/components/assistant/assistant-store";

const REASONS: Record<string, string> = {
  AI_FEATURE_DISABLED:
    "Trợ lý AI chưa được bật. Chủ nhà cần mở Cài đặt → Tích hợp → Trí tuệ nhân tạo và tick “Trợ lý AI hỏi đáp”.",
  NO_ACTIVE_RENTAL:
    "Bạn chưa có phòng đang thuê nên trợ lý chưa có dữ liệu để trả lời.",
  AI_PROPERTY_REQUIRED:
    "Bạn phụ trách nhà trọ của nhiều chủ. Hãy chọn một nhà trọ ở thanh trên cùng trước khi hỏi.",
  NO_PROPERTY: "Bạn chưa quản lý nhà trọ nào.",
};

const ERRORS: Record<string, string> = {
  AI_QUOTA_EXCEEDED: "AI đã hết lượt miễn phí. Thử lại sau ít phút.",
  AI_PROVIDER_BUSY: "AI đang quá tải. Thử lại sau ít phút.",
  AI_PROVIDER_UNAVAILABLE: "Không kết nối được AI. Thử lại sau.",
  AI_DAILY_LIMIT_REACHED: "Bạn đã hỏi đủ số lượt trong hôm nay.",
  AI_MONTHLY_LIMIT_REACHED: "Đã hết hạn mức AI của tháng này.",
  AI_FEATURE_DISABLED: REASONS.AI_FEATURE_DISABLED,
  AI_RESPONSE_INVALID: "AI trả lời không hợp lệ. Hãy hỏi lại.",
  AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED:
    "Vui lòng không nhập số điện thoại, email hay số giấy tờ vào câu hỏi.",
};

/** Hiển thị **đậm** trong câu trả lời AI dưới dạng chữ đậm; còn lại là văn bản thuần (không render HTML). */
function Bold({ text }: { text: string }) {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function errorText(error: unknown) {
  const message = apiErrorMessage(error, "Trợ lý chưa trả lời được.");
  const code = Object.keys(ERRORS).find((key) => message.includes(key));
  return code ? ERRORS[code] : message;
}

/**
 * Nút + khung chat trợ lý AI dùng chung cho người thuê, chủ nhà, quản lý.
 * Backend tự lấy dữ liệu theo phiên đăng nhập; component chỉ gửi câu hỏi và vài lượt gần nhất.
 */
export function AssistantChat({
  propertyId,
  settingsHref,
  className = "bottom-20 right-4 lg:bottom-6 lg:right-6",
}: {
  propertyId?: number;
  /** Đường dẫn cấu hình AI (chỉ chủ nhà). */
  settingsHref?: string;
  className?: string;
}) {
  const { user } = useAuth();
  const userKey = user ? `${user.id}:${user.activeRole}` : null;
  // Hội thoại theo người dùng + vai trò + nhà trọ, giữ qua các lần chuyển trang (xem assistant-store).
  const threadKey = `${userKey}:${propertyId ?? "all"}`;
  const open = useAssistantOpen();
  const setOpen = (next: boolean | ((v: boolean) => boolean)) =>
    setAssistantOpen(typeof next === "function" ? next(open) : next);
  const { turns, pending, failure } = useAssistantThread(threadKey);
  const [input, setInput] = useState("");
  useEffect(() => bindAssistantUser(userKey), [userKey]);
  const availability = useAssistantAvailability(propertyId, open);
  const chat = useAssistantChat();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, pending]);

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || pending) return;
    const history: AssistantTurn[] = turns
      .slice(-6)
      .map(({ role, text }) => ({ role, text }));
    updateThread(threadKey, (t) => ({
      turns: [...t.turns, { role: "user", text: message }],
      pending: true,
      failure: "",
    }));
    setInput("");
    // mutateAsync: câu trả lời vẫn được ghi vào lịch sử dù người dùng đã chuyển sang trang khác.
    try {
      const answer = await chat.mutateAsync({ message, history, propertyId });
      if (answer.status === "ANSWERED" && answer.answer)
        updateThread(threadKey, (t) => ({
          ...t,
          pending: false,
          turns: [
            ...t.turns,
            {
              role: "assistant",
              text: answer.answer!,
              note: answer.resultCode.includes("LIMIT_REACHED")
                ? "Đã hết lượt AI, trả lời theo dữ liệu có sẵn."
                : answer.resultCode.startsWith("RULE_BASED_FALLBACK")
                  ? "AI tạm thời không phản hồi, trả lời theo dữ liệu có sẵn."
                  : answer.via === "RULE_BASED" || answer.via === "GUIDE"
                    ? "Trả lời theo quy tắc (không dùng AI)."
                    : undefined,
            },
          ],
        }));
      else
        updateThread(threadKey, (t) => ({
          ...t,
          pending: false,
          failure:
            ERRORS[answer.resultCode] ??
            `Trợ lý chưa trả lời được (mã ${answer.resultCode}).`,
        }));
    } catch (error) {
      updateThread(threadKey, (t) => ({
        ...t,
        pending: false,
        failure: errorText(error),
      }));
    }
  };

  const data = availability.data;
  const ready = !!data?.available;

  return (
    <>
      <button
        type="button"
        aria-label={
          open ? "Đóng trợ lý SmartHome AI" : "Mở trợ lý SmartHome AI"
        }
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`fixed z-40 grid size-14 place-items-center rounded-full bg-primary text-white shadow-xl hover:bg-primary-hover ${className}`}
      >
        {open ? <X /> : <Bot />}
      </button>
      {open && (
        <aside
          aria-label="Trợ lý SmartHome AI"
          className="fixed bottom-36 right-4 z-40 flex max-h-[min(70vh,560px)] w-[calc(100%-2rem)] max-w-md flex-col surface-card shadow-2xl lg:bottom-24 lg:right-6"
        >
          <header className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="font-bold text-link">Trợ lý SmartHome AI</h2>
              <p className="text-xs text-muted-foreground">
                {data?.mode === "AI"
                  ? "AI (Gemini, dự phòng OpenRouter) · chỉ đọc"
                  : data?.mode === "GUIDE"
                    ? "Hướng dẫn sử dụng · bạn chưa có phòng đang thuê"
                    : "Trả lời theo quy tắc · chỉ đọc dữ liệu bạn được xem"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Đóng trợ lý"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 hover:bg-accent"
            >
              <X className="size-5" />
            </button>
          </header>

          <div
            className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm"
            aria-live="polite"
          >
            {availability.isLoading && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Đang kiểm tra trợ
                lý…
              </p>
            )}
            {availability.isError && (
              <p className="rounded-xl bg-accent p-3 text-secondary-foreground">
                {apiErrorMessage(availability.error)}
              </p>
            )}
            {data && !ready && (
              <div className="rounded-xl bg-accent p-3 text-secondary-foreground">
                <p>
                  {REASONS[data.reason ?? ""] ?? "Trợ lý AI chưa sẵn sàng."}
                </p>
                {settingsHref && data.reason === "AI_FEATURE_DISABLED" && (
                  <Link
                    href={settingsHref}
                    className="mt-2 inline-flex font-semibold text-link underline"
                  >
                    Mở cấu hình AI
                  </Link>
                )}
              </div>
            )}
            {ready && turns.length === 0 && (
              <div className="space-y-2">
                <p className="text-muted-foreground">
                  {data.mode === "GUIDE"
                    ? "Tài khoản chưa gắn với phòng đang thuê. Bạn vẫn có thể hỏi cách dùng app: thanh toán, sửa chữa, hợp đồng, mật khẩu…"
                    : "Hỏi về giá phòng, hóa đơn, điện nước, hợp đồng, sửa chữa…"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => ask(s)}
                      className="rounded-full border border-border px-3 py-1.5 text-left text-xs hover:bg-accent"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              <div
                key={i}
                className={
                  t.role === "user"
                    ? "ml-8 whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-white"
                    : "mr-8 whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-accent px-3 py-2 text-foreground"
                }
              >
                {t.role === "assistant" ? <Bold text={t.text} /> : t.text}
                {t.note && (
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {t.note}
                  </span>
                )}
              </div>
            ))}
            {pending && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Đang trả lời…
              </p>
            )}
            {failure && (
              <p
                role="alert"
                className="rounded-xl bg-destructive/10 p-3 text-destructive"
              >
                {failure}
              </p>
            )}
            <div ref={end} />
          </div>

          {ready && (
            <form
              className="flex items-end gap-2 border-t border-border p-3"
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
            >
              <label htmlFor="assistant-input" className="sr-only">
                Câu hỏi cho trợ lý
              </label>
              <textarea
                id="assistant-input"
                rows={1}
                maxLength={500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                placeholder="Nhập câu hỏi…"
                className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="submit"
                aria-label="Gửi câu hỏi"
                disabled={!input.trim() || pending}
                className="grid size-11 place-items-center rounded-xl bg-primary text-white hover:bg-primary-hover disabled:opacity-50"
              >
                <Send className="size-4" />
              </button>
            </form>
          )}
          <p className="px-4 pb-3 text-[11px] text-muted-foreground">
            AI có thể nhầm; kiểm tra lại số liệu trong mục tương ứng.
          </p>
        </aside>
      )}
    </>
  );
}
