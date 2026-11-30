package com.thangit.boardinghouse.service.impl;

import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.money;
import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.num;
import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.status;
import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.text;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.AssistantRepository;
import com.thangit.boardinghouse.repository.AssistantToolRepository;
import com.thangit.boardinghouse.repository.AssistantToolRepository.InvoiceRow;
import com.thangit.boardinghouse.repository.DashboardRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.integration.AiOperations.ToolCall;
import com.thangit.boardinghouse.service.integration.AiOperations.ToolSpec;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Công cụ tra cứu cho trợ lý AI (function calling). Mô hình chỉ chọn công cụ và bộ lọc (kỳ, trạng thái, số tháng);
 * PHẠM VI (người dùng, vai trò, nhà trọ, hợp đồng) do backend khóa từ phiên đăng nhập trong {@link #executor}.
 * Tất cả chỉ đọc; kết quả không có tên/SĐT/email người thuê.
 */
@Component
public class AssistantTools {
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(AssistantTools.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter PERIOD = DateTimeFormatter.ofPattern("MM/yyyy");
    private static final Pattern PERIOD_INPUT = Pattern.compile("(\\d{1,2})\\s*[/.-]\\s*(\\d{4})");
    /** Chuỗi số dài (SĐT, số tài khoản) trong văn bản người dùng nhập, ví dụ tiêu đề yêu cầu sửa chữa. */
    private static final Pattern LONG_NUMBER = Pattern.compile("\\d[\\d .-]{7,}\\d");
    private static final Map<String, String> ROOM_STATUS = Map.of("TRONG", "VACANT", "DANG_THUE", "OCCUPIED",
            "DANG_SUA", "MAINTENANCE", "DA_GIU_CHO", "RESERVED");

    private static Map<String, Object> object(Map<String, Object> properties, List<String> required) {
        return required.isEmpty() ? Map.of("type", "object", "properties", properties)
                : Map.of("type", "object", "properties", properties, "required", required);
    }

    private static Map<String, Object> period(String description) {
        return Map.of("type", "string", "description", description + " Dạng MM/YYYY, ví dụ 06/2026.");
    }

    private static Map<String, Object> count(String description, int max) {
        return Map.of("type", "integer", "description", description + " Từ 1 đến " + max + ".");
    }

    static final List<ToolSpec> TENANT = List.of(
            new ToolSpec("tra_hoa_don", "Hóa đơn của phòng người hỏi đang thuê: tổng, đã trả, còn nợ, hạn, trạng thái. "
                    + "Bỏ trống 'ky' để lấy 6 kỳ gần nhất.",
                    object(Map.of("ky", period("Kỳ hóa đơn cần xem.")), List.of())),
            new ToolSpec("lich_su_dien_nuoc", "Số điện (kWh), nước (m³) và tiền điện nước theo từng kỳ của phòng người hỏi.",
                    object(Map.of("so_ky", count("Số kỳ gần nhất cần xem, mặc định 6.", 12)), List.of())),
            new ToolSpec("lich_su_thanh_toan", "Các khoản người hỏi đã thanh toán (ngày, số tiền, hóa đơn, phương thức).",
                    object(Map.of("so_giao_dich", count("Số giao dịch gần nhất, mặc định 5.", 10)), List.of())));

    static final List<ToolSpec> MANAGEMENT = List.of(
            new ToolSpec("danh_sach_phong", "Danh sách phòng trong phạm vi: mã phòng, trạng thái, giá thuê, diện tích, sức chứa.",
                    object(Map.of("trang_thai", Map.of("type", "string", "enum",
                            List.of("TRONG", "DANG_THUE", "DANG_SUA", "DA_GIU_CHO", "TAT_CA"),
                            "description", "Lọc theo trạng thái phòng, mặc định TAT_CA.")), List.of())),
            new ToolSpec("hoa_don_theo_ky", "Hóa đơn của một kỳ: phòng, tổng, đã thu, còn nợ, trạng thái (cần quyền xem tài chính).",
                    object(Map.of("ky", period("Kỳ hóa đơn.")), List.of("ky"))),
            new ToolSpec("cong_no", "Các hóa đơn còn nợ mọi kỳ: phòng, kỳ, số còn nợ, hạn, số ngày quá hạn (cần quyền xem tài chính).",
                    object(Map.of(), List.of())),
            new ToolSpec("doanh_thu_theo_thang", "Tiền đã thu, chi phí và công nợ phát sinh theo từng tháng (cần quyền xem tài chính).",
                    object(Map.of("so_thang", count("Số tháng gần nhất, mặc định 6.", 12)), List.of())),
            new ToolSpec("yeu_cau_sua_chua", "Yêu cầu sửa chữa: mã, phòng, tiêu đề, mức độ, trạng thái, ngày tạo.",
                    object(Map.of("chi_dang_mo", Map.of("type", "boolean",
                            "description", "true = chỉ yêu cầu chưa xong (mặc định), false = tất cả gần đây.")), List.of())));

    private final AssistantToolRepository tools;
    private final AssistantRepository assistant;
    private final DashboardRepository dashboard;

    public AssistantTools(AssistantToolRepository tools, AssistantRepository assistant, DashboardRepository dashboard) {
        this.tools = tools;
        this.assistant = assistant;
        this.dashboard = dashboard;
    }

    public List<ToolSpec> specs(RoleCode role) {
        return role == RoleCode.TENANT ? TENANT : role == RoleCode.OWNER || role == RoleCode.MANAGER ? MANAGEMENT : List.of();
    }

    /**
     * Bộ chạy công cụ đã khóa phạm vi. Người thuê: {@code contractId} là hợp đồng hiện tại của chính họ
     * (null = không có dữ liệu). Chủ nhà/quản lý: {@code propertyId} là nhà trọ đang chọn (null = mọi nhà trọ được giao).
     */
    public Function<ToolCall, String> executor(AuthenticatedUser principal, Long propertyId, Long contractId) {
        RoleCode role = principal.activeRole();
        long user = principal.id();
        return call -> {
            // Chỉ ghi tên công cụ và vai trò (không ghi tham số/kết quả) để kiểm chứng mô hình đã tra cứu.
            LOG.info("Assistant tool {} role={}", call.name(), role);
            return switch (role) {
                case TENANT -> tenant(call, contractId);
                case OWNER, MANAGER -> management(call, user, role, propertyId);
                default -> "Vai trò này không dùng được công cụ tra cứu.";
            };
        };
    }

    // ---------------- Dùng công cụ cho chế độ quy tắc (khi chưa bật AI hoặc hết lượt AI) ----------------

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Pattern Q_PERIOD = Pattern.compile("(?:thang|ky)\\s*(\\d{1,2})(?:\\s*[/.-]\\s*(\\d{4}))?");
    private static final Pattern Q_COUNT = Pattern.compile("(\\d{1,2})\\s*(?:thang|ky|giao dich|lan)");

    /**
     * Câu hỏi cần dữ liệu sâu hơn ảnh chụp (kỳ cũ, lịch sử nhiều tháng, lịch sử thanh toán): nhận diện bằng từ khóa
     * rồi chạy đúng công cụ của AI (cùng phạm vi đã khóa). Trả null để caller dùng quy tắc thường.
     */
    public String ruleAnswer(AuthenticatedUser principal, Long propertyId, Long contractId, String question) {
        String q = AssistantRules.normalize(question);
        String tool = null;
        ObjectNode args = JSON.createObjectNode();
        String period = questionPeriod(q);
        Integer count = count(q);
        boolean history = has(q, "lich su|cac ky|cac thang|tung thang|gan day|may thang|truoc day|tat ca") || count != null;
        if (principal.activeRole() == RoleCode.TENANT) {
            if (has(q, "lich su thanh toan|da thanh toan|da dong|da tra|cac khoan|giao dich")) {
                tool = "lich_su_thanh_toan";
                if (count != null) args.put("so_giao_dich", count);
            } else if (has(q, "dien|nuoc|kwh") && history) {
                tool = "lich_su_dien_nuoc";
                if (count != null) args.put("so_ky", count);
            } else if (period != null && has(q, "hoa don|tien|tra|thanh toan|no|bao nhieu")) {
                tool = "tra_hoa_don";
                args.put("ky", period);
            } else if (has(q, "hoa don") && history) {
                tool = "tra_hoa_don";
            }
        } else if (principal.activeRole() == RoleCode.OWNER || principal.activeRole() == RoleCode.MANAGER) {
            if (has(q, "doanh thu|thu chi|tien thu|loi nhuan|chi phi") && (history || period != null)) {
                tool = "doanh_thu_theo_thang";
                args.put("so_thang", count != null ? count : 6);
            } else if (period != null && has(q, "hoa don|no|cong no|chua tra|thu")) {
                tool = "hoa_don_theo_ky";
                args.put("ky", period);
            } else if (has(q, "sua|sua chua|bao tri|su co") && has(q, "chua xong|dang mo|danh sach|tat ca")) {
                tool = "yeu_cau_sua_chua";
                args.put("chi_dang_mo", !has(q, "tat ca"));
            }
        }
        if (tool == null) return null;
        String data = executor(principal, propertyId, contractId).apply(new ToolCall(tool, args));
        return TITLES.get(tool) + ":\n" + data.strip();
    }

    private static final Map<String, String> TITLES = Map.of(
            "lich_su_thanh_toan", "Các khoản bạn đã thanh toán", "lich_su_dien_nuoc", "Điện nước các kỳ gần đây",
            "tra_hoa_don", "Hóa đơn của bạn", "doanh_thu_theo_thang", "Thu chi theo tháng",
            "hoa_don_theo_ky", "Hóa đơn theo kỳ", "yeu_cau_sua_chua", "Yêu cầu sửa chữa");

    private static boolean has(String q, String regex) {
        return Pattern.compile("(?<![a-z])(?:" + regex + ")(?![a-z])").matcher(q).find();
    }

    /** "tháng 10/2026", "kỳ 6", "thang 6 nam 2026" → "MM/YYYY"; thiếu năm thì lấy tháng gần nhất đã qua. */
    static String questionPeriod(String q) {
        Matcher m = Q_PERIOD.matcher(q);
        while (m.find()) {
            int month = Integer.parseInt(m.group(1));
            if (month < 1 || month > 12) continue;
            LocalDate today = com.thangit.boardinghouse.service.BusinessTime.today();
            int year = m.group(2) != null ? Integer.parseInt(m.group(2))
                    : month > today.getMonthValue() ? today.getYear() - 1 : today.getYear();
            return "%02d/%d".formatted(month, year);
        }
        return null;
    }

    static Integer count(String q) {
        Matcher m = Q_COUNT.matcher(q);
        // "tháng 10" là kỳ, không phải số lượng: chỉ nhận dạng "<số> tháng".
        return m.find() && Integer.parseInt(m.group(1)) > 0 ? Integer.parseInt(m.group(1)) : null;
    }

    String tenant(ToolCall call, Long contractId) {
        if (contractId == null) return "Người hỏi chưa có hợp đồng đang hiệu lực nên không có dữ liệu.";
        return switch (call.name()) {
            case "tra_hoa_don" -> {
                var period = periodArg(call, "ky");
                if (period == PERIOD_INVALID) yield "Kỳ không hợp lệ, cần dạng MM/YYYY.";
                var rows = tools.tenantInvoices(contractId, period, period == null ? 6 : 3);
                yield rows.isEmpty() ? "Không có hóa đơn" + (period == null ? "." : " kỳ " + period.format(PERIOD) + ".")
                        : invoices(rows, false);
            }
            case "lich_su_dien_nuoc" -> {
                var rows = tools.tenantUtilities(contractId, intArg(call, "so_ky", 6, 12));
                if (rows.isEmpty()) yield "Chưa có chỉ số điện nước.";
                var out = new StringBuilder("Kỳ | điện kWh | tiền điện | nước m³ | tiền nước\n");
                rows.forEach(r -> out.append(r.period().format(PERIOD)).append(" | ").append(num(r.electricityUsage()))
                        .append(" | ").append(amount(r.electricityAmount())).append(" | ").append(num(r.waterUsage()))
                        .append(" | ").append(amount(r.waterAmount())).append('\n'));
                yield out.toString();
            }
            case "lich_su_thanh_toan" -> {
                var rows = tools.tenantPayments(contractId, intArg(call, "so_giao_dich", 5, 10));
                if (rows.isEmpty()) yield "Chưa có khoản thanh toán nào được xác nhận.";
                var out = new StringBuilder("Ngày | hóa đơn | loại | phương thức | số tiền\n");
                rows.forEach(r -> out.append(r.paidAt() == null ? "?" : r.paidAt().toLocalDate().format(DATE))
                        .append(" | ").append(r.invoiceCode()).append(" | ")
                        .append("REFUND".equals(r.type()) ? "hoàn tiền" : "thanh toán").append(" | ")
                        .append(method(r.method())).append(" | ").append(money(r.amount())).append('\n'));
                yield out.toString();
            }
            default -> "Không có công cụ " + call.name() + ".";
        };
    }

    String management(ToolCall call, long user, RoleCode role, Long propertyId) {
        return switch (call.name()) {
            case "danh_sach_phong" -> {
                String filter = stringArg(call, "trang_thai");
                String status = ROOM_STATUS.get(filter == null ? "" : filter.toUpperCase());
                var rows = tools.rooms(user, role, propertyId, status, 60);
                if (rows.isEmpty()) yield "Không có phòng nào khớp.";
                var out = new StringBuilder("Nhà trọ | phòng | trạng thái | giá thuê/tháng | diện tích | sức chứa\n");
                rows.forEach(r -> out.append(r.propertyName()).append(" | ").append(r.roomCode()).append(" | ")
                        .append(status(r.status())).append(" | ").append(money(r.monthlyRent())).append(" | ")
                        .append(num(r.area())).append(" m² | ").append(r.capacity()).append(" người\n"));
                if (rows.size() == 60) out.append("(chỉ hiện 60 phòng đầu)\n");
                yield out.toString();
            }
            case "hoa_don_theo_ky", "cong_no", "doanh_thu_theo_thang" -> {
                if (!finance(user, role, propertyId))
                    yield "Người hỏi không có quyền xem tài chính của nhà trọ này; không được nêu số tiền.";
                yield switch (call.name()) {
                    case "hoa_don_theo_ky" -> {
                        var period = periodArg(call, "ky");
                        if (period == null || period == PERIOD_INVALID) yield "Cần kỳ dạng MM/YYYY.";
                        var rows = tools.invoices(user, role, propertyId, period, false, 60);
                        yield rows.isEmpty() ? "Không có hóa đơn kỳ " + period.format(PERIOD) + "."
                                : invoices(rows, true) + (rows.size() == 60 ? "(chỉ hiện 60 hóa đơn đầu)\n" : "");
                    }
                    case "cong_no" -> {
                        var rows = tools.invoices(user, role, propertyId, null, true, 40);
                        yield rows.isEmpty() ? "Không có hóa đơn nào còn nợ." : invoices(rows, true);
                    }
                    default -> {
                        var rows = dashboard.revenueHistory(user, role, propertyId, intArg(call, "so_thang", 6, 12));
                        var out = new StringBuilder("Tháng | đã thu | chi phí | công nợ phát sinh trong kỳ\n");
                        rows.forEach(r -> out.append(r.period()).append(" | ").append(money(r.revenue())).append(" | ")
                                .append(money(r.expense())).append(" | ").append(money(r.outstandingDebt())).append('\n'));
                        yield out.toString();
                    }
                };
            }
            case "yeu_cau_sua_chua" -> {
                var rows = tools.maintenance(user, role, propertyId, !Boolean.FALSE.equals(boolArg(call, "chi_dang_mo")), 30);
                if (rows.isEmpty()) yield "Không có yêu cầu sửa chữa nào khớp.";
                var out = new StringBuilder("Mã | phòng | tiêu đề | mức độ | trạng thái | ngày tạo\n");
                rows.forEach(r -> out.append(r.code()).append(" | ").append(r.roomCode().isBlank() ? "khu chung" : r.roomCode())
                        .append(" | ").append(LONG_NUMBER.matcher(text(r.title())).replaceAll("***")).append(" | ")
                        .append(status(r.priority())).append(" | ").append(status(r.status())).append(" | ")
                        .append(r.createdAt() == null ? "?" : r.createdAt().toLocalDate().format(DATE)).append('\n'));
                yield out.toString();
            }
            default -> "Không có công cụ " + call.name() + ".";
        };
    }

    private boolean finance(long user, RoleCode role, Long propertyId) {
        return role == RoleCode.OWNER || assistant.managerFinanceProperties(user, propertyId) > 0;
    }

    private static String invoices(List<InvoiceRow> rows, boolean withRoom) {
        var out = new StringBuilder((withRoom ? "Phòng | " : "") + "mã | kỳ | tổng | đã trả | còn nợ | hạn | trạng thái\n");
        LocalDate today = com.thangit.boardinghouse.service.BusinessTime.today();
        for (var r : rows) {
            if (withRoom) out.append(r.roomCode()).append(" | ");
            out.append(r.code()).append(" | ").append(r.period() == null ? "?" : r.period().format(PERIOD))
                    .append("DEPOSIT".equals(r.kind()) ? " (tiền cọc)" : "").append(" | ").append(money(r.total()))
                    .append(" | ").append(money(r.paid())).append(" | ").append(money(r.remaining())).append(" | ")
                    .append(r.dueDate() == null ? "?" : r.dueDate().format(DATE));
            boolean owing = r.remaining() != null && r.remaining().signum() > 0 && !"PAID".equals(r.status());
            if (owing && r.dueDate() != null && r.dueDate().isBefore(today))
                out.append(" (quá hạn ").append(java.time.temporal.ChronoUnit.DAYS.between(r.dueDate(), today))
                        .append(" ngày)");
            out.append(" | ").append(status(r.status())).append('\n');
        }
        return out.toString();
    }

    /** Tiền điện/nước chưa được tính vào hóa đơn kỳ đó. */
    private static String amount(java.math.BigDecimal value) {
        return value == null ? "chưa tính" : money(value);
    }

    private static String method(String code) {
        if (code == null) return "?";
        return switch (code) {
            case "CASH" -> "tiền mặt";
            case "BANK_TRANSFER" -> "chuyển khoản";
            case "VNPAY" -> "VNPay";
            case "MOMO" -> "MoMo";
            default -> code;
        };
    }

    /** Giá trị đánh dấu kỳ sai định dạng (khác null = không lọc). */
    static final LocalDate PERIOD_INVALID = LocalDate.MIN;

    static LocalDate periodArg(ToolCall call, String name) {
        String raw = stringArg(call, name);
        if (raw == null || raw.isBlank()) return null;
        Matcher m = PERIOD_INPUT.matcher(raw);
        if (!m.find()) return PERIOD_INVALID;
        int month = Integer.parseInt(m.group(1)), year = Integer.parseInt(m.group(2));
        if (month < 1 || month > 12 || year < 2000 || year > 2100) return PERIOD_INVALID;
        return LocalDate.of(year, month, 1);
    }

    static String stringArg(ToolCall call, String name) {
        var node = call.args() == null ? null : call.args().get(name);
        return node == null || node.isNull() ? null : node.asText();
    }

    static int intArg(ToolCall call, String name, int fallback, int max) {
        var node = call.args() == null ? null : call.args().get(name);
        int value = node != null && node.canConvertToInt() ? node.asInt() : fallback;
        if (node != null && node.isTextual()) {
            try {
                value = Integer.parseInt(node.asText().trim());
            } catch (NumberFormatException ignored) {
                value = fallback;
            }
        }
        return Math.max(1, Math.min(max, value));
    }

    static Boolean boolArg(ToolCall call, String name) {
        var node = call.args() == null ? null : call.args().get(name);
        if (node == null || node.isNull()) return null;
        return node.isBoolean() ? node.asBoolean() : Boolean.valueOf("true".equalsIgnoreCase(node.asText()));
    }
}
