"use client";

import { useState } from "react";
import { ContractDocument } from "./contract-document";
import { parseContractDocument } from "@/lib/contract-document";
import { CheckCircle2, Circle, FileCheck2 } from "lucide-react";
import { formatDate } from "@/lib/format";
import {
  onboardingStageLabel,
  type OnboardingDetail,
  type OnboardingRow,
} from "@/types/contract-onboarding";

export function ContractConfirmationProgress({
  detail: d,
  busy,
  onConfirm,
}: {
  detail: OnboardingDetail;
  busy: boolean;
  onConfirm: (version: OnboardingRow) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [read, setRead] = useState(false);
  const p = d.progress;
  const readable =
    !!d.contractVersion &&
    parseContractDocument(String(d.contractVersion.content ?? "")).readable;
  return (
    <div id="contract-content" className="scroll-mt-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-link">
            Tiến độ xác nhận hợp đồng
          </p>
          <h2 className="mt-1 text-xl font-bold">
            {String(d.context.code ?? "Hợp đồng")}
          </h2>
          <p className="mt-1 text-sm text-secondary-foreground">
            {String(d.context.tenant_name ?? "Chưa liên kết người thuê")} ·{" "}
            {String(d.context.property_name)} / {String(d.context.room_code)}
          </p>
        </div>
        <span className="rounded-full bg-accent px-3 py-2 text-sm font-medium text-link">
          {onboardingStageLabel[p.stage] ?? p.stage}
        </span>
      </div>
      {p.bothConfirmed && (
        <p
          role="status"
          className="rounded-xl border border-success-border bg-success-muted p-3 text-sm font-semibold text-emerald-900"
        >
          Hai bên đã xác nhận nội dung hợp đồng.
          {!p.checkinCompleted &&
            " Hợp đồng sẽ có hiệu lực sau khi đủ điều kiện và hoàn tất nhận phòng."}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ["Người thuê", p.tenant],
          ["Bên cho thuê", p.landlord],
        ].map(([label, value]) => {
          const party = value as typeof p.tenant;
          return (
            <div
              key={String(label)}
              className={`rounded-xl border p-4 ${party.confirmed ? "border-success-border bg-success-muted" : "border-border bg-muted"}`}
            >
              <p className="font-semibold">{String(label)}</p>
              <p className="mt-1 text-sm">
                {party.confirmed ? "Đã xác nhận" : "Chưa xác nhận"} · Phiên bản{" "}
                {String(d.contractVersion?.version ?? "chưa chốt")}
              </p>
              {party.confirmedAt && (
                <p className="mt-1 text-xs text-secondary-foreground">
                  {party.actorName ? `${party.actorName} · ` : ""}
                  {formatDate(party.confirmedAt, true)}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!d.procedureSteps && (
        <div>
          <p className="mb-2 text-sm font-semibold">
            Điều kiện nhận phòng · {p.completedCount}/{p.checklist.length}
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {p.checklist.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-2 rounded-lg bg-muted p-2 text-sm"
              >
                {item.completed ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-success"
                  />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                )}
                <span>{item.label}</span>
                <span className="sr-only">
                  {item.completed ? "Đã hoàn tất" : "Chưa hoàn tất"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.contractVersion && typeof d.contractVersion.content === "string" && (
        <>
          <details
            className="rounded-xl border bg-muted p-4"
            onToggle={(e) => {
              if (e.currentTarget.open) setOpened(true);
            }}
          >
            <summary className="cursor-pointer font-semibold">
              Đọc đầy đủ nội dung hợp đồng · Phiên bản{" "}
              {String(d.contractVersion.version)}
            </summary>
            <ContractDocument
              version={d.contractVersion}
              confirmations={d.contractConfirmations}
            />
          </details>
          {!p.contentCurrent && (
            <p role="alert" className="text-sm text-warning">
              Nội dung đã thay đổi so với bản này. Bên cho thuê cần chốt phiên
              bản mới trước khi hai bên xác nhận.
            </p>
          )}
          {p.ownConfirmed ? (
            <p
              role="status"
              className="flex items-center gap-2 font-semibold text-success"
            >
              <FileCheck2 className="size-5" />
              {p.confirmedByCurrentActor
                ? "Bạn đã xác nhận hợp đồng cho phiên bản này."
                : "Bên cho thuê đã xác nhận phiên bản này; không cần xác nhận lại."}
            </p>
          ) : (
            p.canConfirm && (
              <div className="space-y-3">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={read}
                    disabled={!opened || busy || !readable}
                    onChange={(e) => setRead(e.target.checked)}
                  />
                  Tôi đã mở, đọc đầy đủ nội dung và đồng ý với phiên bản hợp
                  đồng này.
                </label>
                {!opened && (
                  <p className="text-xs text-muted-foreground">
                    Mở phần nội dung hợp đồng ở trên trước khi xác nhận.
                  </p>
                )}
                <button
                  type="button"
                  disabled={!opened || !read || busy || !readable}
                  className="min-h-11 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Xác nhận ${p.ownParty === "TENANT" ? "bên thuê" : "bên cho thuê"} đã đồng ý hợp đồng phiên bản ${d.contractVersion!.version}? Thao tác này chưa phải xác nhận nhận phòng.`,
                      )
                    )
                      onConfirm(d.contractVersion!);
                  }}
                >
                  {busy
                    ? "Đang ghi nhận…"
                    : p.ownParty === "TENANT"
                      ? "Tôi đã đọc và đồng ý xác nhận hợp đồng"
                      : "Xác nhận hợp đồng"}
                </button>
              </div>
            )
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">{d.confirmationNotice}</p>
    </div>
  );
}
