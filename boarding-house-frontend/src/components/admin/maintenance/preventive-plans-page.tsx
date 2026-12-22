"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, Plus, Repeat2, Search, Wrench } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  AccountField,
  AccountModal,
} from "@/components/admin/accounts/account-ui";
import {
  LoadingSkeleton,
  Pagination,
  SummaryCard,
} from "@/components/shared/management-ui";
import { FormInput } from "@/components/ui/number-input";
import { useMaintenanceOptions } from "@/hooks/use-admin-maintenance";
import {
  usePreventiveActions,
  usePreventivePlan,
  usePreventivePlans,
} from "@/hooks/use-preventive-maintenance";
import { useManagementProperty } from "@/providers/management-scope";
import { useAuth } from "@/providers/auth-provider";
import { apiErrorMessage } from "@/lib/api-error";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  dateKey,
  frequencyLabels,
  frequencyText,
  planEventLabels,
  planStatusLabels,
} from "@/lib/preventive-maintenance";
import { positiveId } from "@/lib/maintenance-proposals";
import type {
  PlanAction,
  PlanFilters,
  PlanFrequency,
  PlanInput,
  PreventivePlan,
} from "@/types/preventive-maintenance";
import {
  categoryLabel,
  PriorityBadge,
  StatusBadge,
} from "./maintenance-shared";
import { maintenanceStyles as styles } from "./maintenance-styles";

const control =
  "w-full min-w-0 rounded-xl border border-input bg-card px-3 py-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring";
