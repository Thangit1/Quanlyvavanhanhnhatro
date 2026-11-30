package com.thangit.boardinghouse.service.integration;

import static com.thangit.boardinghouse.service.integration.IntegrationCenter.invalid;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * Giải thích một cảnh báo điện/nước ĐÃ được quy tắc của nhà trọ phát hiện (bằng 0, hoặc vượt N lần kỳ trước).
 * Chỉ gửi SỐ liệu (loại, lượng kỳ này, các kỳ trước, quy tắc bị kích hoạt) — không tên, phòng, người thuê.
 * Kết quả chỉ để người quản lý tham khảo; không thay đổi chỉ số hay hóa đơn.
 */
@Service
public class UtilityAnomalyAi {
    public static final String OPERATION = "AI_UTILITY_EXPLAIN";
    public static final String FEATURE_FLAG = "anomalyEnabled";
    static final int DAILY_LIMIT_PER_USER = 50;
    static final int MAX_ITEMS = 3;

    public record Point(String period, BigDecimal consumption) {}

    public record Explanation(String status, String resultCode, String mode, String summary, List<String> likelyCauses,
                              List<String> suggestedChecks, boolean requiresHumanReview) {
        static Explanation failed(String mode, String code) {
            return new Explanation("ERROR", code, mode, null, List.of(), List.of(), true);
        }
    }

    private static final String INSTRUCTIONS = """
            Bạn hỗ trợ quản lý nhà trọ rà soát chỉ số điện/nước bị hệ thống cảnh báo.
            Chỉ trả về JSON: {"summary":"<1-2 câu tiếng Việt>","likelyCauses":["..."],"suggestedChecks":["..."]}
            Tối đa 3 nguyên nhân có thể và 3 việc nên kiểm tra, mỗi ý một câu ngắn, cụ thể, thực tế
            (ví dụ: nhập nhầm chỉ số, đồng hồ hỏng/thay mới, rò rỉ nước, thiết bị công suất lớn, phòng bỏ trống).
            Không kết luận gian lận, không đổ lỗi cho người thuê, không đề nghị tự sửa chỉ số khi chưa có bằng chứng.
            """;

    private final AiOperations ai;

    public UtilityAnomalyAi(AiOperations ai) {
        this.ai = ai;
    }

    public boolean availableFor(long owner) {
        return ai.available(owner, FEATURE_FLAG);
    }

    /**
     * @param type     ELECTRICITY hoặc WATER
     * @param trigger  ZERO (không phát sinh) hoặc HIGH (vượt {@code multiplier} lần kỳ trước) — do caller tính theo quy tắc
     * @param history  các kỳ trước đã chốt, mới nhất trước
     */
    public Explanation explain(long owner, long actor, String key, String type, BigDecimal current,
                               List<Point> history, BigDecimal multiplier, String trigger) {
        var c = ai.requireFeature(owner, FEATURE_FLAG);
        String text = describe(type, current, history, multiplier, trigger);
        if (!ai.reserve(owner, actor, OPERATION, key, text, c, DAILY_LIMIT_PER_USER))
            return Explanation.failed(c.provider(), "ALREADY_PROCESSED");
        Explanation result;
        try {
            var reply = ai.callJson(owner, c, INSTRUCTIONS, text, 600);
            result = parse(reply.text(), reply.via());
        } catch (AuthException rejected) {
            result = Explanation.failed(c.provider(), rejected.code());
        } catch (Exception unavailable) {
            result = Explanation.failed(c.provider(), "AI_PROVIDER_UNAVAILABLE");
        }
        ai.finish(owner, OPERATION, key, result.status().equals("EXPLAINED"), result.resultCode());
        return result;
    }

    /** Dữ liệu gửi cho AI: chỉ có số liệu, không định danh. */
    static String describe(String type, BigDecimal current, List<Point> history, BigDecimal multiplier, String trigger) {
        boolean electricity = "ELECTRICITY".equals(type);
        var lines = new StringBuilder();
        lines.append("Loại: ").append(electricity ? "điện (kWh)" : "nước (m3)").append('\n');
        lines.append("Lượng dùng kỳ này: ").append(current.stripTrailingZeros().toPlainString()).append('\n');
        if (history.isEmpty()) lines.append("Chưa có kỳ trước đã chốt.\n");
        else {
            lines.append("Các kỳ trước đã chốt (mới nhất trước): ");
            for (int i = 0; i < history.size(); i++) {
                if (i > 0) lines.append("; ");
                lines.append(history.get(i).period()).append(" = ")
                        .append(history.get(i).consumption().stripTrailingZeros().toPlainString());
            }
            lines.append('\n');
        }
        lines.append("Quy tắc cảnh báo bị kích hoạt: ").append("ZERO".equals(trigger)
                ? "không phát sinh tiêu thụ (bằng 0)"
                : "vượt " + multiplier.stripTrailingZeros().toPlainString() + " lần kỳ trước");
        return lines.toString();
    }

    Explanation parse(String raw, String mode) {
        JsonNode node = ai.readJson(raw);
        String summary = clean(node.path("summary").asText(""), 400);
        if (summary.isEmpty()) throw invalid("AI_RESPONSE_INVALID");
        return new Explanation("EXPLAINED", "AI_ANOMALY_EXPLAINED", mode, summary,
                items(node.path("likelyCauses")), items(node.path("suggestedChecks")), true);
    }

    private static List<String> items(JsonNode array) {
        var out = new ArrayList<String>();
        for (var item : array) {
            String value = clean(item.asText(""), 200);
            if (!value.isEmpty()) out.add(value);
            if (out.size() == MAX_ITEMS) break;
        }
        return List.copyOf(out);
    }

    private static String clean(String value, int max) {
        String text = value.replaceAll("\\s+", " ").trim();
        return text.length() > max ? text.substring(0, max) : text;
    }
}
