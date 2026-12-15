package com.thangit.boardinghouse.config;

import com.thangit.boardinghouse.service.PasswordRecoveryService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name="app.security.recovery.enabled", havingValue="true")
public class PasswordRecoveryScheduler {
    private final PasswordRecoveryService recovery;
    private final java.time.Clock clock;
    private java.time.Instant retryAt=java.time.Instant.MIN;
    private int failures;
    @org.springframework.beans.factory.annotation.Autowired
    public PasswordRecoveryScheduler(PasswordRecoveryService recovery) { this(recovery,java.time.Clock.systemUTC()); }
    PasswordRecoveryScheduler(PasswordRecoveryService recovery,java.time.Clock clock) { this.recovery=recovery;this.clock=clock; }
    @Scheduled(fixedDelayString="${app.security.recovery.dispatch-delay:2000}", initialDelayString="${app.security.recovery.dispatch-delay:2000}")
    public void dispatch() {
        if(clock.instant().isBefore(retryAt))return;
        try {
            for (int i=0; i<10 && recovery.dispatchOne(); i++) { /* bounded batch */ }
            if(failures>0)org.slf4j.LoggerFactory.getLogger(getClass()).info("Password recovery queue poll completed; backoff reset");
            failures=0;retryAt=java.time.Instant.MIN;
        }
        catch (RuntimeException failure) {
            // No queue mutation/re-enqueue here. In particular never blindly
            // resend after SMTP may already have accepted a message.
            failures=Math.min(failures+1,10);
            long seconds=Math.min(300,5L<<Math.min(failures-1,6));
            retryAt=clock.instant().plusSeconds(seconds);
            String code=failure instanceof com.thangit.boardinghouse.common.exception.AuthException auth&&auth.code()!=null&&auth.code().matches("[A-Z0-9_]{1,80}")?auth.code():"RECOVERY_DISPATCH_FAILURE";
            String reason=failure instanceof PasswordRecoveryService.RecoveryUnavailableException unavailable?unavailable.reason().name():failure.getClass().getSimpleName();
            org.slf4j.LoggerFactory.getLogger(getClass()).warn("Password recovery dispatch deferred; code={} reason={} retryAfterSeconds={}",code,reason,seconds);
        }
    }
    @Scheduled(fixedDelay=3_600_000)
    public void cleanup() { recovery.cleanup(); }
}
