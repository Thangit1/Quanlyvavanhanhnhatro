import { TenantShell } from "@/components/tenant/tenant-shell";

/** Cùng khung với các trang khách thuê khác (menu trái, header, điều hướng di động). */
export default function TenantHomeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TenantShell>{children}</TenantShell>;
}
