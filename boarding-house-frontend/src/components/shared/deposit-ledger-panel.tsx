"use client";
import { CurrencyInput } from "@/components/ui/number-input";
import { DepositTransferPanel } from "./deposit-transfer-panel";

import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useDepositAccounts,
  useDepositDetail,
  useDepositActions,
} from "@/hooks/use-deposit-ledger";
import {
  depositVietnamNow,
  DEPOSIT_CONSENT,
} from "@/services/deposit-ledger.service";
import {
  HandoverEvidenceInput,
  EvidenceGalleryDisclosure,
} from "./handover-evidence";
import type { DepositEvidenceFile } from "@/services/deposit-evidence.service";
import { useAuth } from "@/providers/auth-provider";
import { apiErrorMessage } from "@/lib/api-error";
import { formatCurrency, formatDate } from "@/lib/format";

const input = "rounded-xl border border-border bg-card px-3 py-2 text-sm";
const labels: Record<string, string> = {
  COLLECT: "Thực thu",
  TRANSFER_IN: "Nhận điều chuyển",
  TRANSFER_OUT: "Chuyển sang hợp đồng",
  DEDUCT: "Bù trừ công nợ",
  FORFEIT: "Giữ lại theo thỏa thuận",
  REFUND: "Thực hoàn",
  REQUESTED: "Chờ duyệt",
  APPROVED: "Đã duyệt, chờ chi",
  PARTIAL: "Đã hoàn một phần",
  PAID: "Đã hoàn đủ",
  NEEDS_REVIEW: "Cần đối soát",
  VERIFIED: "Đã đối soát",
};

