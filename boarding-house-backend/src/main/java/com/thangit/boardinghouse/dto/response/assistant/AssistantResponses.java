package com.thangit.boardinghouse.dto.response.assistant;

import java.util.List;

public final class AssistantResponses {
    private AssistantResponses() {}

    /** reason: AI_FEATURE_DISABLED | NO_ACTIVE_RENTAL | AI_PROPERTY_REQUIRED khi chưa dùng được. */
    /** mode: AI (Gemini, dự phòng OpenRouter, lùi về quy tắc khi lỗi) hoặc RULE_BASED (chưa cấu hình AI). */
    public record Availability(boolean available, String reason, String mode, List<String> suggestions) {}

    public record ChatAnswer(String status, String resultCode, String answer, String via) {}
}
