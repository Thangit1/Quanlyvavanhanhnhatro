package com.thangit.boardinghouse.service.impl;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.assistant.AssistantRequests.ChatRequest;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.Availability;
import com.thangit.boardinghouse.dto.response.assistant.AssistantResponses.ChatAnswer;
import com.thangit.boardinghouse.dto.response.dashboard.DashboardResponse;
import com.thangit.boardinghouse.dto.response.tenant.TenantHomeResponse;
import com.thangit.boardinghouse.repository.AssistantRepository;
import com.thangit.boardinghouse.repository.AssistantRepository.RoomPrice;
import com.thangit.boardinghouse.repository.AssistantRepository.ServicePrice;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.AssistantService;
import com.thangit.boardinghouse.service.BusinessTime;
import com.thangit.boardinghouse.service.DashboardService;
import com.thangit.boardinghouse.service.TenantHomeService;
import com.thangit.boardinghouse.service.integration.AssistantAi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Trợ lý hỏi đáp theo vai trò. Dữ liệu lấy qua service/repository đã lọc phạm vi theo phiên đăng nhập
 * (không theo nội dung câu hỏi). Hai chế độ:
 * <ul>
 *   <li>RULE_BASED: nhận diện từ khóa + mẫu câu ({@link AssistantRules}); dùng khi chưa cấu hình AI
 *       hoặc AI lỗi/hết lượt. Dữ liệu không rời máy chủ.</li>
 *   <li>AI: gửi ảnh chụp dữ liệu (không có tên/SĐT/email người thuê) cho Gemini, dự phòng OpenRouter.</li>
 * </ul>
 * Không @Transactional: lời gọi AI đi qua mạng; các truy vấn đọc tự mở giao dịch chỉ đọc của chúng.
 */
@Service
public class AssistantServiceImpl implements AssistantService {
    static final int MAX_CONTEXT = 9000;
    /** Lỗi hạn mức AI: chuyển sang trả lời theo quy tắc thay vì báo lỗi. */
    static final java.util.Set<String> LIMIT_CODES = java.util.Set.of("AI_MONTHLY_LIMIT_REACHED", "AI_DAILY_LIMIT_REACHED");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final Map<String, String> STATUS = Map.ofEntries(
            Map.entry("VACANT", "trống"), Map.entry("AVAILABLE", "trống"), Map.entry("OCCUPIED", "đang thuê"),
            Map.entry("RENTED", "đang thuê"), Map.entry("RESERVED", "đã giữ chỗ"),
            Map.entry("MAINTENANCE", "đang sửa chữa"), Map.entry("INACTIVE", "ngừng khai thác"),
            Map.entry("ISSUED", "đã phát hành, chưa thanh toán"), Map.entry("PARTIALLY_PAID", "đã trả một phần"),
            Map.entry("PAID", "đã thanh toán"), Map.entry("OVERDUE", "quá hạn"), Map.entry("ACTIVE", "đang hiệu lực"),
            Map.entry("EXPIRING", "sắp hết hạn"), Map.entry("EXPIRED", "đã hết hạn"),
            Map.entry("PENDING", "chờ xử lý"), Map.entry("SUBMITTED", "đã gửi, chờ tiếp nhận"), Map.entry("NEW", "mới"), Map.entry("ASSIGNED", "đã phân công"),
            Map.entry("IN_PROGRESS", "đang xử lý"), Map.entry("RESOLVED", "đã xong"),
            Map.entry("LOW", "thấp"), Map.entry("MEDIUM", "trung bình"), Map.entry("HIGH", "cao"),
            Map.entry("URGENT", "khẩn cấp"));

    private final TenantHomeService tenantHome;
    private final DashboardService dashboard;
    private final AssistantRepository repository;
    private final AssistantAi assistant;
    private final AssistantTools tools;

