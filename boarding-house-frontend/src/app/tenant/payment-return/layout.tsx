import { TenantShell } from "@/components/tenant/tenant-shell";

/** Trang quay về sau cổng thanh toán cũng dùng khung khách thuê chung (có menu để quay lại hóa đơn). */
export default function PaymentReturnLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TenantShell>{children}</TenantShell>;
}
