import { apiClient, type ApiEnvelope } from "@/services/api-client";

export type AssistantTurn = { role: "user" | "assistant"; text: string };

export type AssistantAvailability = {
  available: boolean;
  /** AI_FEATURE_DISABLED | NO_ACTIVE_RENTAL | AI_PROPERTY_REQUIRED | NO_PROPERTY */
  reason: string | null;
  /** AI: Gemini (dự phòng OpenRouter, lỗi thì lùi về quy tắc) · RULE_BASED: trả lời theo quy tắc. */
  /** GUIDE: người thuê chưa có phòng, chỉ hỏi được cách dùng app. */
  mode: "AI" | "RULE_BASED" | "GUIDE" | null;
  suggestions: string[];
};

export type AssistantChatRequest = {
  message: string;
  history: AssistantTurn[];
  propertyId?: number;
};

export type AssistantAnswer = {
  status: "ANSWERED" | "ERROR";
  resultCode: string;
  answer: string | null;
  via: string | null;
};

/** Trợ lý AI chỉ đọc dữ liệu trong phạm vi phiên đăng nhập (người thuê, chủ nhà, quản lý). */
export const assistantService = {
  availability: async (propertyId?: number, signal?: AbortSignal) =>
    (
      await apiClient.get<ApiEnvelope<AssistantAvailability>>(
        "/assistant/availability",
        { params: propertyId ? { propertyId } : undefined, signal },
      )
    ).data.data,
  chat: async (payload: AssistantChatRequest) =>
    (
      await apiClient.post<ApiEnvelope<AssistantAnswer>>(
        "/assistant/chat",
        payload,
        {
          timeout: 30000,
          headers: { "Idempotency-Key": crypto.randomUUID() },
        },
      )
    ).data.data,
};
