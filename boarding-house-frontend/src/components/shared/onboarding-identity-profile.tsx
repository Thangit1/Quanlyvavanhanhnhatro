"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { OnboardingDetail } from "@/types/contract-onboarding";
import { dateInputValue, formatDate, formatDateOnly } from "@/lib/format";
import { apiErrorMessage } from "@/lib/api-error";

const input =
  "mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const button =
  "rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-40";

export function OnboardingIdentityProfile({
  detail: d,
  portal,
  busy,
  act,
}: {
  detail: OnboardingDetail;
  portal: "admin" | "tenant" | "accountant";
  busy: boolean;
  act: (path: string, payload: unknown, put?: boolean) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [reference, setReference] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const reviewLock = useRef(false);
  const p = d.identityProfile;
  if (!p) return null;
  return (
    <section
      id="identity-profile"
      className="scroll-mt-6 space-y-3 rounded-xl border p-4"
    >
      <h3 className="font-semibold">Hồ sơ định danh người thuê</h3>
      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={`text-sm ${notice.error ? "text-danger" : "text-success"}`}
        >
          {notice.text}
        </p>
      )}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {p.fields.map((f) => (
          <div
            key={f.key}
            className={
              f.present
                ? "text-secondary-foreground"
                : "font-semibold text-warning"
            }
          >
            <dt>{f.label}</dt>
            <dd>{f.present ? "Đã có" : "Chưa cập nhật"}</dd>
          </div>
        ))}
      </dl>
      {d.identityVerified && p.verification ? (
        <div
          role="status"
          className="space-y-2 rounded-xl bg-muted p-3 text-sm"
        >
          <p className="font-semibold text-success">Hồ sơ đã xác minh</p>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Người thực hiện</dt>
              <dd>{String(p.verification.actor_name ?? "—")}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Thời gian xác minh</dt>
              <dd>
                {formatDate(
                  p.verification.verified_at
                    ? String(p.verification.verified_at)
                    : null,
                  true,
                )}
              </dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-muted-foreground">Mã tham chiếu chứng từ</dt>
              <dd className="break-words">
                {String(p.verification.evidence_reference ?? "—")}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="text-sm text-warning">
          {p.complete
            ? "Hồ sơ đã đầy đủ, cần đối chiếu chứng từ thực tế trước khi xác minh."
            : "Cần bổ sung thông tin còn thiếu trước khi xác minh."}
        </p>
      )}
      {p.canEdit && (
        <button
          type="button"
          disabled={busy || verifying}
          className={button}
          onClick={() => setEditing(true)}
        >
          Cập nhật hồ sơ người thuê
        </button>
      )}
      {portal === "tenant" && (
        <Link
          href="/tenant/account"
          className="block text-sm text-link underline"
        >
          Bổ sung hồ sơ của tôi theo quy trình tài khoản
        </Link>
      )}
      {editing && p.canEdit && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="identity-edit-title"
          className="space-y-3 rounded-xl bg-muted p-4"
        >
          <h4 id="identity-edit-title" className="font-semibold">
            Cập nhật hồ sơ người thuê
          </h4>
          <form
            key={p.dataHash}
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const success = await act(
                "identity-profile",
                {
                  fullName: f.get("fullName"),
                  dateOfBirth: f.get("dateOfBirth"),
                  phone: f.get("phone"),
                  identityType: f.get("identityType"),
                  identityNumber: f.get("identityNumber"),
                  permanentAddress: f.get("permanentAddress"),
                  dataHash: p.dataHash,
                },
                true,
              );
              if (success) {
                setEditing(false);
                setReviewed(false);
                setReviewing(false);
              }
            }}
          >
            <label className="text-sm">
              Họ tên
              <input
                name="fullName"
                required
                maxLength={150}
                defaultValue={p.full_name ?? ""}
                className={input}
              />
            </label>
            <label className="text-sm">
              Ngày sinh
              <input
                type="date"
                name="dateOfBirth"
                required
                max={dateInputValue(new Date().toISOString())}
                defaultValue={dateInputValue(p.date_of_birth)}
                className={input}
              />
            </label>
            <label className="text-sm">
              Số điện thoại
              <input
                type="tel"
                name="phone"
                required
                maxLength={20}
                defaultValue={p.phone ?? ""}
                className={input}
              />
            </label>
            <label className="text-sm">
              Loại giấy tờ
              <input
                name="identityType"
                required
                maxLength={30}
                placeholder="CCCD / CMND / PASSPORT"
                defaultValue={p.identity_type ?? ""}
                className={input}
              />
            </label>
            <label className="text-sm">
              Số giấy tờ tùy thân
              <input
                name="identityNumber"
                required={!p.identity_number}
                maxLength={50}
                placeholder={
                  p.identity_number
                    ? `Đang lưu ${p.identity_number}; để trống để giữ nguyên`
                    : "Nhập số giấy tờ"
                }
                className={input}
              />
            </label>
            <label className="text-sm sm:col-span-2">
              Địa chỉ thường trú
              <textarea
                name="permanentAddress"
                required
                maxLength={500}
                defaultValue={p.permanent_address ?? ""}
                className={input}
              />
            </label>
            <p className="text-xs text-secondary-foreground sm:col-span-2">
              Các thông tin khác được giữ nguyên. Thay đổi dữ liệu định danh yêu
              cầu đối chiếu lại; nếu nội dung hợp đồng thay đổi, hai bên cần xác
              nhận phiên bản mới.
            </p>
            <div className="flex gap-2 sm:col-span-2">
              <button disabled={busy} className={button}>
                Lưu hồ sơ
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditing(false)}
                className="px-3 text-sm"
              >
                Đóng
              </button>
            </div>
          </form>
        </div>
      )}
      {p.complete && d.progress.canVerifyIdentity && !editing && (
        <button
          type="button"
          disabled={busy || verifying}
          className={button}
          onClick={() => {
            setReviewing(true);
            setReviewed(false);
            setReference("");
            setNotice(null);
          }}
        >
          Xác minh hồ sơ
        </button>
      )}
      {reviewing && p.complete && d.progress.canVerifyIdentity && (
        <form
          key={p.dataHash}
          className="space-y-3 rounded-xl bg-accent p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || reviewLock.current) return;
            const actualReference = reference.trim();
            if (!actualReference || !reviewed) {
              setNotice({
                error: true,
                text: !actualReference
                  ? "Vui lòng nhập mã tham chiếu chứng từ thực tế đã kiểm tra."
                  : "Cần xác nhận đã đối chiếu chứng từ thực tế.",
              });
              return;
            }
            reviewLock.current = true;
            setVerifying(true);
            setNotice(null);
            try {
              const success = await act("identity-verification", {
                reference: actualReference,
                documentsReviewed: reviewed,
                dataHash: p.dataHash,
              });
              if (success) {
                setReviewing(false);
                setReviewed(false);
                setReference("");
                setNotice({
                  error: false,
                  text: "Đã xác minh hồ sơ người thuê.",
                });
              } else
                setNotice({
                  error: true,
                  text: "Xác minh chưa thành công. Vui lòng kiểm tra thông báo lỗi và thử lại.",
                });
            } catch (error) {
              setNotice({
                error: true,
                text: apiErrorMessage(
                  error,
                  "Không thể xác minh hồ sơ. Vui lòng thử lại.",
                ),
              });
            } finally {
              reviewLock.current = false;
              setVerifying(false);
            }
          }}
        >
          <h4 className="font-semibold">
            Đối chiếu hồ sơ với chứng từ thực tế
          </h4>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {p.fields.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd className="whitespace-pre-wrap">
                  {f.key === "date_of_birth"
                    ? formatDateOnly(p.date_of_birth)
                    : String(p[f.key as keyof typeof p] ?? "")}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">
            Số giấy tờ được che để bảo vệ dữ liệu. Đối chiếu đầy đủ với giấy tờ
            gốc hoặc tài liệu được lưu theo quy trình quản lý hồ sơ.
          </p>
          <label className="block text-sm">
            Mã tham chiếu chứng từ
            <input
              name="reference"
              required
              maxLength={500}
              placeholder="Ví dụ: HS-NT-001 hoặc BBXM-20261218-001"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              disabled={busy || verifying}
              className={input}
              aria-describedby="identity-reference-help"
            />
          </label>
          <p
            id="identity-reference-help"
            className="text-xs text-secondary-foreground"
          >
            Nhập mã hồ sơ, mã chứng từ hoặc số biên bản thực tế đã kiểm tra để
            phục vụ tra cứu và đối chiếu khi cần thiết.
          </p>
          <label className="flex gap-2 text-sm">
            <input
              required
              type="checkbox"
              checked={reviewed}
              disabled={busy || verifying}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            Tôi đã kiểm tra chứng từ thực tế và xác nhận thông tin hồ sơ khớp
            với giấy tờ.
          </label>
          <button
            type="submit"
            disabled={busy || verifying || !reviewed || !reference.trim()}
            className={button}
          >
            {verifying ? "Đang xác minh…" : "Xác nhận đã đối chiếu hồ sơ"}
          </button>
        </form>
      )}
    </section>
  );
}
