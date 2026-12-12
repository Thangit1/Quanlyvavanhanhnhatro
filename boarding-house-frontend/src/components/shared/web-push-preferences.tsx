"use client";
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import {
  disableWebPush,
  enableWebPush,
  pushOptions,
  pushState,
  type PushState,
} from "@/services/web-push.service";
import { apiErrorMessage } from "@/lib/api-error";

/**
 * Một công tắc bật/tắt thông báo trên trình duyệt này (hiện đúng trạng thái hiện tại). Ẩn khi chủ nhà chưa có
 * kênh thông báo đẩy; báo rõ khi trình duyệt chặn quyền hoặc không hỗ trợ.
 */
export function WebPushPreferences() {
  const options = useScopedQuery({
    queryKey: ["web-push-options"],
    queryFn: pushOptions,
  });
  const [ownerId, setOwnerId] = useState(0);
  const [state, setState] = useState<PushState>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const selected =
    options.data?.find((item) => item.ownerId === ownerId) || options.data?.[0];

  useEffect(() => {
    void pushState().then(setState);
  }, []);

  if (!selected || !state) return null;

  async function toggle(on: boolean) {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    try {
      if (on) await enableWebPush(selected);
      else await disableWebPush();
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setState(await pushState());
      setBusy(false);
    }
  }

  const hint =
    state === "blocked"
      ? "Trình duyệt đang chặn thông báo. Bấm biểu tượng ổ khóa cạnh địa chỉ web → cho phép Thông báo."
      : state === "unsupported"
        ? "Trình duyệt này không hỗ trợ (cần mở bằng https)."
        : state === "on"
          ? "Bạn sẽ nhận thông báo cả khi không mở trang."
          : "Nhận thông báo cả khi không mở trang.";

  return (
    <div className="border-t border-border px-4 py-3">
      <label className="flex items-center gap-3">
        <BellRing className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            Thông báo trên trình duyệt này
          </span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Thông báo trên trình duyệt này"
          className="size-5 shrink-0 accent-[var(--primary)]"
          checked={state === "on"}
          disabled={busy || state === "blocked" || state === "unsupported"}
          onChange={(event) => void toggle(event.target.checked)}
        />
      </label>
      {(options.data?.length || 0) > 1 && state !== "on" && (
        <select
          aria-label="Nhận thông báo từ"
          className="mt-2 w-full rounded-lg border border-input bg-card p-2 text-sm"
          value={selected.ownerId}
          onChange={(event) => setOwnerId(Number(event.target.value))}
        >
          {options.data?.map((item) => (
            <option value={item.ownerId} key={item.ownerId}>
              {item.name}
            </option>
          ))}
        </select>
      )}
      {message && (
        <p role="status" className="mt-2 text-xs text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
