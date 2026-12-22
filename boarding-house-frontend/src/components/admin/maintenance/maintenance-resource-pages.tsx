"use client";
import { maintenanceStyles } from "./maintenance-styles";
import { FormInput } from "@/components/ui/number-input";
import { parseNumericFields } from "@/lib/numeric-input";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Package, Plus, TrendingUp, Wrench } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { adminMaintenanceService as api } from "@/services/admin-maintenance.service";
import { useMaintenanceData } from "@/hooks/use-admin-maintenance";
import { formatCurrency } from "@/lib/format";
export { MaintenanceCalendar as MaintenanceCalendarPage } from "./maintenance-calendar";
export { PreventivePlansPage as PreventivePage } from "./preventive-plans-page";
export function MaterialsPage() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["maintenance-materials"],
    queryFn: api.materials,
  });
  const { options } = useMaintenanceData({ page: 0, size: 10 });
  const [form, setForm] = useState<any>({
    propertyId: 0,
    code: "",
    name: "",
    unit: "cái",
    stockQuantity: 0,
    minimumQuantity: 0,
    unitPrice: 0,
  });
  const create = useMutation({
    mutationFn: (data: Parameters<typeof api.createMaterial>[0]) =>
      api.createMaterial(
        parseNumericFields(data, ["stockQuantity", "unitPrice"]),
      ),
    onSuccess: async () =>
      qc.invalidateQueries({ queryKey: ["maintenance-materials"] }),
  });
  return (
    <Page
      title="Danh mục vật tư"
      subtitle="Quản lý tồn kho và đơn giá vật tư sửa chữa."
      icon={Package}
    >
      <ResourceForm onSubmit={() => create.mutate(form)}>
        <Select
          label="Khu trọ"
          value={form.propertyId}
          onChange={(v) => setForm({ ...form, propertyId: Number(v) })}
          options={[
            ["0", "Chọn khu trọ"],
            ...(options.data?.properties.map((x) => [String(x.id), x.name]) ??
              []),
          ]}
        />
        <Input
          label="Mã vật tư"
          value={form.code}
          onChange={(v) => setForm({ ...form, code: v })}
        />
        <Input
          label="Tên vật tư"
          value={form.name}
          onChange={(v) => setForm({ ...form, name: v })}
        />
        <Input
          label="Tồn kho"
          type="number"
          value={form.stockQuantity}
          onChange={(v) => setForm({ ...form, stockQuantity: v })}
        />
        <Input
          label="Đơn giá"
          type="number"
          value={form.unitPrice}
          onChange={(v) => setForm({ ...form, unitPrice: v })}
        />
      </ResourceForm>
      <div className="overflow-x-auto surface-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left">
            <tr>
              <th className="p-4">Mã</th>
              <th className="p-4">Vật tư</th>
              <th className="p-4">Khu trọ</th>
              <th className="p-4 text-right">Tồn kho</th>
              <th className="p-4 text-right">Đơn giá</th>
            </tr>
          </thead>
          <tbody>
            {query.data?.map((x) => (
              <tr key={x.id} className="border-t">
                <td className="p-4 font-bold text-link">{x.code}</td>
                <td className="p-4">{x.name}</td>
                <td className="p-4">{x.propertyName}</td>
                <td
                  className={`p-4 text-right font-bold ${x.stockQuantity <= x.minimumQuantity ? "text-danger" : ""}`}
                >
                  {x.stockQuantity} {x.unit}
                </td>
                <td className="p-4 text-right">
                  {formatCurrency(x.unitPrice)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
export function AssetsPage() {
  const { options } = useMaintenanceData({ page: 0, size: 10 });
  return (
    <Page
      title="Thiết bị cần bảo trì"
      subtitle="Danh sách tài sản theo phòng đang được quản lý."
      icon={Wrench}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {options.data?.assets.map((x) => (
          <div key={x.id} className="surface-card p-5 sm:p-6 ">
            <Wrench className="size-6 text-link" />
            <h3 className="mt-3 font-black">{x.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Tình trạng: {x.detail || "Chưa cập nhật"}
            </p>
          </div>
        ))}
      </div>
    </Page>
  );
}
export function ReportsPage() {
  const query = useQuery({
    queryKey: ["maintenance-report"],
    queryFn: api.report,
  });
  return (
    <Page
      title="Báo cáo bảo trì"
      subtitle="Tổng hợp chi phí và hiệu suất xử lý."
      icon={TrendingUp}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {query.data &&
          [
            ["Tổng chi phí", formatCurrency(query.data.totalCost)],
            ["Chủ nhà chịu", formatCurrency(query.data.ownerCost)],
            ["Người thuê chịu", formatCurrency(query.data.tenantCost)],
            ["Đã nghiệm thu", query.data.resolvedRequests],
            [
              "Xử lý trung bình",
              `${Number(query.data.averageHours).toFixed(1)} giờ`,
            ],
          ].map((x) => (
            <div key={String(x[0])} className="surface-card p-5 sm:p-6 ">
              <p className="text-sm text-muted-foreground">{x[0]}</p>
              <p className="mt-2 text-2xl font-black">{x[1]}</p>
            </div>
          ))}
      </div>
    </Page>
  );
}
function Page({
  title,
  subtitle,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  subtitle: string;
  icon: any;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AdminShell title={title} subtitle={subtitle} readOnly>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/maintenance"
              className="rounded-xl border bg-card p-2"
            >
              <ArrowLeft className="size-5" />
            </Link>
            <div>
              <p className="text-sm text-muted-foreground">Bảo trì</p>
              <h1 className="flex items-center gap-2 text-2xl font-black">
                <Icon className="size-6 text-link" />
                {title}
              </h1>
            </div>
          </div>
          {action}
        </div>
        {children}
      </div>
    </AdminShell>
  );
}
function ResourceForm({
  onSubmit,
  children,
}: {
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-2xl border border-accent-border bg-accent p-5"
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">{children}</div>
      <button type="submit" className={`${maintenanceStyles.primary} mt-4`}>
        <Plus className="size-4" />
        Lưu dữ liệu
      </button>
    </form>
  );
}
function Input({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: any;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs font-bold">{label}</span>
      <FormInput
        className={maintenanceStyles.input}
        type={type}
        numericKind={
          /giá|phí|tiền/iu.test(label)
            ? "currency"
            : /tần suất/iu.test(label)
              ? "integer"
              : "decimal"
        }
        required={type === "number"}
        min={type === "number" ? 0 : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: any;
  onChange: (v: string) => void;
  options: string[][];
}) {
  return (
    <label>
      <span className="mb-1 block text-xs font-bold">{label}</span>
      <select
        className={maintenanceStyles.input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((x) => (
          <option key={x[0]} value={x[0]}>
            {x[1]}
          </option>
        ))}
      </select>
    </label>
  );
}
