package com.thangit.boardinghouse.service.integration;

import static com.thangit.boardinghouse.service.integration.IntegrationCenter.invalid;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Gợi ý nội dung cho chủ nhà (FAQ / soạn thông báo) từ văn bản chủ nhà tự nhập.
 * Không truy xuất tài liệu/người thuê, không có công cụ ghi; dùng chung chuỗi dự phòng của {@link AiOperations}.
 */
@Service
public class AiIntegration {
    public static final String OPERATION = "AI_GENERATE";
    static final int DAILY_LIMIT_PER_OWNER = 200;
    private static final String INSTRUCTIONS = "Viết tiếng Việt ngắn gọn về vận hành nhà trọ. Chỉ gợi ý nội dung; "
            + "không xác nhận giao dịch, không thay đổi hợp đồng hoặc hóa đơn. Không suy diễn dữ liệu cá nhân.";
    private static final String RULE_BASED_CONTENT = "Vui lòng đăng nhập SmartHome AI để xem thông tin và liên hệ quản lý "
            + "khi cần hỗ trợ. Đây là gợi ý theo mẫu quy tắc, không phải kết quả từ mô hình AI.";

    public record Request(@NotBlank String purpose, @NotBlank @Size(max = 1200) String text, boolean consent) {}

    private final IntegrationCenter center;
    private final AiOperations ai;

    public AiIntegration(IntegrationCenter center, AiOperations ai) {
        this.center = center;
        this.ai = ai;
    }

    public Object suggest(AuthenticatedUser actor, String key, Request request) {
        long owner = center.owner(actor);
        if (!Set.of("FAQ", "MESSAGE").contains(request.purpose()) || !request.consent()
                || AiOperations.containsPersonalData(request.text()))
            throw invalid("AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED");
        var c = ai.config(owner);
        String flag = request.purpose().equals("FAQ") ? "faqEnabled" : "messageSuggestionsEnabled";
        if (!c.enabled() || !c.bool(flag)) throw invalid("AI_FEATURE_DISABLED");
        if (!ai.reserve(owner, owner, OPERATION, key, request.purpose() + "|" + request.text(), c, DAILY_LIMIT_PER_OWNER))
            return Map.of("status", "ALREADY_PROCESSED", "mode", c.provider(), "content",
                    "Yêu cầu đã được xử lý. Nội dung không lưu trong nhật ký; không gọi lại provider cho cùng khóa.");

        String state = "ERROR", code, mode = c.provider(), content = "";
        if (c.provider().equals("RULE_BASED")) {
            state = "CONFIGURED";
            code = "RULE_BASED_NOT_A_MODEL";
            content = RULE_BASED_CONTENT;
        } else {
            try {
                var reply = ai.callText(owner, c, INSTRUCTIONS, request.text(), 1024);
                content = reply.text().substring(0, Math.min(6000, reply.text().length()));
                mode = reply.via();
                state = "CONNECTED";
                code = "AI_GENERATION_COMPLETED";
            } catch (AuthException rejected) {
                code = rejected.code();
            } catch (Exception unavailable) {
                code = "AI_PROVIDER_UNAVAILABLE";
            }
        }
        ai.finish(owner, OPERATION, key, state.equals("CONNECTED"), code);
        var out = new LinkedHashMap<String, Object>();
        out.put("status", state);
        out.put("resultCode", code);
        out.put("mode", mode);
        out.put("content", content);
        out.put("requiresHumanReview", true);
        return out;
    }
}
