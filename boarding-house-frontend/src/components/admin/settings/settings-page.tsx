"use client";
import { IntegrationCenter } from "./integration-center";
import { parseNumericFields } from "@/lib/numeric-input";
import Link from "next/link";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import { useSearchParams } from "next/navigation";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AxiosError } from "axios";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  CircleAlert,
  FileClock,
  Info,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ErrorState, PageLoading } from "@/components/shared/dashboard-ui";
import { SettingsForm } from "@/components/admin/settings/settings-form";
import {
  SettingsNavigation,
  settingHref,
} from "@/components/admin/settings/settings-navigation";
import { useIntegrations } from "@/hooks/use-integrations";
import { paymentChecklist } from "@/components/admin/settings/integration-simple";
import { OrganizationSettingsPanel } from "@/components/admin/settings/organization-settings-panel";
import { groupFields, settingNavigation } from "@/constants/setting-groups";
import { adminSettingService } from "@/services/admin-setting.service";
import { useAuth } from "@/providers/auth-provider";
import { formatDate } from "@/lib/format";
import type {
  AiSettings,
  AuditPage,
  BillingSettings,
  GroupSettings,
  PropertySettings,
  SettingData,
  SettingOverview,
  SettingSection,
} from "@/types/admin-setting";

const genericSections = new Set([
  "profile",
  "organization",
  "rental",
  "contracts",
  "utilities",
  "payments",
  "notifications",
  "security",
  "integrations",
]);