export function DepositLedgerPanel({
  portal,
  contractId,
  propertyId,
  propertyIds,
  depositId,
  writeAllowed,
  approvalAllowed,
}: {
  portal: "admin" | "accountant" | "tenant";
  contractId?: number;
  propertyId?: number;
  propertyIds?: number[];
  depositId?: number;
  writeAllowed?: boolean;
  approvalAllowed?: boolean;
}) {
  const base = `/${portal}/deposit-ledger`;
  const { user } = useAuth();
  const client = useQueryClient();
  const mutation = useDepositActions();
  const [pictures, setPictures] = useState<DepositEvidenceFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState("");
  const consent = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<number>();
  const [view, setView] = useState("all");
  const [search, setSearch] = useState("");
  const [historyPage, setHistoryPage] = useState(0);
  const inFlight = useRef(false);
  const [action, setAction] = useState<{
    kind: "collect" | "refund" | "pay" | "amend" | "transfer";
    refundId?: number;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");
  const list = useDepositAccounts(base, search);
  const rows = (list.data ?? []).filter(
    (r) =>
      (!contractId || Number(r.contract_id) === contractId) &&
      (!propertyId || Number(r.property_id) === propertyId) &&
      (!propertyIds || propertyIds.includes(Number(r.property_id))) &&
      (view === "all" ||
        view === "history" ||
        (view === "booking" && !r.contract_id && !!r.booking_id) ||
        (view === "contract" && !!r.contract_id) ||
        (view === "supplement" && Number(r.remaining_deposit_due) > 0) ||
        (view === "refund" && Number(r.refund_due) > 0) ||
        (view === "refunded" && Number(r.refunded_amount) > 0)),
  );
  const id = rows.some((r) => Number(r.id) === selected)
    ? selected
    : rows.some((r) => Number(r.id) === depositId)
      ? depositId
      : rows[0]
        ? Number(rows[0].id)
        : undefined;
  const current = rows.find((r) => Number(r.id) === id);
  const detail = useDepositDetail(base, id, search, historyPage);
  const canWrite =
    portal !== "tenant" &&
    writeAllowed !== false &&
    detail.data?.can_write === true;
  const canApprove =
    approvalAllowed !== false &&
    (user?.activeRole === "OWNER" || user?.activeRole === "MANAGER");
  const canApproveRefund =
    approvalAllowed !== false &&
    (detail.data?.can_approve_refund != null
      ? Number(detail.data.can_approve_refund) === 1
      : canApprove);
  function beginAction(next: NonNullable<typeof action>) {
    if (busy || uploading) return;
    setPictures([]);
    key.current = "";
    setAction(next);
  }
  async function perform(path: string, payload?: unknown, idempotent = false) {
    if (inFlight.current || uploading) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await mutation.mutateAsync({
        path: `${base}/${id}/${path}`,
        body: payload,
        key: idempotent ? key.current : undefined,
      });
      setSuccess("Đã cập nhật sổ tiền cọc.");
      setPictures([]);
      setAction(undefined);
      key.current = "";
      await client.invalidateQueries();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "");
    if (action?.kind === "refund")
      return perform("refunds", {
        amount: Number(value("amount")),
        retainedAmount: Number(value("retained") || 0),
        reason: value("reason"),
      });
    if (action?.kind === "amend")
      return perform("requirement", {
        amount: Number(value("amount")),
        amendment: value("evidence"),
        reason: value("reason"),
      });
    if (
      (action?.kind === "collect" || action?.kind === "pay") &&
      (uploading || !pictures.length || !data.has("reconciled"))
    ) {
      setError("Cần ảnh minh chứng và xác nhận đã kiểm tra thực tế.");
      return;
    }
    key.current ||= crypto.randomUUID();
    if (action?.kind === "transfer")
      return perform(
        "transfers",
        {
          targetDepositId: Number(value("target")),
          amount: Number(value("amount")),
          amendment: value("evidence"),
          reason: value("reason"),
        },
        true,
      );
    return perform(
      action?.kind === "pay"
        ? `refunds/${action.refundId}/payments`
        : "collections",
      {
        amount: Number(value("amount")),
        method: value("method"),
        occurredAt: value("at"),
        reference: value("reference") || null,
        evidence: value("evidence"),
        reason: value("reason"),
        reconciled: data.has("reconciled"),
        evidenceIds: pictures.map((f) => f.id),
      },
      true,
    );
  }
  return (
    <section
      id={`deposit-ledger-${contractId}`}
      className="space-y-4 surface-card p-5 sm:p-6 "
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Sổ tiền giữ chỗ và tiền cọc</h2>
        <button
          className={input}
          onClick={() =>
            void client.invalidateQueries({ queryKey: ["deposit-ledger"] })
          }
        >
          Tải lại
        </button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Loại sổ cọc">
        {[
          ["all", "Tất cả"],
          ["booking", "Tiền giữ phòng"],
          ["contract", "Cọc hợp đồng"],
          ["supplement", "Chờ bổ sung"],
          ["refund", "Chờ hoàn"],
          ["refunded", "Đã hoàn"],
          ["history", "Lịch sử giao dịch"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={view === key}
            className={`${input} ${view === key ? "bg-accent text-link" : ""}`}
            onClick={() => {
              setView(key);
              setSelected(undefined);
              setAction(undefined);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <input
        aria-label="Tìm sổ cọc"
        placeholder="Tìm mã phiếu thu/chi, hợp đồng, giữ phòng hoặc mã tham chiếu"
        className={`${input} w-full`}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setHistoryPage(0);
        }}
      />
      {success && (
        <p role="status" className="text-sm text-success">
          {success}
        </p>
      )}
      {(list.isError || detail.isError || error) && (
        <p role="alert" className="text-sm text-danger">
          {error || apiErrorMessage(list.error || detail.error)}
        </p>
      )}
      {list.isLoading ? (
        <p>Đang tải sổ cọc...</p>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">
          Chưa có sổ cọc trong phạm vi này.
        </p>
      ) : (
        <>
          <select
            aria-label="Chọn sổ cọc"
            className={`${input} w-full`}
            value={id}
            onChange={(e) => {
              setSelected(Number(e.target.value));
              setHistoryPage(0);
              setAction(undefined);
              setError("");
            }}
          >
            {rows.map((r) => (
              <option key={String(r.id)} value={Number(r.id)}>
                {r.booking_code
                  ? `Giữ chỗ ${r.booking_code}`
                  : `Hợp đồng ${r.contract_code}`}{" "}
                ·{" "}
                {labels[String(r.reconciliation_status)] ??
                  r.reconciliation_status}
              </option>
            ))}
          </select>
          {detail.data && (
            <p className="text-sm">
              Nghĩa vụ cọc:{" "}
              {detail.data.collection_status === "FULL"
                ? "Thu đủ"
                : detail.data.collection_status === "PARTIAL"
                  ? "Thu một phần"
                  : "Chưa thu"}
            </p>
          )}
          {current && (
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              {[
                ["Theo thỏa thuận", current.required_amount],
                ["Đã nhận hợp lệ", current.received_amount],
                ["Thu trực tiếp", current.collected_amount],
                ["Nhận điều chuyển nội bộ", current.transferred_amount],
                ["Còn thiếu", current.remaining_deposit_due],
                ["Đang giữ", current.balance_amount],
                ["Chờ hoàn (chưa thực chi)", current.refund_due],
                ["Đã hoàn thực tế", current.refunded_amount],
                ["Đã khấu trừ / giữ lại", current.deducted_amount],
              ].map(([label, amount]) => (
                <p key={String(label)} className="rounded-xl bg-muted p-3">
                  {label}
                  <strong className="mt-1 block">
                    {formatCurrency(Number(amount))}
                  </strong>
                </p>
              ))}
            </div>
          )}
          {current?.reconciliation_status !== "VERIFIED" && (
            <p className="text-sm text-warning">
              Dữ liệu lịch sử cần đối soát chứng từ; số dư chưa được xác nhận.
              Hệ thống chặn ghi sổ mới trên hồ sơ này.
            </p>
          )}
          {detail.data && id && (
            <DepositTransferPanel
              key={id}
              portal={portal}
              id={id}
              canReview={canWrite}
              ready={detail.data.collection_ready !== false}
              remaining={Number(current?.remaining_deposit_due || 0)}
            />
          )}
          {canWrite && current?.reconciliation_status === "VERIFIED" && (
            <div className="flex flex-wrap gap-2">
              <button
                disabled={
                  busy || uploading || detail.data?.collection_ready === false
                }
                className={input}
                onClick={() => {
                  key.current = "";
                  setPictures([]);
                  beginAction({ kind: "collect" });
                }}
              >
                Ghi nhận thực thu
              </button>
              <button
                disabled={busy || uploading}
                className={input}
                onClick={() => beginAction({ kind: "refund" })}
              >
                Đề nghị hoàn / xử lý giữ chỗ
              </button>
              {canApprove && current.contract_id && (
                <>
                  <button
                    disabled={busy || uploading}
                    className={input}
                    onClick={() => beginAction({ kind: "amend" })}
                  >
                    Điều chỉnh cọc theo phụ lục
                  </button>
                  <button
                    disabled={busy || uploading}
                    className={input}
                    onClick={() => {
                      key.current = "";
                      beginAction({ kind: "transfer" });
                    }}
                  >
                    Chuyển sang hợp đồng khác
                  </button>
                  <button
                    disabled={busy || uploading}
                    className={input}
                    onClick={() => void perform("close-checkout")}
                  >
                    Đóng hồ sơ trả phòng
                  </button>
                </>
              )}
            </div>
          )}
          {action && (
            <form
              key={`${id}-${action.kind}-${action.refundId ?? ""}`}
              onSubmit={submit}
              onChange={(e) => {
                key.current = "";
                if (
                  consent.current &&
                  !consent.current.contains(e.target as Node)
                )
                  consent.current.checked = false;
              }}
              className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"
            >
              <label className="text-sm">
                Số tiền
                <CurrencyInput
                  className={`${input} mt-1 w-full`}
                  name="amount"
                  type="number"
                  min={
                    action.kind === "refund" || action.kind === "amend"
                      ? "0"
                      : "0.01"
                  }
                  step="0.01"
                  required
                />
              </label>
              {action.kind === "refund" && current?.booking_id && (
                <label className="text-sm">
                  Giữ lại theo thỏa thuận
                  <CurrencyInput
                    className={`${input} mt-1 w-full`}
                    name="retained"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="0"
                  />
                </label>
              )}
              {action.kind === "transfer" && (
                <label className="text-sm">
                  Sổ cọc hợp đồng nhận
                  <select
                    className={`${input} mt-1 w-full`}
                    name="target"
                    required
                  >
                    <option value="">Chọn hợp đồng nhận</option>
                    {rows
                      .filter(
                        (r) =>
                          r.contract_id &&
                          Number(r.id) !== id &&
                          Number(r.tenant_id) === Number(current?.tenant_id),
                      )
                      .map((r) => (
                        <option key={String(r.id)} value={Number(r.id)}>
                          {r.contract_code}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {(action.kind === "collect" || action.kind === "pay") && (
                <>
                  <select
                    aria-label="Phương thức"
                    className={input}
                    name="method"
                  >
                    <option value="CASH">Tiền mặt</option>
                    <option value="BANK_TRANSFER">Chuyển khoản</option>
                  </select>
                  <label className="text-sm">
                    Thời gian thực thu / chi
                    <input
                      className={`${input} mt-1 w-full`}
                      type="datetime-local"
                      step="1"
                      defaultValue={depositVietnamNow()}
                      name="at"
                      required
                    />
                  </label>
                  <input
                    className={input}
                    name="reference"
                    placeholder="Mã chuyển khoản / phiếu giấy (không bắt buộc)"
                    maxLength={100}
                  />
                  <label className="text-sm">
                    <input
                      ref={consent}
                      name="reconciled"
                      type="checkbox"
                      required
                    />{" "}
                    {DEPOSIT_CONSENT}
                  </label>
                </>
              )}
              {(action.kind === "amend" || action.kind === "transfer") && (
                <input
                  className={input}
                  name="evidence"
                  placeholder={
                    action.kind === "amend" || action.kind === "transfer"
                      ? "Mã / đường dẫn phụ lục"
                      : "Mã / đường dẫn chứng từ thực thu, thực chi"
                  }
                  maxLength={500}
                  required
                />
              )}
              {(action.kind === "collect" || action.kind === "pay") && id && (
                <div className="sm:col-span-2 space-y-2">
                  <p className="text-sm">
                    Mã phiếu (thời gian Việt Nam)
                    <input
                      readOnly
                      className={input + " w-full"}
                      value="Cấp khi xác nhận thành công"
                    />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Tiền mặt: đính kèm phiếu giấy. Chuyển khoản: đính kèm ảnh
                    giao dịch; mã ngân hàng không bắt buộc.
                  </p>
                  <HandoverEvidenceInput
                    kind="deposit"
                    contract={id}
                    files={pictures}
                    disabled={busy || uploading}
                    onBusyChange={setUploading}
                    onChange={(files) => {
                      setPictures(files);
                      key.current = "";
                      if (consent.current) consent.current.checked = false;
                    }}
                  />
                </div>
              )}
              <input
                className={input}
                name="reason"
                placeholder="Lý do / căn cứ thỏa thuận"
                required={action.kind !== "collect" && action.kind !== "pay"}
                maxLength={1000}
              />
              <div className="flex gap-2">
                <button disabled={busy || uploading} className={input}>
                  {busy
                    ? "Đang ghi sổ..."
                    : action.kind === "collect"
                      ? "Xác nhận đã thu tiền"
                      : action.kind === "pay"
                        ? "Xác nhận thực chi"
                        : "Xác nhận"}
                </button>
                <button
                  type="button"
                  disabled={busy || uploading}
                  className={input}
                  onClick={() => setAction(undefined)}
                >
                  Hủy
                </button>
              </div>
            </form>
          )}
          {detail.data?.refunds.map((r) => (
            <div
              key={String(r.id)}
              className="flex flex-wrap items-center gap-3 rounded-xl bg-warning-muted p-3 text-sm"
            >
              <span>
                Đề nghị #{r.id}: {formatCurrency(Number(r.amount))} · Đã chi{" "}
                {formatCurrency(Number(r.paid_amount))} · Giữ lại{" "}
                {formatCurrency(Number(r.retained_amount))} ·{" "}
                {labels[String(r.status)] ?? r.status}
              </span>
              <span>{r.reason}</span>
              {canApproveRefund && r.status === "REQUESTED" && (
                <button
                  disabled={busy || uploading}
                  className={input}
                  onClick={() => void perform(`refunds/${r.id}/approve`)}
                >
                  Duyệt theo căn cứ
                </button>
              )}
              {canWrite &&
                ["APPROVED", "PARTIAL"].includes(String(r.status)) && (
                  <button
                    disabled={busy || uploading}
                    className={input}
                    onClick={() => {
                      key.current = "";
                      beginAction({ kind: "pay", refundId: Number(r.id) });
                    }}
                  >
                    Ghi nhận thực chi
                  </button>
                )}
            </div>
          ))}
          <details>
            <summary className="cursor-pointer text-sm font-semibold">
              Lịch sử giao dịch và chứng từ
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Giao dịch</th>
                    <th>Loại</th>
                    <th>Số tiền</th>
                    <th>Thời gian</th>
                    <th>Chứng từ / căn cứ</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.data?.transactions.map((t) => (
                    <tr key={String(t.id)} className="border-t">
                      <td className="p-2" title={String(t.transaction_code)}>
                        {String(t.transaction_code).startsWith("DCC-")
                          ? String(t.transaction_code).replace(/-(OUT|IN)$/, "")
                          : t.transaction_code}
                      </td>
                      <td>
                        {labels[String(t.transaction_type)] ??
                          t.transaction_type}
                      </td>
                      <td>{formatCurrency(Number(t.amount))}</td>
                      <td>
                        {t.transacted_at &&
                          formatDate(String(t.transacted_at), true)}
                      </td>
                      <td className="min-w-48">
                        <p>{t.reference_code}</p>
                        <p>{t.evidence || t.reason}</p>
                        <p>
                          {t.payment_method === "CASH"
                            ? "Tiền mặt"
                            : t.payment_method === "BANK_TRANSFER"
                              ? "Chuyển khoản"
                              : "Nội bộ"}{" "}
                          · {t.confirmer_name} ·{" "}
                          {t.confirmed_at &&
                            formatDate(String(t.confirmed_at), true)}
                        </p>
                        <EvidenceGalleryDisclosure
                          kind="deposit"
                          files={t.images ?? []}
                        />
                      </td>
                      <td>
                        {t.status === "CONFIRMED"
                          ? t.confirmation_mode === "MANUAL"
                            ? "Đã xác nhận thủ công"
                            : "Đã ghi sổ (lịch sử / nội bộ)"
                          : "Cần đối soát"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center gap-3 py-3 text-sm">
                <button
                  type="button"
                  className={input}
                  disabled={historyPage === 0 || detail.isFetching}
                  onClick={() => setHistoryPage(historyPage - 1)}
                >
                  Trước
                </button>
                <span>Trang {historyPage + 1}</span>
                <button
                  type="button"
                  className={input}
                  disabled={
                    !detail.data?.transaction_has_more || detail.isFetching
                  }
                  onClick={() => setHistoryPage(historyPage + 1)}
                >
                  Sau
                </button>
              </div>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
