package com.thangit.boardinghouse.controller;

import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.dto.request.assistant.AssistantRequests.ChatRequest;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.Availability;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.ChatAnswer;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.AssistantService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Trợ lý AI hỏi đáp (người thuê, chủ nhà, quản lý). Chỉ đọc dữ liệu trong phạm vi phiên đăng nhập. */
@RestController
@RequestMapping("/api/assistant")
public class AssistantController {
    private final AssistantService service;

    public AssistantController(AssistantService service) {
        this.service = service;
    }

    @GetMapping("/availability")
    public ApiResponse<Availability> availability(@AuthenticationPrincipal AuthenticatedUser principal,
                                                  @RequestParam(required = false) Long propertyId) {
        return ApiResponse.success("Kiểm tra trợ lý AI thành công.", service.availability(principal, propertyId));
    }

    @PostMapping("/chat")
    public ApiResponse<ChatAnswer> chat(@AuthenticationPrincipal AuthenticatedUser principal,
                                        @RequestHeader("Idempotency-Key") String key,
                                        @Valid @RequestBody ChatRequest request) {
        return ApiResponse.success("Trợ lý đã trả lời.", service.chat(principal, key, request));
    }
}
