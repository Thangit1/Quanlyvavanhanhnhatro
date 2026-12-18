import { apiClient, type ApiEnvelope } from "./api-client";

export type HandoverEvidenceFile = {
  id: number;
  evidence_code: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  uploaded_at?: string;
  actor_name?: string;
};
type UploadResult = {
  id: number;
  code: string;
  name: string;
  mime: string;
  size: number;
};
const toFile = (file: UploadResult): HandoverEvidenceFile => ({
  id: file.id,
  evidence_code: file.code,
  original_name: file.name,
  mime_type: file.mime,
  file_size: file.size,
});
export const handoverEvidenceService = {
  async search(keyword: string, page: number, signal?: AbortSignal) {
    const { data } = await apiClient.get<
      ApiEnvelope<
        {
          report_code: string | null;
          contract_id: number;
          contract_code: string;
          room_code: string;
          version: number;
        }[]
      >
    >("/handover-evidence/reports", { params: { keyword, page }, signal });
    return data.data;
  },
  async upload(
    contract: number,
    file: File,
    key: string,
    progress: (value: number) => void,
  ) {
    if (file.size > 5 * 1024 * 1024) throw new Error("Ảnh vượt quá 5MB.");
    if (file.size > 4 * 1024 * 1024) {
      const hash = Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
        ),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
      const total = Math.ceil(file.size / 1048576);
      for (let index = 0; index < total; index++) {
        const body = new FormData();
        body.set(
          "file",
          file.slice(index * 1048576, (index + 1) * 1048576),
          "part.bin",
        );
        for (const [name, value] of Object.entries({
          index,
          total,
          name: file.name,
          mime: file.type,
          hash,
        }))
          body.set(name, String(value));
        const { data } = await apiClient.post<
          ApiEnvelope<{ complete: boolean; evidence: UploadResult | null }>
        >(`/handover-evidence/contracts/${contract}/parts`, body, {
          headers: { "Idempotency-Key": key, "Content-Type": undefined },
          onUploadProgress: (e) =>
            progress(
              Math.min(
                99,
                Math.round(
                  ((index + (e.total ? e.loaded / e.total : 0)) * 100) / total,
                ),
              ),
            ),
        });
        if (data.data.complete && data.data.evidence)
          return toFile(data.data.evidence);
      }
      throw new Error("Ảnh chưa được ghép hoàn tất; hãy tải lại.");
    }
    const body = new FormData();
    body.set("file", file);
    const { data } = await apiClient.post<
      ApiEnvelope<{
        id: number;
        code: string;
        name: string;
        mime: string;
        size: number;
      }>
    >(`/handover-evidence/contracts/${contract}`, body, {
      headers: { "Idempotency-Key": key, "Content-Type": undefined },
      onUploadProgress: (e) =>
        progress(
          e.total ? Math.min(99, Math.round((e.loaded * 100) / e.total)) : 0,
        ),
    });
    return {
      id: data.data.id,
      evidence_code: data.data.code,
      original_name: data.data.name,
      mime_type: data.data.mime,
      file_size: data.data.size,
    };
  },
  async remove(id: number) {
    await apiClient.delete(`/handover-evidence/${id}`);
  },
  async file(id: number, signal?: AbortSignal) {
    const chunks: Blob[] = [];
    let offset = 0;
    let size = 0;
    let type = "";
    do {
      const response = await apiClient.get<Blob>(
        `/handover-evidence/${id}/file`,
        { responseType: "blob", signal, params: { offset, length: 1048576 } },
      );
      const chunk = response.data;
      const nextSize = Number(response.headers?.["x-file-size"]);
      if (
        !Number.isSafeInteger(nextSize) ||
        nextSize <= 0 ||
        (offset > 0 && nextSize !== size)
      )
        throw new Error("Thiếu hoặc sai kích thước ảnh.");
      size = nextSize;
      type = chunk.type;
      if (size > 5242880 || chunk.size === 0 || size < offset + chunk.size)
        throw new Error("Dữ liệu ảnh không hợp lệ.");
      chunks.push(chunk);
      offset += chunk.size;
    } while (offset < size);
    return new Blob(chunks, { type });
  },
};
