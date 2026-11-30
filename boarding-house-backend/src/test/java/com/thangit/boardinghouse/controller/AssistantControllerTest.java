package com.thangit.boardinghouse.controller;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.thangit.boardinghouse.common.exception.GlobalExceptionHandler;
import com.thangit.boardinghouse.service.AssistantService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** Hợp đồng HTTP của trợ lý, chạy qua GlobalExceptionHandler thật như trong ứng dụng. */
class AssistantControllerTest {
    final AssistantService service = mock(AssistantService.class);
    final MockMvc mvc = MockMvcBuilders.standaloneSetup(new AssistantController(service))
            .setControllerAdvice(new GlobalExceptionHandler())
            .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();

    @Test
    void missingIdempotencyKeyIsAClientError() throws Exception {
        mvc.perform(post("/api/assistant/chat").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"Hỏi\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("IDEMPOTENCY_KEY_REQUIRED"));
        verifyNoInteractions(service);
    }

    @Test
    void blankOrTooLongQuestionIsRejectedBeforeService() throws Exception {
        for (String body : new String[]{"{\"message\":\"  \"}", "{\"message\":\"" + "a".repeat(501) + "\"}"})
            mvc.perform(post("/api/assistant/chat").header("Idempotency-Key", "key-12345678")
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }
}