const workTypes = [
  "ELECTRICAL",
  "WATER",
  "INTERNET",
  "AIR_CONDITIONER",
  "WATER_HEATER",
  "DOOR_LOCK",
  "FURNITURE",
  "APPLIANCE",
  "STRUCTURE",
  "LEAKAGE",
  "SANITATION",
  "SECURITY",
  "FIRE_SAFETY",
  "COMMON_AREA",
  "ELEVATOR",
  "OTHER",
];
const priorities: Record<string, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  URGENT: "Khẩn cấp",
};
function Select({
  label,
  value,
  onChange,
  children,
  disabled = false,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <AccountField title={label}>
      <select
        className={control}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        {children}
      </select>
    </AccountField>
  );
}
export function PlanBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status === "ACTIVE" ? "bg-success-muted text-success" : status === "COMPLETED" ? "bg-accent text-link" : "bg-muted text-muted-foreground"}`}
    >
      {planStatusLabels[status] ?? "Chưa xác định"}
    </span>
  );
}

export function PreventivePlansPage() {
  const params = useSearchParams(),
    { user } = useAuth();
  const [propertyId, setPropertyId] = useManagementProperty(
    positiveId(params.get("propertyId")),
  );
  const [filters, setFilters] = useState<Omit<PlanFilters, "propertyId">>({
    page: 0,
    size: 20,
  });
  const [previous, setPrevious] = useState(propertyId);
  if (previous !== propertyId) {
    setPrevious(propertyId);
    setFilters({ page: 0, size: 20 });
  }
  const query = usePreventivePlans({ ...filters, propertyId }),
    options = useMaintenanceOptions(propertyId),
    actions = usePreventiveActions();
  const [editor, setEditor] = useState<PreventivePlan | null | undefined>(
    params.get("create") === "1" ? null : undefined,
  );
  const [selected, setSelected] = useState<number | undefined>(
    positiveId(params.get("planId")),
  );
  const [action, setAction] = useState<{
    plan: PreventivePlan;
    type: PlanAction;
  }>();
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [taskId, setTaskId] = useState<number>();
  const canWrite =
    user?.activeRole === "OWNER" || user?.activeRole === "MANAGER";
  const rooms =
    options.data?.rooms.filter(
      (x) => !propertyId || x.parentId === propertyId,
    ) ?? [];
  const assets =
    options.data?.assets.filter(
      (a) =>
        rooms.some((r) => r.id === a.parentId) &&
        (!filters.roomId || a.parentId === filters.roomId),
    ) ?? [];
  const filter = (value: Partial<PlanFilters>) =>
    setFilters((f) => ({ ...f, ...value, page: 0 }));
  const perform = async (p: PreventivePlan) => {
    setError("");
    setNotice("");
    try {
      const r = await actions.generate.mutateAsync(p.id);
      setNotice(
        r.created
          ? "Đã tạo công việc của kỳ bảo trì. Chi phí vẫn chỉ là dự kiến."
          : "Kỳ bảo trì này đã có công việc, không tạo thêm bản trùng.",
      );
      setTaskId(r.taskId);
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  };
  return (
    <AdminShell
      title="Bảo trì định kỳ"
      subtitle="Lập kế hoạch, theo dõi từng kỳ và nghiệm thu trên quy trình bảo trì chung."
      readOnly
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Kế hoạch bảo trì định kỳ</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Chỉ phát sinh thực chi qua quy trình vật tư và chi phí đã được
              kiểm soát.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className={styles.secondary} href="/admin/maintenance">
              Sửa chữa và bảo trì
            </Link>
            <Link
              className={styles.secondary}
              href="/admin/maintenance/calendar"
            >
              <CalendarDays className="size-4" />
              Lịch bảo trì
            </Link>
            {canWrite && (
              <button
                className={styles.primary}
                onClick={() => setEditor(null)}
              >
                <Plus className="size-4" />
                Tạo kế hoạch
              </button>
            )}
          </div>
        </div>
        {notice && (
          <div
            role="status"
            className="rounded-xl bg-success-muted p-4 text-success"
          >
            {notice}{" "}
            {taskId && (
              <Link
                className="font-bold underline"
                href={`/admin/maintenance/${taskId}`}
              >
                Mở công việc
              </Link>
            )}
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-muted p-4 text-danger"
          >
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          {(
            [
              ["Tổng kế hoạch", query.data?.summary.total],
              ["Sắp đến hạn", query.data?.summary.upcoming],
              ["Quá hạn", query.data?.summary.overdue],
              ["Đã kết thúc", query.data?.summary.completed],
              ["Công việc đã nghiệm thu", query.data?.summary.completedJobs],
            ] as const
          ).map(([label, value]) => (
            <SummaryCard key={label} label={label} value={value ?? "—"} />
          ))}
        </div>
        <div className="surface-card grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
          <AccountField title="Tìm kế hoạch, thiết bị hoặc phòng">
            <div className="relative">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
              <input
                className={`${control} pl-9`}
                maxLength={200}
                value={filters.keyword ?? ""}
                onChange={(e) =>
                  filter({ keyword: e.target.value || undefined })
                }
                placeholder="Nhập tên kế hoạch hoặc thiết bị"
              />
            </div>
          </AccountField>
          <Select
            label="Nhà trọ"
            value={propertyId ?? ""}
            onChange={(v) => setPropertyId(positiveId(v))}
          >
            <option value="">Tất cả nhà trọ</option>
            {options.data?.properties.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Phòng / khu vực"
            value={filters.roomId ?? ""}
            onChange={(v) =>
              filter({ roomId: positiveId(v), assetId: undefined })
            }
          >
            <option value="">Tất cả vị trí</option>
            {rooms.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Thiết bị"
            value={filters.assetId ?? ""}
            onChange={(v) => filter({ assetId: positiveId(v) })}
          >
            <option value="">Tất cả thiết bị</option>
            {assets.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Nhân viên kỹ thuật"
            value={filters.assigneeId ?? ""}
            onChange={(v) => filter({ assigneeId: positiveId(v) })}
          >
            <option value="">Tất cả nhân viên</option>
            {options.data?.technicians.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Trạng thái kế hoạch"
            value={filters.status ?? ""}
            onChange={(v) => filter({ status: v || undefined })}
          >
            <option value="">Tất cả trạng thái</option>
            {["ACTIVE", "PAUSED", "COMPLETED"].map((x) => (
              <option key={x} value={x}>
                {planStatusLabels[x]}
              </option>
            ))}
          </Select>
        </div>
        {query.isLoading ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <div role="alert" className="surface-card p-5">
            <p>
              {apiErrorMessage(query.error, "Không tải được kế hoạch bảo trì.")}
            </p>
            <button
              className={styles.secondary}
              onClick={() => void query.refetch()}
            >
              Tải lại
            </button>
          </div>
        ) : !query.data?.content.length ? (
          <div className="surface-card p-10 text-center">
            <Repeat2 className="mx-auto mb-3 size-10 text-muted-foreground" />
            <h2 className="font-bold">Chưa có kế hoạch phù hợp</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Thay đổi bộ lọc hoặc tạo kế hoạch từ thiết bị cần bảo trì.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              {query.data.content.map((p) => (
                <article
                  key={p.id}
                  className="surface-card min-w-0 space-y-4 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        className="text-left text-lg font-bold text-link"
                        onClick={() => setSelected(p.id)}
                      >
                        {p.name}
                      </button>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {p.propertyName} · {p.roomName || "Khu vực chung"}
                      </p>
                      <p className="text-sm">
                        {p.assetName || "Kiểm tra khu vực / nhóm thiết bị"}
                      </p>
                    </div>
                    <PlanBadge status={p.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <p>
                      Kỳ tiếp theo
                      <br />
                      <b
                        className={
                          p.status === "ACTIVE" &&
                          p.nextRunDate < dateKey(new Date())
                            ? "text-danger"
                            : ""
                        }
                      >
                        {formatDate(p.nextRunDate)}
                      </b>
                    </p>
                    <p>
                      Chu kỳ
                      <br />
                      <b>
                        {frequencyText(p.frequencyType, p.frequencyInterval)}
                      </b>
                    </p>
                    <p>
                      Phụ trách
                      <br />
                      <b>{p.assigneeName || "Chưa phân công"}</b>
                    </p>
                    <p>
                      Chi phí dự kiến
                      <br />
                      <b>
                        {p.estimatedCost == null
                          ? "Theo quyền tài chính"
                          : formatCurrency(p.estimatedCost)}
                      </b>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={p.priority} />
                    <span className="text-xs text-muted-foreground">
                      {p.autoCreate
                        ? "Tự động sinh công việc khi đến hạn"
                        : "Tạo công việc thủ công"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={styles.secondary}
                      onClick={() => setSelected(p.id)}
                    >
                      Chi tiết
                    </button>
                    {p.currentTaskId && (
                      <Link
                        className={styles.secondary}
                        href={`/admin/maintenance/${p.currentTaskId}`}
                      >
                        <Wrench className="size-4" />
                        Công việc kỳ này
                      </Link>
                    )}
                    {p.canWrite && p.status !== "COMPLETED" && (
                      <>
                        <button
                          className={styles.secondary}
                          onClick={() => {
                            setSelected(undefined);
                            setEditor(p);
                          }}
                        >
                          Cập nhật
                        </button>
                        <button
                          className={styles.secondary}
                          disabled={
                            actions.generate.isPending || p.status !== "ACTIVE"
                          }
                          onClick={() => void perform(p)}
                        >
                          Tạo công việc kỳ này
                        </button>
                        <button
                          className={styles.secondary}
                          onClick={() => {
                            setReason("");
                            setAction({
                              plan: p,
                              type: p.status === "ACTIVE" ? "pause" : "resume",
                            });
                          }}
                        >
                          {p.status === "ACTIVE" ? "Tạm dừng" : "Tiếp tục"}
                        </button>
                        <button
                          className={styles.secondary}
                          onClick={() => {
                            setReason("");
                            setAction({ plan: p, type: "finish" });
                          }}
                        >
                          Kết thúc
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <Pagination
              page={filters.page ?? 0}
              totalPages={Math.ceil(query.data.totalElements / query.data.size)}
              onChange={(page) => setFilters((f) => ({ ...f, page }))}
            />
          </>
        )}
      </div>
      {editor !== undefined && (
        <PlanForm
          plan={editor}
          propertyId={positiveId(params.get("propertyId")) ?? propertyId}
          roomId={positiveId(params.get("roomId"))}
          assetId={positiveId(params.get("assetId"))}
          busy={actions.save.isPending}
          onClose={() => setEditor(undefined)}
          onSave={async (data) => {
            const saved = await actions.save.mutateAsync({
              id: editor?.id,
              data,
            });
            setNotice(
              editor
                ? "Đã cập nhật kế hoạch."
                : "Đã tạo kế hoạch. Chưa ghi nhận chi phí thực tế.",
            );
            setEditor(undefined);
            setSelected(saved.id);
          }}
        />
      )}
      {selected && (
        <PlanDetail
          id={selected}
          onClose={() => setSelected(undefined)}
          onEdit={(p) => {
            setSelected(undefined);
            setEditor(p);
          }}
        />
      )}
      {action && (
        <AccountModal
          title={
            action.type === "pause"
              ? "Tạm dừng kế hoạch"
              : action.type === "resume"
                ? "Tiếp tục kế hoạch"
                : "Kết thúc kế hoạch"
          }
          onClose={() => setAction(undefined)}
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              try {
                await actions.state.mutateAsync({
                  id: action.plan.id,
                  action: action.type,
                  version: action.plan.version,
                  reason,
                });
                setNotice(
                  "Đã cập nhật trạng thái kế hoạch. Công việc đã phát sinh vẫn giữ nguyên.",
                );
                setAction(undefined);
              } catch (err) {
                setError(apiErrorMessage(err));
              }
            }}
          >
            <p className="text-sm text-muted-foreground">
              Thao tác áp dụng cho các kỳ chưa phát sinh. Không xóa hoặc tự
              nghiệm thu công việc đang thực hiện.
            </p>
            <AccountField title="Lý do">
              <textarea
                className={control}
                required
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </AccountField>
            {actions.state.isError && (
              <p role="alert" className="text-danger">
                {apiErrorMessage(actions.state.error)}
              </p>
            )}
            <button
              className={styles.primary}
              disabled={actions.state.isPending}
            >
              Xác nhận
            </button>
          </form>
        </AccountModal>
      )}
    </AdminShell>
  );
}

type Draft = {
  propertyId: string;
  roomId: string;
  assetId: string;
  name: string;
  workType: string;
  description: string;
  checklist: string;
  frequencyType: PlanFrequency;
  frequencyInterval: string;
  startDate: string;
  endDate: string;
  nextRunDate: string;
  assigneeId: string;
  priority: string;
  estimatedCost: string;
  reminderDaysBefore: string;
  status: "ACTIVE" | "PAUSED";
  autoCreate: boolean;
};
function PlanForm({
  plan,
  propertyId,
  roomId,
  assetId,
  busy,
  onClose,
  onSave,
}: {
  plan: PreventivePlan | null;
  propertyId?: number;
  roomId?: number;
  assetId?: number;
  busy: boolean;
  onClose: () => void;
  onSave: (data: PlanInput) => Promise<void>;
}) {
  const today = dateKey(new Date());
  const [form, setForm] = useState<Draft>(() => ({
    propertyId: String(plan?.propertyId ?? propertyId ?? ""),
    roomId: String(plan?.roomId ?? roomId ?? ""),
    assetId: String(plan?.assetId ?? assetId ?? ""),
    name: plan?.name ?? "",
    workType: plan?.workType ?? "OTHER",
    description: plan?.description ?? "",
    checklist: plan?.checklist.join("\n") ?? "",
    frequencyType: plan?.frequencyType ?? "MONTHLY",
    frequencyInterval: String(plan?.frequencyInterval ?? 1),
    startDate: plan?.startDate ?? today,
    endDate: plan?.endDate ?? "",
    nextRunDate: plan?.nextRunDate ?? today,
    assigneeId: String(plan?.assigneeId ?? ""),
    priority: plan?.priority ?? "MEDIUM",
    estimatedCost:
      plan?.estimatedCost == null ? "" : String(plan.estimatedCost),
    reminderDaysBefore: String(plan?.reminderDaysBefore ?? 3),
    status: plan?.status === "ACTIVE" ? "ACTIVE" : plan ? "PAUSED" : "ACTIVE",
    autoCreate: plan?.autoCreate ?? false,
  }));
  const options = useMaintenanceOptions(positiveId(form.propertyId));
  const [error, setError] = useState("");
  const [seeded, setSeeded] = useState(!!plan);
  const selectedAsset = options.data?.assets.find(
    (a) => a.id === Number(form.assetId),
  );
  if (!seeded && selectedAsset) {
    setSeeded(true);
    setForm((f) => ({ ...f, name: f.name || `Bảo trì ${selectedAsset.name}` }));
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const rooms =
    options.data?.rooms.filter((r) => r.parentId === Number(form.propertyId)) ??
    [];
  const assets =
    options.data?.assets.filter((a) => a.parentId === Number(form.roomId)) ??
    [];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const data: PlanInput = {
        propertyId: Number(form.propertyId),
        roomId: positiveId(form.roomId),
        assetId: positiveId(form.assetId),
        name: form.name.trim(),
        workType: form.workType,
        description: form.description.trim(),
        checklist: form.checklist
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        frequencyType: form.frequencyType,
        frequencyInterval: Number(form.frequencyInterval),
        startDate: form.startDate,
        endDate: form.endDate || undefined,
        nextRunDate: form.nextRunDate,
        assigneeId: positiveId(form.assigneeId),
        priority: form.priority,
        estimatedCost:
          form.estimatedCost === "" ? null : Number(form.estimatedCost),
        reminderDaysBefore: Number(form.reminderDaysBefore),
        status: form.status,
        autoCreate: form.autoCreate,
        version: plan?.version,
      };
      if (!data.propertyId || !data.checklist.length || !data.description)
        throw Error(
          "Vui lòng chọn nhà trọ, nhập nội dung và ít nhất một mục checklist.",
        );
      if (data.autoCreate && !data.assigneeId)
        throw Error(
          "Chọn kỹ thuật phụ trách trước khi bật tự động tạo công việc.",
        );
      await onSave(data);
    } catch (err) {
      setError(
        err instanceof Error && !("isAxiosError" in err)
          ? err.message
          : apiErrorMessage(err),
      );
    }
  };
  return (
    <AccountModal
      title={
        plan ? "Cập nhật kế hoạch bảo trì" : "Tạo kế hoạch bảo trì định kỳ"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <AccountField title="Tên kế hoạch *">
            <input
              className={control}
              required
              maxLength={200}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
            />
          </AccountField>
          <Select
            label="Nhà trọ *"
            value={form.propertyId}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                propertyId: v,
                roomId: "",
                assetId: "",
                assigneeId: "",
              }))
            }
          >
            <option value="">Chọn nhà trọ</option>
            {options.data?.properties.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Phòng / khu vực chung"
            value={form.roomId}
            onChange={(v) => setForm((f) => ({ ...f, roomId: v, assetId: "" }))}
          >
            <option value="">Khu vực chung của nhà trọ</option>
            {rooms.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Tài sản / thiết bị"
            value={form.assetId}
            onChange={(v) => {
              const a = assets.find((x) => x.id === Number(v));
              setForm((f) => ({
                ...f,
                assetId: v,
                name: f.name || `Bảo trì ${a?.name ?? "thiết bị"}`,
              }));
            }}
          >
            <option value="">Không gắn thiết bị cụ thể</option>
            {assets.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select
            label="Loại công việc bảo trì *"
            value={form.workType}
            onChange={(v) => set("workType", v)}
          >
            {workTypes.map((x) => (
              <option key={x} value={x}>
                {categoryLabel(x)}
              </option>
            ))}
          </Select>
          <Select
            label="Mức độ ưu tiên *"
            value={form.priority}
            onChange={(v) => set("priority", v)}
          >
            {Object.entries(priorities).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <AccountField title="Nội dung thực hiện *">
            <textarea
              className={control}
              required
              rows={4}
              maxLength={5000}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </AccountField>
          <AccountField title="Checklist bắt buộc * — mỗi dòng một mục">
            <textarea
              className={control}
              required
              rows={4}
              value={form.checklist}
              onChange={(e) => set("checklist", e.target.value)}
              placeholder="Kiểm tra an toàn&#10;Vệ sinh thiết bị&#10;Chạy thử sau bảo trì"
            />
          </AccountField>
          <Select
            label="Chu kỳ *"
            value={form.frequencyType}
            onChange={(v) => set("frequencyType", v as PlanFrequency)}
          >
            {(Object.keys(frequencyLabels) as PlanFrequency[])
              .filter(
                (x) => x !== "QUARTERLY" || plan?.frequencyType === "QUARTERLY",
              )
              .map((x) => (
                <option key={x} value={x}>
                  Theo {frequencyLabels[x]}
                </option>
              ))}
          </Select>
          <AccountField title="Khoảng lặp *">
            <FormInput
              className={control}
              type="number"
              min={1}
              max={3650}
              step={1}
              required
              value={form.frequencyInterval}
              onChange={(e) => set("frequencyInterval", e.target.value)}
            />
          </AccountField>
          <AccountField title="Ngày bắt đầu *">
            <input
              className={control}
              type="date"
              required
              value={form.startDate}
              onChange={(e) => set("startDate", e.target.value)}
            />
          </AccountField>
          <AccountField title="Ngày bảo trì tiếp theo *">
            <input
              className={control}
              type="date"
              min={form.startDate}
              max={form.endDate || undefined}
              required
              value={form.nextRunDate}
              onChange={(e) => set("nextRunDate", e.target.value)}
            />
          </AccountField>
          <AccountField title="Ngày kết thúc áp dụng (tùy chọn)">
            <input
              className={control}
              type="date"
              min={form.nextRunDate}
              value={form.endDate}
              onChange={(e) => set("endDate", e.target.value)}
            />
          </AccountField>
          <Select
            label="Nhân viên kỹ thuật phụ trách"
            value={form.assigneeId}
            onChange={(v) => set("assigneeId", v)}
          >
            <option value="">Chưa phân công</option>
            {options.data?.technicians.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          <AccountField title="Chi phí dự kiến (đ)">
            <FormInput
              className={control}
              type="number"
              min={0}
              step="0.01"
              value={form.estimatedCost}
              disabled={!!plan && !plan.canManageCost}
              onChange={(e) => set("estimatedCost", e.target.value)}
            />
          </AccountField>
          <AccountField title="Nhắc trước bao nhiêu ngày">
            <FormInput
              className={control}
              type="number"
              min={0}
              max={365}
              step={1}
              value={form.reminderDaysBefore}
              onChange={(e) => set("reminderDaysBefore", e.target.value)}
            />
          </AccountField>
          <Select
            label="Trạng thái áp dụng"
            value={form.status}
            disabled={!!plan}
            onChange={(v) => set("status", v as "ACTIVE" | "PAUSED")}
          >
            <option value="ACTIVE">Đang áp dụng</option>
            <option value="PAUSED">Tạm dừng</option>
          </Select>
          <AccountField title="Tự động tạo công việc khi đến hạn">
            <span className="flex items-center gap-2 py-2">
              <input
                type="checkbox"
                checked={form.autoCreate}
                onChange={(e) => set("autoCreate", e.target.checked)}
              />
              <span>Bật tự động cho các kỳ chưa phát sinh</span>
            </span>
          </AccountField>
        </div>
        <p className="text-sm text-muted-foreground">
          Chu kỳ tính theo ngày dự kiến, giữ mốc ngày trong tháng và bỏ qua các
          kỳ đã lỡ sau nghiệm thu muộn. Chi phí dự kiến không tạo khoản chi.
          Thiết bị trong khu vực chung cần chọn đúng phòng/khu vực đang quản lý
          thiết bị đó.
        </p>
        {options.isLoading && <p role="status">Đang tải danh mục...</p>}
        {options.isError && (
          <p role="alert" className="text-danger">
            {apiErrorMessage(options.error)}
          </p>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            className={styles.primary}
            disabled={busy || options.isLoading}
          >
            {busy ? "Đang lưu..." : plan ? "Lưu cập nhật" : "Tạo kế hoạch"}
          </button>
        </div>
      </form>
    </AccountModal>
  );
}

function PlanDetail({
  id,
  onClose,
  onEdit,
}: {
  id: number;
  onClose: () => void;
  onEdit: (plan: PreventivePlan) => void;
}) {
  const q = usePreventivePlan(id),
    p = q.data;
  return (
    <AccountModal title="Chi tiết kế hoạch bảo trì" onClose={onClose}>
      {q.isLoading ? (
        <LoadingSkeleton />
      ) : q.isError || !p ? (
        <p role="alert" className="text-danger">
          {apiErrorMessage(q.error, "Không tải được kế hoạch.")}
        </p>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{p.name}</h2>
              <p className="text-sm text-muted-foreground">
                {p.propertyName} · {p.roomName || "Khu vực chung"} ·{" "}
                {p.assetName || "Không gắn thiết bị"}
              </p>
            </div>
            <PlanBadge status={p.status} />
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <p>
              Chu kỳ:{" "}
              <b>{frequencyText(p.frequencyType, p.frequencyInterval)}</b>
            </p>
            <p>
              Kỳ tiếp theo: <b>{formatDate(p.nextRunDate)}</b>
            </p>
            <p>
              Kỹ thuật: <b>{p.assigneeName || "Chưa phân công"}</b>
            </p>
            <p>
              Loại: <b>{categoryLabel(p.workType)}</b>
            </p>
            <p>
              Chi phí dự kiến:{" "}
              <b>
                {p.estimatedCost == null
                  ? "Theo quyền tài chính"
                  : formatCurrency(p.estimatedCost)}
              </b>
            </p>
            <p>
              Nhắc trước: <b>{p.reminderDaysBefore} ngày</b>
            </p>
            <p>Bắt đầu: {formatDate(p.startDate)}</p>
            <p>
              Kết thúc: {p.endDate ? formatDate(p.endDate) : "Không giới hạn"}
            </p>
          </div>
          <p className="whitespace-pre-wrap text-sm">
            {p.description || "Kế hoạch cũ chưa bổ sung nội dung."}
          </p>
          <div>
            <h3 className="font-bold">Checklist thực hiện</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {p.checklist.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="font-bold">Công việc và lịch sử các kỳ</h3>
            {!p.jobs.length ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Chưa phát sinh công việc.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {p.jobs.map((x) => (
                  <Link
                    key={x.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"
                    href={`/admin/maintenance/${x.id}`}
                  >
                    <span className="text-sm font-semibold text-link">
                      {x.code} · kỳ {formatDate(x.dueDate)}
                    </span>
                    <StatusBadge status={x.status} />
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div>
            <h3 className="font-bold">Nhật ký kế hoạch</h3>
            {!p.history.length ? (
              <p className="text-sm text-muted-foreground">
                Chưa có nhật ký bổ sung.
              </p>
            ) : (
              p.history.map((x) => (
                <div
                  key={x.id}
                  className="mt-2 border-l-2 border-border pl-3 text-sm"
                >
                  <b>{planEventLabels[x.action] ?? "Cập nhật kế hoạch"}</b>
                  <p>{x.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {x.actor} · {formatDate(x.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
          {p.canWrite && p.status !== "COMPLETED" && (
            <button className={styles.primary} onClick={() => onEdit(p)}>
              Cập nhật kế hoạch
            </button>
          )}
        </div>
      )}
    </AccountModal>
  );
}