    public AssistantServiceImpl(TenantHomeService tenantHome, DashboardService dashboard,
                                AssistantRepository repository, AssistantAi assistant, AssistantTools tools) {
        this.tenantHome = tenantHome;
        this.dashboard = dashboard;
        this.repository = repository;
        this.assistant = assistant;
        this.tools = tools;
    }

    /** Chủ nhà có cấu hình AI dùng cho câu hỏi này, hoặc mã lý do chưa dùng được. */
    record Scope(Long owner, String reason) {}

    @Override
    public Availability availability(AuthenticatedUser principal, Long propertyId) {
        Scope scope = scope(principal, propertyId);
        // Người thuê chưa có phòng: vẫn hỏi được cách dùng app (không đọc dữ liệu nào, không gọi AI).
        if (guideOnly(principal, scope))
            return new Availability(true, scope.reason(), "GUIDE", AssistantRules.GUIDE_SUGGESTIONS);
        if (scope.owner() == null) return new Availability(false, scope.reason(), null, List.of());
        String mode = assistant.availableFor(scope.owner()) ? "AI" : "RULE_BASED";
        return new Availability(true, null, mode, suggestions(principal.activeRole()));
    }

    @Override
    public ChatAnswer chat(AuthenticatedUser principal, String key, ChatRequest request) {
        Scope scope = scope(principal, request.propertyId());
        if (guideOnly(principal, scope)) return new ChatAnswer("ANSWERED", "GUIDE_ANSWERED",
                AssistantRules.tenantWithoutRental(request.message()), "GUIDE");
        if (scope.owner() == null) throw new AuthException(HttpStatus.BAD_REQUEST, scope.reason(), message(scope.reason()));
        boolean tenant = principal.activeRole() == RoleCode.TENANT;
        AssistantRules.TenantData tenantData = tenant ? tenantData(principal) : null;
        AssistantRules.ManagementData managementData = tenant ? null : managementData(principal, request.propertyId());
        Long contractId = tenant && tenantData.home().contract() != null ? tenantData.home().contract().id() : null;
        Long toolProperty = tenant ? null : request.propertyId();
        // Trả lời theo quy tắc: câu cần dữ liệu sâu (kỳ cũ, lịch sử) dùng chung công cụ tra cứu của AI, còn lại dùng mẫu câu.
        java.util.function.Supplier<String> rules = () -> {
            String deep = tools.ruleAnswer(principal, toolProperty, contractId, request.message());
            if (deep != null) return deep;
            return tenant ? AssistantRules.tenant(tenantData, request.message())
                    : AssistantRules.management(managementData, request.message());
        };
        if (!assistant.availableFor(scope.owner()))
            return new ChatAnswer("ANSWERED", "RULE_BASED_ANSWERED", rules.get(), "RULE_BASED");
        String context = tenant ? tenantContext(tenantData) : managementContext(managementData);
        var history = request.history() == null ? List.<AssistantAi.Turn>of()
                : request.history().stream().filter(Objects::nonNull)
                .map(t -> new AssistantAi.Turn(t.role(), t.text())).toList();
        // Function calling: mô hình tự gọi công cụ tra cứu khi ảnh chụp dữ liệu chưa đủ (kỳ cũ, danh sách đầy đủ…).
        // Phạm vi công cụ khóa theo phiên: người thuê = hợp đồng hiện tại của chính họ, quản lý = nhà trọ đang chọn.
        AssistantAi.Answer answer;
        try {
            answer = assistant.ask(scope.owner(), principal.id(), key, audience(principal.activeRole()), context,
                    history, request.message(), tools.specs(principal.activeRole()),
                    tools.executor(principal, toolProperty, contractId));
        } catch (AuthException limited) {
            // Hết hạn mức AI ngày/tháng: vẫn trả lời bằng quy tắc. Lỗi khác (câu hỏi chứa SĐT/email…) vẫn báo người dùng.
            if (!LIMIT_CODES.contains(limited.code())) throw limited;
            answer = new AssistantAi.Answer("ERROR", limited.code(), null, null);
        }
        if ("ANSWERED".equals(answer.status()))
            return new ChatAnswer(answer.status(), answer.resultCode(), answer.answer(), answer.via());
        // AI lỗi/hết lượt: vẫn trả lời bằng quy tắc, giữ mã lỗi AI để giao diện ghi chú.
        return new ChatAnswer("ANSWERED", "RULE_BASED_FALLBACK:" + answer.resultCode(), rules.get(), "RULE_BASED");
    }

