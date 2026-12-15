package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

class PasswordRecoveryDispatchAvailabilityTest {
    JdbcClient db;ObjectProvider<EmailService> provider;PlatformTransactionManager manager;
    @BeforeEach @SuppressWarnings("unchecked") void setup(){db=mock(JdbcClient.class);provider=mock(ObjectProvider.class);manager=mock(PlatformTransactionManager.class);}
    PasswordRecoveryService service(boolean enabled,String base){return new PasswordRecoveryService(db,manager,provider,new BCryptPasswordEncoder(4),enabled,base,3,20);}
    @SuppressWarnings("unchecked") void pending(boolean value){var statement=mock(JdbcClient.StatementSpec.class);var query=(JdbcClient.MappedQuerySpec<Boolean>)mock(JdbcClient.MappedQuerySpec.class);when(db.sql(startsWith("SELECT EXISTS"))).thenReturn(statement);when(statement.query(Boolean.class)).thenReturn(query);when(query.single()).thenReturn(value);}
    @Test void emptyQueueDoesNotRequireSmtpOrAnyTransaction(){pending(false);assertThat(service(true,"https://fixture.test.invalid").dispatchOne()).isFalse();verifyNoInteractions(provider,manager);verify(db,never()).sql(startsWith("UPDATE"));}
    @Test void pendingMailSurvivesMissingSystemSmtpBeforeAnyClaimOrTokenCreation(){pending(true);assertThatThrownBy(()->service(true,"https://fixture.test.invalid").dispatchOne()).isInstanceOfSatisfying(PasswordRecoveryService.RecoveryUnavailableException.class,e->{assertThat(e.code()).isEqualTo("PASSWORD_RECOVERY_UNAVAILABLE");assertThat(e.reason()).isEqualTo(PasswordRecoveryService.UnavailableReason.SYSTEM_SMTP_NOT_CONFIGURED);});verifyNoInteractions(manager);verify(db,never()).sql(startsWith("UPDATE"));verify(db,never()).sql(startsWith("INSERT"));}
    @Test void safeReasonDistinguishesDisabledCredentialsAndUrlWhilePublicCodeStaysGeneric(){
        var sender=mock(EmailService.class);when(provider.getIfAvailable()).thenReturn(sender);
        assertReason(service(false,"https://fixture.test.invalid"),PasswordRecoveryService.UnavailableReason.RECOVERY_DISABLED);
        assertReason(service(true,"https://fixture.test.invalid"),PasswordRecoveryService.UnavailableReason.SYSTEM_SMTP_CREDENTIALS_MISSING);
        when(sender.canSendRecovery()).thenReturn(true);assertReason(service(true,"not-a-url"),PasswordRecoveryService.UnavailableReason.FRONTEND_URL_INVALID);verifyNoInteractions(db,manager);
    }
    void assertReason(PasswordRecoveryService service,PasswordRecoveryService.UnavailableReason reason){assertThatThrownBy(()->service.request("fixture@test.invalid","127.0.0.1")).isInstanceOfSatisfying(PasswordRecoveryService.RecoveryUnavailableException.class,e->{assertThat(e.code()).isEqualTo("PASSWORD_RECOVERY_UNAVAILABLE");assertThat(e.reason()).isEqualTo(reason);assertThat(e.getMessage()).doesNotContain("fixture@test.invalid");});}
}
