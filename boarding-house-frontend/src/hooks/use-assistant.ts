"use client";
import { useMutation } from "@tanstack/react-query";
import { useScopedQuery as useQuery } from "@/hooks/use-scoped-query";
import {
  assistantService,
  type AssistantChatRequest,
} from "@/services/assistant.service";

export const useAssistantAvailability = (
  propertyId: number | undefined,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ["assistant-availability", propertyId ?? null],
    queryFn: ({ signal }) => assistantService.availability(propertyId, signal),
    enabled,
    retry: 0,
    staleTime: 60_000,
  });

/** Chỉ hỏi đáp; không thay đổi dữ liệu nên không cần làm mới truy vấn khác. */
export const useAssistantChat = () =>
  useMutation({
    mutationFn: (payload: AssistantChatRequest) =>
      assistantService.chat(payload),
  });
