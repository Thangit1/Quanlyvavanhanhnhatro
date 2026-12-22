package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;

import com.thangit.boardinghouse.domain.auth.Role;
import com.thangit.boardinghouse.domain.auth.User;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import javax.sql.DataSource;
import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.*;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Real commits with the same schema/table/column privilege shape as production Maintenance.
 * Creates a new synthetic schema/account only; never reads production credentials or uses 3306. */
@EnabledIfSystemProperty(named="maintenance.auth.mysql",matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
    "app.scheduling.enabled=false","app.billing.cron=-","app.security.recovery.enabled=false",
    "app.mail.business-delivery-enabled=false","app.ai.provider=none",
    "app.security.jwt.secret=maintenance-auth-synthetic-only-abcdefghijklmnopqrstuvwxyz0123456789",
    "app.security.cookie.secure=true","app.security.cookie.same-site=Lax",
    "app.security.login.max-attempts=3","app.security.login.rate-limit-max=1000",
    "app.cors.allowed-origins=http://localhost:13056","spring.mail.host=127.0.0.1","spring.mail.port=1"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
public class MaintenanceLoginMysqlTest {
    static final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
    static final Map<Integer,String> ROLES=Map.of(1,"OWNER",2,"MANAGER",3,"ACCOUNTANT",5,"TENANT",6,"TECHNICIAN");
    static final String APP="v56auth_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
    static final String APP_PASSWORD=UUID.randomUUID().toString()+UUID.randomUUID();
    static final String PASSWORD="Maintenance-Synthetic-123!";
    static String schema;
    static final List<String> evidence=new CopyOnWriteArrayList<>();

    public static class SqlCapture implements StatementInspector {
        public SqlCapture() {}
        static final Queue<String> updates=new ConcurrentLinkedQueue<>();
        @Override public String inspect(String sql){
            String normalized=sql.replace("`","").toLowerCase(Locale.ROOT);
            if(normalized.startsWith("update users set "))updates.add(normalized);
            return sql;
        }
    }

    @DynamicPropertySource static void database(DynamicPropertyRegistry r)throws Exception {
        f.setup("v56_maintenance_auth_",null);
        schema=f.db.sql("SELECT DATABASE()").query(String.class).single();
        if(Integer.getInteger("prompt03.mysql.port",0)==3306||!schema.startsWith("v56_maintenance_auth_"))throw new IllegalStateException("Synthetic database required");
        for(var entry:ROLES.entrySet())f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code=:role").param("id",entry.getKey()).param("role",entry.getValue()).update();
        f.db.sql("CREATE USER '"+APP+"'@'localhost' IDENTIFIED BY :password").param("password",APP_PASSWORD).update();
        maintenanceGrants();
        r.add("spring.datasource.url",f.dataSource::getUrl);r.add("spring.datasource.username",()->APP);r.add("spring.datasource.password",()->APP_PASSWORD);
        r.add("spring.flyway.url",f.dataSource::getUrl);r.add("spring.flyway.user",f.dataSource::getUsername);r.add("spring.flyway.password",f.dataSource::getPassword);
        r.add("spring.jpa.properties.hibernate.session_factory.statement_inspector",()->SqlCapture.class.getName());
    }
    static void maintenanceGrants(){
        String principal="'"+APP+"'@'localhost'";
        f.db.sql("REVOKE ALL PRIVILEGES,GRANT OPTION FROM "+principal).update();
        f.db.sql("GRANT SELECT ON "+schema+".* TO "+principal).update();
        f.db.sql("GRANT INSERT,UPDATE ON "+schema+".refresh_tokens TO "+principal).update();
        f.db.sql("GRANT INSERT ON "+schema+".security_audit_logs TO "+principal).update();
        f.db.sql("GRANT UPDATE(last_login_at,failed_login_attempts,locked_until,updated_at) ON "+schema+".users TO "+principal).update();
    }
    @Autowired EntityManagerFactory entities;
    @Autowired DataSource dataSource;
    @Autowired JsonMapper json;
    @LocalServerPort int port;
    final HttpClient http=HttpClient.newHttpClient();
    final BCryptPasswordEncoder encoder=new BCryptPasswordEncoder(4);
    void evict(){if(dataSource instanceof HikariDataSource pool)pool.getHikariPoolMXBean().softEvictConnections();}
    void normal(){f.db.sql("GRANT ALL PRIVILEGES ON "+schema+".* TO '"+APP+"'@'localhost'").update();evict();}
    @BeforeEach void reset(){
        maintenanceGrants();evict();
        f.db.sql("UPDATE users SET password_hash=:hash,status='ACTIVE',must_change_password=FALSE,initial_password_expires_at=NULL,failed_login_attempts=0,locked_until=NULL,last_login_at=NULL WHERE id BETWEEN 1 AND 6").param("hash",encoder.encode(PASSWORD)).update();
        SqlCapture.updates.clear();
    }
    HttpResponse<String> post(String path,Map<String,?> payload,String cookie,String bearer)throws Exception{
        var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api"+path)).header("Content-Type","application/json").header("Origin","http://localhost:13056").header("X-Auth-Request","1");
        if(cookie!=null)b.header("Cookie",cookie);if(bearer!=null)b.header("Authorization","Bearer "+bearer);
        return http.send(b.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> login(int id,String password)throws Exception{return post("/auth/login",Map.of("email","p03-"+id+"@test.invalid","password",password,"requestedRole",ROLES.getOrDefault(id,"OWNER")),null,null);}
    String token(HttpResponse<String> response){return json.readTree(response.body()).path("data").path("accessToken").asText();}
    String cookie(HttpResponse<String> response){return response.headers().firstValue("set-cookie").orElseThrow().split(";",2)[0];}
    int me(String token)throws Exception{return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/auth/me")).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.discarding()).statusCode();}
    String immutableUser(int id){return f.db.sql("SELECT SHA2(CONCAT_WS('|',email,password_hash,full_name,COALESCE(avatar_url,''),COALESCE(phone,''),status,security_version,must_change_password,COALESCE(initial_password_expires_at,''),COALESCE(password_changed_at,'')),256) FROM users WHERE id=:id").param("id",id).query(String.class).single();}
    void metadataSqlOnly(){
        assertThat(SqlCapture.updates).isNotEmpty();
        for(String sql:SqlCapture.updates){
            String set=sql.substring(sql.indexOf(" set ")+5,sql.indexOf(" where "));
            for(String assignment:set.split(","))assertThat(assignment.trim().split("=")[0]).isIn("last_login_at","failed_login_attempts","locked_until","updated_at");
            evidence.add(sql);
        }
    }
    void roleLogin(int id)throws Exception{
        String before=immutableUser(id);var r=login(id,PASSWORD);
        assertThat(r.statusCode()).as("HTTP result after transaction commit").isEqualTo(200);
        assertThat(json.readTree(r.body()).path("data").path("user").path("activeRole").asText()).isEqualTo(ROLES.get(id));
        String header=r.headers().firstValue("set-cookie").orElseThrow();assertThat(header).contains("Secure","HttpOnly","SameSite=Lax");
        assertThat(me(token(r))).isEqualTo(200);
        assertThat(f.db.sql("SELECT last_login_at IS NOT NULL AND failed_login_attempts=0 AND locked_until IS NULL FROM users WHERE id=:id").param("id",id).query(Boolean.class).single()).isTrue();
        assertThat(immutableUser(id)).isEqualTo(before);metadataSqlOnly();
    }
    @Test void ownerNewLoginReallyCommits()throws Exception{roleLogin(1);}
    @Test void managerNewLoginReallyCommits()throws Exception{roleLogin(2);}
    @Test void accountantNewLoginReallyCommits()throws Exception{roleLogin(3);}
    @Test void technicianNewLoginReallyCommits()throws Exception{roleLogin(6);}
    @Test void tenantNewLoginReallyCommits()throws Exception{roleLogin(5);}

    @Test void refreshLogoutAndSessionRevocationKeepSecureCookies()throws Exception{
        var first=login(5,PASSWORD);assertThat(first.statusCode()).isEqualTo(200);
        var next=post("/auth/refresh",Map.of(),cookie(first),null);assertThat(next.statusCode()).isEqualTo(200);assertThat(me(token(next))).isEqualTo(200);
        var logout=post("/auth/logout",Map.of(),cookie(next),token(next));assertThat(logout.statusCode()).isEqualTo(200);
        assertThat(post("/auth/refresh",Map.of(),cookie(next),null).statusCode()).isEqualTo(401);
        assertThat(me(token(next))).isEqualTo(401);metadataSqlOnly();
    }
    @Test void badPasswordsPersistCounterLockAndSuccessfulLoginClearsExpiredLock()throws Exception{
        for(int i=1;i<=3;i++){assertThat(login(1,"Wrong-Synthetic-123!").statusCode()).isEqualTo(401);assertThat(f.db.sql("SELECT failed_login_attempts FROM users WHERE id=1").query(Integer.class).single()).isEqualTo(i);}
        assertThat(login(1,PASSWORD).statusCode()).isEqualTo(423);
        assertThat(f.db.sql("SELECT locked_until IS NOT NULL FROM users WHERE id=1").query(Boolean.class).single()).isTrue();
        f.db.sql("UPDATE users SET locked_until=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE id=1").update();
        assertThat(login(1,PASSWORD).statusCode()).isEqualTo(200);
        assertThat(f.db.sql("SELECT failed_login_attempts=0 AND locked_until IS NULL AND last_login_at IS NOT NULL FROM users WHERE id=1").query(Boolean.class).single()).isTrue();metadataSqlOnly();
    }
    void entityTransaction(long id,Consumer<User> action){
        EntityManager em=entities.createEntityManager();try{em.getTransaction().begin();action.accept(em.find(User.class,id));em.flush();em.getTransaction().commit();}finally{if(em.getTransaction().isActive())em.getTransaction().rollback();em.close();}
    }
    @Test void maintenanceStillRejectsRealProfilePasswordRoleAndBusinessChanges(){
        String before=immutableUser(1);long roles=f.db.sql("SELECT COUNT(*) FROM user_roles WHERE user_id=1").query(Long.class).single();
        assertThatThrownBy(()->entityTransaction(1,u->ReflectionTestUtils.setField(u,"avatarUrl","/synthetic-avatar.png"))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->entityTransaction(1,u->u.changePassword(encoder.encode("Changed-Synthetic-123!")))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->entityTransaction(1,u->u.getRoles().clear())).isInstanceOf(RuntimeException.class);
        assertThat(immutableUser(1)).isEqualTo(before);assertThat(f.db.sql("SELECT COUNT(*) FROM user_roles WHERE user_id=1").query(Long.class).single()).isEqualTo(roles);
        var limited=org.springframework.jdbc.core.simple.JdbcClient.create(dataSource);
        assertThatThrownBy(()->limited.sql("UPDATE invoices SET id=id WHERE 1=0").update()).isInstanceOf(org.springframework.dao.DataAccessException.class);
        assertThatThrownBy(()->limited.sql("INSERT INTO maintenance_requests(id) SELECT 1 WHERE 1=0").update()).isInstanceOf(org.springframework.dao.DataAccessException.class);
    }
    @Test void normalUserProfilePasswordAndRoleUpdatesStillCommit(){
        normal();String changed="Changed-Synthetic-123!";
        entityTransaction(4,u->{ReflectionTestUtils.setField(u,"fullName","Synthetic Normal Profile");ReflectionTestUtils.setField(u,"avatarUrl","/synthetic-avatar.png");u.changePassword(encoder.encode(changed));});
        assertThat(f.db.sql("SELECT full_name FROM users WHERE id=4").query(String.class).single()).isEqualTo("Synthetic Normal Profile");
        assertThat(encoder.matches(changed,f.db.sql("SELECT password_hash FROM users WHERE id=4").query(String.class).single())).isTrue();
        EntityManager em=entities.createEntityManager();try{em.getTransaction().begin();em.find(User.class,4L).getRoles().add(em.createQuery("select r from Role r where r.code='OWNER'",Role.class).getSingleResult());em.flush();em.getTransaction().commit();}finally{if(em.getTransaction().isActive())em.getTransaction().rollback();em.close();}
        assertThat(f.db.sql("SELECT COUNT(*) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=4 AND r.code='OWNER'").query(Long.class).single()).isEqualTo(1);
    }
    @Test void distinctConcurrentChangesDoNotOverwriteProfileAndAuthenticationStillLocksRows()throws Exception{
        normal();EntityManager a=entities.createEntityManager(),b=entities.createEntityManager();
        try{a.getTransaction().begin();b.getTransaction().begin();User auth=a.find(User.class,1L),profile=b.find(User.class,1L);auth.registerSuccessfulLogin(Instant.now());ReflectionTestUtils.setField(profile,"avatarUrl","/concurrent-synthetic.png");b.getTransaction().commit();a.getTransaction().commit();}finally{for(var em:List.of(a,b)){if(em.getTransaction().isActive())em.getTransaction().rollback();em.close();}}
        assertThat(f.db.sql("SELECT avatar_url FROM users WHERE id=1").query(String.class).single()).isEqualTo("/concurrent-synthetic.png");
        assertThat(Arrays.stream(User.class.getDeclaredFields()).noneMatch(x->x.isAnnotationPresent(jakarta.persistence.Version.class))).isTrue();
        maintenanceGrants();evict();SqlCapture.updates.clear();
        ExecutorService pool=Executors.newFixedThreadPool(6);try{List<Future<Integer>> results=new ArrayList<>();for(int i=0;i<6;i++)results.add(pool.submit(()->login(1,"Wrong-Synthetic-123!").statusCode()));List<Integer> statuses=new ArrayList<>();for(var r:results)statuses.add(r.get(20,TimeUnit.SECONDS));assertThat(statuses).containsOnly(401,423);assertThat(statuses.stream().filter(x->x==401).count()).isEqualTo(3);}finally{pool.shutdownNow();}
        assertThat(f.db.sql("SELECT failed_login_attempts FROM users WHERE id=1").query(Integer.class).single()).isEqualTo(3);metadataSqlOnly();
    }
    @AfterAll void retainEvidence()throws Exception{
        maintenanceGrants();evict();String root=System.getProperty("qa.artifact.root","");if(!root.isBlank()){
            Path folder=Path.of(root).toAbsolutePath().normalize();if(!folder.startsWith(Path.of("D:/DATN/test-data/artifacts/preventive-maintenance")))throw new IllegalArgumentException("Task evidence path required");
            Files.writeString(folder.resolve("maintenance-auth-sql.json"),new JsonMapper().writeValueAsString(Map.of("schema",schema,"port",Integer.getInteger("prompt03.mysql.port"),"sql",evidence,"valuesLogged",false,"noJpaVersionAdded",true,"originalPessimisticAuthenticationLockPreserved",true)));
        }
    }
}
