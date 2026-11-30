package com.thangit.boardinghouse.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.AssistantRepository;
import com.thangit.boardinghouse.repository.AssistantToolRepository;
import com.thangit.boardinghouse.repository.AssistantToolRepository.InvoiceRow;
import com.thangit.boardinghouse.repository.AssistantToolRepository.MaintenanceRow;
import com.thangit.boardinghouse.repository.DashboardRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.integration.AiOperations.ToolCall;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Công cụ tra cứu của trợ lý: phạm vi do backend khóa, quản lý không có quyền tài chính không thấy tiền. */
class AssistantToolsTest {
    final AssistantToolRepository repo = mock(AssistantToolRepository.class);
    final AssistantRepository assistant = mock(AssistantRepository.class);
    final DashboardRepository dashboard = mock(DashboardRepository.class);
    final AssistantTools tools = new AssistantTools(repo, assistant, dashboard);
    final JsonMapper json = JsonMapper.builder().build();

    ToolCall call(String name, String args) {
        return new ToolCall(name, json.readTree(args));
    }

    static AuthenticatedUser user(long id, RoleCode role) {
        return new AuthenticatedUser(id, "x@example.com", role);
    }

    @Test
    void specsDependOnRole() {
        assertThat(tools.specs(RoleCode.TENANT)).extracting(s -> s.name())
                .containsExactly("tra_hoa_don", "lich_su_dien_nuoc", "lich_su_thanh_toan");
        assertThat(tools.specs(RoleCode.MANAGER)).extracting(s -> s.name()).contains("cong_no", "danh_sach_phong");
        assertThat(tools.specs(RoleCode.ACCOUNTANT)).isEmpty();
    }

    @Test
    void managerWithoutFinanceGetsNoMoneyAndOwnerSeesDebtByRoom() {
        when(assistant.managerFinanceProperties(8L, 3L)).thenReturn(0L);
        var manager = tools.executor(user(8, RoleCode.MANAGER), 3L, null);
        assertThat(manager.apply(call("cong_no", "{}"))).contains("không có quyền xem tài chính");
        assertThat(manager.apply(call("doanh_thu_theo_thang", "{\"so_thang\":3}"))).contains("không có quyền");
        verify(repo, never()).invoices(anyLong(), any(), any(), any(), anyBoolean(), anyInt());
        verify(dashboard, never()).revenueHistory(any(), any(), any(), anyInt());

        when(repo.invoices(eq(2L), eq(RoleCode.OWNER), eq(null), eq(null), eq(true), anyInt())).thenReturn(List.of(
                new InvoiceRow("P101", "HD-01", LocalDate.of(2026, 10, 1), "RENTAL", new BigDecimal("4150000"),
                        BigDecimal.ZERO, new BigDecimal("4150000"), LocalDate.of(2020, 1, 1), "OVERDUE")));
        String debt = tools.executor(user(2, RoleCode.OWNER), null, null).apply(call("cong_no", "{}"));
        assertThat(debt).contains("P101", "HD-01", "10/2026", "4.150.000đ", "quá hạn");
    }

    @Test
    void invoicePeriodIsValidatedAndLimitsAreClamped() {
        var owner = tools.executor(user(2, RoleCode.OWNER), 3L, null);
        assertThat(owner.apply(call("hoa_don_theo_ky", "{\"ky\":\"tháng sáu\"}"))).contains("MM/YYYY");
        when(repo.invoices(anyLong(), any(), any(), any(), anyBoolean(), anyInt())).thenReturn(List.of());
        assertThat(owner.apply(call("hoa_don_theo_ky", "{\"ky\":\"6/2026\"}"))).contains("Không có hóa đơn kỳ 06/2026");
        verify(repo).invoices(2L, RoleCode.OWNER, 3L, LocalDate.of(2026, 6, 1), false, 60);

        var tenant = tools.executor(user(5, RoleCode.TENANT), null, 1L);
        when(repo.tenantUtilities(eq(1L), anyInt())).thenReturn(List.of());
        tenant.apply(call("lich_su_dien_nuoc", "{\"so_ky\":500}"));
        verify(repo).tenantUtilities(1L, 12);
        assertThat(tools.executor(user(5, RoleCode.TENANT), null, null).apply(call("tra_hoa_don", "{}")))
                .contains("chưa có hợp đồng");
        assertThat(tenant.apply(call("cong_no", "{}"))).contains("Không có công cụ");
    }

