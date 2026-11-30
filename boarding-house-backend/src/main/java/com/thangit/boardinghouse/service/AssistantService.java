package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.dto.request.assistant.AssistantRequests.ChatRequest;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.Availability;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.ChatAnswer;
import com.thangit.boardinghouse.security.AuthenticatedUser;

public interface AssistantService {
    Availability availability(AuthenticatedUser principal, Long propertyId);

    ChatAnswer chat(AuthenticatedUser principal, String idempotencyKey, ChatRequest request);
}
