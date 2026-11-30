package com.thangit.boardinghouse.dto.request.assistant;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class AssistantRequests {
    private AssistantRequests() {}

    public record ChatTurn(@Pattern(regexp = "user|assistant") String role, @Size(max = 4000) String text) {}

    /** propertyId: nhà trọ đang chọn (chủ nhà/quản lý); người thuê bỏ trống. */
    public record ChatRequest(@NotBlank @Size(max = 500) String message,
                              @Valid @Size(max = 12) List<ChatTurn> history,
                              Long propertyId) {}
}
