"use client";
import { formatCurrency } from "@/lib/format";
import type { MockOutcome } from "@/services/tenant-gateway.service";

/** Nhãn hiển thị cho cổng giả lập: demo luồng MoMo mà không cần tài khoản merchant. */
export const MOMO_MOCK_LABEL = "MoMo (mô phỏng)";

/** Ô vuông giả dạng mã QR — chỉ minh họa, KHÔNG quét được, sinh cố định theo mã phiên. */
function MockQr({ seed }: { seed: number }) {
  const size = 21;
  const cells: boolean[] = [];
  let state = seed * 9301 + 49297;
  for (let i = 0; i < size * size; i++) {
    state = (state * 9301 + 49297) % 233280;
    cells.push(state / 233280 > 0.5);
  }
  const finder = (x: number, y: number) =>
    [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  const finderOn = (x: number, y: number) => {
    const [fx, fy] =
      x < 7 && y < 7 ? [0, 0] : x >= size - 7 ? [size - 7, 0] : [0, size - 7];
    const dx = x - fx,
      dy = y - fy;
    return (
      dx === 0 ||
      dy === 0 ||
      dx === 6 ||
      dy === 6 ||
      (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)
    );
  };
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="size-36 rounded-lg bg-white p-2"
      role="img"
      aria-label="Mã QR minh họa, không dùng để thanh toán"
      shapeRendering="crispEdges"
    >
      {cells.map((on, i) => {
        const x = i % size,
          y = Math.floor(i / size);
        const filled = finder(x, y) ? finderOn(x, y) : on;
        return filled ? (
          <rect key={i} x={x} y={y} width={1} height={1} fill="#1f1f1f" />
        ) : null;
      })}
    </svg>
  );
}

export function MomoMockCheckout({
  sessionId,
  amount,
  busy,
  onOutcome,
}: {
  sessionId: number;
  amount?: number;
  busy: boolean;
  onOutcome: (outcome: MockOutcome) => void;
}) {
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-[#a50064]/30 bg-card">
      <div className="flex items-center justify-between bg-[#a50064] px-4 py-3 text-white">
        <span className="font-bold">Thanh toán qua ví MoMo</span>
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">
          MÔ PHỎNG · DEMO
        </span>
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className="flex flex-col items-center gap-1">
          <MockQr seed={sessionId} />
          <span className="text-xs text-muted-foreground">
            QR minh họa · không quét được
          </span>
        </div>
        <div className="space-y-2 text-sm">
          <p>
            Số tiền:{" "}
            <b className="text-lg text-[#a50064]">
              {amount != null ? formatCurrency(amount) : "—"}
            </b>
          </p>
          <p className="text-muted-foreground">
            Mã phiên: #{sessionId}. Trên thực tế, người thuê quét QR bằng app
            MoMo rồi xác nhận. Ở chế độ demo, bấm một nút bên dưới để giả lập
            kết quả ví trả về.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => onOutcome("SUCCESS")}
              className="rounded-xl bg-[#a50064] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              Xác nhận thanh toán
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOutcome("FAILED")}
              className="rounded-xl border px-4 py-2 disabled:opacity-50"
            >
              Ví không đủ số dư
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOutcome("CANCELLED")}
              className="rounded-xl border px-4 py-2 disabled:opacity-50"
            >
              Hủy trên ví
            </button>
          </div>
          <p className="text-xs text-warning">
            Giao dịch mô phỏng được lưu là TEST, không trừ tiền thật và không
            thay đổi công nợ hóa đơn.
          </p>
        </div>
      </div>
    </div>
  );
}
