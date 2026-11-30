package com.thangit.boardinghouse.service.integration;

import static com.thangit.boardinghouse.service.integration.IntegrationCenter.invalid;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * Gợi ý phân loại yêu cầu sửa chữa (loại sự cố, mức ưu tiên, nguy hiểm) từ tiêu đề + mô tả người thuê nhập.
 * Chỉ GỢI Ý: không ghi vào yêu cầu, người thuê tự bấm "Áp dụng". Dùng cấu hình AI của chủ nhà sở hữu phòng.
 * Không gửi dữ liệu nào khác ngoài tiêu đề/mô tả; chặn SĐT, email, giấy tờ tùy thân trước khi gọi nhà cung cấp.
 */
@Service
public class MaintenanceTriageAi {
    public static final String OPERATION = "AI_MAINTENANCE_TRIAGE";
    public static final String FEATURE_FLAG = "maintenanceTriageEnabled";
    public static final List<String> CATEGORIES = List.of("ELECTRICAL", "WATER", "INTERNET", "AIR_CONDITIONER",
            "WATER_HEATER", "DOOR_LOCK", "FURNITURE", "APPLIANCE", "STRUCTURE", "LEAKAGE", "SANITATION", "SECURITY",
            "FIRE_SAFETY", "COMMON_AREA", "ELEVATOR", "OTHER");
    public static final List<String> PRIORITIES = List.of("LOW", "MEDIUM", "HIGH", "URGENT");
    static final int DAILY_LIMIT_PER_TENANT = 20;

    public record Suggestion(String status, String resultCode, String mode, String category, String priority,
                             boolean safetyRisk, String reason, boolean requiresHumanReview) {
        static Suggestion failed(String mode, String code) {
            return new Suggestion("ERROR", code, mode, null, null, false, null, true);
        }
    }

    private static final String INSTRUCTIONS = """
            Bạn phân loại yêu cầu sửa chữa trong nhà trọ. Chỉ trả về JSON đúng dạng:
            {"category":"<mã>","priority":"<mã>","safetyRisk":true|false,"reason":"<tối đa 1 câu tiếng Việt>"}
            category là một trong: %s.
            priority là một trong: LOW (không ảnh hưởng sinh hoạt), MEDIUM (bất tiện), HIGH (ảnh hưởng lớn tới sinh hoạt),
            URGENT (nguy hiểm tính mạng/tài sản: cháy, chập điện, rò gas, ngập, mất an ninh).
            safetyRisk=true khi có nguy cơ cháy nổ, điện giật, đổ sập, rò rỉ nước lớn hoặc mất an ninh.
            Không suy diễn thông tin cá nhân. Không đưa lời khuyên tự sửa điện/gas.
            """.formatted(String.join(", ", CATEGORIES));

    private final JdbcClient db;
    private final AiOperations ai;

    public MaintenanceTriageAi(JdbcClient db, AiOperations ai) {
        this.db = db;
        this.ai = ai;
    }

    /** Chủ nhà sở hữu phòng; null nếu phòng không tồn tại. */
    public Long ownerOfRoom(long roomId) {
        return db.sql("SELECT p.owner_id FROM rooms r JOIN properties p ON p.id=r.property_id WHERE r.id=:room")
                .param("room", roomId).query(Long.class).optional().orElse(null);
    }

    public boolean availableFor(long owner) {
        return ai.available(owner, FEATURE_FLAG);
    }

    /** Gọi sau khi caller đã kiểm tra người thuê đang thuê phòng thuộc {@code owner}. */
    public Suggestion suggest(long owner, long tenant, String key, String title, String description, boolean consent) {
        String text = (title == null ? "" : title.trim()) + "\n" + (description == null ? "" : description.trim());
        if (!consent || containsPersonalData(text)) throw invalid("AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED");
        var c = ai.requireFeature(owner, FEATURE_FLAG);
        if (!ai.reserve(owner, tenant, OPERATION, key, text, c, DAILY_LIMIT_PER_TENANT))
            return Suggestion.failed(c.provider(), "ALREADY_PROCESSED");
        Suggestion result;
        try {
            var reply = ai.callJson(owner, c, INSTRUCTIONS, text, 512);
            result = parse(reply.text(), reply.via());
        } catch (AuthException rejected) {
            result = Suggestion.failed(c.provider(), rejected.code());
        } catch (Exception unavailable) {
            result = Suggestion.failed(c.provider(), "AI_PROVIDER_UNAVAILABLE");
        }
        ai.finish(owner, OPERATION, key, result.status().equals("SUGGESTED"), result.resultCode());
        return result;
    }

    /** Đọc JSON của mô hình; chỉ chấp nhận mã nằm trong danh sách hợp lệ của form. */
    Suggestion parse(String raw, String mode) {
        JsonNode node = ai.readJson(raw);
        String category = node.path("category").asText("").toUpperCase(Locale.ROOT);
        String priority = node.path("priority").asText("").toUpperCase(Locale.ROOT);
        if (!CATEGORIES.contains(category) || !PRIORITIES.contains(priority)) throw invalid("AI_RESPONSE_INVALID");
        String reason = node.path("reason").asText("").replaceAll("\\s+", " ").trim();
        if (reason.length() > 300) reason = reason.substring(0, 300);
        boolean safety = node.path("safetyRisk").asBoolean(false) || priority.equals("URGENT");
        return new Suggestion("SUGGESTED", "AI_TRIAGE_SUGGESTED", mode, category, priority, safety, reason, true);
    }

    static boolean containsPersonalData(String text) {
        return AiOperations.containsPersonalData(text);
    }
}
