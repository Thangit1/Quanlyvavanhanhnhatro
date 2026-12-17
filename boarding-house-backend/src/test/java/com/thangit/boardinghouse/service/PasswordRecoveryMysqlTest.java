package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Only a NEW schema on an explicitly supplied, separate MySQL instance. SMTP never leaves loopback. */
@EnabledIfSystemProperty(named="auth.recovery.mysql", matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PasswordRecoveryMysqlTest {
    static final String ORIGIN = "https://frontend.test.invalid";
    static final String SCHEMA = "auth_recovery_test_" + UUID.randomUUID().toString().replace("-", "");
    static final SmtpInbox SMTP = new SmtpInbox();
    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired PasswordRecoveryService recovery;
    @Autowired PasswordEncoder passwords;
    @Autowired JsonMapper json;
    @Autowired InitialPasswordService initialPasswords;
    @Autowired javax.sql.DataSource dataSource;
    final HttpClient http = HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(5)).build();
    String email; long user;

    @DynamicPropertySource static void properties(DynamicPropertyRegistry r) throws Exception {
        int port = Integer.parseInt(System.getProperty("auth.mysql.port", "0"));
        if (port <= 0 || port == 3306) throw new IllegalArgumentException("Explicit separate test port required; 3306 prohibited");
        String username = System.getProperty("auth.mysql.user", "root");
        // The explicitly isolated loopback instance may use initialize-insecure.
        String password = System.getenv().getOrDefault("AUTH_TEST_MYSQL_PASSWORD", "");
        String server = "jdbc:mysql://127.0.0.1:" + port + "/";
        try (var c=DriverManager.getConnection(server, username, password); var s=c.createStatement()) {
            s.execute("CREATE DATABASE `" + SCHEMA + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        }
        r.add("spring.profiles.active", () -> "dev");
        r.add("spring.datasource.url", () -> server+SCHEMA+"?serverTimezone=UTC");
        r.add("spring.datasource.username", () -> username); r.add("spring.datasource.password", () -> password);
        r.add("spring.flyway.user", () -> username); r.add("spring.flyway.password", () -> password);
        r.add("app.security.jwt.secret", () -> "test-only-64-character-signing-key-for-isolated-password-recovery-123456");
        r.add("app.security.cookie.secure", () -> "true"); r.add("app.security.cookie.same-site", () -> "None");
        r.add("app.scheduling.enabled", () -> "false");
        r.add("app.security.recovery.enabled", () -> "true");
        r.add("app.security.recovery.dispatch-delay", () -> "600000");
        r.add("app.security.recovery.ip-limit", () -> "100");
        r.add("app.security.login.rate-limit-max", () -> "1000");
        r.add("app.cors.allowed-origins", () -> ORIGIN+",http://localhost:3109");
        r.add("app.frontend-url", () -> ORIGIN);
        r.add("spring.mail.host", () -> "127.0.0.1"); r.add("spring.mail.port", () -> SMTP.port());
        r.add("spring.mail.username", () -> "test-only"); r.add("spring.mail.password", () -> "test-only");
        r.add("spring.mail.properties.mail.smtp.auth", () -> "false");
        r.add("spring.mail.properties.mail.smtp.starttls.enable", () -> "false");
        r.add("spring.mail.properties.mail.smtp.starttls.required", () -> "false");
        r.add("app.mail.from", () -> "recovery@test.invalid");
        r.add("MAIL_TEST_RECIPIENT", () -> "");
        r.add("app.security.trusted-cloudflare-proxies", () -> "");
        System.out.println("Isolated recovery schema retained: " + SCHEMA);
    }

    @BeforeEach void seed() {
        db.sql("UPDATE password_recovery_mail SET status='CANCELLED' WHERE status='PENDING'").update();
        db.sql("DELETE FROM password_recovery_limits").update();
        email="owner-"+UUID.randomUUID()+"@test.invalid";
        db.sql("INSERT INTO users(email,password_hash,full_name) VALUES(:email,:hash,'Recovery Test')")
                .param("email",email).param("hash",passwords.encode("Before-12345")).update();
        user=db.sql("SELECT id FROM users WHERE email=:email").param("email",email).query(Long.class).single();
        db.sql("INSERT INTO user_roles(user_id,role_id) SELECT :user,id FROM roles WHERE code='OWNER'").param("user",user).update();
    }
    HttpResponse<String> post(String path, Map<String,?> body, String cookie, String token) throws Exception {
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api"+path))
                .header("Content-Type","application/json").header("Origin",ORIGIN).header("X-Auth-Request","1");
        if(cookie!=null)request.header("Cookie",cookie); if(token!=null)request.header("Authorization","Bearer "+token);
        return http.send(request.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),HttpResponse.BodyHandlers.ofString());
    }
    JsonNode body(HttpResponse<String> response) { return json.readTree(response.body()); }
    HttpResponse<String> login(String password) throws Exception {
        var result=post("/auth/login",Map.of("email",email,"password",password,"requestedRole","OWNER"),null,null);
        assertThat(result.statusCode()).as(result.body()).isEqualTo(200); return result;
    }
    String cookie(HttpResponse<String> result) { return result.headers().firstValue("set-cookie").orElseThrow().split(";",2)[0]; }
    String access(HttpResponse<String> result) { return body(result).path("data").path("accessToken").asText(); }
    int me(String token) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/auth/me"))
                .header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode();
    }
    String requestToken() throws Exception {
        int before=SMTP.messages.size();
        assertThat(post("/auth/forgot-password",Map.of("email",email),null,null).statusCode()).isEqualTo(202);
        assertThat(recovery.dispatchOne()).isTrue();
        assertThat(SMTP.messages).hasSize(before+1);
        String text=SMTP.messages.getLast();
        assertThat(text).contains(ORIGIN+"/reset-password#token=");
        var matcher=Pattern.compile("#token=([A-Za-z0-9_-]{43})").matcher(text);
        assertThat(matcher.find()).isTrue(); return matcher.group(1);
    }

    @Test void initialPasswordChangeAllowsNewLoginAndRejectsOldForEveryRole() throws Exception {
        for(String role:List.of("OWNER","MANAGER","ACCOUNTANT","TECHNICIAN","TENANT")){
            db.sql("DELETE FROM user_roles WHERE user_id=:id").param("id",user).update();
            db.sql("INSERT INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code=:role").param("id",user).param("role",role).update();
            db.sql("UPDATE users SET password_hash=:hash,must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)+INTERVAL 48 HOUR WHERE id=:id").param("hash",passwords.encode("Before-12345")).param("id",user).update();
            var first=post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole",role),null,null);
            assertThat(first.statusCode()).isEqualTo(200);
            assertThat(body(first).path("data").path("user").path("mustChangePassword").asBoolean()).isTrue();
            var changed=post("/auth/change-initial-password",Map.of("currentPassword","Before-12345","newPassword","After-98765","confirmPassword","After-98765"),null,access(first));
            assertThat(changed.statusCode()).as("change for %s: %s",role,changed.body()).isEqualTo(200);
            assertOfficialPassword();
            assertThat(post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole",role),null,null).statusCode()).isEqualTo(401);
            var next=post("/auth/login",Map.of("email",email,"password","After-98765","requestedRole",role),null,null);
            assertThat(next.statusCode()).as("login for %s: %s",role,next.body()).isEqualTo(200);
            assertThat(body(next).path("data").path("user").path("mustChangePassword").asBoolean()).isFalse();
        }
    }
    void assertOfficialPassword(){
        var row=db.sql("SELECT must_change_password,initial_password_expires_at,password_changed_at,password_hash FROM users WHERE id=:id").param("id",user).query().singleRow();
        assertThat(db.sql("SELECT must_change_password FROM users WHERE id=:id").param("id",user).query(Boolean.class).single()).isFalse();
        assertThat(row.get("initial_password_expires_at")).isNull();assertThat(row.get("password_changed_at")).isNotNull();
        assertThat(passwords.matches("After-98765",row.get("password_hash").toString())).isTrue();
    }
    @Test void formalPasswordDoesNotInheritInitialExpiryAndExpiredInitialIsStillBlocked() throws Exception {
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        var blocked=post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole","OWNER"),null,null);
        assertThat(blocked.statusCode()).isEqualTo(423);assertThat(body(blocked).path("errorCode").asText()).isEqualTo("PASSWORD_SETUP_EXPIRED");
        db.sql("UPDATE users SET must_change_password=FALSE WHERE id=:id").param("id",user).update();
        login("Before-12345");
    }
    @Test void emailSetupAndRecoveryClearInitialPasswordState() throws Exception {
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        db.sql("INSERT INTO account_password_setups(user_id) VALUES(:id)").param("id",user).update();
        String setup=initialPasswords.issueSetupToken(user);
        var completed=post("/auth/password-setup",Map.of("token",setup,"newPassword","After-98765","confirmPassword","After-98765"),null,null);
        assertThat(completed.statusCode()).isEqualTo(200);assertOfficialPassword();login("After-98765");
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        String reset=requestToken();assertThat(post("/auth/reset-password",reset(reset),null,null).statusCode()).isEqualTo(200);
        assertOfficialPassword();login("After-98765");
    }
    @Test void genuineAccountLocksRemainBlocked() throws Exception {
        for(String state:List.of("LOCKED","INACTIVE")){
            db.sql("UPDATE users SET status=:state WHERE id=:id").param("state",state).param("id",user).update();
            var blocked=post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole","OWNER"),null,null);
            assertThat(blocked.statusCode()).isEqualTo(423);
        }
        db.sql("UPDATE users SET status='ACTIVE',locked_until=UTC_TIMESTAMP(6)+INTERVAL 15 MINUTE WHERE id=:id").param("id",user).update();
        var blocked=post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole","OWNER"),null,null);
        assertThat(blocked.statusCode()).isEqualTo(423);assertThat(body(blocked).path("errorCode").asText()).isEqualTo("ACCOUNT_LOCKED");
    }
    @Test void officialPasswordWithLegacyExpiryCanBeChangedAgain() throws Exception {
        db.sql("UPDATE users SET must_change_password=FALSE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        var first=login("Before-12345");
        var changed=post("/auth/change-initial-password",Map.of("currentPassword","Before-12345","newPassword","After-98765","confirmPassword","After-98765"),null,access(first));
        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);assertOfficialPassword();login("After-98765");
    }
    @Test void technicianPasswordRepositoryCompletesOfficialPasswordState(){
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        var repository=new com.thangit.boardinghouse.repository.TechnicianPortalRepository(db);
        new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.support.JdbcTransactionManager(dataSource)).executeWithoutResult(status->repository.changePassword(user,passwords.encode("After-98765")));assertOfficialPassword();
    }
    void rejectPasswordUpdate(){
        db.sql("CREATE TRIGGER lifecycle_password_failure BEFORE UPDATE ON users FOR EACH ROW BEGIN IF NEW.id="+user+" AND NEW.password_hash<>OLD.password_hash THEN SIGNAL SQLSTATE 'HY000' SET MESSAGE_TEXT='fixture password write failure'; END IF; END").update();
    }
    void allowPasswordUpdate(){db.sql("DROP TRIGGER IF EXISTS lifecycle_password_failure").update();}
    void assertInitialPasswordUntouched(){
        assertThat(db.sql("SELECT must_change_password FROM users WHERE id=:id").param("id",user).query(Boolean.class).single()).isTrue();
        assertThat(db.sql("SELECT initial_password_expires_at FROM users WHERE id=:id").param("id",user).query(java.sql.Timestamp.class).single()).isNotNull();
        assertThat(passwords.matches("Before-12345",db.sql("SELECT password_hash FROM users WHERE id=:id").param("id",user).query(String.class).single())).isTrue();
    }
    @Test void passwordFailureRollsBackInitialChangeAndSetupConsumption() throws Exception {
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)+INTERVAL 48 HOUR WHERE id=:id").param("id",user).update();
        var first=login("Before-12345");
        db.sql("INSERT INTO account_password_setups(user_id) VALUES(:id)").param("id",user).update();String raw=initialPasswords.issueSetupToken(user);
        rejectPasswordUpdate();
        try{
            var failed=post("/auth/change-initial-password",Map.of("currentPassword","Before-12345","newPassword","After-98765","confirmPassword","After-98765"),null,access(first));
            assertThat(failed.statusCode()).isEqualTo(500);assertInitialPasswordUntouched();
            var setup=post("/auth/password-setup",Map.of("token",raw,"newPassword","After-98765","confirmPassword","After-98765"),null,null);
            assertThat(setup.statusCode()).isEqualTo(500);assertInitialPasswordUntouched();
            assertThat(db.sql("SELECT consumed_at FROM account_password_setups WHERE user_id=:id").param("id",user).query(java.sql.Timestamp.class).optional()).isEmpty();
        }finally{allowPasswordUpdate();}
        assertThat(post("/auth/password-setup",Map.of("token",raw,"newPassword","After-98765","confirmPassword","After-98765"),null,null).statusCode()).isEqualTo(200);assertOfficialPassword();
    }
    @Test void passwordFailureRollsBackRecoveryTokenAndState() throws Exception {
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();String raw=requestToken();
        rejectPasswordUpdate();try{
            assertThat(post("/auth/reset-password",reset(raw),null,null).statusCode()).isEqualTo(500);assertInitialPasswordUntouched();
            assertThat(db.sql("SELECT used_at FROM password_reset_tokens WHERE token_hash=:hash").param("hash",PasswordRecoveryService.hash(raw)).query(java.sql.Timestamp.class).optional()).isEmpty();
        }finally{allowPasswordUpdate();}
        assertThat(post("/auth/reset-password",reset(raw),null,null).statusCode()).isEqualTo(200);assertOfficialPassword();login("After-98765");
    }
    @Test void expiredInitialChangeAndRevokedAccountCannotBeBypassed() throws Exception {
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)+INTERVAL 48 HOUR WHERE id=:id").param("id",user).update();
        var first=login("Before-12345");
        db.sql("UPDATE users SET initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        var request=Map.of("currentPassword","Before-12345","newPassword","After-98765","confirmPassword","After-98765");
        assertThat(post("/auth/change-initial-password",request,null,access(first)).statusCode()).isEqualTo(403);assertInitialPasswordUntouched();
        var actor=new com.thangit.boardinghouse.security.AuthenticatedUser(user,email,com.thangit.boardinghouse.domain.auth.RoleCode.OWNER);
        for(String status:List.of("LOCKED","INACTIVE")){
            db.sql("UPDATE users SET status=:status WHERE id=:id").param("status",status).param("id",user).update();
            assertThatThrownBy(()->initialPasswords.change(actor,new InitialPasswordService.Change("Before-12345","After-98765","After-98765"))).isInstanceOfSatisfying(com.thangit.boardinghouse.common.exception.AuthException.class,e->assertThat(e.code()).isEqualTo("ACCOUNT_LOCKED"));assertInitialPasswordUntouched();
        }
    }
    @Test void ordinaryPasswordChangePersistsJpaStateAndRollsBackOnFailure() throws Exception {
        var first=login("Before-12345");
        db.sql("UPDATE users SET initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        var request=Map.of("currentPassword","Before-12345","newPassword","After-98765","confirmPassword","After-98765","logoutOtherSessions",true);
        rejectPasswordUpdate();try{assertThat(post("/auth/change-password",request,null,access(first)).statusCode()).isEqualTo(500);
            assertThat(passwords.matches("Before-12345",db.sql("SELECT password_hash FROM users WHERE id=:id").param("id",user).query(String.class).single())).isTrue();
        }finally{allowPasswordUpdate();}
        assertThat(post("/auth/change-password",request,null,access(first)).statusCode()).isEqualTo(200);assertOfficialPassword();
        assertThat(post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole","OWNER"),null,null).statusCode()).isEqualTo(401);login("After-98765");
    }
    @Test void activatedTenantSelectingOwnerGetsRoleErrorRatherThanExpiredPassword() throws Exception {
        db.sql("DELETE FROM user_roles WHERE user_id=:id").param("id",user).update();
        db.sql("INSERT INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code='TENANT'").param("id",user).update();
        db.sql("UPDATE users SET must_change_password=TRUE,initial_password_expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 DAY WHERE id=:id").param("id",user).update();
        db.sql("INSERT INTO account_password_setups(user_id) VALUES(:id)").param("id",user).update();String raw=initialPasswords.issueSetupToken(user);
        assertThat(post("/auth/password-setup",Map.of("token",raw,"newPassword","After-98765","confirmPassword","After-98765"),null,null).statusCode()).isEqualTo(200);
        var owner=post("/auth/login",Map.of("email",email,"password","After-98765","requestedRole","OWNER"),null,null);
        assertThat(owner.statusCode()).isEqualTo(403);assertThat(body(owner).path("errorCode").asText()).isEqualTo("ROLE_NOT_ALLOWED");
        assertThat(post("/auth/login",Map.of("email",email,"password","After-98765","requestedRole","TENANT"),null,null).statusCode()).isEqualTo(200);
    }
    Map<String,String> reset(String token) { return Map.of("token",token,"newPassword","After-98765","confirmPassword","After-98765"); }

    @Test void recoveryEmailResetAndSessionRevocationEndToEnd() throws Exception {
        var old=login("Before-12345"); String access=access(old), refresh=cookie(old);
        assertThat(me(access)).isEqualTo(200);
        String raw=requestToken();
        assertThat(db.sql("SELECT token_hash FROM password_reset_tokens WHERE user_id=:id").param("id",user).query(String.class).single())
                .isEqualTo(PasswordRecoveryService.hash(raw)).doesNotContain(raw);
        assertThat(post("/auth/reset-password",Map.of("token",raw,"newPassword","After-98765","confirmPassword","Different-123"),null,null).statusCode()).isEqualTo(400);
        String unicode="Mật123"+"界".repeat(24);
        assertThat(post("/auth/reset-password",Map.of("token",raw,"newPassword",unicode,"confirmPassword",unicode),null,null).statusCode()).isEqualTo(400);
        assertThat(post("/auth/reset-password",reset(raw),null,null).statusCode()).isEqualTo(200);
        assertThat(me(access)).isEqualTo(401);
        assertThat(post("/auth/refresh",Map.of(),refresh,null).statusCode()).isEqualTo(401);
        assertThat(post("/auth/login",Map.of("email",email,"password","Before-12345","requestedRole","OWNER"),null,null).statusCode()).isEqualTo(401);
        assertThat(body(login("After-98765")).path("data").path("user").path("activeRole").asText()).isEqualTo("OWNER");
        assertThat(post("/auth/reset-password",reset(raw),null,null).statusCode()).isEqualTo(400);
        assertThat(db.sql("SELECT COUNT(*) FROM user_roles WHERE user_id=:id").param("id",user).query(Long.class).single()).isEqualTo(1);
    }
    @Test void expiredAndSupersededTokensCannotResetPassword() throws Exception {
        String old=requestToken(), latest=requestToken();
        assertThat(post("/auth/reset-password",reset(old),null,null).statusCode()).isEqualTo(400);
        db.sql("UPDATE password_reset_tokens SET expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 SECOND WHERE token_hash=:hash").param("hash",PasswordRecoveryService.hash(latest)).update();
        var expired=post("/auth/reset-password",reset(latest),null,null);
        assertThat(expired.statusCode()).isEqualTo(400);
        assertThat(body(expired).path("errorCode").asText()).isEqualTo("PASSWORD_RESET_TOKEN_INVALID");
        login("Before-12345");
    }
    @Test void simultaneousResetHasExactlyOneWinner() throws Exception {
        String token=requestToken(); var executor=Executors.newFixedThreadPool(2); var barrier=new CyclicBarrier(2);
        try {
            Callable<Integer> task=()->{barrier.await();return post("/auth/reset-password",reset(token),null,null).statusCode();};
            var first=executor.submit(task);var second=executor.submit(task);
            assertThat(List.of(first.get(20,TimeUnit.SECONDS),second.get(20,TimeUnit.SECONDS))).containsExactlyInAnyOrder(200,400);
        } finally {executor.shutdownNow();}
        login("After-98765");
    }
    @Test void unknownInactiveAndKnownAccountsHaveSameResponseAndEmailLimits() throws Exception {
        String unknown="unknown-"+UUID.randomUUID()+"@test.invalid";
        for(int i=0;i<3;i++){
            var known=post("/auth/forgot-password",Map.of("email",email.toUpperCase(Locale.ROOT)),null,null);
            var missing=post("/auth/forgot-password",Map.of("email",unknown),null,null);
            assertThat(known.statusCode()).isEqualTo(202); assertThat(missing.statusCode()).isEqualTo(202);
            assertThat(body(known).path("message").asText()).isEqualTo(body(missing).path("message").asText());
            assertThat(body(known).path("data").isNull()).isTrue();
        }
        assertThat(post("/auth/forgot-password",Map.of("email",email),null,null).statusCode()).isEqualTo(429);
        assertThat(post("/auth/forgot-password",Map.of("email",unknown),null,null).statusCode()).isEqualTo(429);
        assertThat(db.sql("SELECT COUNT(*) FROM password_recovery_mail WHERE user_id=:id").param("id",user).query(Long.class).single()).isEqualTo(3);
        db.sql("UPDATE users SET status='LOCKED' WHERE id=:id").param("id",user).update();
        db.sql("DELETE FROM password_recovery_limits").update();
        assertThat(post("/auth/forgot-password",Map.of("email",email),null,null).statusCode()).isEqualTo(202);
        assertThat(recovery.dispatchOne()).isFalse();
    }
    @Test void ipLimitAlsoAppliesAcrossDifferentUnknownEmails() throws Exception {
        for(int i=0;i<100;i++)assertThat(post("/auth/forgot-password",Map.of("email","unknown-"+i+"@test.invalid"),null,null).statusCode()).isEqualTo(202);
        assertThat(post("/auth/forgot-password",Map.of("email",email),null,null).statusCode()).isEqualTo(429);
    }
    @Test void refreshRotationCookiePolicyLogoutCorsAndCsrf() throws Exception {
        var first=login("Before-12345");
        assertThat(first.headers().firstValue("set-cookie").orElseThrow()).contains("HttpOnly","Secure","SameSite=None","Path=/api/auth");
        var rotated=post("/auth/refresh",Map.of(),cookie(first),null);
        assertThat(rotated.statusCode()).isEqualTo(200);assertThat(cookie(rotated)).isNotEqualTo(cookie(first));
        assertThat(me(access(rotated))).isEqualTo(200);
        var noHeader=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/auth/refresh"))
                .header("Cookie",cookie(rotated)).POST(HttpRequest.BodyPublishers.noBody()).build();
        assertThat(http.send(noHeader,HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
        var untrusted=HttpRequest.newBuilder(noHeader.uri()).header("Origin","https://evil.test.invalid").header("X-Auth-Request","1")
                .header("Cookie",cookie(rotated)).POST(HttpRequest.BodyPublishers.noBody()).build();
        assertThat(http.send(untrusted,HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
        var preflight=HttpRequest.newBuilder(noHeader.uri()).header("Origin",ORIGIN).header("Access-Control-Request-Method","POST")
                .header("Access-Control-Request-Headers","content-type,x-auth-request").method("OPTIONS",HttpRequest.BodyPublishers.noBody()).build();
        var cors=http.send(preflight,HttpResponse.BodyHandlers.ofString());assertThat(cors.statusCode()).isEqualTo(200);
        assertThat(cors.headers().firstValue("Access-Control-Allow-Origin")).contains(ORIGIN);
        assertThat(cors.headers().firstValue("Access-Control-Allow-Credentials")).contains("true");
        assertThat(post("/auth/logout",Map.of(),cookie(rotated),access(rotated)).statusCode()).isEqualTo(200);
        assertThat(me(access(rotated))).isEqualTo(401);
        assertThat(post("/auth/refresh",Map.of(),cookie(rotated),null).statusCode()).isEqualTo(401);
        assertThat(post("/auth/refresh",Map.of(),null,null).statusCode()).isEqualTo(401);
    }
    @Test void reusedRefreshRevokesEntireFamily() throws Exception {
        var first=login("Before-12345"); var rotated=post("/auth/refresh",Map.of(),cookie(first),null);
        assertThat(rotated.statusCode()).isEqualTo(200);
        assertThat(post("/auth/refresh",Map.of(),cookie(first),null).statusCode()).isEqualTo(401);
        assertThat(post("/auth/refresh",Map.of(),cookie(rotated),null).statusCode()).isEqualTo(401);
    }
    @Test void smtpFailureIsRecordedAndIssuedTokenIsInvalidated() throws Exception {
        SMTP.reject = true;
        try {
            assertThat(post("/auth/forgot-password",Map.of("email",email),null,null).statusCode()).isEqualTo(202);
            assertThat(recovery.dispatchOne()).isTrue();
            assertThat(db.sql("SELECT status FROM password_recovery_mail WHERE user_id=:id").param("id",user).query(String.class).single()).isEqualTo("FAILED");
            assertThat(db.sql("SELECT COUNT(*) FROM password_reset_tokens WHERE user_id=:id AND used_at IS NULL").param("id",user).query(Long.class).single()).isZero();
            login("Before-12345");
        } finally {SMTP.reject=false;}
    }
    @Test @EnabledIfSystemProperty(named="auth.recovery.browser",matches="true")
    void chromiumProductionFrontendAndLiveBackend() throws Exception {
        String token=requestToken();
        var process=new ProcessBuilder("node","scripts/auth-browser.cjs")
                .directory(new File("../boarding-house-frontend"));
        process.environment().put("AUTH_BROWSER_BACKEND", "http://127.0.0.1:"+port+"/api");
        process.environment().put("AUTH_BROWSER_EMAIL",email);
        process.environment().put("AUTH_BROWSER_RESET_TOKEN",token);
        process.redirectErrorStream(true);
        File log=new File("target/auth-browser.log");process.redirectOutput(log);
        var running=process.start();
        try {
            assertThat(running.waitFor(150,TimeUnit.SECONDS)).as("Browser timeout; see target/auth-browser.log").isTrue();
            assertThat(running.exitValue()).as("Browser results: "+java.nio.file.Files.readString(log.toPath())).isZero();
        } finally {running.destroyForcibly();}
    }
    @AfterAll void close() throws Exception {SMTP.close();}

    static final class SmtpInbox implements AutoCloseable {
        final ServerSocket server; final List<String> messages=new CopyOnWriteArrayList<>();
        volatile boolean reject;
        SmtpInbox() {
            try {server=new ServerSocket(0,10,InetAddress.getLoopbackAddress());}
            catch(IOException error){throw new UncheckedIOException(error);}
            Thread.ofPlatform().daemon().start(()->{
                while(!server.isClosed())try(var socket=server.accept()){
                    socket.setSoTimeout(10000);var reader=new BufferedReader(new InputStreamReader(socket.getInputStream(),StandardCharsets.UTF_8));
                    var writer=new PrintWriter(new OutputStreamWriter(socket.getOutputStream(),StandardCharsets.UTF_8),true);
                    send(writer,"220 local-test ESMTP");String line;
                    while((line=reader.readLine())!=null){
                        String command=line.toUpperCase(Locale.ROOT);
                        if(command.startsWith("EHLO")||command.startsWith("HELO"))send(writer,"250 local-test");
                        else if(command.startsWith("MAIL FROM") && reject)send(writer,"550 synthetic test rejection");
                        else if(command.startsWith("DATA")){
                            send(writer,"354 End with dot");var data=new StringBuilder();
                            while((line=reader.readLine())!=null&&!line.equals("."))data.append(line.startsWith("..")?line.substring(1):line).append("\r\n");
                            var mime=new MimeMessage(Session.getInstance(new Properties()),new ByteArrayInputStream(data.toString().getBytes(StandardCharsets.UTF_8)));
                            messages.add(mime.getContent().toString()); send(writer,"250 accepted locally");
                        } else if(command.startsWith("QUIT")){send(writer,"221 bye");break;}
                        else send(writer,"250 OK");
                    }
                } catch(Exception error){if(!server.isClosed())throw new RuntimeException(error);}
            });
        }
        static void send(PrintWriter writer,String text){writer.print(text+"\r\n");writer.flush();}
        int port(){return server.getLocalPort();}
        public void close() throws IOException{server.close();}
    }
}