    private static boolean guideOnly(AuthenticatedUser principal, Scope scope) {
        return principal.activeRole() == RoleCode.TENANT && "NO_ACTIVE_RENTAL".equals(scope.reason());
    }

    Scope scope(AuthenticatedUser principal, Long propertyId) {
        RoleCode role = principal.activeRole();
        if (role == RoleCode.TENANT) {
            var rental = tenantHome.getHome(principal).rental();
            if (rental == null || rental.roomId() == null) return new Scope(null, "NO_ACTIVE_RENTAL");
            Long owner = repository.ownerOfRoom(rental.roomId());
            return owner == null ? new Scope(null, "NO_ACTIVE_RENTAL") : new Scope(owner, null);
        }
        if (role != RoleCode.OWNER && role != RoleCode.MANAGER) throw new AuthException(
                HttpStatus.FORBIDDEN, "ROLE_NOT_ALLOWED", "Vai trò hiện tại chưa dùng được trợ lý AI.");
        var owners = repository.ownersInScope(principal.id(), role, propertyId);
        if (owners.isEmpty()) {
            if (propertyId != null) throw new AuthException(
                    HttpStatus.FORBIDDEN, "PROPERTY_ACCESS_DENIED", "Bạn không có quyền truy cập khu trọ đã chọn.");
            return new Scope(null, "NO_PROPERTY");
        }
        // Quản lý phụ trách nhà trọ của nhiều chủ: phải chọn một nhà trọ để không gửi dữ liệu chủ này qua AI của chủ khác.
        return owners.size() > 1 ? new Scope(null, "AI_PROPERTY_REQUIRED") : new Scope(owners.getFirst(), null);
    }

    AssistantRules.TenantData tenantData(AuthenticatedUser principal) {
        TenantHomeResponse home = tenantHome.getHome(principal);
        var services = home.contract() == null || home.contract().id() == null ? List.<ServicePrice>of()
                : repository.servicePricesOfContract(home.contract().id());
        return new AssistantRules.TenantData(home, services);
    }

    AssistantRules.ManagementData managementData(AuthenticatedUser principal, Long propertyId) {
        RoleCode role = principal.activeRole();
        DashboardResponse d = dashboard.getDashboard(principal, propertyId, "MONTH");
        boolean finance = role == RoleCode.OWNER || repository.managerFinanceProperties(principal.id(), propertyId) > 0;
        String scopeName = propertyId == null ? "tất cả nhà trọ trong phạm vi"
                : d.availableProperties().stream().filter(p -> p.id().equals(propertyId))
                .map(DashboardResponse.PropertyOption::name).findFirst().orElse("nhà trọ đã chọn");
        Map<String, RoomPrice> prices = new LinkedHashMap<>();
        for (RoomPrice p : repository.roomPrices(principal.id(), role, propertyId))
            prices.put(p.propertyName() + "|" + p.roomCode(), p);
        return new AssistantRules.ManagementData(scopeName, d, prices,
                repository.servicePrices(principal.id(), role, propertyId), finance);
    }

