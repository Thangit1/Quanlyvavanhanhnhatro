package com.thangit.boardinghouse.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.assistant.AssistantRequests.ChatRequest;
import com.thangit.boardinghouse.dto.response.dashboard.DashboardResponse;
import com.thangit.boardinghouse.dto.response.dashboard.DashboardResponse.*;
import com.thangit.boardinghouse.dto.response.tenant.TenantHomeResponse;
import com.thangit.boardinghouse.dto.response.tenant.TenantHomeResponse.*;
import com.thangit.boardinghouse.repository.AssistantRepository;
import com.thangit.boardinghouse.repository.AssistantRepository.RoomPrice;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.DashboardService;
import com.thangit.boardinghouse.service.TenantHomeService;
import com.thangit.boardinghouse.service.integration.AssistantAi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import com.thangit.boardinghouse.repository.AssistantToolRepository;
import com.thangit.boardinghouse.repository.DashboardRepository;
import com.thangit.boardinghouse.service.integration.AiOperations;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Phạm vi dữ liệu của trợ lý: người thuê chỉ thấy phòng mình, quản lý không có quyền tài chính không thấy tiền. */
class AssistantServiceImplTest {
    final TenantHomeService home = mock(TenantHomeService.class);
    final DashboardService dashboard = mock(DashboardService.class);
    final AssistantRepository repo = mock(AssistantRepository.class);
    final AssistantAi ai = mock(AssistantAi.class);
    final AssistantToolRepository toolRepo = mock(AssistantToolRepository.class);
    final DashboardRepository dashboardRepo = mock(DashboardRepository.class);
    final AssistantTools tools = new AssistantTools(toolRepo, repo, dashboardRepo);
    final AssistantServiceImpl service = new AssistantServiceImpl(home, dashboard, repo, ai, tools);

    static AuthenticatedUser user(long id, RoleCode role) {
        return new AuthenticatedUser(id, "x@example.com", role);
    }

    static BigDecimal m(long v) {
        return BigDecimal.valueOf(v);
    }

