"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, CircleOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/api-error";
import { useSaveIntegration } from "@/hooks/use-integrations";
import { BANKS } from "@/constants/banks";
import type { IntegrationConfiguration as Configuration } from "@/types/integration";

/** Công tắc nghiệp vụ chủ nhà tự quyết, kể cả khi dùng mặc định của hệ thống. */
const AI_FEATURES: [string, string][] = [
  ["assistantEnabled", "Trợ lý AI hỏi đáp (người thuê, chủ nhà, quản lý)"],
  ["maintenanceTriageEnabled", "Gợi ý phân loại khi người thuê báo sửa chữa"],
  ["anomalyEnabled", "Giải thích điện nước tăng bất thường"],
  ["messageSuggestionsEnabled", "Gợi ý soạn thông báo"],
];
const AI_LIMITS = [
  { value: 100, label: "Ít — 100 lượt/tháng" },
  { value: 300, label: "Vừa — 300 lượt/tháng" },
  { value: 1000, label: "Nhiều — 1000 lượt/tháng" },
];

const field =
  "min-h-11 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-10 items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="size-5 accent-[var(--primary)]"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Phương thức người thuê đang thấy, tính từ cấu hình hiệu lực (khớp điều kiện ở backend). */
export function paymentChecklist(config: Configuration) {
  const s = config.settings;
  const custom = config.source === "CUSTOM";
  const bank =
    s.bankTransferEnabled === true &&
    !!text(s.bankName) &&
    !!text(s.accountName) &&
    !!text(s.accountNumber);
  const vnpay =
    config.enabled &&
    s.vnpayEnabled === true &&
    !!text(s.tmnCode) &&
    (!custom || config.secretsConfigured?.VNPAY_HASH_KEY === true);
  const momo =
    config.enabled &&
    s.momoEnabled === true &&
    !!text(s.partnerCode) &&
    (!custom ||
      (config.secretsConfigured?.MOMO_ACCESS_KEY === true &&
        config.secretsConfigured?.MOMO_SECRET_KEY === true));
  return [
    { label: "Tiền mặt", on: s.cashEnabled === true },
    { label: "Chuyển khoản / VietQR", on: bank },
    { label: "VNPay", on: vnpay },
    { label: "MoMo", on: momo },
  ];
}

function Status({ config }: { config: Configuration }) {
  if (!config.enabled)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleOff className="size-4" /> Đang tắt
      </p>
    );
  if (config.ready)
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-success">
        <CheckCircle2 className="size-4" />
        {config.source === "PLATFORM"
          ? "Đang dùng mặc định của hệ thống"
          : "Đang dùng cấu hình riêng"}
      </p>
    );
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-warning">
      <CircleAlert className="size-4" />
      {config.platformAvailable
        ? "Chưa đủ thông tin để chạy"
        : "Hệ thống chưa có cấu hình mặc định — cần cấu hình riêng"}
    </p>
  );
}

/**
 * Phần dùng nhanh của một nhóm tích hợp: trạng thái + công tắc nghiệp vụ. Phần kỹ thuật (API key, SMTP, TMN, URL)
 * do hệ thống lo; ai cần thì mở "Cấu hình riêng" (form nâng cao).
 */
