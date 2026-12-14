package com.thangit.boardinghouse.controller;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.thangit.boardinghouse.dto.request.property.AdminPropertyRequests.*;
import com.thangit.boardinghouse.dto.response.property.AdminPropertyResponses.Created;
import com.thangit.boardinghouse.service.AdminPropertyService;
import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class PropertyFloorControllerTest {
    final AdminPropertyService service=mock(AdminPropertyService.class);
    MockMvc mvc;
    @BeforeEach void setup(){mvc=MockMvcBuilders.standaloneSetup(new AdminPropertyController(service)).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();}
    @Test void propertyFloorAcceptsMissingBuildingAndReturnsCreated() throws Exception {
        var request=new SavePropertyFloor(null,"F1","Floor 1",1,1);
        when(service.createPropertyFloor(null,7,request)).thenReturn(new Created(91L,"F1"));
        mvc.perform(post("/api/admin/properties/7/floors").contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"F1\",\"name\":\"Floor 1\",\"floorNumber\":1,\"displayOrder\":1}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.data.id").value(91));
        verify(service).createPropertyFloor(null,7,request);
    }
    @Test void oldBuildingRouteStillAcceptsItsOriginalPayload() throws Exception {
        var request=new SaveFloor("F1","Floor 1",1,1);
        when(service.createFloor(null,8,request)).thenReturn(new Created(92L,"F1"));
        mvc.perform(post("/api/admin/buildings/8/floors").contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"F1\",\"name\":\"Floor 1\",\"floorNumber\":1,\"displayOrder\":1}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.data.id").value(92));
        verify(service).createFloor(null,8,request);
    }
    @Test void malformedFloorAndNonPositiveBuildingAreRejectedBeforeService() throws Exception {
        for(String body:new String[]{"{\"code\":\"F1\",\"name\":\"Floor\",\"buildingId\":0}","{\"code\":\"!\",\"name\":\"Floor\"}","{\"code\":\"F1\",\"name\":\" \"}"}){
            mvc.perform(post("/api/admin/properties/7/floors").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(service);
    }
    @Test void invalidFloorNumbersAreRejectedOnBothRoutesWithoutCoercion() throws Exception {
        for(String route:new String[]{"/api/admin/properties/7/floors","/api/admin/buildings/8/floors"}){
            for(String value:new String[]{"-1","1.5","1.0","1e2","\"abc\"","\"-1\"","\"1.5\"","true","2147483648"}){
                mvc.perform(post(route).contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"F1\",\"name\":\"Floor\",\"floorNumber\":"+value+"}"))
                    .andExpect(status().isBadRequest());
            }
        }
        verifyNoInteractions(service);
    }
    @Test void groundFloorAndOptionalNullAreAcceptedOnBothRoutes() throws Exception {
        for(String route:new String[]{"/api/admin/properties/7/floors","/api/admin/buildings/8/floors"}){
            for(String value:new String[]{"0","null","12"}){
                mvc.perform(post(route).contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"F1\",\"name\":\"Floor\",\"floorNumber\":"+value+"}"))
                    .andExpect(status().isCreated());
            }
            mvc.perform(post(route).contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"F1\",\"name\":\"Floor\"}"))
                .andExpect(status().isCreated());
        }
    }
    @Test void editFloorNumberUsesTheSameStrictValidation() throws Exception {
        for(String value:new String[]{"-1","1.5","\"abc\"","\"-1\"","2147483648"}){
            mvc.perform(patch("/api/admin/floors/91/number").contentType(MediaType.APPLICATION_JSON).content("{\"floorNumber\":"+value+"}"))
                .andExpect(status().isBadRequest());
        }
        verifyNoInteractions(service);
        for(String value:new String[]{"0","null","12"}){
            mvc.perform(patch("/api/admin/floors/91/number").contentType(MediaType.APPLICATION_JSON).content("{\"floorNumber\":"+value+"}"))
                .andExpect(status().isOk());
        }
        verify(service).updateFloorNumber(null,91,new SaveFloorNumber(0));
        verify(service).updateFloorNumber(null,91,new SaveFloorNumber(null));
        verify(service).updateFloorNumber(null,91,new SaveFloorNumber(12));
    }
}
