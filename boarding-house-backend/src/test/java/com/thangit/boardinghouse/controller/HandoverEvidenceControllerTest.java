package com.thangit.boardinghouse.controller;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.thangit.boardinghouse.service.HandoverEvidenceService;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
class HandoverEvidenceControllerTest {
    final HandoverEvidenceService service=mock(HandoverEvidenceService.class);MockMvc mvc;
    @BeforeEach void setup(){mvc=MockMvcBuilders.standaloneSetup(new HandoverEvidenceController(service)).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();}
    @Test void uploadRequiresRetryKeyAndReturnsEvidenceCode() throws Exception {
        var file=new MockMultipartFile("file","room.png","image/png",new byte[]{1});
        mvc.perform(multipart("/api/handover-evidence/contracts/7").file(file)).andExpect(status().isBadRequest());verifyNoInteractions(service);
        when(service.upload(null,7,"retry",file)).thenReturn(new HandoverEvidenceService.Evidence(1,"ANH-BG-20261218-0001","room.png","image/png",1,"PENDING"));
        mvc.perform(multipart("/api/handover-evidence/contracts/7").file(file).header("Idempotency-Key","retry")).andExpect(status().isOk()).andExpect(jsonPath("$.data.code").value("ANH-BG-20261218-0001"));
    }
    @Test void responseIsPrivateAndNoStoreWithNosniff() throws Exception {
        when(service.file(null,1)).thenReturn(new HandoverEvidenceService.File("room.png","image/png",new byte[]{1,2}));
        mvc.perform(get("/api/handover-evidence/1/file")).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store, private")).andExpect(header().string("X-Content-Type-Options","nosniff")).andExpect(content().bytes(new byte[]{1,2}));
        mvc.perform(get("/api/handover-evidence/1/file").param("offset","1").param("length","1")).andExpect(status().isOk()).andExpect(header().string("X-File-Size","2")).andExpect(content().bytes(new byte[]{2}));
    }
    @Test void deleteAndSearchDelegateToScopedService() throws Exception {
        mvc.perform(delete("/api/handover-evidence/1")).andExpect(status().isOk());verify(service).delete(null,1);
        when(service.search(null,"P101",2)).thenReturn(java.util.List.of());mvc.perform(get("/api/handover-evidence/reports").param("keyword","P101").param("page","2")).andExpect(status().isOk());verify(service).search(null,"P101",2);
    }
}
