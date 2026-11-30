package com.thangit.boardinghouse.service.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Chuỗi dự phòng AI: model chính → model dự phòng → OpenRouter, không gọi mạng thật. */
class AiOperationsFallbackTest {
    record Reply(int status, String body) {}

    final IntegrationVault vault = mock(IntegrationVault.class);
    final AiOperations ai = new AiOperations(null, null, vault, JsonMapper.builder().build(), null);
    final List<String> calls = new ArrayList<>();

    static final String GEMINI_OK = "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"ok\\\":true}\"}]}}]}";
    static final String ROUTER_OK = "{\"choices\":[{\"message\":{\"content\":\"{\\\"ok\\\":true}\"}}]}";
    static final String QUOTA = "{\"error\":{\"code\":429,\"details\":[{\"retryDelay\":\"14909s\"}]}}";

    IntegrationCenter.Config config(String model, String fallbacks, String routed) {
        return new IntegrationCenter.Config(21, "AI", "GEMINI", "TEST", true,
                Map.of("model", model, "fallbackModels", fallbacks, "openrouterModel", routed), "CONNECTED", 1);
    }

    @SuppressWarnings("unchecked")
    void respond(Function<String, Reply> byUrl) throws Exception {
        HttpClient http = mock(HttpClient.class);
        when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenAnswer(invocation -> {
            String url = invocation.<HttpRequest>getArgument(0).uri().toString();
            calls.add(url);
            Reply reply = byUrl.apply(url);
            HttpResponse<String> response = mock(HttpResponse.class);
            when(response.statusCode()).thenReturn(reply.status());
            when(response.body()).thenReturn(reply.body());
            return response;
        });
        ai.http = http;
    }

    void keys(boolean router) {
        when(vault.read(anyLong(), anyString(), anyString())).thenAnswer(i ->
                i.getArgument(2).equals("API_KEY") ? "TEST-GEMINI-KEY"
                        : router && i.getArgument(2).equals("OPENROUTER_API_KEY") ? "TEST-ROUTER-KEY" : "");
    }

    @Test
    void targetsAreOrderedDedupedAndOpenRouterNeedsAKey() {
        keys(true);
        var targets = ai.targets(21, config("gemini-3-flash-preview", "gemini-3.6-flash, gemini-3-flash-preview;gemini-3.5-flash", "meta/llama:free"));
        assertThat(targets).extracting(AiOperations.Target::label).containsExactly(
                "GEMINI:gemini-3-flash-preview", "GEMINI:gemini-3.6-flash", "GEMINI:gemini-3.5-flash", "OPENROUTER:meta/llama:free");
        assertThat(ai.targets(21, config("m", "", "a/x:free, b/y:free,c/z:free,d/w:free")))
                .extracting(AiOperations.Target::label).containsExactly("GEMINI:m", "OPENROUTER:a/x:free", "OPENROUTER:b/y:free", "OPENROUTER:c/z:free");
        keys(false);
        assertThat(ai.targets(21, config("gemini-3-flash-preview", "", "meta/llama:free")))
                .extracting(AiOperations.Target::provider).containsExactly("GEMINI");
    }

    @Test
    void quotaOnPrimaryFallsBackAndPrimaryIsSkippedDuringCooldown() throws Exception {
        keys(false);
        respond(url -> url.contains("gemini-3.6-flash") ? new Reply(429, QUOTA) : new Reply(200, GEMINI_OK));
        var c = config("gemini-3.6-flash", "gemini-3-flash-preview", "");
        var first = ai.callJson(21, c, "sys", "user", 64);
        assertThat(first.via()).isEqualTo("GEMINI:gemini-3-flash-preview");
        assertThat(first.skipped()).containsExactly("GEMINI:gemini-3.6-flash=AI_QUOTA_EXCEEDED");
        calls.clear();
        var second = ai.callJson(21, c, "sys", "user", 64);
        assertThat(second.via()).isEqualTo("GEMINI:gemini-3-flash-preview");
        assertThat(second.skipped()).containsExactly("GEMINI:gemini-3.6-flash=COOLDOWN");
        assertThat(calls).hasSize(1).noneMatch(u -> u.contains("gemini-3.6-flash"));
    }

    @Test
    void rejectedGeminiKeySkipsOtherGeminiModelsAndUsesOpenRouter() throws Exception {
        keys(true);
        respond(url -> url.contains("openrouter.ai") ? new Reply(200, ROUTER_OK) : new Reply(403, "{\"error\":\"API key not valid\"}"));
        var reply = ai.callJson(21, config("gemini-3-flash-preview", "gemini-3.6-flash", "meta/llama:free"), "sys", "user", 64);
        assertThat(reply.via()).isEqualTo("OPENROUTER:meta/llama:free");
        assertThat(reply.text()).contains("\"ok\":true");
        assertThat(calls).hasSize(2).noneMatch(u -> u.contains("gemini-3.6-flash"));
    }

    @Test
    void allTargetsFailingReportsTheLastError() throws Exception {
        keys(false);
        respond(url -> new Reply(503, "{}"));
        assertThatThrownBy(() -> ai.callJson(21, config("gemini-3-flash-preview", "gemini-3.5-flash", ""), "sys", "user", 64))
                .isInstanceOf(AuthException.class).hasMessageContaining("AI_PROVIDER_BUSY");
    }

    @Test
    void readsJsonWrappedInProseAndRetryDelay() {
        assertThat(ai.readJson("Đây là kết quả: {\"category\":\"WATER\"} chúc vui").path("category").asText()).isEqualTo("WATER");
        assertThatThrownBy(() -> ai.readJson("không có JSON")).hasMessageContaining("AI_RESPONSE_INVALID");
        assertThat(AiOperations.retryAfterSeconds(QUOTA)).isEqualTo(14909);
        assertThat(AiOperations.retryAfterSeconds("{}")).isEqualTo(60);
        assertThat(AiOperations.providerError(402, "")).isEqualTo("AI_BILLING_REQUIRED");
    }
}
