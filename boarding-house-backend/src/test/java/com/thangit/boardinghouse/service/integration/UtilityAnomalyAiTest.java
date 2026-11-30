package com.thangit.boardinghouse.service.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class UtilityAnomalyAiTest {
    final UtilityAnomalyAi ai = new UtilityAnomalyAi(new AiOperations(null, null, null, JsonMapper.builder().build(), null));

    @Test
    void describeSendsOnlyNumbersAndTheTriggeredRule() {
        String text = UtilityAnomalyAi.describe("ELECTRICITY", new BigDecimal("400.000"),
                List.of(new UtilityAnomalyAi.Point("2026-10", new BigDecimal("95.000")),
                        new UtilityAnomalyAi.Point("2026-09", new BigDecimal("102"))),
                new BigDecimal("3.000"), "HIGH");
        assertThat(text).contains("điện (kWh)", "kỳ này: 400", "2026-10 = 95", "2026-09 = 102", "vượt 3 lần kỳ trước");
        assertThat(text).doesNotContainIgnoringCase("phòng").doesNotContain("@");
    }

    @Test
    void describeHandlesZeroUsageAndMissingHistory() {
        String text = UtilityAnomalyAi.describe("WATER", BigDecimal.ZERO, List.of(), new BigDecimal("3"), "ZERO");
        assertThat(text).contains("nước (m3)", "Chưa có kỳ trước", "bằng 0");
    }

    @Test
    void parsesExplanationAndCapsItems() {
        var e = ai.parse("""
                {"summary":"Lượng điện tăng gấp 4 lần kỳ trước.",
                 "likelyCauses":["Nhập nhầm chỉ số","Thêm điều hòa","Đồng hồ hỏng","Ý thứ tư bị bỏ"],
                 "suggestedChecks":["Chụp lại đồng hồ", "  "]}""", "GEMINI");
        assertThat(e.status()).isEqualTo("EXPLAINED");
        assertThat(e.likelyCauses()).hasSize(3).doesNotContain("Ý thứ tư bị bỏ");
        assertThat(e.suggestedChecks()).containsExactly("Chụp lại đồng hồ");
        assertThat(e.requiresHumanReview()).isTrue();
    }

    @Test
    void rejectsMissingSummaryOrMalformedJson() {
        for (String raw : new String[]{"{\"likelyCauses\":[\"x\"]}", "không phải JSON"})
            assertThatThrownBy(() -> ai.parse(raw, "GEMINI")).isInstanceOf(AuthException.class)
                    .hasMessageContaining("AI_RESPONSE_INVALID");
    }

    @Test
    void providerErrorsMapToClearCodes() {
        assertThat(AiOperations.providerError(403, "The Gemini API free tier is not available... set up billing")).isEqualTo("AI_BILLING_REQUIRED");
        assertThat(AiOperations.providerError(403, "API key not valid")).isEqualTo("AI_AUTH_REJECTED");
        assertThat(AiOperations.providerError(429, "")).isEqualTo("AI_QUOTA_EXCEEDED");
        assertThat(AiOperations.providerError(404, "")).isEqualTo("AI_MODEL_NOT_AVAILABLE");
        assertThat(AiOperations.providerError(503, "")).isEqualTo("AI_PROVIDER_BUSY");
        assertThat(AiOperations.providerError(500, "")).isEqualTo("AI_PROVIDER_REJECTED");
    }
}