    String tenantContext(AssistantRules.TenantData data) {
        TenantHomeResponse home = data.home();
        var out = new StringBuilder("Hôm nay: ").append(BusinessTime.today().format(DATE)).append('\n');
        var r = home.rental();
        out.append("PHÒNG ĐANG THUÊ: phòng ").append(r.roomCode())
                .append(join(", ", r.buildingName(), r.floorName())).append(" - ").append(r.propertyName())
                .append(" (").append(text(r.propertyAddress())).append("); diện tích ").append(num(r.area()))
                .append(" m²; ").append(r.occupantCount()).append(" người ở; giá thuê ")
                .append(money(r.monthlyRent())).append("/tháng\n");
        var c = home.contract();
        if (c != null) out.append("HỢP ĐỒNG ").append(c.contractCode()).append(": ").append(date(c.startDate()))
                .append(" đến ").append(date(c.endDate())).append(", còn ").append(c.daysRemaining())
                .append(" ngày; tiền cọc ").append(money(c.depositAmount())).append("; trạng thái ")
                .append(status(c.status())).append('\n');
        var i = home.currentInvoice();
        if (i == null) out.append("HÓA ĐƠN GẦN NHẤT: chưa có\n");
        else out.append("HÓA ĐƠN GẦN NHẤT kỳ ").append(i.billingPeriod()).append(" (").append(i.code())
                .append("): tổng ").append(money(i.totalAmount())).append(", đã trả ").append(money(i.paidAmount()))
                .append(", còn phải trả ").append(money(i.remainingAmount())).append(", hạn ").append(date(i.dueDate()))
                .append(i.remainingAmount() != null && i.remainingAmount().signum() > 0 && i.daysUntilDue() < 0
                        ? " (quá hạn " + (-i.daysUntilDue()) + " ngày)" : "")
                .append(", trạng thái ").append(status(i.status())).append('\n');
        var u = home.utilityUsage();
        if (u != null) {
            utility(out, "ĐIỆN kỳ này", u.electricity(), "kWh", AssistantRules.rate(data, true));
            utility(out, "NƯỚC kỳ này", u.water(), "m³", AssistantRules.rate(data, false));
        }
        if (home.utilityHistory() != null && !home.utilityHistory().isEmpty()) {
            out.append("LỊCH SỬ TIÊU THỤ:");
            home.utilityHistory().forEach(h -> out.append(" | ").append(h.period()).append(": điện ")
                    .append(num(h.electricityUsage())).append(" kWh, nước ").append(num(h.waterUsage())).append(" m³"));
            out.append('\n');
        }
        services(out, data.services(), false);
        if (home.recentMaintenanceRequests() != null && !home.recentMaintenanceRequests().isEmpty()) {
            out.append("YÊU CẦU SỬA CHỮA GẦN ĐÂY:\n");
            home.recentMaintenanceRequests().forEach(m -> out.append("- ").append(m.code()).append(": ")
                    .append(text(m.title())).append("; ưu tiên ").append(status(m.priority())).append("; ")
                    .append(status(m.status())).append("; tạo ")
                    .append(m.createdAt() == null ? "?" : m.createdAt().toLocalDate().format(DATE)).append('\n'));
        }
        if (home.recentNotifications() != null && !home.recentNotifications().isEmpty()) {
            out.append("THÔNG BÁO GẦN ĐÂY:");
            home.recentNotifications().stream().limit(5).forEach(n -> out.append(" | ").append(text(n.title())));
            out.append('\n');
        }
        return cap(out);
    }

