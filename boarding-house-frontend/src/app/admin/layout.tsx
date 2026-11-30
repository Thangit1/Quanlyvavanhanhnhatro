import { RoleGate } from "@/components/shared/role-gate";

/** Trang quản trị: chủ nhà, quản lý; kế toán chỉ một số trang chỉ đọc (AdminShell readOnly kiểm tiếp). Chặn vai trò khác trước khi trang con gọi API. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate roles={["OWNER", "MANAGER", "ACCOUNTANT"]}>{children}</RoleGate>
  );
}
