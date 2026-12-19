"use client";

import { useRef, useState } from "react";
import { HardHat } from "lucide-react";
import { apiErrorMessage } from "@/lib/api-error";
import {
  maintenanceAssignmentPayload,
  maintenanceDateTimeInput,
  maintenanceScheduleDefaults,
  type MaintenanceAssignmentForm,
} from "@/lib/maintenance-workflow";
import type {
  MaintenanceDetail,
  MaintenanceOption,
  MaintenanceRow,
} from "@/types/admin-maintenance";
import { maintenanceStyles } from "./maintenance-styles";

export function MaintenanceAssignment({
  request,
  technicians,
  loading,
  failed,
  retry,
  submit,
}: {
  request: MaintenanceRow;
  technicians: MaintenanceOption[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  submit: (
    payload: ReturnType<typeof maintenanceAssignmentPayload>,
  ) => Promise<MaintenanceDetail>;
}) {
  const [form, setForm] = useState<MaintenanceAssignmentForm>(() => ({
    technicianId: request.assignee ? String(request.assignee.id) : "",
    ...maintenanceScheduleDefaults(),
    note: "",
  }));
  const [version, setVersion] = useState(request.version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const stale = version !== request.version;
  const unavailable = loading || failed || !technicians.length || stale;
  return (
    <section id="maintenance-assignment" className="surface-card p-5 sm:p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-black">
        <HardHat className="size-5" />
        Phân công nhân viên kỹ thuật
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Chỉ hiển thị kỹ thuật viên đang hoạt động, có quyền xử lý tại khu trọ
        này.
        {["SUBMITTED", "RECEIVED", "NEW"].includes(request.status) &&
          " Yêu cầu sẽ được tiếp nhận trước khi phân công trong cùng giao dịch."}
      </p>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending.current || unavailable) return;
          setError("");
          setNotice("");
          let payload: ReturnType<typeof maintenanceAssignmentPayload>;
          try {
            payload = maintenanceAssignmentPayload(form, technicians, version);
          } catch (reason) {
            setError(
              reason instanceof Error
                ? reason.message
                : "Thông tin phân công không hợp lệ.",
            );
            return;
          }
          pending.current = true;
          setBusy(true);
          try {
            const updated = await submit(payload);
            setVersion(updated.request.version);
            setForm((previous) => ({ ...previous, note: "" }));
            setNotice("Đã phân công và cập nhật lịch xử lý cho kỹ thuật viên.");
          } catch (reason) {
            setError(
              apiErrorMessage(
                reason,
                "Không thể phân công. Vui lòng kiểm tra lại dữ liệu.",
              ),
            );
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-semibold">
          Nhân viên kỹ thuật
          <select
            required
            value={form.technicianId}
            disabled={busy || unavailable}
            className={`${maintenanceStyles.input} mt-1`}
            onChange={(event) =>
              setForm({ ...form, technicianId: event.target.value })
            }
          >
            <option value="">Chọn nhân viên kỹ thuật</option>
            {technicians.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
        {loading && (
          <p role="status" className="text-sm text-muted-foreground">
            Đang tải nhân viên kỹ thuật…
          </p>
        )}
        {failed && (
          <button type="button" onClick={retry} className="text-sm text-danger">
            Không tải được nhân viên. Thử lại
          </button>
        )}
        {!loading && !failed && !technicians.length && (
          <p className="text-sm text-muted-foreground">
            Chưa có kỹ thuật viên phù hợp. Cần cấp quyền khu trọ và quyền xử lý
            cho nhân viên đang hoạt động.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            Ngày giờ xử lý dự kiến
            <input
              required
              type="datetime-local"
              min={maintenanceDateTimeInput(new Date())}
              value={form.plannedStart}
              disabled={busy}
              className={`${maintenanceStyles.input} mt-1`}
              onChange={(event) =>
                setForm({ ...form, plannedStart: event.target.value })
              }
            />
          </label>
          <label className="block text-sm font-semibold">
            Kết thúc dự kiến
            <input
              required
              type="datetime-local"
              min={form.plannedStart}
              value={form.plannedEnd}
              disabled={busy}
              className={`${maintenanceStyles.input} mt-1`}
              onChange={(event) =>
                setForm({ ...form, plannedEnd: event.target.value })
              }
            />
          </label>
        </div>
        <label className="block text-sm font-semibold">
          Ghi chú phân công
          <textarea
            maxLength={1000}
            rows={3}
            value={form.note}
            disabled={busy}
            className={`${maintenanceStyles.input} mt-1`}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
          />
        </label>
        {stale && (
          <p role="alert" className="text-sm text-warning">
            Yêu cầu đã được cập nhật. Kiểm tra người phụ trách và trạng thái
            trước khi{" "}
            <button
              type="button"
              className="underline"
              disabled={busy}
              onClick={() => setVersion(request.version)}
            >
              tải lại phiên bản phân công
            </button>
            .
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-success">
            {notice}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || unavailable}
          className={maintenanceStyles.primary}
        >
          {busy ? "Đang phân công…" : "Xác nhận phân công"}
        </button>
      </form>
    </section>
  );
}