    String managementContext(AssistantRules.ManagementData data) {
        DashboardResponse d = data.dashboard();
        boolean finance = data.finance();
        var out = new StringBuilder("Hôm nay: ").append(BusinessTime.today().format(DATE)).append('\n');
        out.append("PHẠM VI: ").append(data.scopeName()).append('\n');
        var s = d.summary();
        out.append("TỔNG QUAN: ").append(s.totalProperties()).append(" nhà trọ, ").append(s.totalRooms())
                .append(" phòng (đang thuê ").append(s.occupiedRooms()).append(", trống ").append(s.vacantRooms())
                .append(", giữ chỗ ").append(s.reservedRooms()).append(", đang sửa ").append(s.maintenanceRooms())
                .append("); lấp đầy ").append(num(s.occupancyRate())).append("%; hợp đồng hết hạn trong 30 ngày: ")
                .append(s.expiringContracts()).append("; yêu cầu sửa chữa đang mở: ")
                .append(s.openMaintenanceRequests()).append('\n');
        if (finance) {
            out.append("TÀI CHÍNH THÁNG NÀY: thu ").append(money(s.currentRevenue())).append(" (tháng trước ")
                    .append(money(s.previousRevenue())).append("); công nợ ").append(money(s.outstandingDebt()))
                    .append(" — chỉ gồm nhà trọ người hỏi được xem tài chính\n");
            if (d.revenueHistory() != null && !d.revenueHistory().isEmpty()) {
                out.append("DOANH THU THEO THÁNG:");
                d.revenueHistory().forEach(p -> out.append(" | ").append(p.period()).append(": thu ")
                        .append(money(p.revenue())).append(", chi ").append(money(p.expense())));
                out.append('\n');
            }
        } else out.append("TÀI CHÍNH: người hỏi KHÔNG có quyền xem số liệu tiền (doanh thu, công nợ).\n");

        out.append("DANH SÁCH PHÒNG (nhà trọ | phòng | trạng thái | giá thuê | diện tích | sức chứa | hợp đồng đến")
                .append(finance ? " | công nợ" : "").append(" | đang có sửa chữa):\n");
        for (var room : d.roomMap()) {
            RoomPrice p = data.prices().get(room.propertyName() + "|" + room.roomCode());
            out.append("- ").append(room.propertyName()).append(" | ").append(room.roomCode())
                    .append(join(" ", room.buildingName(), room.floorName())).append(" | ").append(status(room.status()))
                    .append(" | ").append(p == null ? "?" : money(p.monthlyRent()) + "/tháng")
                    .append(" | ").append(p == null ? "?" : num(p.area()) + " m²")
                    .append(" | ").append(p == null ? "?" : p.capacity() + " người")
                    .append(" | ").append(room.contractEndDate() == null ? "-" : date(room.contractEndDate()));
            if (finance) out.append(" | ").append(money(room.outstandingDebt()));
            out.append(" | ").append(room.hasOpenMaintenance() ? "có" : "không").append('\n');
        }
        if (finance && d.overdueInvoices() != null && !d.overdueInvoices().isEmpty()) {
            out.append("HÓA ĐƠN QUÁ HẠN NHIỀU NHẤT:\n");
            d.overdueInvoices().forEach(i -> out.append("- ").append(i.code()).append(": phòng ").append(i.roomCode())
                    .append(", kỳ ").append(i.billingPeriod()).append(", còn ").append(money(i.remainingAmount()))
                    .append(", quá hạn ").append(i.overdueDays()).append(" ngày\n"));
        }
        if (d.expiringContracts() != null && !d.expiringContracts().isEmpty()) {
            out.append("HỢP ĐỒNG SẮP HẾT HẠN:\n");
            d.expiringContracts().forEach(c -> out.append("- ").append(c.code()).append(": phòng ").append(c.roomCode())
                    .append(", hết hạn ").append(date(c.endDate())).append(" (còn ").append(c.daysRemaining())
                    .append(" ngày)\n"));
        }
        if (d.maintenanceRequests() != null && !d.maintenanceRequests().isEmpty()) {
            out.append("YÊU CẦU SỬA CHỮA ĐANG MỞ:\n");
            d.maintenanceRequests().forEach(m -> out.append("- ").append(m.code()).append(": ")
                    .append(m.propertyName()).append(" phòng ").append(m.roomCode()).append(", ").append(text(m.title()))
                    .append("; ưu tiên ").append(status(m.priority())).append("; ").append(status(m.status()))
                    .append("; chờ ").append(m.waitingHours()).append(" giờ\n"));
        }
        services(out, data.services(), true);
        return cap(out);
    }

