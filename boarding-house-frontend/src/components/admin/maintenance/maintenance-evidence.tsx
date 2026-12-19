"use client";
import { useState } from "react";
import {
  useMaintenanceEvidence,
  useMaintenanceFile,
} from "@/hooks/use-admin-maintenance";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/format";
import { PropertyImage, IMAGE_TYPES } from "@/components/shared/image-upload";
import type { MaintenanceAttachment } from "@/types/admin-maintenance";
export function MaintenanceEvidence({ taskId }: { taskId: number }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const query = useMaintenanceEvidence(taskId);
  const attachment = useMaintenanceFile(taskId);
  async function download(file: MaintenanceAttachment) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const blob = await attachment.mutateAsync(file.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.file_name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface-card p-5 sm:p-6">
      <h2 className="font-bold">Ảnh và bằng chứng sửa chữa</h2>
      {query.isLoading ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Đang tải bằng chứng…
        </p>
      ) : query.isError ? (
        <button
          className="mt-3 text-sm text-danger"
          onClick={() => void query.refetch()}
        >
          Không tải được bằng chứng. Thử lại
        </button>
      ) : (
        <div className="mt-3 space-y-2">
          {query.data?.map((file) => (
            <div key={file.id} className="space-y-2">
              {IMAGE_TYPES.includes(file.mime_type) && (
                <PropertyImage
                  src={`/admin/operations/tasks/${taskId}/attachments/${file.id}`}
                  alt={`Minh chứng: ${file.file_name}`}
                  className="h-48 w-full"
                />
              )}
              <button
                disabled={busy}
                onClick={() => void download(file)}
                className="block w-full rounded-xl border p-3 text-left text-sm text-link disabled:opacity-50"
              >
                {file.file_name} · {file.attachment_type}
                <span className="mt-1 block text-xs text-muted-foreground">
                  {formatDate(file.created_at, true)} ·{" "}
                  {Math.ceil(file.file_size / 1024)} KB
                </span>
              </button>
            </div>
          ))}
          {!query.data?.length && (
            <p className="text-sm text-muted-foreground">
              Chưa có tệp đính kèm.
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
