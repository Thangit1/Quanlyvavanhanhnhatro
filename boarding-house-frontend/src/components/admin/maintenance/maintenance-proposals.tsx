"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  useMaintenanceProposals,
  useReviewMaintenanceProposal,
} from "@/hooks/use-maintenance-proposals";
import {
  operationsLink,
  proposalLabels,
  type MaintenanceProposal,
} from "@/lib/maintenance-proposals";
import { apiErrorMessage } from "@/lib/api-error";
import { formatCurrency, formatDate } from "@/lib/format";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import { maintenanceStyles as styles } from "./maintenance-styles";

export function ProposalDetails({ row }: { row: MaintenanceProposal }) {
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <p className="break-words font-semibold">
        {row.code} · Đề xuất #{row.id} ·{" "}
        {row.room_code ?? "Chưa ghi nhận phòng"}
      </p>
      <p className="break-words">
        {row.requester ?? "Chưa ghi nhận người đề xuất"} ·{" "}
        {row.created_at
          ? formatDate(row.created_at, true)
          : "Chưa ghi nhận thời gian"}
      </p>
      {row.proposal_kind && (
        <p className="text-muted-foreground">
          {proposalLabels[row.proposal_kind] ?? row.proposal_kind}
        </p>
      )}
      {(row.line_items ?? []).map((item, i) => (
        <div key={i} className="rounded-lg bg-muted p-3">
          <p className="break-words font-medium">
            {item.name}
            {item.cost_type &&
              ` · ${proposalLabels[item.cost_type] ?? item.cost_type}`}
          </p>
          <p>
            {item.quantity} {item.unit ?? ""} ×{" "}
            {item.unit_price == null
              ? "Chưa có đơn giá"
              : formatCurrency(item.unit_price)}{" "}
            ·{" "}
            {item.amount == null
              ? "Chưa xác định thành tiền"
              : formatCurrency(item.amount)}
          </p>
          {item.reason && (
            <p className="whitespace-pre-wrap break-words">{item.reason}</p>
          )}
          {!item.cost_type && item.unit_price != null && (
            <p className="text-xs text-muted-foreground">
              Đơn giá tham khảo hiện tại trong kho; phê duyệt vật tư không tạo
              chi phí.
            </p>
          )}
        </div>
      ))}
      {row.amount != null && !row.line_items?.length && (
        <div className="rounded-lg bg-muted p-3">
          <p>
            Nhân công: {formatCurrency(row.labor_cost ?? 0)} · Vật tư:{" "}
            {formatCurrency(row.material_cost ?? 0)}
          </p>
          <p>
            Dịch vụ ngoài: {formatCurrency(row.external_service_cost ?? 0)} ·
            Khác: {formatCurrency(row.other_cost ?? 0)}
          </p>
          <p className="text-xs text-muted-foreground">
            Bản ghi này chỉ lưu tổng theo nhóm, chưa có dòng số lượng/đơn giá
            chi tiết.
          </p>
        </div>
      )}
      {row.note && (
        <p className="whitespace-pre-wrap break-words">{row.note}</p>
      )}
      {row.amount != null && (
        <p className="font-semibold">
          Đề xuất này: {formatCurrency(row.amount)}
        </p>
      )}
      {row.approval_blocker && (
        <p className="text-warning">{row.approval_blocker}</p>
      )}
    </div>
  );
}
function PendingProposals({
  tab,
  taskId,
  propertyId,
}: {
  tab: "costs" | "approvals";
  taskId: number;
  propertyId: number;
}) {
  const [page, setPage] = useState(0);
  const query = useMaintenanceProposals(tab, taskId, propertyId, page);
  const mutation = useReviewMaintenanceProposal();
  const guard = useRef(false);
  const [decision, setDecision] = useState<{
    row: MaintenanceProposal;
    approve: boolean;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function review() {
    if (guard.current || !decision) return;
    if (!reason.trim()) {
      setError("Vui lòng nhập lý do xét duyệt.");
      return;
    }
    guard.current = true;
    setError("");
    setNotice("");
    try {
      await mutation.mutateAsync({
        tab,
        id: decision.row.id,
        version: decision.row.version,
        approve: decision.approve,
        reason: reason.trim(),
      });
      setDecision(null);
      setPage(0);
      setNotice("Đã xét duyệt đề xuất. Chưa ghi nhận thực chi hoặc trừ kho.");
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      guard.current = false;
    }
  }
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {tab === "costs" ? "Chi phí chờ duyệt" : "Vật tư chờ duyệt"} (
          {query.data?.totalElements ?? "…"})
        </h3>
        <Link
          href={operationsLink(tab, taskId)}
          className="text-sm text-link underline"
        >
          Xem tại trang tập trung
        </Link>
      </div>
      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">Đang tải đề xuất…</p>
      ) : query.isError ? (
        <div role="alert" className="text-sm text-danger">
          Không thể tải đề xuất.{" "}
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="underline"
          >
            Thử lại
          </button>
        </div>
      ) : !query.data?.rows.length ? (
        <p className="text-sm text-muted-foreground">
          Không có đề xuất chờ duyệt.
        </p>
      ) : (
        query.data.rows.map((row) => (
          <div
            key={row.id}
            className="space-y-3 rounded-xl border border-border p-4"
          >
            <ProposalDetails row={row} />
            <p className="text-sm">
              Trạng thái: {proposalLabels[row.status] ?? row.status}
            </p>
            {row.can_review && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutation.isPending || row.can_approve === false}
                  className={styles.primary}
                  onClick={() => {
                    setReason("");
                    setError("");
                    setDecision({ row, approve: true });
                  }}
                >
                  Phê duyệt
                </button>
                <button
                  type="button"
                  disabled={mutation.isPending}
                  className={styles.secondary}
                  onClick={() => {
                    setReason("");
                    setError("");
                    setDecision({ row, approve: false });
                  }}
                >
                  Từ chối
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {(query.data?.totalPages ?? 0) > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className={styles.secondary}
          >
            Trước
          </button>
          <span>
            Trang {page + 1}/{query.data?.totalPages}
          </span>
          <button
            disabled={page + 1 >= (query.data?.totalPages ?? 0)}
            onClick={() => setPage((p) => p + 1)}
            className={styles.secondary}
          >
            Sau
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm text-success">
          {notice}
        </p>
      )}
      {decision && (
        <AccountModal
          title={`${decision.approve ? "Xác nhận phê duyệt" : "Từ chối"} đề xuất #${decision.row.id}`}
          onClose={() => {
            if (!mutation.isPending) setDecision(null);
          }}
        >
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void review();
            }}
          >
            <ProposalDetails row={decision.row} />
            <p className="text-sm text-muted-foreground">
              Xác nhận xét duyệt đề xuất này. Thao tác không xác nhận thanh toán
              và không xuất kho.
            </p>
            <label className="block space-y-2 text-sm font-medium">
              <span>Lý do xét duyệt</span>
              <textarea
                disabled={mutation.isPending}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-24 w-full rounded-xl border border-border bg-card p-3"
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={mutation.isPending || !reason.trim()}
                className={styles.primary}
              >
                {mutation.isPending ? "Đang xét duyệt…" : "Xác nhận"}
              </button>
              <button
                type="button"
                disabled={mutation.isPending}
                onClick={() => setDecision(null)}
                className={styles.secondary}
              >
                Hủy
              </button>
            </div>
          </form>
        </AccountModal>
      )}
    </section>
  );
}
export function MaintenanceProposals({
  taskId,
  propertyId,
}: {
  taskId: number;
  propertyId: number;
}) {
  return (
    <section className="surface-card min-w-0 space-y-5 p-5 sm:p-6">
      <h2 className="text-lg font-bold">Phê duyệt vật tư và chi phí</h2>
      <PendingProposals
        tab="approvals"
        taskId={taskId}
        propertyId={propertyId}
      />
      <hr className="border-border" />
      <PendingProposals tab="costs" taskId={taskId} propertyId={propertyId} />
    </section>
  );
}
