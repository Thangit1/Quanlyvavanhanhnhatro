package com.thangit.boardinghouse.controller;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.maintenance.AdminMaintenanceRequests.AssignRequest;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.AdminMaintenanceService;
import com.thangit.boardinghouse.service.TechnicianPortalService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class AdminMaintenanceControllerTest {
    final AdminMaintenanceService admin=mock(AdminMaintenanceService.class);
    final TechnicianPortalService technician=mock(TechnicianPortalService.class);
    final AuthenticatedUser manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);
    MockMvc mvc;
    @BeforeEach void setup(){
        mvc=MockMvcBuilders.standaloneSetup(new AdminMaintenanceController(admin),new TechnicianPortalController(technician))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(manager,null,List.of()));
    }
    @AfterEach void clear(){SecurityContextHolder.clearContext();}

    @Test void existingOptionsEndpointReceivesPropertyScope()throws Exception{
        mvc.perform(get("/api/admin/maintenance/options").param("propertyId","42")).andExpect(status().isOk());
        verify(admin).options(manager,42L);
    }
    @Test void listPassesPendingIntakeAndPropertyFilterToService()throws Exception{
        mvc.perform(get("/api/admin/maintenance").param("status","PENDING_INTAKE").param("propertyId","42")).andExpect(status().isOk());
        verify(admin).list(eq(manager),eq(42L),isNull(),isNull(),isNull(),isNull(),eq("PENDING_INTAKE"),isNull(),eq("newest"),eq(0),eq(20));
    }
    @Test void assignmentRequiresTechnicianAndOptimisticVersion()throws Exception{
        mvc.perform(post("/api/admin/maintenance/9/assign").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(admin);
    }
    @Test void validAssignmentPreservesScheduleAndNote()throws Exception{
        var start=LocalDateTime.now().plusDays(1).withNano(0);
        var body="{\"technicianId\":6,\"plannedStart\":\""+start+"\",\"plannedEnd\":\""+start.plusHours(1)+"\",\"note\":\"Check wiring\",\"version\":3}";
        mvc.perform(post("/api/admin/maintenance/9/assign").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk());
        var capture=ArgumentCaptor.forClass(AssignRequest.class);
        verify(admin).assign(eq(manager),eq(9L),capture.capture());
        org.junit.jupiter.api.Assertions.assertEquals(start,capture.getValue().plannedStart());
        org.junit.jupiter.api.Assertions.assertEquals("Check wiring",capture.getValue().note());
        org.junit.jupiter.api.Assertions.assertEquals(3L,capture.getValue().version());
    }
    @Test void triageRequiresClassificationAndSla()throws Exception{
        mvc.perform(post("/api/admin/maintenance/9/triage").contentType(MediaType.APPLICATION_JSON).content("{\"version\":0}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(admin);
    }
    @Test void technicianTaskFilterReachesTheExistingPortalEndpoint()throws Exception{
        var actor=new AuthenticatedUser(6L,"tech@test.invalid",RoleCode.TECHNICIAN);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor,null,List.of()));
        mvc.perform(get("/api/technician/tasks").param("status","NEW_ASSIGNMENT").param("propertyId","42")).andExpect(status().isOk());
        verify(technician).tasks(eq(actor),isNull(),eq("NEW_ASSIGNMENT"),isNull(),isNull(),eq(42L),isNull(),isNull(),isNull(),isNull(),eq(0),eq(20),any());
    }
}
