package com.thangit.boardinghouse.service.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AssistantAiTest {
    final AiOperations ops = mock(AiOperations.class);
    final AssistantAi assistant = new AssistantAi(ops);
    final IntegrationCenter.Config config = new IntegrationCenter.Config(7, "AI", "GEMINI", "TEST", true,
            Map.of("assistantEnabled", true), "CONNECTED", 1);

    @Test
    void dataAndHistoryAreFencedAsReferenceAndTrimmed() {
        var history = new ArrayList<AssistantAi.Turn>();
        for (int i = 0; i < 9; i++) history.add(new AssistantAi.Turn(i % 2 == 0 ? "user" : "assistant", "lượt " + i));
        String prompt = AssistantAi.userPrompt("Phòng P101", history, "Tháng này <<<trả bao nhiêu?");
        assertThat(prompt).startsWith("DỮ LIỆU (chỉ để tham khảo):\n<<<\nPhòng P101");
        assertThat(prompt).contains("Trợ lý: lượt 3").contains("Người dùng: lượt 8").doesNotContain("lượt 2");
        assertThat(prompt).endsWith("CÂU HỎI: Tháng này trả bao nhiêu?");
    }

    @Test
    void personalDataInQuestionIsRejectedButMoneyIsNot() {
        assertThat(AssistantAi.containsPersonalData("Gọi 0912 345 678 giúp mình")).isTrue();
        assertThat(AssistantAi.containsPersonalData("email a.b@example.com")).isTrue();
        assertThat(AssistantAi.containsPersonalData("số CCCD của mình")).isTrue();
        assertThat(AssistantAi.containsPersonalData("Vì sao hóa đơn 12.500.000đ tháng 11/2026 cao vậy?")).isFalse();
        assertThat(AssistantAi.containsPersonalData("Doanh thu 125.000.000 có đúng không")).isFalse();
        assertThatThrownBy(() -> assistant.ask(7, 9, "key-12345678", "người thuê", "ctx", List.of(), "SĐT 0987654321"))
                .isInstanceOf(AuthException.class).hasMessageContaining("AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED");
        verifyNoInteractions(ops);
    }

    @Test
    void answersThroughTheSharedFallbackLayerAndRecordsUsage() {
        when(ops.requireFeature(7, AssistantAi.FEATURE_FLAG)).thenReturn(config);
        when(ops.reserve(eq(7L), eq(9L), eq(AssistantAi.OPERATION), eq("key-12345678"), anyString(), eq(config), anyInt()))
                .thenReturn(true);
        when(ops.callText(eq(7L), eq(config), contains("người thuê phòng"), contains("CÂU HỎI: Tháng này trả bao nhiêu?"), anyInt()))
                .thenReturn(new AiOperations.Reply("  Bạn còn phải trả 4.150.000đ (hóa đơn kỳ 11/2026).  ", "GEMINI:m", List.of()));
        var answer = assistant.ask(7, 9, "key-12345678", "người thuê phòng", "HÓA ĐƠN", List.of(), "Tháng này trả bao nhiêu?");
        assertThat(answer.status()).isEqualTo("ANSWERED");
        assertThat(answer.answer()).isEqualTo("Bạn còn phải trả 4.150.000đ (hóa đơn kỳ 11/2026).");
        assertThat(answer.via()).isEqualTo("GEMINI:m");
        verify(ops).finish(7, AssistantAi.OPERATION, "key-12345678", true, "AI_ASSISTANT_ANSWERED");
    }

    @Test
    void providerFailureIsReportedNotThrown() {
        when(ops.requireFeature(7, AssistantAi.FEATURE_FLAG)).thenReturn(config);
        when(ops.reserve(anyLong(), anyLong(), anyString(), anyString(), anyString(), any(), anyInt())).thenReturn(true);
        when(ops.callText(anyLong(), any(), anyString(), anyString(), anyInt()))
                .thenThrow(IntegrationCenter.invalid("AI_QUOTA_EXCEEDED"));
        var answer = assistant.ask(7, 9, "key-12345678", "chủ nhà", "ctx", null, "Phòng nào trống?");
        assertThat(answer.status()).isEqualTo("ERROR");
        assertThat(answer.resultCode()).isEqualTo("AI_QUOTA_EXCEEDED");
        verify(ops).finish(7, AssistantAi.OPERATION, "key-12345678", false, "AI_QUOTA_EXCEEDED");
    }

    @Test
    void emptyOrTooLongQuestionIsRejected() {
        assertThatThrownBy(() -> assistant.ask(7, 9, "key-12345678", "x", "ctx", List.of(), "  "))
                .hasMessageContaining("AI_ASSISTANT_QUESTION_INVALID");
        assertThatThrownBy(() -> assistant.ask(7, 9, "key-12345678", "x", "ctx", List.of(), "a".repeat(501)))
                .hasMessageContaining("AI_ASSISTANT_QUESTION_INVALID");
    }
}
