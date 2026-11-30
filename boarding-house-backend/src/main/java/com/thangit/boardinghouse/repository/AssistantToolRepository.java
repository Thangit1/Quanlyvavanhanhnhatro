package com.thangit.boardinghouse.repository;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Truy vấn cho các "công cụ" mà mô hình AI được gọi (function calling). Chỉ đọc.
 * Phạm vi KHÔNG lấy từ tham số mô hình gửi: người thuê bị khóa theo hợp đồng của chính mình (caller truyền vào),
 * chủ nhà/quản lý theo nhà trọ được giao; truy vấn tiền của quản lý chỉ gồm nhà trọ có quyền FINANCE_READ.
 * Không trả tên, số điện thoại, email người thuê.
 */
@Repository
public class AssistantToolRepository {
    public record InvoiceRow(String roomCode, String code, LocalDate period, String kind, BigDecimal total,
                             BigDecimal paid, BigDecimal remaining, LocalDate dueDate, String status) {}
    public record UtilityRow(LocalDate period, BigDecimal electricityUsage, BigDecimal electricityAmount,
                             BigDecimal waterUsage, BigDecimal waterAmount) {}
    public record PaymentRow(LocalDateTime paidAt, String invoiceCode, String type, String method, BigDecimal amount) {}
    public record RoomRow(String propertyName, String roomCode, String status, BigDecimal monthlyRent, BigDecimal area,
                          int capacity) {}
    public record MaintenanceRow(String code, String roomCode, String title, String priority, String status,
                                 LocalDateTime createdAt) {}

    /** Trạng thái hóa đơn người thuê/quản lý được thấy (giống trang Tổng quan, Công nợ). */
    private static final String VISIBLE_INVOICE = "i.status NOT IN ('DRAFT','PENDING_REVIEW','CANCELLED')";

    private final JdbcClient jdbc;

    public AssistantToolRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    static String scope(RoleCode role) {
        return AssistantRepository.scope(role);
    }

    /** Phạm vi xem tiền: chủ nhà = nhà trọ của mình; quản lý = nhà trọ được giao VÀ có FINANCE_READ. */
    static String financeScope(RoleCode role) {
        return role == RoleCode.MANAGER ? scope(role) + " AND EXISTS (SELECT 1 FROM manager_property_capabilities mc"
                + " WHERE mc.property_id=p.id AND mc.manager_id=:userId AND mc.capability='FINANCE_READ')" : scope(role);
    }

    // ---------------- Người thuê: khóa theo hợp đồng của chính người hỏi ----------------

    /** Hóa đơn của hợp đồng; {@code period} null = các kỳ gần nhất. */
    public List<InvoiceRow> tenantInvoices(long contractId, LocalDate period, int limit) {
        return jdbc.sql("""
                        SELECT '' room_code,i.code,i.billing_period,i.invoice_kind,i.total_amount,i.paid_amount,
                               i.remaining_amount,i.due_date,i.status
                        FROM invoices i WHERE i.contract_id=:contract AND %s
                          AND (:period IS NULL OR i.billing_period=:period)
                        ORDER BY i.billing_period DESC,i.id DESC LIMIT :limit
                        """.formatted(VISIBLE_INVOICE))
                .param("contract", contractId).param("period", period).param("limit", limit)
                .query(AssistantToolRepository::invoice).list();
    }

    public List<UtilityRow> tenantUtilities(long contractId, int limit) {
        return jdbc.sql("""
                        SELECT billing_period,
                               COALESCE(electricity_consumption,electricity_current-electricity_previous) e_usage,electricity_amount,
                               COALESCE(water_consumption,water_current-water_previous) w_usage,water_amount
                        FROM utility_readings WHERE contract_id=:contract
                        ORDER BY billing_period DESC LIMIT :limit
                        """)
                .param("contract", contractId).param("limit", limit)
                .query((rs, n) -> new UtilityRow(rs.getObject("billing_period", LocalDate.class),
                        rs.getBigDecimal("e_usage"), rs.getBigDecimal("electricity_amount"),
                        rs.getBigDecimal("w_usage"), rs.getBigDecimal("water_amount"))).list();
    }

