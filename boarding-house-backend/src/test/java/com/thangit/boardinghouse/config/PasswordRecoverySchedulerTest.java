package com.thangit.boardinghouse.config;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.thangit.boardinghouse.service.PasswordRecoveryService;
import java.time.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.slf4j.LoggerFactory;

class PasswordRecoverySchedulerTest {
    PasswordRecoveryService recovery;PasswordRecoveryScheduler scheduler;AtomicReference<Instant> now;ListAppender<ILoggingEvent> logs;Logger logger;
    @BeforeEach void setup(){recovery=mock(PasswordRecoveryService.class);now=new AtomicReference<>(Instant.parse("2026-12-16T00:00:00Z"));var clock=mock(Clock.class);when(clock.instant()).thenAnswer(call->now.get());scheduler=new PasswordRecoveryScheduler(recovery,clock);logger=(Logger)LoggerFactory.getLogger(PasswordRecoveryScheduler.class);logs=new ListAppender<>();logs.start();logger.addAppender(logs);}
    @AfterEach void cleanup(){logger.detachAppender(logs);logs.stop();}
    @Test void unavailableTransportBacksOffBeforeNewPollAndResumesWithoutDisablingScheduler(){
        when(recovery.dispatchOne()).thenThrow(new PasswordRecoveryService.RecoveryUnavailableException(PasswordRecoveryService.UnavailableReason.SYSTEM_SMTP_NOT_CONFIGURED));scheduler.dispatch();scheduler.dispatch();now.set(now.get().plusSeconds(2));scheduler.dispatch();verify(recovery,times(1)).dispatchOne();assertThat(logs.list).hasSize(1);assertThat(logs.list.getFirst().getFormattedMessage()).contains("code=PASSWORD_RECOVERY_UNAVAILABLE","reason=SYSTEM_SMTP_NOT_CONFIGURED","retryAfterSeconds=5");
        now.set(now.get().plusSeconds(3));scheduler.dispatch();verify(recovery,times(2)).dispatchOne();doReturn(false).when(recovery).dispatchOne();now.set(now.get().plusSeconds(10));scheduler.dispatch();scheduler.dispatch();verify(recovery,times(4)).dispatchOne();
    }
    @Test void exponentialBackoffIsBoundedAndNeverLogsExceptionMessage(){when(recovery.dispatchOne()).thenThrow(new IllegalStateException("PRIVATE_FIXTURE_MUST_NOT_BE_LOGGED"));for(int i=0;i<12;i++){scheduler.dispatch();now.set(now.get().plusSeconds(300));}verify(recovery,times(12)).dispatchOne();for(var event:logs.list){assertThat(event.getFormattedMessage()).doesNotContain("PRIVATE_FIXTURE_MUST_NOT_BE_LOGGED");assertThat(((Number)event.getArgumentArray()[2]).longValue()).isBetween(5L,300L);}assertThat(logs.list.getLast().getFormattedMessage()).contains("retryAfterSeconds=300");}
    @Test void successfulWorkRetainsTenItemBatchLimit(){when(recovery.dispatchOne()).thenReturn(true);scheduler.dispatch();verify(recovery,times(10)).dispatchOne();assertThat(logs.list).isEmpty();}
}
