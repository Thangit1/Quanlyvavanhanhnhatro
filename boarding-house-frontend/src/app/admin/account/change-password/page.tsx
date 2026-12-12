import { AdminShell } from "@/components/admin/admin-shell";
import { AdminChangePasswordPage } from "@/components/admin/admin-change-password-page";

export default function Page() {
  return (
    <AdminShell
      title="Đổi mật khẩu"
      subtitle="Bảo vệ tài khoản của bạn."
      readOnly
    >
      <AdminChangePasswordPage />
    </AdminShell>
  );
}
