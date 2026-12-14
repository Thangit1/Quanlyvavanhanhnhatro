"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { accountProvisioningService } from "@/services/account-provisioning.service";
import { apiErrorMessage } from "@/lib/api-error";
import { PasswordInput } from "@/components/auth/password-input";
export default function Page() {
  const { user, isBootstrapping, logout } = useAuth();
  const router = useRouter();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isBootstrapping && !user) router.replace("/login");
  }, [isBootstrapping, user, router]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError("");
    if (data.get("newPassword") !== data.get("confirmPassword")) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setBusy(true);
    try {
      await accountProvisioningService.changeInitialPassword({
        currentPassword: String(data.get("currentPassword")),
        newPassword: String(data.get("newPassword")),
        confirmPassword: String(data.get("confirmPassword")),
      });
      await logout();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const input = "min-h-12 w-full rounded-xl border border-border p-3 text-sm";
  return (
    <main className="grid min-h-screen place-items-center bg-muted p-5">
      <section className="w-full max-w-lg space-y-5 surface-card p-8 ">
        <p className="font-bold text-link">SmartHome AI</p>
        <h1 className="text-2xl font-extrabold">Đổi mật khẩu khởi tạo</h1>
        {isBootstrapping || !user ? (
          <p role="status">Đang kiểm tra phiên đăng nhập...</p>
        ) : (
          <>
            <p className="text-sm leading-6 text-secondary-foreground">
              {user.email || user.phone || user.fullName}: đặt mật khẩu riêng
              trước khi vào hệ thống. Sau khi đổi, đăng nhập lại bằng mật khẩu
              mới.
            </p>
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-danger-muted p-3 text-sm text-danger"
              >
                {error}
              </p>
            )}
            <form onSubmit={submit}>
              <fieldset disabled={busy} className="space-y-5">
                <div className="space-y-2 text-sm font-semibold">
                  <label htmlFor="currentPassword" className="block">
                    Mật khẩu khởi tạo / hiện tại
                  </label>
                  <PasswordInput
                    id="currentPassword"
                    className={input}
                    name="currentPassword"
                    autoComplete="current-password"
                    required
                    maxLength={72}
                  />
                </div>
                <div className="space-y-2 text-sm font-semibold">
                  <label htmlFor="newPassword" className="block">
                    Mật khẩu mới
                  </label>
                  <PasswordInput
                    id="newPassword"
                    className={input}
                    name="newPassword"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={72}
                    pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).+"
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.
                  </span>
                </div>
                <div className="space-y-2 text-sm font-semibold">
                  <label htmlFor="confirmPassword" className="block">
                    Xác nhận mật khẩu mới
                  </label>
                  <PasswordInput
                    id="confirmPassword"
                    className={input}
                    name="confirmPassword"
                    autoComplete="new-password"
                    required
                    maxLength={72}
                  />
                </div>
                <button className="w-full rounded-xl bg-primary hover:bg-primary-hover p-3 text-sm font-bold text-white disabled:opacity-50">
                  {busy
                    ? "Đang đổi mật khẩu..."
                    : "Đổi mật khẩu và đăng nhập lại"}
                </button>
                <button
                  type="button"
                  className="w-full text-sm font-semibold text-muted-foreground"
                  onClick={() => void logout()}
                >
                  Đăng xuất
                </button>
              </fieldset>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
