import { RoleGate } from "@/components/shared/role-gate";

/** Cổng quản lý. Chặn vai trò khác trước khi trang con gọi API. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <RoleGate roles={["MANAGER"]}>{children}</RoleGate>;
}