    @Test
    void maintenanceTitlesHidePhoneNumbers() {
        when(repo.maintenance(anyLong(), any(), any(), anyBoolean(), anyInt())).thenReturn(List.of(new MaintenanceRow(
                "SC-1", "P101", "Hỏng vòi, gọi 0912 345 678", "HIGH", "NEW", LocalDateTime.of(2026, 11, 1, 9, 0))));
        String out = tools.executor(user(2, RoleCode.OWNER), null, null).apply(call("yeu_cau_sua_chua", "{}"));
        assertThat(out).contains("SC-1", "Hỏng vòi", "***").doesNotContain("0912");
        verify(repo).maintenance(2L, RoleCode.OWNER, null, true, 30);
    }

    @Test
    void ruleModeUsesTheSameScopedToolsForHistoryQuestions() {
        when(repo.tenantPayments(eq(1L), anyInt())).thenReturn(List.of());
        when(repo.tenantInvoices(eq(1L), any(), anyInt())).thenReturn(List.of());
        when(repo.tenantUtilities(eq(1L), anyInt())).thenReturn(List.of());
        var tenant = user(5, RoleCode.TENANT);
        assertThat(tools.ruleAnswer(tenant, null, 1L, "Mình đã thanh toán những khoản nào?"))
                .startsWith("Các khoản bạn đã thanh toán");
        verify(repo).tenantPayments(1L, 5);
        assertThat(tools.ruleAnswer(tenant, null, 1L, "Hóa đơn tháng 10/2026 bao nhiêu?")).contains("10/2026");
        verify(repo).tenantInvoices(1L, LocalDate.of(2026, 10, 1), 3);
        tools.ruleAnswer(tenant, null, 1L, "Tiền điện 3 tháng gần đây");
        verify(repo).tenantUtilities(1L, 3);
        // Câu hỏi về kỳ hiện tại / cách dùng: để quy tắc thường trả lời.
        assertThat(tools.ruleAnswer(tenant, null, 1L, "Tháng này mình phải trả bao nhiêu?")).isNull();
        assertThat(tools.ruleAnswer(tenant, null, 1L, "Vì sao tiền điện tháng này cao?")).isNull();
        assertThat(tools.ruleAnswer(tenant, null, 1L, "Cách thanh toán hóa đơn?")).isNull();

        var owner = user(2, RoleCode.OWNER);
        when(dashboard.revenueHistory(any(), any(), any(), anyInt())).thenReturn(List.of());
        assertThat(tools.ruleAnswer(owner, 3L, null, "Doanh thu 6 tháng gần nhất?")).startsWith("Thu chi theo tháng");
        verify(dashboard).revenueHistory(2L, RoleCode.OWNER, 3L, 6);
        assertThat(tools.ruleAnswer(owner, 3L, null, "Có yêu cầu sửa chữa nào khẩn cấp không?")).isNull();
        assertThat(tools.ruleAnswer(owner, 3L, null, "Doanh thu tháng này?")).isNull();
    }

    @Test
    void periodWithoutYearMeansTheMostRecentPastMonth() {
        int month = com.thangit.boardinghouse.service.BusinessTime.today().getMonthValue();
        int year = com.thangit.boardinghouse.service.BusinessTime.today().getYear();
        assertThat(AssistantTools.questionPeriod("hoa don thang 1/2025")).isEqualTo("01/2025");
        assertThat(AssistantTools.questionPeriod("hoa don ky " + month)).isEqualTo("%02d/%d".formatted(month, year));
        if (month < 12) assertThat(AssistantTools.questionPeriod("hoa don thang 12")).isEqualTo("12/" + (year - 1));
        assertThat(AssistantTools.questionPeriod("thang nay")).isNull();
        assertThat(AssistantTools.count("6 thang gan nhat")).isEqualTo(6);
        assertThat(AssistantTools.count("thang 10")).isNull();
    }
}
