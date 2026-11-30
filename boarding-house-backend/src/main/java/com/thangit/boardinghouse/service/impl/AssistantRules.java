package com.thangit.boardinghouse.service.impl;

import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.money;
import static com.thangit.boardinghouse.service.impl.AssistantServiceImpl.num;

import com.thangit.boardinghouse.dto.response.dashboard.DashboardResponse;
import com.thangit.boardinghouse.dto.response.tenant.TenantHomeResponse;
import com.thangit.boardinghouse.repository.AssistantRepository.RoomPrice;
import com.thangit.boardinghouse.repository.AssistantRepository.ServicePrice;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Trả lời theo quy tắc (không dùng AI): nhận diện ý định bằng từ khóa rồi điền mẫu câu từ dữ liệu đã lọc quyền.
 * Dùng khi chủ nhà chưa cấu hình AI hoặc nhà cung cấp AI lỗi/hết lượt; không gửi dữ liệu ra ngoài máy chủ.
 */
final class AssistantRules {
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    record TenantData(TenantHomeResponse home, List<ServicePrice> services) {}

    record ManagementData(String scopeName, DashboardResponse dashboard, Map<String, RoomPrice> prices,
                          List<ServicePrice> services, boolean finance) {}

    private AssistantRules() {}

    /** Chữ thường, bỏ dấu tiếng Việt: "Tiền điện" → "tien dien". */
    static String normalize(String text) {
        String t = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return t.replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
    }

    private static boolean has(String q, String regex) {
        return Pattern.compile("(?<![a-z])(?:" + regex + ")(?![a-z])").matcher(q).find();
    }

    // ---------------- Người thuê ----------------

    /** Đơn giá điện/nước theo hợp đồng khi chỉ số kỳ này chưa ghi đơn giá. */
    static BigDecimal rate(TenantData data, boolean electricity) {
        String code = electricity ? "ELECTRICITY" : "WATER";
        return data.services().stream().filter(s -> code.equals(s.code())).map(ServicePrice::unitPrice)
                .findFirst().orElse(null);
    }

    private static final Pattern ROOM_CODE = Pattern.compile("phong ([a-z]{0,3}[0-9]{2,4}[a-z]?)");

    static String tenant(TenantData data, String question) {
        String q = normalize(question);
        var h = data.home();
        // Người thuê chỉ có dữ liệu phòng mình: hỏi phòng khác thì nói rõ, không trả lời bằng số liệu phòng mình.
        var other = ROOM_CODE.matcher(q);
        if (h.rental() != null && other.find() && !other.group(1).equals(normalize(h.rental().roomCode())))
            return "Mình chỉ xem được thông tin phòng của bạn (" + h.rental().roomCode()
                    + "). Thông tin phòng khác vui lòng liên hệ quản lý.";
        if (has(q, "gia|bang gia|dich vu|chi phi")) return prices(data);
        if (has(q, "sua|sua chua|hong|bao tri|su co|ky thuat")) return tenantMaintenance(h);
        if (has(q, "dien tich|rong|may nguoi|so nguoi")) return room(h);
        if (has(q, "dien|kwh")) return utility(data, true);
        if (has(q, "nuoc|m3|khoi")) return utility(data, false);
        if (has(q, "hop dong|het han|gia han|coc|tien coc")) return contract(h);
        if (has(q, "hoa don|phai tra|bao nhieu tien|no|con thieu|thanh toan|dong tien|han dong|qua han"))
            return bill(h);
        if (has(q, "phi|internet|wifi|rac|gui xe")) return prices(data);
        if (has(q, "phong|nha tro|dia chi")) return room(h);
        return "Mình có thể trả lời về: hóa đơn và số tiền phải trả, tiền điện/nước kỳ này, giá phòng và dịch vụ, "
                + "hợp đồng, yêu cầu sửa chữa. Bạn thử hỏi \"Tháng này mình phải trả bao nhiêu?\" nhé.";
    }

