import { AdminChangePasswordPage } from "@/components/admin/admin-change-password-page";
export default function Page() {
  return (
    <main className="mx-auto max-w-[1800px] space-y-6 p-4 sm:p-6">
      <h1 className="text-2xl font-bold tracking-tight">Đổi mật khẩu</h1>
      <AdminChangePasswordPage />
    </main>
  );
}
