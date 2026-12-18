package com.thangit.boardinghouse.controller;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.thangit.boardinghouse.service.TenantContractService;
import org.junit.jupiter.api.Test;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class TenantContractSearchControllerTest {
    @Test void keywordAndPaginationReachTheScopedService() throws Exception {
        var service=mock(TenantContractService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new TenantContractController(service)).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        mvc.perform(get("/api/tenant/contracts").param("keyword","HD-2026-NT01-P101").param("page","2").param("size","50")).andExpect(status().isOk());
        verify(service).getContracts(isNull(),isNull(),eq(2),eq(50),eq("endDate,desc"),eq("HD-2026-NT01-P101"));
    }
    @Test void olderClientsCanOmitTheKeyword() throws Exception {
        var service=mock(TenantContractService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new TenantContractController(service)).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        mvc.perform(get("/api/tenant/contracts")).andExpect(status().isOk());
        verify(service).getContracts(isNull(),isNull(),eq(0),eq(10),eq("endDate,desc"),isNull());
    }
}