    public List<PaymentRow> tenantPayments(long contractId, int limit) {
        return jdbc.sql("""
                        SELECT py.paid_at,i.code,py.transaction_type,py.payment_method,py.amount
                        FROM payments py JOIN invoices i ON i.id=py.invoice_id
                        WHERE i.contract_id=:contract AND py.status='CONFIRMED'
                        ORDER BY py.paid_at DESC,py.id DESC LIMIT :limit
                        """)
                .param("contract", contractId).param("limit", limit)
                .query((rs, n) -> new PaymentRow(rs.getObject("paid_at", LocalDateTime.class), rs.getString("code"),
                        rs.getString("transaction_type"), rs.getString("payment_method"), rs.getBigDecimal("amount")))
                .list();
    }

    // ---------------- Chủ nhà / quản lý ----------------

    public List<RoomRow> rooms(long userId, RoleCode role, Long propertyId, String status, int limit) {
        return jdbc.sql("""
                        SELECT p.name property_name,r.code,r.status,r.monthly_rent,r.area,r.capacity
                        FROM rooms r JOIN properties p ON p.id=r.property_id
                        WHERE p.status='ACTIVE' AND %s AND (:propertyId IS NULL OR p.id=:propertyId)
                          AND (:status IS NULL OR r.status=:status)
                        ORDER BY p.name,r.code LIMIT :limit
                        """.formatted(scope(role)))
                .param("userId", userId).param("propertyId", propertyId).param("status", status).param("limit", limit)
                .query((rs, n) -> new RoomRow(rs.getString("property_name"), rs.getString("code"), rs.getString("status"),
                        rs.getBigDecimal("monthly_rent"), rs.getBigDecimal("area"), rs.getInt("capacity"))).list();
    }

    /** Hóa đơn theo kỳ (period null = mọi kỳ), {@code onlyDebt} = chỉ hóa đơn còn nợ. Chỉ nhà trọ được xem tiền. */
    public List<InvoiceRow> invoices(long userId, RoleCode role, Long propertyId, LocalDate period, boolean onlyDebt,
                                     int limit) {
        return jdbc.sql("""
                        SELECT r.code room_code,i.code,i.billing_period,i.invoice_kind,i.total_amount,i.paid_amount,
                               i.remaining_amount,i.due_date,i.status
                        FROM invoices i JOIN contracts c ON c.id=i.contract_id JOIN rooms r ON r.id=c.room_id
                        JOIN properties p ON p.id=r.property_id
                        WHERE %s AND %s AND (:propertyId IS NULL OR p.id=:propertyId)
                          AND (:period IS NULL OR i.billing_period=:period)
                          AND (:onlyDebt=FALSE OR (i.status<>'PAID' AND i.remaining_amount>0))
                        ORDER BY i.billing_period DESC,i.due_date,r.code LIMIT :limit
                        """.formatted(VISIBLE_INVOICE, financeScope(role)))
                .param("userId", userId).param("propertyId", propertyId).param("period", period)
                .param("onlyDebt", onlyDebt).param("limit", limit)
                .query(AssistantToolRepository::invoice).list();
    }

    public List<MaintenanceRow> maintenance(long userId, RoleCode role, Long propertyId, boolean openOnly, int limit) {
        return jdbc.sql("""
                        SELECT m.code,COALESCE(r.code,'') room_code,m.title,m.priority,m.status,m.created_at
                        FROM maintenance_requests m JOIN properties p ON p.id=m.property_id
                        LEFT JOIN rooms r ON r.id=m.room_id
                        WHERE %s AND (:propertyId IS NULL OR p.id=:propertyId)
                          AND (:openOnly=FALSE OR m.status NOT IN ('RESOLVED','COMPLETED','INSPECTED','CLOSED','CANCELLED','REJECTED','DECLINED'))
                        ORDER BY m.created_at DESC LIMIT :limit
                        """.formatted(scope(role)))
                .param("userId", userId).param("propertyId", propertyId).param("openOnly", openOnly)
                .param("limit", limit)
                .query((rs, n) -> new MaintenanceRow(rs.getString("code"), rs.getString("room_code"),
                        rs.getString("title"), rs.getString("priority"), rs.getString("status"),
                        rs.getObject("created_at", LocalDateTime.class))).list();
    }

    private static InvoiceRow invoice(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new InvoiceRow(rs.getString("room_code"), rs.getString("code"),
                rs.getObject("billing_period", LocalDate.class), rs.getString("invoice_kind"),
                rs.getBigDecimal("total_amount"), rs.getBigDecimal("paid_amount"), rs.getBigDecimal("remaining_amount"),
                rs.getObject("due_date", LocalDate.class), rs.getString("status"));
    }
}
