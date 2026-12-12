"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  Landmark,
  Upload,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import {
  useActivePaymentSession,
  useInvoiceActions,
  useTenantInvoice,
} from "@/hooks/use-tenant-invoices";
import {
  useInvoiceGateways,
  usePendingGatewaySession,
} from "@/hooks/use-tenant-gateway";
import { apiErrorMessage } from "@/lib/api-error";
import { ErrorState, PageLoading } from "@/components/shared/dashboard-ui";
import type { PaymentMethod } from "@/types/tenant-invoice";
import { money } from "./invoice-ui";
import { VietQrPanel } from "./vietqr-panel";
import { GatewayCheckout } from "./gateway-checkout";
import { MOMO_MOCK_LABEL } from "./momo-mock-checkout";

function nowLocal() {
  const d = new Date(),
    pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const date = (value?: string) =>
  value ? new Date(value).toLocaleDateString("vi-VN") : "—";

type Option = {
  code: string;
  title: string;
  hint: string;
  icon: typeof Landmark;
  badge?: string;
  environment?: string;
};

/**
 * Trang thanh toán của người thuê: 1) tóm tắt số tiền, 2) chọn MỘT cách thanh toán, 3) chỉ hiện hướng dẫn của cách
 * đã chọn. Đổi cách thoải mái; kết quả online chỉ ghi nhận khi cổng xác nhận, chuyển khoản chờ chủ nhà đối soát.
 */
export function InvoicePaymentPage({ invoiceId }: { invoiceId: number }) {
  const { user } = useAuth();
  const tenant = user?.activeRole === "TENANT";
  const q = useTenantInvoice(tenant, invoiceId);
  const active = useActivePaymentSession(tenant, invoiceId);
  const gateways = useInvoiceGateways(invoiceId);
  const pendingGateway = usePendingGatewaySession(invoiceId);
  const [picked, setPicked] = useState<string>();

  if (q.isLoading || active.isLoading) return <PageLoading />;
  if (q.isError || active.isError || !q.data)
    return (
      <main className="p-6">
        <ErrorState
          onRetry={() => {
            void q.refetch();
            void active.refetch();
          }}
        />
      </main>
    );
  const d = q.data;
  const back = (
    <Link
      href={`/tenant/invoices/${invoiceId}`}
      className="inline-flex items-center gap-2 text-sm font-semibold text-secondary-foreground hover:text-link"
    >
      <ArrowLeft className="size-4" /> Chi tiết hóa đơn
    </Link>
  );
  if (!d.permissions.canPay)
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        {back}
        <div className="surface-card p-8 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" />
          <h1 className="mt-3 text-2xl font-black">
            {d.remainingAmount > 0
              ? "Chưa thể thanh toán ở thời điểm này"
              : "Hóa đơn đã được thanh toán đủ"}
          </h1>
          {d.remainingAmount > 0 && (
            <p className="mt-2 text-muted-foreground">
              Thanh toán mở từ {date(d.paymentAvailableFrom ?? d.issueDate)} đến
              hạn {date(d.dueDate)}.
            </p>
          )}
        </div>
      </main>
    );

  const bank = d.paymentMethods.find((x) => x.code === "BANK_TRANSFER");
  const options: Option[] = [];
  if (bank)
    options.push({
      code: "BANK_TRANSFER",
      title: "Chuyển khoản / VietQR",
      hint: "Quét mã bằng app ngân hàng, miễn phí",
      icon: Landmark,
      badge: "Khuyên dùng",
    });
  for (const g of gateways.data ?? [])
    options.push(
      g.provider === "VNPAY"
        ? {
            code: "VNPAY",
            title: "VNPay",
            hint: "Thẻ ATM, thẻ quốc tế, ví VNPay",
            icon: CreditCard,
            environment: g.environment,
            badge: g.environment === "TEST" ? "Thử nghiệm" : undefined,
          }
        : g.provider === "MOMO"
          ? {
              code: "MOMO",
              title: "Ví MoMo",
              hint: "Thanh toán bằng app MoMo",
              icon: Wallet,
              environment: g.environment,
              badge: g.environment === "TEST" ? "Thử nghiệm" : undefined,
            }
          : {
              code: "SIMULATED",
              title: MOMO_MOCK_LABEL,
              hint: "Chỉ để trình diễn, không thu tiền",
              icon: Wallet,
              environment: g.environment,
              badge: "Demo",
            },
    );
  if (d.paymentMethods.some((x) => x.code === "CASH"))
    options.push({
      code: "CASH",
      title: "Tiền mặt",
      hint: "Trả trực tiếp cho chủ nhà hoặc quản lý",
      icon: Banknote,
    });

  // Mặc định chọn cách đang dở dang (giao dịch online chờ, phiên chuyển khoản), sau đó là chuyển khoản.
  const resume =
    pendingGateway.data?.status === "PENDING"
      ? pendingGateway.data.provider
      : active.data?.paymentMethod;
  const selected =
    picked ??
    (options.some((o) => o.code === resume) ? resume : options[0]?.code);
  const option = options.find((o) => o.code === selected);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      {back}

      <section className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-sm text-muted-foreground">
            Hóa đơn {d.invoiceCode} · kỳ {d.billingPeriod}
            {d.room?.name ? ` · ${d.room.name}` : ""}
          </p>
          <h1 className="mt-1 text-3xl font-black sm:text-4xl">
            {money(d.remainingAmount)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Số tiền cần thanh toán
            {d.paidAmount > 0 ? ` (đã trả ${money(d.paidAmount)})` : ""}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-sm text-muted-foreground">Hạn thanh toán</p>
          <p className="text-lg font-bold">{date(d.dueDate)}</p>
          {d.status === "OVERDUE" && (
            <span className="mt-1 inline-block rounded-full bg-danger-muted px-3 py-1 text-xs font-semibold text-danger">
              Đã quá hạn
            </span>
          )}
        </div>
      </section>

      {!options.length ? (
        <p className="rounded-xl bg-warning-muted p-4 text-warning">
          Chủ nhà chưa bật cách thanh toán nào. Vui lòng liên hệ chủ nhà hoặc
          quản lý.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <section aria-label="Chọn cách thanh toán" className="space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              Chọn cách thanh toán
            </h2>
            <div role="radiogroup" className="grid gap-2">
              {options.map((o) => {
                const Icon = o.icon;
                const on = o.code === selected;
                return (
                  <button
                    key={o.code}
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(o.code)}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${on ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted"}`}
                  >
                    <span
                      className={`grid size-10 shrink-0 place-items-center rounded-lg ${on ? "bg-primary text-white" : "bg-muted text-link"}`}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">
                        {o.title}
                        {o.badge && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {o.badge}
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {o.hint}
                      </span>
                    </span>
                    {on && <Check className="size-5 shrink-0 text-link" />}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="surface-card min-w-0 p-5 sm:p-6">
            {option && (
              <h2 className="mb-4 text-xl font-bold">{option.title}</h2>
            )}
            {selected === "BANK_TRANSFER" && bank && (
              <BankTransfer
                invoiceId={invoiceId}
                method={bank}
                amount={d.remainingAmount}
              />
            )}
            {selected === "CASH" && (
              <div className="space-y-2 text-sm">
                <p>
                  Thanh toán <b>{money(d.remainingAmount)}</b> trực tiếp cho chủ
                  nhà hoặc quản lý.
                </p>
                <p className="text-muted-foreground">
                  Khi nhận tiền, chủ nhà sẽ xác nhận trên hệ thống và bạn nhận
                  được biên nhận trong mục Thanh toán.
                </p>
              </div>
            )}
            {option && ["VNPAY", "MOMO", "SIMULATED"].includes(option.code) && (
              <GatewayCheckout
                key={option.code}
                invoiceId={invoiceId}
                provider={option.code}
                environment={option.environment ?? "TEST"}
              />
            )}
          </section>
        </div>
      )}
    </main>
  );
}

/** Chuyển khoản: tạo mã chuyển khoản (phiên) → QR + thông tin có nút sao chép → gửi minh chứng (thu gọn). */
function BankTransfer({
  invoiceId,
  method,
  amount,
}: {
  invoiceId: number;
  method: PaymentMethod;
  amount: number;
}) {
  const { user } = useAuth();
  const active = useActivePaymentSession(
    user?.activeRole === "TENANT",
    invoiceId,
  );
  const actions = useInvoiceActions(invoiceId);
  const key = useRef<string | null>(null);
  const [error, setError] = useState("");
  const session =
    active.data?.paymentMethod === "BANK_TRANSFER" ? active.data : undefined;

  async function create() {
    setError("");
    try {
      key.current ??=
        globalThis.crypto?.randomUUID?.() ??
        `tenant-payment-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await actions.session.mutateAsync({
        amount,
        paymentMethod: "BANK_TRANSFER",
        idempotencyKey: key.current,
      });
      key.current = null;
      await active.refetch();
    } catch (failure) {
      setError(apiErrorMessage(failure, "Không tạo được mã chuyển khoản."));
    }
  }

  if (!session)
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Chuyển vào tài khoản {method.bankName} · {method.accountNumber} (
          {method.accountName}). Hệ thống tạo mã QR có sẵn đúng số tiền và nội
          dung để chủ nhà đối soát nhanh.
        </p>
        <button
          disabled={actions.session.isPending}
          onClick={() => void create()}
          className="min-h-12 rounded-xl bg-primary px-6 font-bold text-white hover:bg-primary-hover disabled:opacity-50"
        >
          Tạo mã chuyển khoản
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    );

  if (session.status === "PROOF_SUBMITTED")
    return (
      <div className="rounded-xl bg-warning-muted p-4 text-sm text-warning">
        Bạn đã gửi minh chứng chuyển khoản. Chủ nhà sẽ đối soát rồi xác nhận —
        vui lòng không chuyển thêm tiền.
      </div>
    );

  const content = session.transferContent ?? "";
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
        <VietQrPanel invoiceId={invoiceId} sessionId={session.id} />
        <dl className="divide-y divide-border rounded-xl border border-border">
          <Row label="Ngân hàng" value={method.bankName ?? ""} />
          <Row label="Chủ tài khoản" value={method.accountName ?? ""} />
          <Row label="Số tài khoản" value={method.accountNumber ?? ""} copy />
          <Row
            label="Số tiền"
            value={money(session.amount)}
            copyValue={String(session.amount)}
          />
          <Row label="Nội dung" value={content} copy strong />
        </dl>
      </div>
      <p className="text-xs text-muted-foreground">
        Ghi <b>đúng nội dung</b> để chủ nhà nhận ra khoản của bạn. Mã hết hạn
        lúc {new Date(session.expiresAt).toLocaleString("vi-VN")}. Hóa đơn chỉ
        chuyển “Đã thanh toán” sau khi chủ nhà xác nhận đã nhận tiền.
      </p>
      {session.status === "AWAITING_TRANSFER" && (
        <ProofForm
          invoiceId={invoiceId}
          sessionId={session.id}
          amount={session.amount}
        />
      )}
    </div>
  );
}

function Row({
  label,
  value,
  copy,
  copyValue,
  strong,
}: {
  label: string;
  value: string;
  copy?: boolean;
  copyValue?: string;
  strong?: boolean;
}) {
  const [done, setDone] = useState(false);
  const canCopy = copy || copyValue !== undefined;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`flex min-w-0 items-center gap-2 text-right ${strong ? "font-black text-link" : "font-semibold"}`}
      >
        <span className="break-all">{value}</span>
        {canCopy && (
          <button
            type="button"
            aria-label={`Sao chép ${label.toLowerCase()}`}
            onClick={() => {
              void navigator.clipboard.writeText(copyValue ?? value);
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            }}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-link"
          >
            {done ? (
              <Check className="size-4 text-success" />
            ) : (
              <Copy className="size-4" />
            )}
          </button>
        )}
      </dd>
    </div>
  );
}

/** Gửi ảnh biên lai sau khi đã chuyển khoản — thu gọn mặc định để trang không rối. */
function ProofForm({
  invoiceId,
  sessionId,
  amount,
}: {
  invoiceId: number;
  sessionId: number;
  amount: number;
}) {
  const actions = useInvoiceActions(invoiceId);
  const { user } = useAuth();
  const active = useActivePaymentSession(
    user?.activeRole === "TENANT",
    invoiceId,
  );
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [at, setAt] = useState(nowLocal());
  const [bankName, setBankName] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");

  async function submit() {
    if (!file || !at || !reference.trim()) return;
    setMessage("");
    try {
      await actions.proof.mutateAsync({
        sessionId,
        amount,
        transferredAt: at,
        bankName,
        transactionReference: reference,
        note,
        file,
      });
      setFile(undefined);
      await active.refetch();
    } catch (failure) {
      setMessage(apiErrorMessage(failure, "Không gửi được minh chứng."));
    }
  }

  return (
    <div className="rounded-xl border border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left font-semibold"
      >
        Đã chuyển khoản xong? Gửi ảnh biên lai để chủ nhà xác nhận nhanh hơn
        <ChevronDown
          className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="space-y-4 border-t border-border p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Mã giao dịch ngân hàng *"
              value={reference}
              onChange={setReference}
            />
            <Field
              label="Thời gian chuyển"
              type="datetime-local"
              value={at}
              onChange={setAt}
            />
            <Field
              label="Chuyển từ ngân hàng"
              value={bankName}
              onChange={setBankName}
            />
            <Field label="Ghi chú" value={note} onChange={setNote} />
          </div>
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-input bg-muted p-4 text-sm text-link">
            <Upload className="size-5" />
            <span className="min-w-0 break-all">
              {file?.name ??
                "Chọn ảnh biên lai (JPG, PNG, WEBP, PDF — tối đa 5 MB)"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && f.size <= 5 * 1024 * 1024) setFile(f);
                else if (f) setMessage("Tệp không được vượt quá 5 MB.");
              }}
            />
          </label>
          {message && <p className="text-sm text-danger">{message}</p>}
          <button
            disabled={
              !file || !at || !reference.trim() || actions.proof.isPending
            }
            onClick={() => void submit()}
            className="min-h-11 rounded-xl bg-primary px-5 font-bold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            Gửi minh chứng
          </button>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  type = "text",
  value,
  onChange,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="text-sm font-semibold">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block min-h-11 w-full rounded-xl border border-input bg-card px-3 font-normal"
      />
    </label>
  );
}
