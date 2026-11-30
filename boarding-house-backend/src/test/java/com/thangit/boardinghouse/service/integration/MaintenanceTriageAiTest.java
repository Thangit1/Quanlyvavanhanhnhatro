package com.thangit.boardinghouse.service.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.thangit.boardinghouse.common.exception.AuthException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class MaintenanceTriageAiTest {
    final MaintenanceTriageAi ai = new MaintenanceTriageAi(null,
            new AiOperations(null, null, null, JsonMapper.builder().build(), null));

    @Test
    void parsesValidSuggestionAndKeepsHumanReview() {
        var s = ai.parse("{\"category\":\"ELECTRICAL\",\"priority\":\"HIGH\",\"safetyRisk\":true,\"reason\":\"Ổ cắm bốc khói.\"}", "GEMINI");
        assertThat(s.status()).isEqualTo("SUGGESTED");
        assertThat(s.category()).isEqualTo("ELECTRICAL");
        assertThat(s.priority()).isEqualTo("HIGH");
        assertThat(s.safetyRisk()).isTrue();
        assertThat(s.requiresHumanReview()).isTrue();
    }

    @Test
    void acceptsMarkdownFenceAndLowercaseCodes() {
        var s = ai.parse("```json\n{\"category\":\"water\",\"priority\":\"low\",\"reason\":\"Vòi nhỏ giọt.\"}\n```", "GEMINI");
        assertThat(s.category()).isEqualTo("WATER");
        assertThat(s.priority()).isEqualTo("LOW");
        assertThat(s.safetyRisk()).isFalse();
    }

    @Test
    void urgentAlwaysMarksSafetyRisk() {
        var s = ai.parse("{\"category\":\"FIRE_SAFETY\",\"priority\":\"URGENT\",\"safetyRisk\":false}", "GEMINI");
        assertThat(s.safetyRisk()).isTrue();
    }

    @Test
    void rejectsCodesOutsideTheFormAndMalformedOutput() {
        for (String raw : new String[]{
                "{\"category\":\"PLUMBING\",\"priority\":\"HIGH\"}",
                "{\"category\":\"WATER\",\"priority\":\"CRITICAL\"}",
                "{\"category\":\"WATER\"}",
                "không phải JSON",
                ""})
            assertThatThrownBy(() -> ai.parse(raw, "GEMINI")).isInstanceOf(AuthException.class)
                    .hasMessageContaining("AI_RESPONSE_INVALID");
    }

    @Test
    void longReasonIsTruncated() {
        var s = ai.parse("{\"category\":\"OTHER\",\"priority\":\"LOW\",\"reason\":\"" + "a".repeat(500) + "\"}", "GEMINI");
        assertThat(s.reason()).hasSize(300);
    }

    @Test
    void detectsPersonalDataBeforeCallingProvider() {
        assertThat(MaintenanceTriageAi.containsPersonalData("Gọi em số 0912 345 678 nhé")).isTrue();
        assertThat(MaintenanceTriageAi.containsPersonalData("Liên hệ a.b@example.com")).isTrue();
        assertThat(MaintenanceTriageAi.containsPersonalData("Số CCCD của em là...")).isTrue();
        assertThat(MaintenanceTriageAi.containsPersonalData("Ổ cắm phòng 101 bốc khói, có mùi khét")).isFalse();
    }
}