    private static String bill(TenantHomeResponse h) {
        var i = h.currentInvoice();
        if (i == null) return "Hiện bạn chưa có hóa đơn nào cần thanh toán.";
        var out = new StringBuilder("Hóa đơn kỳ ").append(i.billingPeriod()).append(" (").append(i.code()).append("):\n")
                .append("- Tổng: ").append(money(i.totalAmount())).append('\n')
                .append("- Đã trả: ").append(money(i.paidAmount())).append('\n')
                .append("- Còn phải trả: ").append(money(i.remainingAmount())).append('\n')
                .append("- Hạn thanh toán: ").append(i.dueDate() == null ? "?" : i.dueDate().format(DATE));
        boolean owing = i.remainingAmount() != null && i.remainingAmount().signum() > 0;
        if (owing && i.daysUntilDue() < 0) out.append(" (đã quá hạn ").append(-i.daysUntilDue()).append(" ngày)");
        else if (owing) out.append(" (còn ").append(i.daysUntilDue()).append(" ngày)");
        out.append(owing ? "\nBạn có thể thanh toán ở mục Hóa đơn." : "\nHóa đơn này đã thanh toán xong.");
        return out.toString();
    }

    private static String utility(TenantData data, boolean electricity) {
        var h = data.home();
        String name = electricity ? "điện" : "nước", unit = electricity ? "kWh" : "m³";
        var u = h.utilityUsage() == null ? null : electricity ? h.utilityUsage().electricity() : h.utilityUsage().water();
        if (u == null) return "Kỳ này chưa có chỉ số " + name + ".";
        BigDecimal price = u.unitPrice() != null ? u.unitPrice() : rate(data, electricity);
        BigDecimal amount = u.amount() != null ? u.amount()
                : price != null && u.usage() != null ? price.multiply(u.usage()) : null;
        var out = new StringBuilder("Tiền ").append(name).append(" kỳ này: dùng ").append(num(u.usage())).append(' ')
                .append(unit).append(" (chỉ số ").append(num(u.previousIndex())).append(" → ").append(num(u.currentIndex()))
                .append("), đơn giá ").append(money(price)).append('/').append(unit).append(" → ")
                .append(u.amount() != null ? "" : "khoảng ").append(money(amount))
                .append(u.amount() != null ? "." : " (ước tính theo đơn giá hợp đồng; số chính thức xem trong hóa đơn).");
        String period = h.currentInvoice() == null ? null : h.currentInvoice().billingPeriod();
        var past = h.utilityHistory() == null ? List.<TenantHomeResponse.UtilityHistory>of()
                : h.utilityHistory().stream().filter(x -> !x.period().equals(period))
                .filter(x -> (electricity ? x.electricityUsage() : x.waterUsage()) != null).toList();
        if (u.usage() != null && !past.isEmpty()) {
            BigDecimal avg = past.stream().map(x -> electricity ? x.electricityUsage() : x.waterUsage())
                    .reduce(BigDecimal.ZERO, BigDecimal::add)
                    .divide(BigDecimal.valueOf(past.size()), 1, RoundingMode.HALF_UP);
            if (avg.signum() > 0) {
                long pct = u.usage().subtract(avg).multiply(BigDecimal.valueOf(100))
                        .divide(avg, 0, RoundingMode.HALF_UP).longValue();
                out.append("\nTrung bình ").append(past.size()).append(" kỳ trước: ").append(num(avg)).append(' ')
                        .append(unit).append(pct >= 15 ? " → kỳ này cao hơn khoảng " + pct + "%."
                                : pct <= -15 ? " → kỳ này thấp hơn khoảng " + (-pct) + "%." : " → mức dùng bình thường.");
                if (pct >= 30) out.append(electricity
                        ? " Bạn thử kiểm tra điều hòa, bình nóng lạnh hoặc thiết bị cắm qua đêm; nếu nghi đồng hồ sai, gửi yêu cầu sửa chữa."
                        : " Bạn thử kiểm tra vòi, bồn cầu có rò rỉ; nếu nghi đồng hồ sai, gửi yêu cầu sửa chữa.");
            }
        }
        return out.toString();
    }

    private static String contract(TenantHomeResponse h) {
        var c = h.contract();
        if (c == null) return "Mình chưa thấy hợp đồng đang hiệu lực của bạn.";
        return "Hợp đồng " + c.contractCode() + ": từ " + c.startDate().format(DATE) + " đến " + c.endDate().format(DATE)
                + ", còn " + c.daysRemaining() + " ngày. Tiền cọc: " + money(c.depositAmount())
                + ". Xem chi tiết hoặc gửi yêu cầu gia hạn ở mục Hợp đồng.";
    }

