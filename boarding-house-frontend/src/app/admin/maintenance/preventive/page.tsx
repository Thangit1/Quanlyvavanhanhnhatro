import { PreventivePage } from "@/components/admin/maintenance/maintenance-resource-pages";
export default function Page() {
  return (
    <Suspense fallback={<p role="status">Đang tải kế hoạch bảo trì...</p>}>
      <PreventivePage />
    </Suspense>
  );
}
import { Suspense } from "react";
