import { OperationsWorkspace } from "@/components/admin/maintenance/operations-workspace";
import { positiveId } from "@/lib/maintenance-proposals";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; maintenanceId?: string }>;
}) {
  const params = await searchParams;
  const tab = ["assets", "materials", "approvals", "costs", "history"].includes(
    params.tab ?? "",
  )
    ? (params.tab as "assets" | "materials" | "approvals" | "costs" | "history")
    : "assets";
  return (
    <OperationsWorkspace
      key={`${tab}-${params.maintenanceId ?? ""}`}
      initialTab={tab}
      maintenanceId={positiveId(params.maintenanceId)}
    />
  );
}
