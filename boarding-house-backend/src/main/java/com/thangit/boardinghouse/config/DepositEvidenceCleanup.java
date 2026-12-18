package com.thangit.boardinghouse.config;
import com.thangit.boardinghouse.service.DepositEvidenceService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
@Component
@ConditionalOnProperty(name="app.scheduling.enabled",havingValue="true",matchIfMissing=true)
public class DepositEvidenceCleanup {
    private final DepositEvidenceService service;
    public DepositEvidenceCleanup(DepositEvidenceService service){this.service=service;}
    @Scheduled(initialDelay=3600000,fixedDelay=3600000)
    public void cleanup(){for(int batch=0;batch<100;batch++)if(service.cleanup()<200)break;}
}