export function SettingsPage({ section }: { section: SettingSection }) {
  const params = useSearchParams();
  const { user } = useAuth();
  const isOwner = user?.activeRole === "OWNER";
  const overviewQuery = useScopedQuery({
    queryKey: ["admin-settings-overview"],
    queryFn: ({ signal }) => adminSettingService.overview(signal),
    staleTime: 20_000,
  });
  const [propertyId, setPropertyId] = useState<number | undefined>(
    Number(params.get("propertyId")) || undefined,
  );

  if (overviewQuery.isLoading) return <PageLoading />;
  const effectivePropertyId =
    propertyId ?? overviewQuery.data?.properties[0]?.id;
  const navItem = settingNavigation.find((item) => item.section === section);
  const inaccessible = navItem?.ownerOnly && !isOwner;
  return (
    // Tiêu đề và đường dẫn do khung trang (AdminShell) hiển thị — không lặp lại tiêu đề trong nội dung.
    <AdminShell
      title={section === "overview" ? "Cài đặt" : (navItem?.label ?? "Cài đặt")}
    >
      <div className="mx-auto max-w-[1400px] space-y-6">
        {section === "properties" && overviewQuery.data && (
          <header className="flex justify-end">
            <label className="min-w-64">
              <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Khu trọ đang cấu hình
              </span>
              <select
                value={effectivePropertyId ?? ""}
                onChange={(event) => setPropertyId(Number(event.target.value))}
                className="min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 focus:border-ring"
              >
                {overviewQuery.data.properties.map((property) => (
                  <option key={property.id} value={property.id}>
                    {property.name}
                  </option>
                ))}
              </select>
            </label>
          </header>
        )}
        {overviewQuery.isError ? (
          <ErrorState onRetry={() => void overviewQuery.refetch()} />
        ) : inaccessible ? (
          <div className="rounded-2xl border border-warning-border bg-warning-muted p-8 text-center font-semibold text-warning">
            Bạn không có quyền truy cập nhóm cài đặt này.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
            <SettingsNavigation section={section} isOwner={isOwner} />
            <main className="min-w-0">
              <ConfigurationSources section={section} />
              {section === "organization" && <OrganizationSettingsPanel />}
              {section === "overview" && overviewQuery.data ? (
                <OverviewPanel data={overviewQuery.data} isOwner={isOwner} />
              ) : section === "integrations" ? (
                <IntegrationCenter />
              ) : section === "audit-logs" ? (
                <AuditPanel />
              ) : (
                <EditableSettings
                  section={section}
                  propertyId={effectivePropertyId}
                />
              )}
            </main>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

function EditableSettings({
  section,
  propertyId,
}: {
  section: SettingSection;
  propertyId?: number;
}) {
  const query = useScopedQuery<SettingData>({
    queryKey: ["admin-settings", section, propertyId],
    enabled: section !== "properties" || Boolean(propertyId),
    queryFn: async ({ signal }): Promise<SettingData> => {
      if (section === "general") return adminSettingService.general(signal);
      if (section === "properties")
        return adminSettingService.property(propertyId!, signal);
      if (section === "billing") return adminSettingService.billing(signal);
      if (section === "ai") return adminSettingService.ai(signal);
      if (genericSections.has(section))
        return adminSettingService.group(section, signal);
      throw new Error("Nhóm cài đặt không được hỗ trợ.");
    },
  });
  if (query.isLoading) return <SectionSkeleton />;
  if (query.isError || !query.data)
    return <ErrorState onRetry={() => void query.refetch()} />;
  return (
    <SettingsEditor
      key={`${section}-${propertyId ?? "system"}`}
      section={section}
      propertyId={propertyId}
      data={query.data}
    />
  );
}

function SettingsEditor({
  section,
  propertyId,
  data,
}: {
  section: SettingSection;
  propertyId?: number;
  data: SettingData;
}) {
  const client = useQueryClient();
  const normalizedData = useMemo(
    () => normalizeData(section, data),
    [data, section],
  );
  const [values, setValues] = useState<Record<string, unknown>>(
    () => normalizedData,
  );
  const [original, setOriginal] = useState<Record<string, unknown>>(
    () => normalizedData,
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(original),
    [original, values],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const mutation = useMutation({
    mutationFn: async () => {
      const payload = preparePayload(section, values);
      if (section === "general")
        return adminSettingService.updateGeneral(payload);
      if (section === "properties")
        return adminSettingService.updateProperty(propertyId!, payload);
      if (section === "billing")
        return adminSettingService.updateBilling(payload);
      if (section === "ai") return adminSettingService.updateAi(payload);
      return adminSettingService.updateGroup(section, payload);
    },
    onSuccess: (data) => {
      const normalized = normalizeData(section, data);
      setValues(normalized);
      setOriginal(normalized);
      setMessage("Cài đặt đã được lưu thành công.");
      setError("");
      void client.invalidateQueries({ queryKey: ["admin-settings-overview"] });
    },
    onError: (reason) => {
      setMessage("");
      setError(apiError(reason));
    },
  });
  const fields = groupFields[section] ?? [];
  const editable =
    "editable" in data ? Boolean((data as GroupSettings).editable) : true;
  return (
    <section className="surface-card p-5 sm:p-6">
      {section === "ai" && (
        <AiStatus
          data={data as AiSettings}
          onTest={async () => {
            try {
              const result = await adminSettingService.testAi();
              setMessage(result.message);
              setError("");
            } catch (reason) {
              setError(apiError(reason));
            }
          }}
        />
      )}
      {section === "properties" && (
        <div className="mb-6 grid gap-3 rounded-xl bg-muted p-4 text-sm sm:grid-cols-2">
          <p>
            <span className="text-muted-foreground">Mã khu trọ:</span>{" "}
            <strong>{(data as PropertySettings).propertyCode}</strong>
          </p>
          <p>
            <span className="text-muted-foreground">Địa chỉ:</span>{" "}
            <strong>{(data as PropertySettings).address}</strong>
          </p>
        </div>
      )}
      <SettingsForm
        fields={fields}
        values={values}
        onChange={(key, value) => {
          setValues((current) => ({ ...current, [key]: value }));
          setMessage("");
        }}
        onSave={() => mutation.mutate()}
        onReset={() => {
          setValues(original);
          setMessage("");
          setError("");
        }}
        dirty={dirty}
        saving={mutation.isPending}
        editable={editable}
        message={message}
        error={error}
      />
    </section>
  );
}

type SetupItem = {
  label: string;
  done: boolean;
  detail: string;
  section: SettingSection;
};

/**
 * Trang khởi đầu của Cài đặt: danh sách việc cần thiết lập (có trạng thái, bấm để đi tới) và lối tắt theo nhóm.
 * Trạng thái kết nối lấy từ Trung tâm tích hợp (cấu hình hiệu lực, gồm cả mặc định của hệ thống).
 */
function OverviewPanel({
  data,
  isOwner,
}: {
  data: SettingOverview;
  isOwner: boolean;
}) {
  const { user } = useAuth();
  const integrations = useIntegrations(user?.id, isOwner);
  const find = (kind: string) =>
    integrations.data?.find((item) => item.kind === kind);
  const payment = find("PAYMENT");
  const channels = payment ? paymentChecklist(payment) : [];
  const ways = channels.filter((item) => item.on).map((item) => item.label);
  const bank = channels.find((item) => item.label.startsWith("Chuyển khoản"));
  const ready = (kind: string) => !!find(kind)?.enabled && !!find(kind)?.ready;
  const items: SetupItem[] = [
    {
      label: "Nhà trọ",
      done: data.properties.length > 0,
      detail: data.properties.length
        ? `${data.properties.length} nhà trọ đang quản lý`
        : "Chưa có nhà trọ nào",
      section: "properties",
    },
  ];
  if (isOwner)
    items.push(
      {
        label: "Cách khách thanh toán",
        done: ways.length > 0,
        detail: ways.length
          ? `Khách đang thấy: ${ways.join(", ")}`
          : "Chưa bật cách thanh toán nào",
        section: "integrations",
      },
      {
        label: "Tài khoản nhận chuyển khoản",
        done: !!bank?.on,
        detail: bank?.on
          ? "Đã có, khách quét được mã VietQR"
          : "Nên thêm để khách chuyển khoản bằng VietQR",
        section: "integrations",
      },
      {
        label: "Email gửi khách",
        done: ready("EMAIL"),
        detail: ready("EMAIL")
          ? "Đang hoạt động"
          : "Chưa bật hoặc chưa đủ thông tin",
        section: "integrations",
      },
      {
        label: "Trợ lý AI",
        done: ready("AI"),
        detail: ready("AI")
          ? "Đang hoạt động"
          : "Chưa bật hoặc chưa đủ thông tin",
        section: "integrations",
      },
      {
        label: "Bảo mật đăng nhập",
        done: !!data.security.passwordPolicyConfigured,
        detail: data.security.passwordPolicyConfigured
          ? "Đã có chính sách mật khẩu"
          : "Nên đặt chính sách mật khẩu",
        section: "security",
      },
    );
  const remaining = items.filter((item) => !item.done).length;
  return (
    <div className="space-y-8">
      <section className="surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="font-bold">Việc cần thiết lập</h2>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${remaining ? "bg-warning-muted text-warning" : "bg-success-muted text-success"}`}
          >
            {remaining ? `Còn ${remaining} việc` : "Đã xong"}
          </span>
        </div>
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={settingHref(item.section)}
                className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted"
              >
                {item.done ? (
                  <CheckCircle2 className="size-5 shrink-0 text-success" />
                ) : (
                  <CircleAlert className="size-5 shrink-0 text-warning" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {item.label}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.detail}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function AuditPanel() {
  const [group, setGroup] = useState("");
  const [page, setPage] = useState(0);
  const query = useScopedQuery({
    queryKey: ["setting-audit", group, page],
    queryFn: ({ signal }) =>
      adminSettingService.auditLogs(
        { group: group || undefined, page, size: 20 },
        signal,
      ),
  });
  if (query.isLoading) return <SectionSkeleton />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  const data = query.data as AuditPage;
  return (
    <section className="overflow-hidden surface-card ">
      <div className="flex flex-col justify-between gap-3 border-b border-border p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-bold text-foreground">Nhật ký thay đổi</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Không lưu mật khẩu, token hoặc API key.
          </p>
        </div>
        <select
          value={group}
          onChange={(event) => {
            setGroup(event.target.value);
            setPage(0);
          }}
          className="min-h-10 rounded-xl border border-input px-3 text-sm"
        >
          <option value="">Tất cả nhóm</option>
          {settingNavigation
            .filter(
              (item) =>
                item.section !== "overview" && item.section !== "audit-logs",
            )
            .map((item) => (
              <option key={item.section} value={item.section}>
                {item.label}
              </option>
            ))}
        </select>
      </div>
      {data.content.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">
          Chưa có thay đổi cấu hình nào được ghi nhận.
        </div>
      ) : (
        <div className="divide-y divide-divider">
          {data.content.map((log) => (
            <article key={log.id} className="flex gap-3 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-link">
                <FileClock className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">
                    {log.userName} đã cập nhật {log.settingGroup}
                  </p>
                  <time className="text-xs text-muted-foreground">
                    {formatDate(log.createdAt, true)}
                  </time>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Phạm vi: {log.scopeType}
                  {log.scopeId ? ` #${log.scopeId}` : ""} ·{" "}
                  {log.result === "SUCCESS" ? "Thành công" : "Thất bại"}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between border-t border-border p-4 text-sm">
        <span>
          Trang {data.page + 1}/{Math.max(data.totalPages, 1)}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page === 0}
            onClick={() => setPage((value) => value - 1)}
            className="rounded-lg border px-3 py-2 disabled:opacity-40"
          >
            Trước
          </button>
          <button
            disabled={page >= data.totalPages - 1}
            onClick={() => setPage((value) => value + 1)}
            className="rounded-lg border px-3 py-2 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </section>
  );
}

function AiStatus({ data, onTest }: { data: AiSettings; onTest: () => void }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-3 rounded-xl border border-accent-border bg-accent p-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary hover:bg-primary-hover text-white">
          <Bot className="size-5" />
        </span>
        <div>
          <p className="text-sm font-bold text-blue-950">
            API key:{" "}
            {data.configured ? "Đã cấu hình trên máy chủ" : "Chưa cấu hình"}
          </p>
          <p className="text-xs text-link">
            Secret không được tải xuống trình duyệt.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onTest}
        className="min-h-10 rounded-xl border border-accent-border bg-card px-4 text-sm font-semibold text-link hover:bg-accent"
      >
        Kiểm tra cấu hình
      </button>
    </div>
  );
}
function SectionSkeleton() {
  return (
    <div className="animate-pulse space-y-4 surface-card p-6">
      <div className="h-6 w-48 rounded bg-slate-200" />
      <div className="grid gap-5 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-20 rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
function normalizeData(
  section: SettingSection,
  data: SettingData,
): Record<string, unknown> {
  if ("values" in data) return { ...data.values };
  const result = { ...(data as unknown as Record<string, unknown>) };
  if (section === "billing") {
    const billing = data as BillingSettings;
    result.reminderDaysBeforeDue = billing.reminderDaysBeforeDue.join(", ");
    result.reminderDaysAfterDue = billing.reminderDaysAfterDue.join(", ");
  }
  if (section === "ai") {
    const ai = data as AiSettings;
    Object.assign(result, ai.features);
    delete result.features;
  }
  return result;
}
function preparePayload(
  section: SettingSection,
  values: Record<string, unknown>,
) {
  const numericFields = (groupFields[section] ?? [])
    .filter((field) => field.type === "number")
    .map((field) => field.key);
  const payload = parseNumericFields<Record<string, unknown>>(
    values,
    numericFields,
    numericFields,
  );
  if (section === "general") delete payload.logoUrl;
  if (section === "properties")
    ["propertyId", "propertyCode", "address"].forEach(
      (key) => delete payload[key],
    );
  if (section === "billing") {
    payload.reminderDaysBeforeDue = parseDays(payload.reminderDaysBeforeDue);
    payload.reminderDaysAfterDue = parseDays(payload.reminderDaysAfterDue);
  }
  if (section === "ai") {
    payload.apiKey = "";
    payload.features = {
      tenantChatbot: payload.tenantChatbot,
      invoiceExplanation: payload.invoiceExplanation,
      contractExplanation: payload.contractExplanation,
      maintenanceClassification: payload.maintenanceClassification,
      utilityAnomalyDetection: payload.utilityAnomalyDetection,
    };
    [
      "tenantChatbot",
      "invoiceExplanation",
      "contractExplanation",
      "maintenanceClassification",
      "utilityAnomalyDetection",
      "configured",
      "connectionStatus",
    ].forEach((key) => delete payload[key]);
  }
  return payload;
}
function parseDays(value: unknown) {
  return String(value ?? "")
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isInteger(item) && item >= 0);
}

function apiError(reason: unknown) {
  const error = reason as AxiosError<{ message?: string }>;
  return (
    error.response?.data?.message || "Không thể lưu cài đặt. Vui lòng thử lại."
  );
}

/** Ghi chú ngắn về phạm vi áp dụng, chỉ hiện ở các nhóm mà người dùng dễ hiểu nhầm. */
function ConfigurationSources({ section }: { section: SettingSection }) {
  const notes: Partial<Record<SettingSection, string>> = {
    properties:
      "Áp dụng riêng cho nhà trọ đang chọn. Biên bản và hóa đơn đã chốt giữ nguyên số liệu cũ.",
    contracts:
      "Thay đổi chỉ áp dụng cho hợp đồng tạo mới, không sửa hợp đồng đã ký.",
    billing: "Thay đổi chỉ áp dụng cho hóa đơn phát hành sau này.",
    utilities: "Đơn giá mới chỉ áp dụng cho kỳ chốt số sau này.",
    payments:
      "Áp dụng cho mọi nhà trọ của bạn. Hóa đơn đã thanh toán không bị ảnh hưởng.",
    notifications:
      "Bật kênh chỉ lưu tùy chọn; kênh email cần được bật ở mục Tích hợp mới gửi được.",
  };
  const note = notes[section];
  if (!note) return null;
  return (
    <p className="mb-5 flex items-start gap-2 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" />
      {note}
    </p>
  );
}