    private static String prices(TenantData data) {
        var h = data.home();
        var out = new StringBuilder();
        if (h.rental() != null) out.append("Giá thuê phòng ").append(h.rental().roomCode()).append(": ")
                .append(money(h.rental().monthlyRent())).append("/tháng.");
        var u = h.utilityUsage();
        boolean listed = data.services().stream().anyMatch(s -> "ELECTRICITY".equals(s.code()));
        if (!listed && u != null && u.electricity() != null && u.electricity().unitPrice() != null)
            out.append("\n- Điện: ").append(money(u.electricity().unitPrice())).append("/kWh");
        if (!listed && u != null && u.water() != null && u.water().unitPrice() != null)
            out.append("\n- Nước: ").append(money(u.water().unitPrice())).append("/m³");
        data.services().forEach(s -> out.append("\n- ").append(s.name()).append(": ").append(money(s.unitPrice()))
                .append('/').append(s.unit()));
        return out.isEmpty() ? "Mình chưa có bảng giá của nhà trọ." : out.toString();
    }

    private static String room(TenantHomeResponse h) {
        var r = h.rental();
        if (r == null) return "Bạn chưa có phòng đang thuê.";
        return "Bạn đang thuê phòng " + r.roomCode() + " - " + r.propertyName() + " (" + r.propertyAddress() + "): "
                + num(r.area()) + " m², " + r.occupantCount() + " người ở, giá thuê " + money(r.monthlyRent()) + "/tháng.";
    }

    private static String tenantMaintenance(TenantHomeResponse h) {
        var list = h.recentMaintenanceRequests();
        if (list == null || list.isEmpty())
            return "Bạn chưa có yêu cầu sửa chữa nào. Để báo hỏng, vào mục Sửa chữa → Tạo yêu cầu.";
        var out = new StringBuilder("Yêu cầu sửa chữa gần đây:");
        list.stream().limit(5).forEach(m -> out.append("\n- ").append(m.code()).append(": ")
                .append(AssistantServiceImpl.text(m.title())).append(" — ").append(AssistantServiceImpl.status(m.status())));
        return out.append("\nĐể báo hỏng mới, vào mục Sửa chữa → Tạo yêu cầu.").toString();
    }

    // ---------------- Chủ nhà / quản lý ----------------

    static String management(ManagementData data, String question) {
        String q = normalize(question);
        if (has(q, "sua|sua chua|bao tri|su co|hong|khan cap|ky thuat")) return maintenance(data);
        if (has(q, "phong trong|con trong|dang trong|trong phong|phong nao trong|chua cho thue|con phong")) return vacant(data);
        if (has(q, "doanh thu|thu nhap|tien thu|loi nhuan|chi phi")) return revenue(data);
        if (has(q, "no|cong no|qua han|chua tra|chua thanh toan|chua dong|thu tien")) return debt(data);
        if (has(q, "het han|hop dong|gia han")) return expiring(data);
        if (has(q, "gia|bang gia|dich vu|tien phong|gia phong")) return roomPrices(data);
        return overview(data) + "\n\nBạn có thể hỏi: phòng trống, giá phòng, công nợ, doanh thu, hợp đồng sắp hết hạn, sửa chữa.";
    }

    private static String overview(ManagementData d) {
        var s = d.dashboard().summary();
        var out = new StringBuilder("Tổng quan ").append(d.scopeName()).append(": ").append(s.totalRooms())
                .append(" phòng — đang thuê ").append(s.occupiedRooms()).append(", trống ").append(s.vacantRooms())
                .append(", giữ chỗ ").append(s.reservedRooms()).append(", đang sửa ").append(s.maintenanceRooms())
                .append("; lấp đầy ").append(num(s.occupancyRate())).append("%.");
        if (d.finance()) out.append("\nTháng này đã thu ").append(money(s.currentRevenue())).append(", công nợ ")
                .append(money(s.outstandingDebt())).append('.');
        out.append("\nHợp đồng hết hạn trong 30 ngày: ").append(s.expiringContracts())
                .append("; yêu cầu sửa chữa đang mở: ").append(s.openMaintenanceRequests()).append('.');
        return out.toString();
    }

    private static String vacant(ManagementData d) {
        var rooms = d.dashboard().roomMap().stream()
                .filter(r -> "VACANT".equals(r.status()) || "AVAILABLE".equals(r.status())).toList();
        if (rooms.isEmpty()) return "Hiện không còn phòng trống trong " + d.scopeName() + ".";
        var out = new StringBuilder("Có ").append(rooms.size()).append(" phòng trống:");
        rooms.stream().limit(15).forEach(r -> {
            RoomPrice p = d.prices().get(r.propertyName() + "|" + r.roomCode());
            out.append("\n- ").append(r.roomCode()).append(" (").append(r.propertyName()).append("): ")
                    .append(p == null ? "chưa có giá" : money(p.monthlyRent()) + "/tháng, " + num(p.area()) + " m²");
        });
        if (rooms.size() > 15) out.append("\n… và ").append(rooms.size() - 15).append(" phòng khác.");
        return out.toString();
    }