export function SimpleIntegration({
  config,
  onAdvanced,
}: {
  config: Configuration;
  onAdvanced: () => void;
}) {
  const save = useSaveIntegration();
  const [enabled, setEnabled] = useState(config.enabled);
  const [values, setValues] = useState<Record<string, unknown>>(
    config.settings,
  );
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const set = (key: string, value: unknown) => {
    setSaved(false);
    setValues((current) => ({ ...current, [key]: value }));
  };
  const custom = config.source === "CUSTOM";

  async function submit(useCustom: boolean) {
    setError("");
    setSaved(false);
    // Đang dùng mặc định: chỉ gửi phần nghiệp vụ (backend giữ nguyên phần kỹ thuật đã lưu trước đó).
    const settings: Record<string, unknown> = { ...values, useCustom };
    if (config.kind === "PAYMENT")
      settings.qrEnabled =
        !!text(values.bankBin) && !!text(values.accountNumber);
    try {
      await save.mutateAsync({
        kind: config.kind,
        payload: {
          provider: config.provider,
          environment: config.environment,
          enabled,
          settings,
          secrets: {},
          version: config.version,
        },
      });
      setSaved(true);
    } catch (failure) {
      setError(apiErrorMessage(failure));
    }
  }

  return (
    <div className="space-y-3">
      <Status config={config} />
      {config.kind === "PAYMENT" && (
        <ul
          className="flex flex-wrap gap-2 text-xs"
          aria-label="Khách đang thấy"
        >
          {paymentChecklist(config).map((item) => (
            <li
              key={item.label}
              className={`rounded-full px-3 py-1 font-semibold ${item.on ? "bg-success-muted text-success" : "bg-muted text-muted-foreground"}`}
            >
              {item.on ? "✓" : "✗"} {item.label}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-1 rounded-xl bg-muted p-3">
        {config.kind !== "PAYMENT" && (
          <Toggle
            label={
              config.kind === "EMAIL"
                ? "Gửi email cho khách"
                : config.kind === "WEB_PUSH"
                  ? "Gửi thông báo đẩy"
                  : "Bật tính năng AI"
            }
            checked={enabled}
            onChange={(value) => {
              setSaved(false);
              setEnabled(value);
            }}
          />
        )}
        {config.kind === "AI" && enabled && (
          <>
            {AI_FEATURES.map(([key, label]) => (
              <Toggle
                key={key}
                label={label}
                checked={values[key] === true}
                onChange={(value) => set(key, value)}
              />
            ))}
            <label className="block space-y-1 pt-1 text-sm">
              <span>Mức dùng AI</span>
              <select
                className={field}
                value={Number(values.monthlyLimit) || 300}
                onChange={(event) =>
                  set("monthlyLimit", Number(event.target.value))
                }
              >
                {AI_LIMITS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {config.kind === "EMAIL" && enabled && (
          <label className="block space-y-1 pt-1 text-sm">
            <span>Tên người gửi khách nhìn thấy</span>
            <input
              className={field}
              value={text(values.fromName)}
              placeholder="Nhà trọ An Bình"
              onChange={(event) => set("fromName", event.target.value)}
            />
          </label>
        )}
        {config.kind === "PAYMENT" && (
          <>
            <Toggle
              label="Nhận tiền mặt"
              checked={values.cashEnabled === true}
              onChange={(value) => set("cashEnabled", value)}
            />
            <Toggle
              label="Nhận chuyển khoản (có mã VietQR)"
              checked={values.bankTransferEnabled === true}
              onChange={(value) => set("bankTransferEnabled", value)}
            />
            {values.bankTransferEnabled === true && (
              <div className="grid gap-2 pb-2 sm:grid-cols-2">
                <label className="space-y-1 text-sm sm:col-span-2">
                  <span>Ngân hàng</span>
                  <select
                    className={field}
                    value={text(values.bankBin)}
                    onChange={(event) => {
                      const bank = BANKS.find(
                        (item) => item.bin === event.target.value,
                      );
                      set("bankBin", bank?.bin ?? "");
                      set("bankName", bank?.name ?? "");
                    }}
                  >
                    <option value="">Chọn ngân hàng…</option>
                    {BANKS.map((bank) => (
                      <option key={bank.bin} value={bank.bin}>
                        {bank.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm">
                  <span>Số tài khoản</span>
                  <input
                    className={field}
                    inputMode="numeric"
                    value={text(values.accountNumber)}
                    onChange={(event) =>
                      set(
                        "accountNumber",
                        event.target.value.replace(/[^0-9A-Za-z]/g, ""),
                      )
                    }
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span>Tên chủ tài khoản</span>
                  <input
                    className={field}
                    value={text(values.accountName)}
                    placeholder="NGUYEN VAN A"
                    onChange={(event) =>
                      set("accountName", event.target.value.toUpperCase())
                    }
                  />
                </label>
              </div>
            )}
            {!!text(config.settings.tmnCode) && (
              <Toggle
                label="Cho khách trả online qua VNPay"
                checked={values.vnpayEnabled === true}
                onChange={(value) => set("vnpayEnabled", value)}
              />
            )}
            {!!text(config.settings.partnerCode) && (
              <Toggle
                label="Cho khách trả online qua MoMo"
                checked={values.momoEnabled === true}
                onChange={(value) => set("momoEnabled", value)}
              />
            )}
            {!text(config.settings.tmnCode) &&
              !text(config.settings.partnerCode) && (
                <p className="py-1 text-xs text-muted-foreground">
                  Thanh toán online (VNPay/MoMo) chưa được hệ thống cấu hình.
                </p>
              )}
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-success">
          Đã lưu.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={save.isPending} onClick={() => void submit(custom)}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
        {config.customAllowed !== false && (
          <Button variant="ghost" onClick={onAdvanced}>
            {custom ? "Sửa cấu hình riêng" : "Dùng cấu hình riêng"}
          </Button>
        )}
        {custom && config.platformAvailable && (
          <Button
            variant="ghost"
            disabled={save.isPending}
            onClick={() => void submit(false)}
          >
            Quay về mặc định
          </Button>
        )}
      </div>
    </div>
  );
}
