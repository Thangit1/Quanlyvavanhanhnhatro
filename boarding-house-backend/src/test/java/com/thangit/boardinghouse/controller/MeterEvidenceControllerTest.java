package com.thangit.boardinghouse.controller;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.thangit.boardinghouse.service.MeterEvidenceService;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class MeterEvidenceControllerTest {
    final MeterEvidenceService service=mock(MeterEvidenceService.class);
    MockMvc mvc;
    @BeforeEach void setup(){mvc=MockMvcBuilders.standaloneSetup(new MeterEvidenceController(service)).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();}
    @Test void uploadUsesMultipartAndRequiresRetryKey()throws Exception {
        var file=new MockMultipartFile("file","meter.png","image/png",new byte[]{1});
        mvc.perform(multipart("/api/admin/meter-evidence/rooms/7").file(file).param("type","WATER").param("purpose","INITIAL").param("stage","INSTALLATION")).andExpect(status().isBadRequest());
        verifyNoInteractions(service);
        when(service.upload(null,7,"WATER","INITIAL","INSTALLATION","retry",file)).thenReturn(new MeterEvidenceService.Evidence(1,"MC-NUOC-20261215-0001","meter.png","image/png",1,"INSTALLATION","PENDING"));
        mvc.perform(multipart("/api/admin/meter-evidence/rooms/7").file(file).param("type","WATER").param("purpose","INITIAL").param("stage","INSTALLATION").header("Idempotency-Key","retry"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.code").value("MC-NUOC-20261215-0001"));
    }
    @Test void imageResponsesArePrivateAndNeverExposeStoragePaths()throws Exception {
        when(service.file(null,1)).thenReturn(new MeterEvidenceService.File("meter.png","image/png",new byte[]{1,2,3}));
        mvc.perform(get("/api/admin/meter-evidence/1/file")).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(header().string("X-Content-Type-Options","nosniff")).andExpect(content().contentType("image/png")).andExpect(content().bytes(new byte[]{1,2,3}));
    }
    @Test void deleteAndPaginatedHistoryDelegateToScopedService()throws Exception {
        mvc.perform(delete("/api/admin/meter-evidence/1")).andExpect(status().isOk());verify(service).delete(null,1);
        when(service.history(null,7,2)).thenReturn(java.util.List.of());
        mvc.perform(get("/api/admin/meter-evidence/rooms/7/history").param("page","2")).andExpect(status().isOk());verify(service).history(null,7,2);
    }
}