    TenantHomeResponse tenantHome() {
        return new TenantHomeResponse(new TenantUser(5L, "Hoàng Thuê Trọ", null, 0),
                new Rental("Nhà Cầu Giấy", "Số 12 Cầu Giấy", "Tòa A", "Tầng 1", 101L, "P101", m(25), 2, m(3_500_000), null),
                new Contract(1L, "HD-01", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), m(3_500_000), 32, "ACTIVE"),
                new Invoice(2L, "INV-11", "11/2026", m(4_150_000), m(0), m(4_150_000), LocalDate.of(2026, 11, 6), -23, "ISSUED", null),
                new UtilityUsage(new Utility(m(100), m(250), m(150), m(3_500), m(525_000)),
                        new Utility(m(10), m(16), m(6), m(25_000), m(150_000))),
                List.of(), List.of(), List.of(new UtilityHistory("10/2026", m(90), m(5))));
    }

    DashboardResponse dashboardOf(BigDecimal debt) {
        return new DashboardResponse(List.of(new PropertyOption(1L, "Nhà Cầu Giấy")),
                new Summary(1, 2, 1, 1, 0, 0, m(50), m(9_000_000), m(8_000_000), null, debt, 0, 1),
                List.of(), List.of(),
                List.of(new RoomItem(1L, "Nhà Cầu Giấy", "Tòa A", "Tầng 1", "P101", "Hoàng Thuê Trọ", "OCCUPIED",
                                LocalDate.of(2026, 12, 31), debt, false),
                        new RoomItem(2L, "Nhà Cầu Giấy", "Tòa A", "Tầng 1", "P102", null, "VACANT", null, m(0), false)),
                List.of(new OverdueInvoice(3L, "INV-11", "P101", "Hoàng Thuê Trọ", "11/2026", debt,
                        LocalDate.of(2026, 11, 6), 23, "ISSUED")),
                List.of(), List.of(), List.of(), List.of(), List.of());
    }

    @Test
    void tenantContextHasOwnRoomBillAndUtilitiesButNoName() {
        when(home.getHome(any())).thenReturn(tenantHome());
        String ctx = service.tenantContext(service.tenantData(user(5, RoleCode.TENANT)));
        assertThat(ctx).contains("phòng P101", "3.500.000đ/tháng", "còn phải trả 4.150.000đ", "quá hạn 23 ngày",
                "ĐIỆN kỳ này: chỉ số cũ 100, mới 250, dùng 150 kWh", "10/2026: điện 90 kWh");
        assertThat(ctx).doesNotContain("Hoàng Thuê Trọ");
    }

    @Test
    void tenantScopeUsesTheOwnerOfTheRentedRoomAndIgnoresPropertyId() {
        when(home.getHome(any())).thenReturn(tenantHome());
        when(repo.ownerOfRoom(101L)).thenReturn(7L);
        assertThat(service.scope(user(5, RoleCode.TENANT), 999L).owner()).isEqualTo(7L);
        verify(repo, never()).ownersInScope(anyLong(), any(), any());
    }

    @Test
    void tenantWithoutRentalGetsUsageGuideOnly() {
        var t = tenantHome();
        when(home.getHome(any())).thenReturn(
                new TenantHomeResponse(t.user(), null, null, null, null, List.of(), List.of(), List.of()));
        var availability = service.availability(user(5, RoleCode.TENANT), null);
        assertThat(availability.available()).isTrue();
        assertThat(availability.reason()).isEqualTo("NO_ACTIVE_RENTAL");
        assertThat(availability.mode()).isEqualTo("GUIDE");
        assertThat(availability.suggestions()).isEqualTo(AssistantRules.GUIDE_SUGGESTIONS);
        var answer = service.chat(user(5, RoleCode.TENANT), "key-12345678", new ChatRequest("Cách thanh toán hóa đơn?", null, null));
        assertThat(answer.via()).isEqualTo("GUIDE");
        assertThat(answer.resultCode()).isEqualTo("GUIDE_ANSWERED");
        assertThat(answer.answer()).contains("mục Hóa đơn");
        assertThat(service.chat(user(5, RoleCode.TENANT), "key-12345679", new ChatRequest("Tháng này trả bao nhiêu?", null, null))
                .answer()).contains("chưa gắn với phòng đang thuê");
        // Không đọc bảng giá/hợp đồng, không gửi gì cho AI.
        verifyNoInteractions(ai);
        verifyNoInteractions(repo);
    }

    @Test
    void usageGuideAnswersHowToQuestionsButNotDataQuestions() {
        assertThat(AssistantRules.guide("lam sao gui yeu cau sua chua")).contains("Tạo yêu cầu", "114");
        assertThat(AssistantRules.guide("Quên mật khẩu thì làm sao?")).contains("Quên mật khẩu");
        assertThat(AssistantRules.guide("Làm sao để được gán phòng trên app?")).contains("email");
        assertThat(AssistantRules.guide("Khai báo tạm trú ở đâu")).contains("Người ở cùng");
        assertThat(AssistantRules.guide("hello")).isNull();
        var d = tenantData();
        // Có phòng: hỏi "cách" thì hướng dẫn; hỏi số liệu vẫn trả số liệu.
        assertThat(AssistantRules.tenant(d, "Cách thanh toán hóa đơn?")).contains("chọn phương thức");
        assertThat(AssistantRules.tenant(d, "Giá điện nước và dịch vụ ở đây thế nào?")).contains("3.500.000đ/tháng");
        assertThat(AssistantRules.tenant(d, "Tháng này mình phải trả bao nhiêu?")).contains("Còn phải trả");
    }

    @Test
    void managerAcrossSeveralOwnersMustPickAProperty() {
        when(repo.ownersInScope(3L, RoleCode.MANAGER, null)).thenReturn(List.of(7L, 8L));
        assertThat(service.availability(user(3, RoleCode.MANAGER), null).reason()).isEqualTo("AI_PROPERTY_REQUIRED");
        when(repo.ownersInScope(3L, RoleCode.MANAGER, 1L)).thenReturn(List.of(7L));
        assertThat(service.scope(user(3, RoleCode.MANAGER), 1L).owner()).isEqualTo(7L);
    }

    @Test
    void propertyOutsideScopeIsDeniedAndOtherRolesAreRejected() {
        when(repo.ownersInScope(3L, RoleCode.MANAGER, 99L)).thenReturn(List.of());
        assertThatThrownBy(() -> service.availability(user(3, RoleCode.MANAGER), 99L)).hasMessageContaining("không có quyền");
        assertThatThrownBy(() -> service.availability(user(4, RoleCode.TECHNICIAN), null)).hasMessageContaining("chưa dùng được");
    }

    @Test
    void ownerContextListsRoomPricesAndDebtWithoutTenantNames() {
        when(dashboard.getDashboard(any(), isNull(), eq("MONTH"))).thenReturn(dashboardOf(m(4_150_000)));
        when(repo.roomPrices(7L, RoleCode.OWNER, null)).thenReturn(List.of(
                new RoomPrice("Nhà Cầu Giấy", "P101", "OCCUPIED", m(3_500_000), m(25), 2),
                new RoomPrice("Nhà Cầu Giấy", "P102", "VACANT", m(3_200_000), m(20), 2)));
        String ctx = service.managementContext(service.managementData(user(7, RoleCode.OWNER), null));
        assertThat(ctx).contains("P102 Tòa A Tầng 1 | trống | 3.200.000đ/tháng", "công nợ 4.150.000đ", "INV-11: phòng P101");
        assertThat(ctx).doesNotContain("Hoàng Thuê Trọ");
    }

    @Test
    void managerWithoutFinanceSeesNoMoneyFigures() {
        when(dashboard.getDashboard(any(), eq(1L), eq("MONTH"))).thenReturn(dashboardOf(m(4_150_000)));
        when(repo.managerFinanceProperties(3L, 1L)).thenReturn(0L);
        when(repo.roomPrices(3L, RoleCode.MANAGER, 1L)).thenReturn(List.of());
        String ctx = service.managementContext(service.managementData(user(3, RoleCode.MANAGER), 1L));
        assertThat(ctx).contains("KHÔNG có quyền xem số liệu tiền").doesNotContain("4.150.000đ").doesNotContain("INV-11");
    }

    // ---------- Chế độ quy tắc (không AI) ----------

    AssistantRules.TenantData tenantData() {
        return new AssistantRules.TenantData(tenantHome(), List.of(
                new AssistantRepository.ServicePrice("", "INTERNET", "Internet", m(100_000), "tháng", "FIXED")));
    }

    AssistantRules.ManagementData managementData(boolean finance) {
        var prices = new java.util.LinkedHashMap<String, RoomPrice>();
        prices.put("Nhà Cầu Giấy|P102", new RoomPrice("Nhà Cầu Giấy", "P102", "VACANT", m(3_200_000), m(20), 2));
        return new AssistantRules.ManagementData("Nhà Cầu Giấy", dashboardOf(m(4_150_000)), prices, List.of(), finance);
    }

    @Test
    void tenantRulesRecogniseIntentsWithoutDiacritics() {
        var d = tenantData();
        assertThat(AssistantRules.tenant(d, "Tháng này mình phải trả bao nhiêu?"))
                .contains("Còn phải trả: 4.150.000đ", "đã quá hạn 23 ngày");
        assertThat(AssistantRules.tenant(d, "vi sao tien dien thang nay cao"))
                .contains("dùng 150 kWh", "525.000đ", "Trung bình 1 kỳ trước: 90 kWh", "cao hơn khoảng 67%");
        assertThat(AssistantRules.tenant(d, "Tiền nước?")).contains("dùng 6 m³", "150.000đ");
        assertThat(AssistantRules.tenant(d, "Hợp đồng còn bao lâu")).contains("HD-01", "còn 32 ngày");
        assertThat(AssistantRules.tenant(d, "Giá dịch vụ ở đây")).contains("3.500.000đ/tháng", "Internet: 100.000đ/tháng");
        assertThat(AssistantRules.tenant(d, "Diện tích phòng bao nhiêu")).contains("25 m²");
        assertThat(AssistantRules.tenant(d, "hello")).contains("Mình có thể trả lời về");
    }

    @Test
    void tenantAskingAboutAnotherRoomGetsNoNumbersAndContractRateFillsMissingPrice() {
        var withRates = new AssistantRules.TenantData(new TenantHomeResponse(tenantHome().user(), tenantHome().rental(),
                tenantHome().contract(), tenantHome().currentInvoice(),
                new UtilityUsage(new Utility(m(100), m(250), m(150), null, null), null), List.of(), List.of(), List.of()),
                List.of(new AssistantRepository.ServicePrice("", "ELECTRICITY", "Tiền điện", m(3_800), "kWh", "METER")));
        assertThat(AssistantRules.tenant(withRates, "Phòng P102 đang nợ bao nhiêu?"))
                .contains("chỉ xem được thông tin phòng của bạn (P101)").doesNotContain("4.150.000đ");
        assertThat(AssistantRules.tenant(withRates, "phòng p101 nợ bao nhiêu")).contains("4.150.000đ");
        assertThat(AssistantRules.tenant(withRates, "Tiền điện tháng này")).contains("3.800đ/kWh", "khoảng 570.000đ");
        assertThat(AssistantRules.tenant(withRates, "Giá điện nước và dịch vụ ở đây thế nào?"))
                .contains("Giá thuê phòng P101", "Tiền điện: 3.800đ/kWh");
    }

    @Test
    void managementRulesAnswerVacancyDebtAndRespectFinancePermission() {
        assertThat(AssistantRules.management(managementData(true), "Hiện còn những phòng nào trống, giá bao nhiêu?"))
                .contains("Có 1 phòng trống", "P102 (Nhà Cầu Giấy): 3.200.000đ/tháng");
        assertThat(AssistantRules.management(managementData(true), "Phòng nào đang nợ tiền?"))
                .contains("Tổng công nợ: 4.150.000đ", "Phòng P101, kỳ 11/2026").doesNotContain("Hoàng");
        assertThat(AssistantRules.management(managementData(false), "Phòng nào đang nợ tiền?"))
                .contains("chưa được cấp quyền xem tài chính").doesNotContain("4.150.000đ");
        assertThat(AssistantRules.management(managementData(false), "Doanh thu tháng này"))
                .contains("chưa được cấp quyền").doesNotContain("9.000.000đ");
        assertThat(AssistantRules.management(managementData(true), "Doanh thu tháng này")).contains("đã thu 9.000.000đ");
        assertThat(AssistantRules.management(managementData(true), "tình hình thế nào")).contains("lấp đầy 50%");
    }

    @Test
    void withoutAiConfigTheAnswerComesFromRulesAndNothingIsSentOut() {
        when(home.getHome(any())).thenReturn(tenantHome());
        when(repo.ownerOfRoom(101L)).thenReturn(7L);
        when(ai.availableFor(7L)).thenReturn(false);
        var answer = service.chat(user(5, RoleCode.TENANT), "key-12345678", new ChatRequest("Hóa đơn tháng này?", null, null));
        assertThat(answer.via()).isEqualTo("RULE_BASED");
        assertThat(answer.answer()).contains("4.150.000đ");
        verify(ai, never()).ask(anyLong(), anyLong(), anyString(), anyString(), anyString(), any(), anyString(), any(), any());
        assertThat(service.availability(user(5, RoleCode.TENANT), null).mode()).isEqualTo("RULE_BASED");
    }

    @Test
    void aiFailureFallsBackToRulesWithTheProviderCode() {
        when(home.getHome(any())).thenReturn(tenantHome());
        when(repo.ownerOfRoom(101L)).thenReturn(7L);
        when(ai.availableFor(7L)).thenReturn(true);
        when(ai.ask(eq(7L), eq(5L), anyString(), anyString(), anyString(), any(), anyString(), any(), any()))
                .thenReturn(new AssistantAi.Answer("ERROR", "AI_QUOTA_EXCEEDED", null, null));
        var answer = service.chat(user(5, RoleCode.TENANT), "key-12345678", new ChatRequest("Hợp đồng còn bao lâu?", null, null));
        assertThat(answer.status()).isEqualTo("ANSWERED");
        assertThat(answer.resultCode()).isEqualTo("RULE_BASED_FALLBACK:AI_QUOTA_EXCEEDED");
        assertThat(answer.answer()).contains("còn 32 ngày");
    }

    @Test
    void aiLimitReachedFallsBackToRulesButPersonalDataIsStillRejected() {
        when(home.getHome(any())).thenReturn(tenantHome());
        when(repo.ownerOfRoom(101L)).thenReturn(7L);
        when(ai.availableFor(7L)).thenReturn(true);
        when(ai.ask(eq(7L), eq(5L), anyString(), anyString(), anyString(), any(), anyString(), any(), any()))
                .thenThrow(new AuthException(org.springframework.http.HttpStatus.BAD_REQUEST, "AI_MONTHLY_LIMIT_REACHED", "x"));
        var answer = service.chat(user(5, RoleCode.TENANT), "key-12345678", new ChatRequest("Hợp đồng còn bao lâu?", null, null));
        assertThat(answer.resultCode()).isEqualTo("RULE_BASED_FALLBACK:AI_MONTHLY_LIMIT_REACHED");
        assertThat(answer.answer()).contains("còn 32 ngày");

        when(ai.ask(eq(7L), eq(5L), anyString(), anyString(), anyString(), any(), anyString(), any(), any()))
                .thenThrow(new AuthException(org.springframework.http.HttpStatus.BAD_REQUEST, "AI_EXPLICIT_NON_PERSONAL_INPUT_REQUIRED", "x"));
        assertThatThrownBy(() -> service.chat(user(5, RoleCode.TENANT), "key-12345679", new ChatRequest("Hỏi", null, null)))
                .isInstanceOf(AuthException.class);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aiToolsAreLockedToTheTenantsOwnContract() {
        when(home.getHome(any())).thenReturn(tenantHome());
        when(repo.ownerOfRoom(101L)).thenReturn(7L);
        when(ai.availableFor(7L)).thenReturn(true);
        var executor = org.mockito.ArgumentCaptor.forClass(java.util.function.Function.class);
        var specs = org.mockito.ArgumentCaptor.forClass(List.class);
        when(ai.ask(eq(7L), eq(5L), anyString(), anyString(), anyString(), any(), anyString(), specs.capture(), executor.capture()))
                .thenReturn(new AssistantAi.Answer("ANSWERED", "AI_ASSISTANT_ANSWERED", "ok", "GEMINI:m"));
        service.chat(user(5, RoleCode.TENANT), "key-12345678", new ChatRequest("Hóa đơn tháng 6?", null, 99L));
        assertThat(specs.getValue()).isEqualTo(AssistantTools.TENANT);
        // Mô hình cố gửi thêm tham số lạ: phạm vi vẫn là hợp đồng 1 của người thuê, không phải dữ liệu khác.
        var args = JsonMapper.builder().build().readTree("{\"ky\":\"06/2026\",\"contract_id\":2,\"tenant_id\":9}");
        when(toolRepo.tenantInvoices(eq(1L), any(), anyInt())).thenReturn(List.of());
        String result = (String) executor.getValue().apply(new AiOperations.ToolCall("tra_hoa_don", args));
        assertThat(result).contains("Không có hóa đơn kỳ 06/2026");
        verify(toolRepo).tenantInvoices(1L, LocalDate.of(2026, 6, 1), 3);
    }
}
