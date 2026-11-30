import { RoleGate } from "@/components/shared/role-gate";

/** Cổng chủ nhà. Chặn vai trò khác trước khi trang con gọi API. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <RoleGate roles={["OWNER"]}>{children}</RoleGate>;
}
