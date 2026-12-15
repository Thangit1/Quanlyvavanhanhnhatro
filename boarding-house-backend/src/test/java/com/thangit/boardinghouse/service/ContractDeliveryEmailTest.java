package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.thangit.boardinghouse.service.integration.*;
import com.thangit.boardinghouse.common.exception.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.http.HttpStatus;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** No application context/credentials/database/SMTP network. All recipients and tokens are fixtures. */
class ContractDeliveryEmailTest {
    JdbcClient db; InitialPasswordService setup; IntegrationCenter center; IntegrationAdapters adapters;
    Map<String,Object> contract; IntegrationCenter.Config config;
    ContractDeliveryService service;
    JdbcClient.StatementSpec statement(){return mock(JdbcClient.StatementSpec.class,RETURNS_SELF);}
    void row(String contains,Map<String,Object> row){var s=statement();var q=mock(JdbcClient.ResultQuerySpec.class);when(db.sql(argThat(sql->sql!=null&&sql.contains(contains)))).thenReturn(s);when(s.query()).thenReturn(q);when(q.singleRow()).thenReturn(row);when(q.listOfRows()).thenReturn(List.of(row));}
    void count(String contains,long value){var s=statement();@SuppressWarnings("unchecked") var q=(JdbcClient.MappedQuerySpec<Long>)mock(JdbcClient.MappedQuerySpec.class);when(db.sql(argThat(sql->sql!=null&&sql.contains(contains)))).thenReturn(s);when(s.query(Long.class)).thenReturn(q);when(q.single()).thenReturn(value);}
    Map<String,Object> delivery(String kind){return Map.of("recipient_id",20L,"source_id",12L,"property_id",100L,"source_key","ONBOARD:"+kind+":2","title","Thông báo hợp đồng","business_key","fixture-idempotency-key");}
    @BeforeEach void init(){
        db=mock(JdbcClient.class);setup=mock(InitialPasswordService.class);center=mock(IntegrationCenter.class);adapters=mock(IntegrationAdapters.class);
        contract=new HashMap<>(Map.of("id",12L,"code","HD-FIXTURE","property_id",100L,"owner_id",1L,"tenant_id",20L,"onboarding_version",2L,"status","PENDING_CONFIRMATION","room_code","P101"));
        row("SELECT c.tenant_id,p.owner_id",contract);row("SELECT c.id,c.code",contract);row("SELECT full_name,email",Map.of("full_name","Fixture tenant","email","tenant@test.invalid"));count("account_password_setups",1);
        config=new IntegrationCenter.Config(1,"EMAIL","SMTP","PRODUCTION",true,Map.of(),"CONFIGURED",1);
        when(center.config(1,"EMAIL")).thenReturn(config);when(adapters.complete(config)).thenReturn(true);
        when(setup.issueSetupToken(20)).thenReturn("T".repeat(43));
        when(adapters.sendEmail(eq(config),eq("tenant@test.invalid"),anyString(),anyString(),anyString(),eq(false))).thenReturn(new IntegrationAdapters.Outcome("SENT","SMTP_ACCEPTED","fixture-reference",Map.of()));
        service=new ContractDeliveryService(db,mock(RoomLifecycleGuard.class),setup,center,adapters,true,"https://configured-frontend.vercel.app/");
    }
    @Test void activationUsesOwnerIntegrationWithoutAnySystemEmailBeanAndKeepsPublicLinks(){
        assertThat(service.send(delivery("ACTIVATE")).outcome()).isEqualTo("SENT");
        var body=org.mockito.ArgumentCaptor.forClass(String.class);verify(adapters).sendEmail(eq(config),eq("tenant@test.invalid"),eq("Thông báo hợp đồng"),body.capture(),eq("fixture-idempotency-key"),eq(false));
        assertThat(body.getValue()).contains("https://configured-frontend.vercel.app/activate-account#token=","https://configured-frontend.vercel.app/tenant/contracts/12").doesNotContain("localhost");
        var ordered=inOrder(adapters,setup);ordered.verify(adapters).complete(config);ordered.verify(adapters).emailPreflight(config,"tenant@test.invalid","Thông báo hợp đồng",false);ordered.verify(setup).issueSetupToken(20L);
    }
    @Test void contractNotificationDoesNotIssueActivationToken(){assertThat(service.send(delivery("SENT")).code()).isEqualTo("SMTP_ACCEPTED");verifyNoInteractions(setup);}
    @Test void switchedOffEmailDoesNotTouchDatabaseOrToken(){clearInvocations(db,center,adapters,setup);var disabled=new ContractDeliveryService(db,mock(RoomLifecycleGuard.class),setup,center,adapters,false,"http://localhost:3000");assertThat(disabled.send(delivery("ACTIVATE")).code()).isEqualTo("BUSINESS_EMAIL_DISABLED");verifyNoInteractions(db,center,adapters,setup);}
    @Test void missingOrOwnerDisabledConfigurationNeverIssuesToken(){when(adapters.complete(config)).thenReturn(false);assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("SMTP_NOT_CONFIGURED");verifyNoInteractions(setup);verify(adapters,never()).sendEmail(any(),anyString(),anyString(),anyString(),anyString(),anyBoolean());}
    @Test void recipientFenceAndInvalidSmtpAreCheckedBeforeIssuingToken(){when(adapters.emailPreflight(config,"tenant@test.invalid","Thông báo hợp đồng",false)).thenReturn(new IntegrationAdapters.Outcome("ERROR","TEST_RECIPIENT_NOT_ALLOWED",null,Map.of()));assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("TEST_RECIPIENT_NOT_ALLOWED");verifyNoInteractions(setup);when(adapters.emailPreflight(config,"tenant@test.invalid","Thông báo hợp đồng",false)).thenThrow(new AuthException(HttpStatus.BAD_REQUEST,"SMTP_HOST_NOT_ALLOWED_BY_SERVER","Invalid fixture host"));assertThatThrownBy(()->service.send(delivery("ACTIVATE"))).isInstanceOf(AuthException.class);verifyNoInteractions(setup);}
    @Test void changedPropertyOrRecipientCannotSelectAnotherOwnersSmtp(){contract.put("tenant_id",21L);assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("SOURCE_OR_SCOPE_CHANGED");contract.put("tenant_id",20L);contract.put("property_id",101L);assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("SOURCE_OR_SCOPE_CHANGED");verifyNoInteractions(center,adapters,setup);}
    @Test void changedVersionAndConsumedSetupAreNotSent(){contract.put("onboarding_version",3L);assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("SOURCE_OR_SCOPE_CHANGED");contract.put("onboarding_version",2L);count("account_password_setups",0);assertThat(service.send(delivery("ACTIVATE")).code()).isEqualTo("SOURCE_OR_SCOPE_CHANGED");verifyNoInteractions(setup);}
    @Test void smtpFailureIsNotPresentedAsSuccessAndUnknownIsNotRetriedBlindly(){when(adapters.sendEmail(eq(config),anyString(),anyString(),anyString(),anyString(),eq(false))).thenReturn(new IntegrationAdapters.Outcome("UNKNOWN","SMTP_TIMEOUT",null,Map.of("retryable",false)));assertThat(service.send(delivery("SENT"))).isEqualTo(new CommunicationSender.Result("UNKNOWN","SMTP_TIMEOUT",null,false));}
    @Test void productionFrontendCannotFallBackToLocalhost(){var prod=new MockEnvironment();prod.setActiveProfiles("prod");assertThatCode(()->service.setEnvironment(prod)).doesNotThrowAnyException();var local=new ContractDeliveryService(db,mock(RoomLifecycleGuard.class),setup,center,adapters,true,"http://localhost:3000");assertThatThrownBy(()->local.setEnvironment(prod)).isInstanceOf(IllegalArgumentException.class);assertThatCode(()->local.setEnvironment(new MockEnvironment())).doesNotThrowAnyException();}
    @Test void resendLimitReturnsVietnameseMessageAndRetryAfterHeader(){var failure=new AuthException(HttpStatus.TOO_MANY_REQUESTS,"CONTRACT_RESEND_LIMIT","Vui lòng đợi 37 giây trước khi gửi lại email.",37L);var response=new GlobalExceptionHandler().handleAuth(failure);assertThat(response.getStatusCode().value()).isEqualTo(429);assertThat(response.getHeaders().getFirst("Retry-After")).isEqualTo("37");}
    @Test void integrationBusinessBeanStartsWhenSpringMailHostIsAbsent(){new ApplicationContextRunner().withBean(JdbcClient.class,()->db).withBean(RoomLifecycleGuard.class,()->mock(RoomLifecycleGuard.class)).withBean(InitialPasswordService.class,()->setup).withBean(IntegrationCenter.class,()->center).withBean(IntegrationAdapters.class,()->adapters).withBean(ContractDeliveryService.class).withPropertyValues("app.mail.business-delivery-enabled=true","app.frontend-url=https://configured-frontend.vercel.app").run(context->{assertThat(context).hasSingleBean(ContractDeliveryService.class).doesNotHaveBean(EmailService.class);assertThat(context.getBean(ContractDeliveryService.class).send(delivery("SENT")).outcome()).isEqualTo("SENT");});}
    @Test void secondOwnerUsesOnlyTheirOwnConfigRegardlessOfTenantIdentity(){contract.put("owner_id",2L);var other=new IntegrationCenter.Config(2,"EMAIL","SMTP","PRODUCTION",true,Map.of(),"CONFIGURED",1);when(center.config(2,"EMAIL")).thenReturn(other);when(adapters.complete(other)).thenReturn(true);when(adapters.sendEmail(eq(other),anyString(),anyString(),anyString(),anyString(),eq(false))).thenReturn(new IntegrationAdapters.Outcome("SENT","SMTP_ACCEPTED",null,Map.of()));assertThat(service.send(delivery("SENT")).outcome()).isEqualTo("SENT");verify(center,never()).config(1,"EMAIL");verify(center).config(2,"EMAIL");}
    @Test void realCenterSelectsCustomOrPlatformAndRetainsOwnerDisable(){
        var vault=mock(IntegrationVault.class);var env=new MockEnvironment().withProperty("PLATFORM_EMAIL_HOST","smtp.platform.test.invalid").withProperty("PLATFORM_EMAIL_USERNAME","platform@test.invalid").withProperty("PLATFORM_EMAIL_PASSWORD","fixture-only-placeholder");env.setActiveProfiles("prod");when(vault.platform()).thenReturn(new PlatformDefaults(env));
        var metadata=new HashMap<String,Object>(Map.of("provider","SMTP","environment","PRODUCTION","enabled",true,"settings","{\"host\":\"smtp.custom.test.invalid\",\"fromEmail\":\"custom@test.invalid\",\"fromName\":\"Fixture owner\"}","status","CONFIGURED","version",1L));
        row("SELECT * FROM integration_configs",metadata);when(vault.custom(1,"EMAIL")).thenReturn(true);
        var real=new IntegrationCenter(db,vault,adapters,new tools.jackson.databind.json.JsonMapper(),null,null);
        assertThat(real.config(1,"EMAIL").text("host")).isEqualTo("smtp.custom.test.invalid");
        when(vault.custom(1,"EMAIL")).thenReturn(false);var platform=real.config(1,"EMAIL");assertThat(platform.text("host")).isEqualTo("smtp.platform.test.invalid");assertThat(platform.owner()).isEqualTo(1);assertThat(platform.environment()).isEqualTo("PRODUCTION");assertThat(platform.text("fromName")).isEqualTo("Fixture owner");
        metadata.put("enabled",false);metadata.put("status","DISABLED");assertThat(real.config(1,"EMAIL").enabled()).isFalse();
    }
    @Test void foreignOwnerAndManagerWithoutApprovalCannotResend(){
        var guard=mock(RoomLifecycleGuard.class);var actor=new com.thangit.boardinghouse.security.AuthenticatedUser(2L,"fixture",com.thangit.boardinghouse.domain.auth.RoleCode.OWNER);
        doThrow(new AuthException(HttpStatus.FORBIDDEN,"PROPERTY_ACCESS_DENIED","Không có quyền")).when(guard).access(actor,100L);
        var scoped=new ContractDeliveryService(db,guard,setup,center,adapters,true,"https://configured-frontend.vercel.app");assertThatThrownBy(()->scoped.resend(actor,12,"request-005")).isInstanceOf(AuthException.class);
        var manager=new com.thangit.boardinghouse.security.AuthenticatedUser(3L,"fixture",com.thangit.boardinghouse.domain.auth.RoleCode.MANAGER);doThrow(new AuthException(HttpStatus.FORBIDDEN,"CAPABILITY_REQUIRED","Không có quyền")).when(guard).capability(manager,100L,com.thangit.boardinghouse.security.PropertyAuthorization.Capability.CONTRACT_APPROVE);assertThatThrownBy(()->scoped.resend(manager,12,"request-006")).isInstanceOf(AuthException.class);verifyNoInteractions(setup,center,adapters);
    }
    void statusRows(){for(String sql:List.of("SELECT description,created_at FROM communication_audit","SELECT id,channel,status,result_code")){var s=statement();var q=mock(JdbcClient.ResultQuerySpec.class);when(db.sql(argThat(text->text!=null&&text.contains(sql)))).thenReturn(s);when(s.query()).thenReturn(q);when(q.listOfRows()).thenReturn(List.of());}}
    void resendCounts(long replay,long pending,long seconds){count("SELECT id FROM contracts WHERE id=:id FOR UPDATE",12);count("AND description=:key",replay);count("status IN ('QUEUED','SCHEDULED','DISPATCHING')",pending);count("SELECT COALESCE(GREATEST",seconds);statusRows();}
    @Test void exactReplayAndPendingDeliveryDoNotEnqueueOrCreateAnything(){var actor=new com.thangit.boardinghouse.security.AuthenticatedUser(1L,"fixture",com.thangit.boardinghouse.domain.auth.RoleCode.OWNER);service=spy(service);resendCounts(1,0,45);assertThat(service.resend(actor,12,"request-001")).containsEntry("resendAfterSeconds",45L);verify(service,never()).enqueue(anyLong(),anyString(),anyString());resendCounts(0,1,0);service.resend(actor,12,"request-002");verify(service,never()).enqueue(anyLong(),anyString(),anyString());verifyNoInteractions(setup,center,adapters);}
    @Test void newRequestWithinMinuteIsRejectedAndDoesNotIssueTokens(){resendCounts(0,0,37);var actor=new com.thangit.boardinghouse.security.AuthenticatedUser(1L,"fixture",com.thangit.boardinghouse.domain.auth.RoleCode.OWNER);assertThatThrownBy(()->service.resend(actor,12,"request-003")).isInstanceOfSatisfying(AuthException.class,e->{assertThat(e.status()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);assertThat(e.retryAfterSeconds()).isEqualTo(37L);});verifyNoInteractions(setup,center,adapters);}
    @Test void existingContractCanResendWithoutCreatingAnAccountContractOrRawToken(){resendCounts(0,0,0);var audit=statement();when(db.sql(startsWith("INSERT INTO communication_audit"))).thenReturn(audit);service=spy(service);doNothing().when(service).enqueue(anyLong(),anyString(),anyString());var actor=new com.thangit.boardinghouse.security.AuthenticatedUser(1L,"fixture",com.thangit.boardinghouse.domain.auth.RoleCode.OWNER);service.resend(actor,12,"request-004");verify(service).enqueue(12,"ACTIVATE","request-004");verify(service).enqueue(12,"SENT","request-004");verify(db,never()).sql(startsWith("INSERT INTO users"));verify(db,never()).sql(startsWith("INSERT INTO contracts"));verifyNoInteractions(setup,center,adapters);}
}
