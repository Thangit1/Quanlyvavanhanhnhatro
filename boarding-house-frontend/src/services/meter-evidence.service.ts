import { apiClient, type ApiEnvelope } from "./api-client";

export type MeterEvidence = {
  id: number;
  code: string;
  name: string;
  mime: string;
  size: number;
  stage: string;
  state: string;
};
export type MeterEvidenceFile = {
  id: number;
  evidence_code: string;
  original_name: string;
  stage: string;
};
export type MeterEvidenceEvent = {
  id: number;
  meter_type: string;
  old_code: string;
  new_code: string;
  evidence_reference: string;
  occurred_at: string;
  old_reading: string | number;
  removed_reading?: string | number | null;
  new_reading: string | number;
  reason: string;
  evidenceFiles: MeterEvidenceFile[];
};
export const meterEvidenceService = {
  async upload(
    room: number,
    type: string,
    purpose: string,
    stage: string,
    file: File,
    key: string,
  ) {
    const body = new FormData();
    body.set("type", type);
    body.set("purpose", purpose);
    body.set("stage", stage);
    body.set("file", file);
    const { data } = await apiClient.post<ApiEnvelope<MeterEvidence>>(
      `/admin/meter-evidence/rooms/${room}`,
      body,
      { headers: { "Idempotency-Key": key, "Content-Type": undefined } },
    );
    return data.data;
  },
  async remove(id: number) {
    await apiClient.delete(`/admin/meter-evidence/${id}`);
  },
  async file(id: number, signal?: AbortSignal) {
    const { data } = await apiClient.get<Blob>(
      `/admin/meter-evidence/${id}/file`,
      { responseType: "blob", signal },
    );
    return data;
  },
  async history(room: number, page: number, signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiEnvelope<MeterEvidenceEvent[]>>(
      `/admin/meter-evidence/rooms/${room}/history`,
      { params: { page }, signal },
    );
    return data.data;
  },
};
