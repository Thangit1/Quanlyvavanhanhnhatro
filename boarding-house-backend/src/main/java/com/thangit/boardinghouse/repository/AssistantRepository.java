package com.thangit.boardinghouse.repository;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Truy vấn bổ sung cho trợ lý AI (giá phòng, bảng giá dịch vụ, chủ nhà sở hữu). Mọi truy vấn theo người dùng
 * đều lọc phạm vi giống DashboardRepository: chủ nhà = nhà trọ của mình, quản lý = nhà trọ được giao.
 */
@Repository
public class AssistantRepository {
    public record RoomPrice(String propertyName, String roomCode, String status, BigDecimal monthlyRent,
                            BigDecimal area, int capacity) {}
    /** code: ELECTRICITY, WATER, INTERNET… (bảng giá nhà trọ có thể để trống). */
    public record ServicePrice(String propertyName, String code, String name, BigDecimal unitPrice, String unit,
                               String calculationMethod) {}

    private final JdbcClient jdbc;

    public AssistantRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    static String scope(RoleCode role) {
        return switch (role) {
            case OWNER -> "p.owner_id=:userId";
            case MANAGER -> "EXISTS (SELECT 1 FROM property_managers pm WHERE pm.property_id=p.id AND pm.manager_id=:userId)";
            default -> "1=0";
        };
    }

    /** Chủ nhà sở hữu các nhà trọ đang hoạt động trong phạm vi (lọc theo propertyId nếu có). */
    public List<Long> ownersInScope(long userId, RoleCode role, Long propertyId) {
        return jdbc.sql("SELECT DISTINCT p.owner_id FROM properties p WHERE p.status='ACTIVE' AND " + scope(role)
                        + " AND (:propertyId IS NULL OR p.id=:propertyId) ORDER BY p.owner_id")
                .param("userId", userId).param("propertyId", propertyId).query(Long.class).list();
    }

    public List<RoomPrice> roomPrices(long userId, RoleCode role, Long propertyId) {
        return jdbc.sql("""
                        SELECT p.name property_name,r.code room_code,r.status,r.monthly_rent,r.area,r.capacity
                        FROM rooms r JOIN properties p ON p.id=r.property_id
                        WHERE p.status='ACTIVE' AND %s AND (:propertyId IS NULL OR p.id=:propertyId)
                        ORDER BY p.name,r.code LIMIT 80
                        """.formatted(scope(role)))
                .param("userId", userId).param("propertyId", propertyId)
                .query((rs, n) -> new RoomPrice(rs.getString("property_name"), rs.getString("room_code"),
                        rs.getString("status"), rs.getBigDecimal("monthly_rent"), rs.getBigDecimal("area"),
                        rs.getInt("capacity"))).list();
    }

    /** Bảng giá dịch vụ đang áp dụng của các nhà trọ trong phạm vi. */
    public List<ServicePrice> servicePrices(long userId, RoleCode role, Long propertyId) {
        return jdbc.sql("""
                        SELECT p.name property_name,s.code,s.name,s.unit_price,s.unit,s.calculation_method
                        FROM property_service_catalog s JOIN properties p ON p.id=s.property_id
                        WHERE s.status='ACTIVE' AND p.status='ACTIVE' AND %s AND (:propertyId IS NULL OR p.id=:propertyId)
                        ORDER BY p.name,s.name LIMIT 60
                        """.formatted(scope(role)))
                .param("userId", userId).param("propertyId", propertyId)
                .query(AssistantRepository::servicePrice).list();
    }

    /**
     * Đơn giá điện nước (bản ghi hiệu lực mới nhất mỗi mã) và dịch vụ đang áp dụng của hợp đồng người thuê.
     * Caller lấy contractId từ hợp đồng đang hiệu lực của chính người thuê.
     */
    public List<ServicePrice> servicePricesOfContract(long contractId) {
        return jdbc.sql("""
                        SELECT '' property_name,r.code,r.name,r.unit_price,r.unit,r.calculation_method
                        FROM contract_utility_rates r
                        WHERE r.contract_id=:contract AND r.effective_date<=CURRENT_DATE AND NOT EXISTS (
                          SELECT 1 FROM contract_utility_rates n WHERE n.contract_id=r.contract_id AND n.code=r.code
                            AND n.effective_date<=CURRENT_DATE
                            AND (n.effective_date>r.effective_date OR (n.effective_date=r.effective_date AND n.id>r.id)))
                        UNION ALL
                        SELECT '' property_name,s.code,s.name,s.unit_price,s.unit,s.calculation_method
                        FROM contract_services s
                        WHERE s.contract_id=:contract AND s.status='ACTIVE' AND (s.end_date IS NULL OR s.end_date>=CURRENT_DATE)
                          AND s.id=(SELECT MAX(x.id) FROM contract_services x WHERE x.contract_id=s.contract_id AND x.code=s.code
                                    AND x.status='ACTIVE' AND x.effective_date<=CURRENT_DATE)
                        LIMIT 30
                        """)
                .param("contract", contractId).query(AssistantRepository::servicePrice).list();
    }

    /** Số nhà trọ (trong phạm vi lọc) quản lý được cấp quyền xem tài chính. */
    public long managerFinanceProperties(long managerId, Long propertyId) {
        return jdbc.sql("""
                        SELECT COUNT(*) FROM property_managers pm JOIN manager_property_capabilities mc
                          ON mc.property_id=pm.property_id AND mc.manager_id=pm.manager_id AND mc.capability='FINANCE_READ'
                        WHERE pm.manager_id=:userId AND (:propertyId IS NULL OR pm.property_id=:propertyId)
                        """)
                .param("userId", managerId).param("propertyId", propertyId).query(Long.class).single();
    }

    public Long ownerOfRoom(long roomId) {
        return jdbc.sql("SELECT p.owner_id FROM rooms r JOIN properties p ON p.id=r.property_id WHERE r.id=:room")
                .param("room", roomId).query(Long.class).optional().orElse(null);
    }

    private static ServicePrice servicePrice(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new ServicePrice(rs.getString("property_name"), rs.getString("code"), rs.getString("name"),
                rs.getBigDecimal("unit_price"), rs.getString("unit"), rs.getString("calculation_method"));
    }
}