    private static void utility(StringBuilder out, String label, TenantHomeResponse.Utility u, String unit,
                                BigDecimal contractRate) {
        if (u == null) return;
        BigDecimal price = u.unitPrice() != null ? u.unitPrice() : contractRate;
        BigDecimal amount = u.amount() != null ? u.amount()
                : price != null && u.usage() != null ? price.multiply(u.usage()) : null;
        out.append(label).append(": chỉ số cũ ").append(num(u.previousIndex())).append(", mới ")
                .append(num(u.currentIndex())).append(", dùng ").append(num(u.usage())).append(' ').append(unit)
                .append(", đơn giá ").append(money(price)).append('/').append(unit).append(", thành tiền ")
                .append(money(amount)).append(u.amount() != null ? "" : " (ước tính theo đơn giá hợp đồng)")
                .append('\n');
    }

    private static void services(StringBuilder out, List<ServicePrice> rows, boolean withProperty) {
        if (rows.isEmpty()) return;
        out.append("BẢNG GIÁ DỊCH VỤ:\n");
        rows.forEach(s -> out.append("- ").append(withProperty ? s.propertyName() + ": " : "").append(s.name())
                .append(" ").append(money(s.unitPrice())).append('/').append(s.unit()).append('\n'));
    }

    static String cap(StringBuilder out) {
        return out.length() <= MAX_CONTEXT ? out.toString()
                : out.substring(0, MAX_CONTEXT) + "\n(… dữ liệu dài, đã rút gọn)";
    }

    static String money(BigDecimal value) {
        return value == null ? "?" : String.format(Locale.GERMANY, "%,.0f", value) + "đ";
    }

    static String num(BigDecimal value) {
        return value == null ? "?" : value.stripTrailingZeros().toPlainString();
    }

    private static String date(LocalDate value) {
        return value == null ? "?" : value.format(DATE);
    }

    static String status(String code) {
        return code == null ? "?" : STATUS.getOrDefault(code, code);
    }

    /** Văn bản do người dùng nhập: gộp dòng, bỏ ký hiệu khối, cắt ngắn. */
    static String text(String value) {
        if (value == null) return "";
        String t = value.replaceAll("\\s+", " ").replace("<<<", "").replace(">>>", "").trim();
        return t.length() > 120 ? t.substring(0, 120) + "…" : t;
    }

    private static String join(String sep, String... parts) {
        var b = new StringBuilder();
        for (String p : parts) if (p != null && !p.isBlank()) b.append(sep).append(p.trim());
        return b.toString();
    }

    private static String audience(RoleCode role) {
        return switch (role) {
            case TENANT -> "người thuê phòng (chỉ thấy dữ liệu phòng mình)";
            case OWNER -> "chủ nhà trọ";
            default -> "quản lý nhà trọ (chỉ thấy nhà trọ được giao)";
        };
    }

    static List<String> suggestions(RoleCode role) {
        return role == RoleCode.TENANT
                ? List.of("Tháng này mình phải trả bao nhiêu?", "Vì sao tiền điện tháng này cao?",
                "Giá điện nước và dịch vụ ở đây thế nào?", "Hợp đồng của mình còn bao lâu?")
                : List.of("Hiện còn những phòng nào trống, giá bao nhiêu?", "Phòng nào đang nợ tiền?",
                "Có yêu cầu sửa chữa nào khẩn cấp không?", "Doanh thu tháng này thế nào?");
    }

    private static String message(String reason) {
        return switch (reason) {
            case "NO_ACTIVE_RENTAL" -> "Bạn chưa có phòng đang thuê nên trợ lý chưa có dữ liệu để trả lời.";
            case "AI_PROPERTY_REQUIRED" -> "Hãy chọn một nhà trọ trước khi hỏi trợ lý.";
            default -> "Bạn chưa quản lý nhà trọ nào.";
        };
    }
}
