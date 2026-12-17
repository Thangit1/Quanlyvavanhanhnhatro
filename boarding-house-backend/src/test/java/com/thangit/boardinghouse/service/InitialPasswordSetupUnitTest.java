package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** Database and audit mocked; no credentials/email/application data are read. */
class InitialPasswordSetupUnitTest {
    JdbcClient db;JdbcClient.StatementSpec consume,userUpdate;JdbcClient.MappedQuerySpec<String> stateQuery;InitialPasswordService service;BCryptPasswordEncoder passwords;String storedHash;AtomicInteger available;
    final String token="A".repeat(43),password="Fixture-New-1";
    @BeforeEach void setup(){
        db=mock(JdbcClient.class);consume=mock(JdbcClient.StatementSpec.class,RETURNS_SELF);userUpdate=mock(JdbcClient.StatementSpec.class,RETURNS_SELF);passwords=new BCryptPasswordEncoder(4);available=new AtomicInteger(1);
        var find=mock(JdbcClient.StatementSpec.class,RETURNS_SELF);@SuppressWarnings("unchecked") var findQuery=(JdbcClient.MappedQuerySpec<Long>)mock(JdbcClient.MappedQuerySpec.class);when(db.sql(startsWith("SELECT user_id FROM account_password_setups"))).thenReturn(find);when(find.query(Long.class)).thenReturn(findQuery);when(findQuery.list()).thenReturn(List.of(20L));
        var lock=mock(JdbcClient.StatementSpec.class,RETURNS_SELF);@SuppressWarnings("unchecked") var lockQuery=(JdbcClient.MappedQuerySpec<Long>)mock(JdbcClient.MappedQuerySpec.class);when(db.sql(startsWith("SELECT id FROM users"))).thenReturn(lock);when(lock.query(Long.class)).thenReturn(lockQuery);when(lockQuery.optional()).thenReturn(Optional.of(20L));
        var state=mock(JdbcClient.StatementSpec.class,RETURNS_SELF);stateQuery=mock(JdbcClient.MappedQuerySpec.class);when(db.sql(startsWith("SELECT CASE WHEN consumed_at"))).thenReturn(state);when(state.query(String.class)).thenReturn(stateQuery);when(stateQuery.optional()).thenReturn(Optional.of("VALID"));
        when(db.sql(startsWith("UPDATE account_password_setups SET consumed_at"))).thenReturn(consume);when(consume.update()).thenAnswer(call->available.getAndSet(0));
        when(db.sql(startsWith("UPDATE users SET password_hash"))).thenReturn(userUpdate);when(userUpdate.param(eq("hash"),any())).thenAnswer(call->{storedHash=call.getArgument(1);return userUpdate;});
        service=new InitialPasswordService(db,passwords,mock(com.thangit.boardinghouse.security.SecurityAudit.class));
    }
    @Test void anonymousEmailTokenSetsEncodedPasswordAndCanOnlyBeConsumedOnce(){
        service.completeSetup(new InitialPasswordService.Setup(token,password,password));assertThat(passwords.matches(password,storedHash)).isTrue();verify(userUpdate,times(1)).update();
        assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,password))).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo("PASSWORD_SETUP_INVALID"));verify(userUpdate,times(1)).update();
        verify(db,atLeastOnce()).sql(argThat(sql->sql!=null&&sql.startsWith("UPDATE account_password_setups")&&sql.contains("consumed_at IS NULL AND expires_at>UTC_TIMESTAMP(6)")));
    }
    @Test void expiredOrConsumedTokenDoesNotChangeAnyPassword(){available.set(0);assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,password))).isInstanceOf(AuthException.class);verify(userUpdate,never()).update();}
    @Test void malformedTokenAndPasswordMismatchFailBeforeDatabaseLookup(){assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup("invalid",password,password))).isInstanceOf(AuthException.class);assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,"different"))).isInstanceOf(AuthException.class);verifyNoInteractions(db);}
    @Test void usedAndExpiredLinksHaveDistinctMessagesAndNeverWrite(){
        for(String state:List.of("USED","EXPIRED")){
            when(stateQuery.optional()).thenReturn(Optional.of(state));
            assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,password))).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo("PASSWORD_SETUP_"+state));
        }
        verify(consume,never()).update();verify(userUpdate,never()).update();
    }
    @Test void replacedOrUnknownLinkIsInvalid(){when(stateQuery.optional()).thenReturn(Optional.empty());assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,password))).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo("PASSWORD_SETUP_INVALID"));verify(userUpdate,never()).update();}
    @Test void weakAndMismatchedPasswordsHaveDistinctErrors(){
        assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,password,"other"))).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo("PASSWORD_CONFIRMATION_MISMATCH"));
        for(String weak:List.of("short1A","alllowercase1","NOLOWERCASE1","NoDigitsHere","Á".repeat(36)+"a1"))assertThatThrownBy(()->service.completeSetup(new InitialPasswordService.Setup(token,weak,weak))).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo("PASSWORD_WEAK"));
        verifyNoInteractions(db);
    }
    @Test void transactionRollsBackIfPasswordEncodingFailsAfterConditionalConsume(){
        var encoder=spy(new BCryptPasswordEncoder(4));doThrow(new IllegalStateException("encoding unavailable")).when(encoder).encode(password);
        var target=new InitialPasswordService(db,encoder,mock(com.thangit.boardinghouse.security.SecurityAudit.class));
        var manager=mock(org.springframework.transaction.PlatformTransactionManager.class);
        var transaction=new org.springframework.transaction.support.SimpleTransactionStatus();when(manager.getTransaction(any())).thenReturn(transaction);
        var interceptor=new org.springframework.transaction.interceptor.TransactionInterceptor(manager,new org.springframework.transaction.annotation.AnnotationTransactionAttributeSource());
        var factory=new org.springframework.aop.framework.ProxyFactory(target);factory.addAdvice(interceptor);factory.setProxyTargetClass(true);
        var proxied=(InitialPasswordService)factory.getProxy();
        assertThatThrownBy(()->proxied.completeSetup(new InitialPasswordService.Setup(token,password,password))).isInstanceOf(IllegalStateException.class);
        verify(consume).update();verify(userUpdate,never()).update();verify(manager).rollback(transaction);verify(manager,never()).commit(any());
    }
    @Test void controllerAcceptsAnonymousPostWithBodyAndWrongMethodIs405Not401() throws Exception {
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new com.thangit.boardinghouse.controller.InitialPasswordController(service)).setControllerAdvice(new com.thangit.boardinghouse.common.exception.GlobalExceptionHandler()).build();
        String body=new tools.jackson.databind.json.JsonMapper().writeValueAsString(Map.of("token",token,"newPassword",password,"confirmPassword",password));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/auth/password-setup").contentType("application/json").content(body)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.success").value(true));
        assertThat(passwords.matches(password,storedHash)).isTrue();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/auth/password-setup")).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isMethodNotAllowed()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errorCode").value("METHOD_NOT_ALLOWED"));
    }
}