    private static String roomPrices(ManagementData d) {
        if (d.prices().isEmpty()) return "Mình chưa có dữ liệu giá phòng trong " + d.scopeName() + ".";
        var out = new StringBuilder("Giá thuê phòng:");
        d.prices().values().stream().limit(20).forEach(p -> out.append("\n- ").append(p.roomCode()).append(" (")
                .append(p.propertyName()).append("): ").append(money(p.monthlyRent())).append("/tháng — ")
                .append(AssistantServiceImpl.status(p.status())));
        if (!d.services().isEmpty()) {
            out.append("\nBảng giá dịch vụ:");
            d.services().stream().limit(10).forEach(s -> out.append("\n- ").append(s.propertyName()).append(": ")
                    .append(s.name()).append(' ').append(money(s.unitPrice())).append('/').append(s.unit()));
        }
        return out.toString();
    }

    private static String debt(ManagementData d) {
        if (!d.finance()) return "Bạn chưa được cấp quyền xem tài chính ở phạm vi này nên mình không xem được công nợ.";
        var s = d.dashboard().summary();
        var overdue = d.dashboard().overdueInvoices();
        var out = new StringBuilder("Tổng công nợ: ").append(money(s.outstandingDebt())).append('.');
        if (overdue == null || overdue.isEmpty()) return out.append(" Không có hóa đơn quá hạn.").toString();
        out.append("\nHóa đơn quá hạn lâu nhất:");
        overdue.forEach(i -> out.append("\n- Phòng ").append(i.roomCode()).append(", kỳ ").append(i.billingPeriod())
                .append(": còn ").append(money(i.remainingAmount())).append(", quá hạn ").append(i.overdueDays()).append(" ngày"));
        return out.append("\nXem đầy đủ ở mục Hóa đơn.").toString();
    }

    private static String revenue(ManagementData d) {
        if (!d.finance()) return "Bạn chưa được cấp quyền xem tài chính ở phạm vi này nên mình không xem được doanh thu.";
        var s = d.dashboard().summary();
        var out = new StringBuilder("Tháng này đã thu ").append(money(s.currentRevenue())).append(" (tháng trước ")
                .append(money(s.previousRevenue())).append(s.revenueChangePercent() == null ? ""
                        : ", thay đổi " + num(s.revenueChangePercent()) + "%").append(").");
        var history = d.dashboard().revenueHistory();
        if (history != null && !history.isEmpty()) {
            out.append("\nCác tháng gần đây:");
            history.forEach(p -> out.append("\n- ").append(p.period()).append(": thu ").append(money(p.revenue()))
                    .append(", chi ").append(money(p.expense())));
        }
        return out.toString();
    }

    private static String expiring(ManagementData d) {
        var list = d.dashboard().expiringContracts();
        if (list == null || list.isEmpty()) return "Không có hợp đồng nào hết hạn trong 30 ngày tới.";
        var out = new StringBuilder("Hợp đồng sắp hết hạn:");
        list.forEach(c -> out.append("\n- ").append(c.code()).append(" (phòng ").append(c.roomCode()).append("): ")
                .append(c.endDate().format(DATE)).append(", còn ").append(c.daysRemaining()).append(" ngày"));
        return out.toString();
    }

    private static String maintenance(ManagementData d) {
        var list = d.dashboard().maintenanceRequests();
        if (list == null || list.isEmpty()) return "Không có yêu cầu sửa chữa nào đang mở.";
        long urgent = list.stream().filter(m -> "URGENT".equals(m.priority())).count();
        var out = new StringBuilder("Có ").append(list.size()).append(" yêu cầu sửa chữa đang mở")
                .append(urgent > 0 ? ", trong đó " + urgent + " khẩn cấp" : "").append(':');
        list.stream().limit(10).forEach(m -> out.append("\n- ").append(m.code()).append(" phòng ").append(m.roomCode())
                .append(": ").append(AssistantServiceImpl.text(m.title())).append(" — ")
                .append(AssistantServiceImpl.status(m.priority())).append(", ").append(AssistantServiceImpl.status(m.status()))
                .append(", chờ ").append(m.waitingHours()).append(" giờ"));
        return out.toString();
    }
}
