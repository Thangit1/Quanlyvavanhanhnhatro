package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import javax.imageio.ImageIO;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

/** Own schema only, dedicated test MySQL 13319. Never reads .env or uses application connections. */
@EnabledIfSystemProperty(named="meter.evidence.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MeterEvidenceMysqlTest {
    JdbcClient db; TransactionTemplate tx,uploadTx; MeterEvidenceService evidence; RoomMeterService meters;
    RoomLifecycleGuard guard; AuthenticatedUser owner,otherOwner,manager,accountant;
    long property,otherProperty,legacyRoom,legacyMeter,legacyEvent;
    <T>T run(Supplier<T> call){return tx.execute(status->call.get());}
    long insert(String sql){var key=new GeneratedKeyHolder();db.sql(sql).update(key,"id");return key.getKey().longValue();}
    long user(String prefix){return insert("INSERT INTO users(email,password_hash,full_name) VALUES('"+prefix+"@test.invalid','test-only','Test')");}
    long room(long p){return insert("INSERT INTO rooms(property_id,code,name,monthly_rent) VALUES("+p+",'"+UUID.randomUUID().toString().substring(0,12)+"','Meter test',1000)");}
    long count(String table){return db.sql("SELECT COUNT(*) FROM "+table).query(Long.class).single();}
    @BeforeAll void setup(){
        String schema="meter_evidence_test_"+UUID.randomUUID().toString().replace("-","");String server="jdbc:mysql://127.0.0.1:13319/";
        JdbcClient.create(new DriverManagerDataSource(server+"?serverTimezone=UTC","root","")).sql("CREATE DATABASE "+schema+" CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci").update();
        var ds=new DriverManagerDataSource(server+schema+"?serverTimezone=UTC","root","");db=JdbcClient.create(ds);tx=new TransactionTemplate(new JdbcTransactionManager(ds));uploadTx=new TransactionTemplate(tx.getTransactionManager());uploadTx.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
        Flyway.configure().dataSource(ds).target("49").load().migrate();
        owner=new AuthenticatedUser(user("meter-owner"),"meter-owner@test.invalid",RoleCode.OWNER);
        otherOwner=new AuthenticatedUser(user("meter-foreign"),"meter-foreign@test.invalid",RoleCode.OWNER);
        manager=new AuthenticatedUser(user("meter-manager"),"meter-manager@test.invalid",RoleCode.MANAGER);
        accountant=new AuthenticatedUser(user("meter-accountant"),"meter-accountant@test.invalid",RoleCode.ACCOUNTANT);
        property=insert("INSERT INTO properties(owner_id,code,name,address) VALUES("+owner.id()+",'METER','Meter test','Test')");
        otherProperty=insert("INSERT INTO properties(owner_id,code,name,address) VALUES("+otherOwner.id()+",'FOREIGN','Foreign','Test')");
        legacyRoom=room(property);legacyMeter=insert("INSERT INTO utility_meters(room_id,meter_type,meter_code,current_reading) VALUES("+legacyRoom+",'ELECTRICITY','LEGACY',100)");
        legacyEvent=insert("INSERT INTO utility_meter_events(meter_id,old_code,new_code,old_reading,new_reading,reason,evidence_reference,actor_id) VALUES("+legacyMeter+",'INITIAL','LEGACY',0,100,'Legacy','Manual old record',"+owner.id()+")");
        var before=snapshot();Flyway.configure().dataSource(ds).target("50").load().migrate();assertThat(snapshot()).isEqualTo(before);
        guard=new RoomLifecycleGuard(db);meters=new RoomMeterService(db,guard);
        evidence=new MeterEvidenceService(new MeterEvidenceRepository(db),guard,new PropertyImageStorage(System.getProperty("qa.artifact.root","../target")+"/unused-validator"));
        assertThat(evidence.history(owner,legacyRoom,0).getFirst()).containsEntry("evidence_reference","Manual old record");
        assertThat((List<?>)evidence.history(owner,legacyRoom,0).getFirst().get("evidenceFiles")).isEmpty();
        System.out.println("V49 -> V50 isolated schema retained: "+schema+" on 13319");
    }
    Map<String,List<Map<String,Object>>> snapshot(){var result=new TreeMap<String,List<Map<String,Object>>>();for(String table:db.sql("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'").query(String.class).list())if(!Set.of("flyway_schema_history","meter_evidence_files","meter_evidence_counters").contains(table))result.put(table,db.sql("SELECT * FROM `"+table+"`").query().listOfRows());return result;}
    @Test void initialInstallationTracksEachTypeInBothOrdersWithoutReplacingOrConfirmingHandover(){
        for(var order:List.of(List.of("ELECTRICITY","WATER"),List.of("WATER","ELECTRICITY"))){
            long room=room(property);long invoices=count("invoices"),payments=count("payments");
            assertThat(meters.management(owner,room)).containsEntry("canInstall",true).containsEntry("installableTypes",List.of("ELECTRICITY","WATER"));
            long firstId=0;
            for(int i=0;i<2;i++){
                String type=order.get(i);var file=upload(room,type,"INITIAL","INSTALLATION");
                var request=new RoomMeterService.Install(type,"SEQUENTIAL-"+room+"-"+type,new BigDecimal("12.5"),file.code(),"Test physical installation");
                long id=((Number)run(()->meters.install(owner,room,request)).get("id")).longValue();if(i==0)firstId=id;
                var state=new RoomMeterService(db,new RoomLifecycleGuard(db)).management(owner,room);
                assertThat(state).containsEntry("canInstall",i==0).containsEntry("installableTypes",i==0?List.of(order.get(1)):List.of());
                assertThat(MeterEvidenceService.forEvent(db,eventFor(room))).hasSize(1);
                assertThat(db.sql("SELECT state FROM meter_evidence_files WHERE id=:id").param("id",file.id()).query(String.class).single()).isEqualTo("BOUND");
                assertThat(((Number)run(()->meters.install(owner,room,request)).get("id")).longValue()).isEqualTo(id);
                assertThatThrownBy(()->run(()->meters.install(owner,room,new RoomMeterService.Install(type,"DUPLICATE-"+room+type,BigDecimal.ZERO,"MANUAL","Do not replace")))).isInstanceOf(AuthException.class).hasMessageContaining("Đã có công tơ");
            }
            assertThat(db.sql("SELECT current_reading FROM utility_meters WHERE id=:id").param("id",firstId).query(BigDecimal.class).single()).isEqualByComparingTo("12.5");
            assertThat(db.sql("SELECT COUNT(*) FROM utility_meters WHERE room_id=:id").param("id",room).query(Long.class).single()).isEqualTo(2);
            assertThat(count("invoices")).isEqualTo(invoices);assertThat(count("payments")).isEqualTo(payments);
        }
    }
    @Test void missingTypeDoesNotOverrideOccupiedRoomOrManagerPermission(){
        long room=room(property);run(()->meters.install(owner,room,new RoomMeterService.Install("ELECTRICITY","BLOCKED-"+room,BigDecimal.ZERO,"MANUAL","Initial")));
        db.sql("UPDATE rooms SET status='OCCUPIED' WHERE id=:id").param("id",room).update();
        assertThat(meters.management(owner,room)).containsEntry("canInstall",false).containsEntry("installableTypes",List.of());
        assertThatThrownBy(()->run(()->meters.install(owner,room,new RoomMeterService.Install("WATER","BLOCKED-WATER-"+room,BigDecimal.ZERO,"MANUAL","Initial")))).isInstanceOf(AuthException.class);
        db.sql("UPDATE rooms SET status='VACANT' WHERE id=:id").param("id",room).update();
        assertThat(meters.management(owner,room)).containsEntry("installableTypes",List.of("WATER"));
        assertThat(meters.management(accountant,room)).containsEntry("canInstall",false);
    }
    /** Real browser + real MySQL/service, test-only HTTP bridge; no application login/session bypass. */
    @Test @EnabledIfSystemProperty(named="meters.browser",matches="true")
    void browserSequentialInstallAndReloadWithPersistedData() throws Exception {
        var current=new java.util.concurrent.atomic.AtomicLong(room(property));
        var mapper=tools.jackson.databind.json.JsonMapper.builder().build();
        var server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/",exchange->{
            try{
                Object result;
                switch(exchange.getRequestURI().getPath()){
                    case "/reset" -> {current.set(room(property));result=Map.of("ok",true);}
                    case "/state" -> result=Map.of("room",Map.of("id",9),"meters",db.sql("SELECT id,meter_type meterType,meter_code meterCode,current_reading currentReading,status FROM utility_meters WHERE room_id=:room ORDER BY id").param("room",current.get()).query().listOfRows(),"meterManagement",meters.management(owner,current.get()));
                    case "/install" -> {var body=mapper.readTree(exchange.getRequestBody().readAllBytes());result=run(()->meters.install(owner,current.get(),new RoomMeterService.Install(body.get("type").asString(),body.get("code").asString(),new BigDecimal(body.get("reading").asString()),body.get("reference").asString(),body.get("reason").asString())));}
                    default -> throw new IllegalArgumentException("Unknown test route");
                }
                byte[] bytes=mapper.writeValueAsBytes(result);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);
            }catch(Exception failure){byte[] bytes=failure.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);exchange.sendResponseHeaders(409,bytes.length);exchange.getResponseBody().write(bytes);}finally{exchange.close();}
        });
        server.start();
        Process process=null;
        try{
            var builder=new ProcessBuilder("node","scripts/room-meters-browser.test.cjs").directory(java.nio.file.Path.of("../boarding-house-frontend").toFile()).inheritIO();
            builder.environment().put("ROOM_METERS_LIVE_BRIDGE","http://127.0.0.1:"+server.getAddress().getPort());
            builder.environment().put("ROOM_METERS_BROWSER_PATH","C:/Program Files/Google/Chrome/Application/chrome.exe");
            process=builder.start();assertThat(process.waitFor(150,TimeUnit.SECONDS)).isTrue();assertThat(process.exitValue()).isZero();
            assertThat(db.sql("SELECT COUNT(*) FROM utility_meters WHERE room_id=:room").param("room",current.get()).query(Long.class).single()).isEqualTo(2);
        }finally{if(process!=null&&process.isAlive())process.destroyForcibly();server.stop(0);}
    }
    byte[] picture(String format){try{var out=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(4,3,BufferedImage.TYPE_INT_RGB),format,out);return out.toByteArray();}catch(Exception e){throw new IllegalStateException(e);}}
    MockMultipartFile image(){return new MockMultipartFile("file","meter.png","image/png",picture("png"));}
    MeterEvidenceService.Evidence upload(AuthenticatedUser p,long room,String type,String purpose,String stage,String key,MockMultipartFile file){return uploadTx.execute(status->{try{return evidence.upload(p,room,type,purpose,stage,key,file);}catch(java.io.IOException e){throw new IllegalStateException(e);}});}
    MeterEvidenceService.Evidence upload(long room,String type,String purpose,String stage){return upload(owner,room,type,purpose,stage,UUID.randomUUID().toString(),image());}
    long eventFor(long room){return db.sql("SELECT e.id FROM utility_meter_events e JOIN utility_meters m ON m.id=e.meter_id WHERE m.room_id=:room ORDER BY e.id DESC LIMIT 1").param("room",room).query(Long.class).single();}

    @Test void validFormatsPersistActualBytesAndKeepPhysicalCodeIndependent(){
        long room=room(property);
        for(String format:List.of("jpeg","png","webp")){
            byte[] bytes=format.equals("webp")?Base64.getDecoder().decode("UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoMAAgAAUAmJaACdLoB+AADsAD+7gpn/q0PlofLQ/hIf+dg2JdrwAAA"):picture(format);
            var file=upload(owner,room,"ELECTRICITY","INITIAL","INSTALLATION",UUID.randomUUID().toString(),new MockMultipartFile("file","photo."+format,"image/"+format,bytes));
            assertThat(file.code()).matches("MC-DIEN-[0-9]{8}-[0-9]{4}");
            assertThat(evidence.file(owner,file.id()).bytes()).isEqualTo(bytes);
        }
        assertThat(db.sql("SELECT COUNT(*) FROM utility_meters WHERE room_id=:id").param("id",room).query(Long.class).single()).isZero();
        var bound=upload(room,"WATER","INITIAL","INSTALLATION");
        run(()->meters.install(owner,room,new RoomMeterService.Install("WATER","PHYSICAL-"+room,new BigDecimal("12.5"),bound.code(),"Physical installation")));
        assertThat(db.sql("SELECT meter_code FROM utility_meters WHERE room_id=:id").param("id",room).query(String.class).single()).isEqualTo("PHYSICAL-"+room);
        assertThat(evidence.file(owner,bound.id()).bytes()).isEqualTo(picture("png"));
        assertThat((List<?>)evidence.history(owner,room,0).getFirst().get("evidenceFiles")).hasSize(1);
        assertThatThrownBy(()->run(()->{evidence.delete(owner,bound.id());return null;})).isInstanceOf(AuthException.class);
    }
    @Test void rejectsFakeCorruptMismatchedAndOversizeFilesBeforeIssuingCode(){
        long room=room(property);long before=count("meter_evidence_files");
        for(var file:List.of(new MockMultipartFile("file","fake.png","image/png","<html>fake</html>".getBytes()),new MockMultipartFile("file","bad.png","image/png",Arrays.copyOf(picture("png"),12)),new MockMultipartFile("file","bad.jpg","image/jpeg",picture("png")),new MockMultipartFile("file","bad.gif","image/png",picture("png")),new MockMultipartFile("file","big.png","image/png",new byte[5*1024*1024+1])))
            assertThatThrownBy(()->upload(owner,room,"WATER","INITIAL","INSTALLATION",UUID.randomUUID().toString(),file)).isInstanceOf(AuthException.class);
        assertThat(count("meter_evidence_files")).isEqualTo(before);
    }
    @Test void pendingReplaceDeleteAndExpiryNeverTouchBoundHistory(){
        long room=room(property);var old=upload(room,"WATER","INITIAL","INSTALLATION");var replacement=upload(room,"WATER","INITIAL","INSTALLATION");
        run(()->{evidence.delete(owner,old.id());return null;});assertThatThrownBy(()->evidence.file(owner,old.id())).isInstanceOf(AuthException.class);
        run(()->{evidence.delete(owner,old.id());return null;}); // Lost DELETE response can safely be retried.
        assertThat(db.sql("SELECT file_content IS NULL FROM meter_evidence_files WHERE id=:id").param("id",old.id()).query(Boolean.class).single()).isTrue();
        run(()->meters.install(owner,room,new RoomMeterService.Install("WATER","BOUND-"+room,BigDecimal.ZERO,replacement.code(),"Install")));
        var unused=upload(room,"ELECTRICITY","INITIAL","INSTALLATION");
        db.sql("UPDATE meter_evidence_files SET expires_at=DATE_SUB(NOW(6),INTERVAL 1 HOUR) WHERE id IN (:a,:b)").param("a",replacement.id()).param("b",unused.id()).update();
        run(()->evidence.cleanup());assertThatThrownBy(()->evidence.file(owner,unused.id())).isInstanceOf(AuthException.class);
        assertThat(evidence.file(owner,replacement.id()).bytes()).isNotEmpty();
        assertThat(db.sql("SELECT state FROM meter_evidence_files WHERE id=:id").param("id",unused.id()).query(String.class).single()).isEqualTo("EXPIRED");
    }
    @Test void permissionsAndCrossRoomTypeOrPurposeCannotBeBypassed(){
        long room=room(property);var file=upload(room,"ELECTRICITY","INITIAL","INSTALLATION");
        assertThatThrownBy(()->evidence.file(otherOwner,file.id())).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->evidence.file(accountant,file.id())).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->upload(otherOwner,room,"ELECTRICITY","INITIAL","INSTALLATION","denied",image())).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->upload(manager,room,"ELECTRICITY","INITIAL","INSTALLATION","manager-denied",image())).isInstanceOf(AuthException.class);
        db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:p,:m)").param("p",property).param("m",manager.id()).update();
        assertThatThrownBy(()->upload(manager,room,"ELECTRICITY","INITIAL","INSTALLATION","manager-no-cap",image())).isInstanceOf(AuthException.class);
        db.sql("INSERT INTO manager_property_capabilities(property_id,manager_id,capability,granted_by) VALUES(:p,:m,'CONTRACT_APPROVE',:owner)").param("p",property).param("m",manager.id()).param("owner",owner.id()).update();
        var mgr=upload(manager,room,"WATER","INITIAL","INSTALLATION","manager-allowed",image());assertThat(mgr.code()).startsWith("MC-NUOC-");
        assertThatThrownBy(()->evidence.file(owner,mgr.id())).isInstanceOf(AuthException.class); // Pending belongs to uploader.
        long wrongRoom=room(property);long events=count("utility_meter_events");
        assertThatThrownBy(()->run(()->meters.install(owner,wrongRoom,new RoomMeterService.Install("ELECTRICITY","WRONG-"+wrongRoom,BigDecimal.ZERO,file.code(),"Wrong room")))).isInstanceOf(AuthException.class);
        assertThat(count("utility_meter_events")).isEqualTo(events);
        assertThat(db.sql("SELECT COUNT(*) FROM utility_meters WHERE room_id=:id").param("id",wrongRoom).query(Long.class).single()).isZero();
        assertThatThrownBy(()->run(()->meters.install(owner,room,new RoomMeterService.Install("WATER","WRONG-TYPE-"+room,BigDecimal.ZERO,file.code(),"Wrong type")))).isInstanceOf(AuthException.class);
    }
    @Test void simultaneousCodesAcrossOwnersAndRetriesStayUnique() throws Exception {
        var tasks=new ArrayList<Callable<MeterEvidenceService.Evidence>>();
        for(int i=0;i<12;i++){boolean other=i%2==1;long room=room(other?otherProperty:property);AuthenticatedUser actor=other?otherOwner:owner;tasks.add(()->upload(actor,room,"ELECTRICITY","INITIAL","INSTALLATION",UUID.randomUUID().toString(),image()));}
        try(var pool=Executors.newFixedThreadPool(4)){var results=pool.invokeAll(tasks);var codes=new HashSet<String>();for(var result:results)assertThat(codes.add(result.get().code())).isTrue();assertThat(codes).hasSize(12);}
        long room=room(property);String key=UUID.randomUUID().toString();var first=upload(owner,room,"WATER","INITIAL","INSTALLATION",key,image());var again=upload(owner,room,"WATER","INITIAL","INSTALLATION",key,image());assertThat(again.id()).isEqualTo(first.id());assertThat(again.code()).isEqualTo(first.code());
        assertThatThrownBy(()->upload(owner,room,"ELECTRICITY","INITIAL","INSTALLATION",key,image())).isInstanceOf(AuthException.class);
        long retryRoom=room(property);String parallelKey=UUID.randomUUID().toString();
        try(var pool=Executors.newFixedThreadPool(4)){
            var retries=new ArrayList<Callable<MeterEvidenceService.Evidence>>();for(int i=0;i<4;i++)retries.add(()->upload(owner,retryRoom,"WATER","INITIAL","INSTALLATION",parallelKey,image()));
            var ids=new HashSet<Long>();for(var result:pool.invokeAll(retries))ids.add(result.get().id());assertThat(ids).hasSize(1);
        }
    }
    @Test void vietnamDayAndExhaustionNeverWrap(){
        try{
            ReflectionTestUtils.setField(BusinessTime.class,"clock",Clock.fixed(Instant.parse("2039-07-01T18:00:00Z"),ZoneOffset.UTC));
            long room=room(property);var file=upload(room,"WATER","INITIAL","INSTALLATION");assertThat(file.code()).startsWith("MC-NUOC-20390702-");
            db.sql("UPDATE meter_evidence_counters SET last_number=9999 WHERE code_date='2039-07-02' AND meter_type='WATER'").update();
            assertThatThrownBy(()->upload(room,"WATER","INITIAL","INSTALLATION")).isInstanceOf(AuthException.class).extracting(e->((AuthException)e).code()).isEqualTo("METER_EVIDENCE_CODES_EXHAUSTED");
            assertThat(db.sql("SELECT last_number FROM meter_evidence_counters WHERE code_date='2039-07-02' AND meter_type='WATER'").query(Integer.class).single()).isEqualTo(9999);
        }finally{ReflectionTestUtils.setField(BusinessTime.class,"clock",Clock.system(BusinessTime.ZONE));}
    }
    @Test void installRollbackAndManualCompatibilityPreserveOldHistory(){
        long room=room(property);var file=upload(room,"ELECTRICITY","INITIAL","INSTALLATION");long eventCount=count("utility_meter_events");
        assertThatThrownBy(()->run(()->{meters.install(owner,room,new RoomMeterService.Install("ELECTRICITY","ROLLBACK-"+room,BigDecimal.ZERO,file.code(),"Install"));throw new IllegalStateException("Force rollback after binding");})).isInstanceOf(IllegalStateException.class);
        assertThat(count("utility_meter_events")).isEqualTo(eventCount);assertThat(db.sql("SELECT state FROM meter_evidence_files WHERE id=:id").param("id",file.id()).query(String.class).single()).isEqualTo("PENDING");
        var foreign=upload(room(property),"ELECTRICITY","INITIAL","INSTALLATION");
        assertThatThrownBy(()->run(()->meters.install(owner,room,new RoomMeterService.Install("ELECTRICITY","PARTIAL-"+room,BigDecimal.ZERO,file.code()+", "+foreign.code(),"Second attachment invalid")))).isInstanceOf(AuthException.class);
        assertThat(db.sql("SELECT state FROM meter_evidence_files WHERE id=:id").param("id",file.id()).query(String.class).single()).isEqualTo("PENDING");
        assertThat(count("utility_meter_events")).isEqualTo(eventCount);
        run(()->meters.install(owner,room,new RoomMeterService.Install("ELECTRICITY","MANUAL-"+room,BigDecimal.ZERO,"MANUAL-RECORD","Physical record")));
        assertThat(MeterEvidenceService.forEvent(db,eventFor(room))).isEmpty();
        assertThat(db.sql("SELECT evidence_reference FROM utility_meter_events WHERE id=:id").param("id",legacyEvent).query(String.class).single()).isEqualTo("Manual old record");
    }
    @Test void oldCancelledMetadataIsPurgedWithoutReusingCodesOrDeletingBoundFiles(){
        long room=room(property);var discarded=upload(room,"WATER","INITIAL","INSTALLATION");run(()->{evidence.delete(owner,discarded.id());return null;});
        var bound=upload(room,"WATER","INITIAL","INSTALLATION");run(()->meters.install(owner,room,new RoomMeterService.Install("WATER","KEEP-"+room,BigDecimal.ZERO,bound.code(),"Install")));
        db.sql("UPDATE meter_evidence_files SET uploaded_at=DATE_SUB(NOW(6),INTERVAL 8 DAY) WHERE id IN (:a,:b)").param("a",discarded.id()).param("b",bound.id()).update();
        run(()->evidence.cleanup());assertThat(db.sql("SELECT COUNT(*) FROM meter_evidence_files WHERE id=:id").param("id",discarded.id()).query(Long.class).single()).isZero();
        assertThat(evidence.file(owner,bound.id()).bytes()).isNotEmpty();
        var next=upload(room,"WATER","INITIAL","INSTALLATION");assertThat(Integer.parseInt(next.code().substring(next.code().length()-4))).isGreaterThan(Integer.parseInt(bound.code().substring(bound.code().length()-4)));
    }
    @Test void replacementPicturesKeepSegmentCalculationsAndOnboardingPicturesBind(){
        for(String type:List.of("ELECTRICITY","WATER")){
        long room=room(property);run(()->meters.install(owner,room,new RoomMeterService.Install(type,"OLD-"+room,new BigDecimal("100"),"MANUAL","Install")));
        long meter=db.sql("SELECT id FROM utility_meters WHERE room_id=:room").param("room",room).query(Long.class).single();
        long contract=insert("INSERT INTO contracts(room_id,tenant_id,code,start_date,end_date,deposit_amount,status) VALUES("+room+","+owner.id()+",'CONTRACT-"+room+"',CURRENT_DATE,DATE_ADD(CURRENT_DATE,INTERVAL 1 YEAR),0,'ACTIVE')");
        long checkin=insert("INSERT INTO rental_checkins(contract_id,scheduled_date,status) VALUES("+contract+",CURRENT_DATE,'COMPLETED')");
        db.sql("INSERT INTO contract_meter_baselines(contract_id,meter_type,checkin_id,meter_id,meter_code,reading,recorded_by) VALUES(:c,:type,:ci,:m,'OLD',100,:actor)").param("c",contract).param("type",type).param("ci",checkin).param("m",meter).param("actor",owner.id()).update();
        var removed=upload(room,type,"REPLACEMENT","REMOVAL");var installed=upload(room,type,"REPLACEMENT","INSTALLATION");
        var billing=new MonthlyBillingService(db);LocalDate period=BusinessTime.today().withDayOfMonth(1);long invoices=count("invoices"),payments=count("payments");
        run(()->{billing.replace(owner,contract,new MonthlyBillingService.Replacement(period,0L,type,"NEW-"+room,new BigDecimal("150"),BigDecimal.ZERO,removed.code()+", "+installed.code(),"Physical removal and installation"));return null;});
        assertThat(MeterEvidenceService.forEvent(db,eventFor(room))).hasSize(2);
        var context=db.sql("SELECT * FROM contracts WHERE id=:id").param("id",contract).query().singleRow();
        BigDecimal used=ReflectionTestUtils.invokeMethod(billing,"consumption",context,period,type,new BigDecimal("100"),new BigDecimal("20"));assertThat(used).isEqualByComparingTo("70");
        assertThat(count("invoices")).isEqualTo(invoices);assertThat(count("payments")).isEqualTo(payments);
        long beforeEvents=count("utility_meter_events");var wrong=upload(room,type.equals("ELECTRICITY")?"WATER":"ELECTRICITY","REPLACEMENT","INSTALLATION");
        assertThatThrownBy(()->run(()->{billing.replace(owner,contract,new MonthlyBillingService.Replacement(period,0L,type,"BAD-"+room,new BigDecimal("10"),BigDecimal.ZERO,wrong.code(),"Invalid reading"));return null;})).isInstanceOf(AuthException.class);
        assertThat(count("utility_meter_events")).isEqualTo(beforeEvents);
        db.sql("UPDATE contracts SET status='PENDING_CONFIRMATION' WHERE id=:id").param("id",contract).update();
        var beforeCheckin=upload(room,type,"ONBOARDING","INSTALLATION");
        var accounting=new AccountantPortalRepository(db);var onboarding=new ContractOnboardingService(db,guard,accounting);
        run(()->{onboarding.replaceMeter(owner,contract,new ContractOnboardingService.MeterReplacement(meter,"CHECKIN-"+room,BigDecimal.ZERO,"Checked before checkin",beforeCheckin.code()));return null;});
        assertThat(MeterEvidenceService.forEvent(db,eventFor(room))).hasSize(1);
        }
    }
}
