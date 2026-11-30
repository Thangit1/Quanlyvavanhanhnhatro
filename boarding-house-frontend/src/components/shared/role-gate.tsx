"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PageLoading } from "@/components/shared/dashboard-ui";
import { useAuth } from "@/providers/auth-provider";
import { roleHome, type Role } from "@/types/auth";

/**
 * Chặn cả nhánh route theo vai trò TRƯỚC khi trang con render (trang con có thể gọi API ngay khi mount).
 * Chưa đăng nhập → /login; sai vai trò → trang chủ của vai trò hiện tại.
 */
export function RoleGate({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const { user, isBootstrapping } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = !!user && roles.includes(user.activeRole);
  useEffect(() => {
    if (isBootstrapping || allowed) return;
    router.replace(
      user
        ? roleHome[user.activeRole]
        : `/login?redirect=${encodeURIComponent(pathname)}`,
    );
  }, [allowed, isBootstrapping, pathname, router, user]);
  if (isBootstrapping || !allowed) return <PageLoading />;
  return <>{children}</>;
}
