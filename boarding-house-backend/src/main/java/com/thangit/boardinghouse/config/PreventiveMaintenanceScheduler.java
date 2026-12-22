package com.thangit.boardinghouse.config;

import com.thangit.boardinghouse.service.BusinessTime;
import com.thangit.boardinghouse.service.PreventiveMaintenanceService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name="app.scheduling.enabled",havingValue="true",matchIfMissing=true)
public class PreventiveMaintenanceScheduler {
    private final PreventiveMaintenanceService service;
    public PreventiveMaintenanceScheduler(PreventiveMaintenanceService service){this.service=service;}
    @Scheduled(fixedDelayString="${app.maintenance.preventive-delay-ms:60000}")
    public void run(){try{service.scan(BusinessTime.today());}catch(Exception e){LOG.warn("Preventive scheduler unavailable; retry retained plans errorType={}",e.getClass().getSimpleName());}}
    private static final org.slf4j.Logger LOG=org.slf4j.LoggerFactory.getLogger(PreventiveMaintenanceScheduler.class);
}
