"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { apiErrorMessage } from "@/lib/api-error";
import { authService } from "@/services/auth.service";

export function AdminChangePasswordPage() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [logoutOthers, setLogoutOthers] = useState(true);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const valid =
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password) &&
    password === confirm &&
    password !== current;

  const submit = async () => {
    setSaving(true);
    setMessage("");
    try {
      await authService.changePassword({
        currentPassword: current,
        newPassword: password,
        confirmPassword: confirm,
        logoutOtherSessions: logoutOthers,
      });
      setCurrent("");
      setPassword("");
      setConfirm("");
      setMessage("Mật khẩu đã được cập nhật.");
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="surface-card max-w-2xl space-y-5 p-5 sm:p-6">
      <p className="text-sm text-muted-foreground">
        Nhập mật khẩu hiện tại để xác nhận danh tính. Không cần dùng email.
      </p>
      {message && (
        <p
          role="status"
          className="rounded-xl bg-accent p-3 font-semibold text-link"
        >
          {message}
        </p>
      )}
      <label className="block space-y-2 text-sm font-semibold">
        <span>Mật khẩu hiện tại</span>
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5"
        />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        <span>Mật khẩu mới</span>
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5"
        />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        <span>Xác nhận mật khẩu mới</span>
        <input
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5"
        />
      </label>
      <ul className="list-inside list-disc space-y-1 rounded-xl bg-muted p-4 text-sm text-secondary-foreground">
        <li>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số</li>
        <li>Khác mật khẩu hiện tại và xác nhận phải khớp</li>
      </ul>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={logoutOthers}
          onChange={(event) => setLogoutOthers(event.target.checked)}
          className="mt-1 size-4"
        />
        <span>
          <b>Thu hồi các phiên đăng nhập khác</b>
          <small className="block text-muted-foreground">
            Các phiên khác sẽ cần đăng nhập lại.
          </small>
        </span>
      </label>
      <button
        type="button"
        disabled={!current || !valid || saving}
        onClick={() => void submit()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-primary-hover disabled:opacity-40"
      >
        <KeyRound className="size-4" />
        {saving ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
      </button>
    </section>
  );
}
