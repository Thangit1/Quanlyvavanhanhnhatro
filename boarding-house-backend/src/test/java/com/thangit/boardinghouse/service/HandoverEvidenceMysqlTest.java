package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.*;
import com.thangit.boardinghouse.service.ContractOnboardingService.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

@EnabledIfSystemProperty(named="handover.evidence.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class HandoverEvidenceMysqlTest {
    final ContractOnboardingMysqlTest b=new ContractOnboardingMysqlTest();
    final DepositLedgerMysqlTest f=b.f;
    HandoverEvidenceService evidence;HandoverEvidenceRepository repo;
    @BeforeAll void setup() throws Exception {
        int port=Integer.getInteger("prompt03.mysql.port",0);if(port!=13319)throw new IllegalArgumentException("Only isolated MySQL 13319 is allowed");
        f.setup("handover_evidence_test_","51");
        long ci=f.insert("INSERT INTO rental_checkins(contract_id,scheduled_date,status) VALUES("+f.legacyContract+",CURRENT_DATE,'READY')");
        long hv=f.insert("INSERT INTO handover_versions(checkin_id,version,content,content_hash,created_by) VALUES("+ci+",1,'Legacy immutable content','"+"a".repeat(64)+"',1)");
        var before=f.db.sql("SELECT id,checkin_id,version,content,content_hash,created_by,created_at FROM handover_versions WHERE id=:id").param("id",hv).query().singleRow();
        Flyway.configure().dataSource(f.dataSource).load().migrate();
        assertThat(f.db.sql("SELECT id,checkin_id,version,content,content_hash,created_by,created_at FROM handover_versions WHERE id=:id").param("id",hv).query().singleRow()).isEqualTo(before);
        assertThat(f.db.sql("SELECT COUNT(*) FROM handover_versions WHERE id=:id AND report_code IS NULL AND paper_reference IS NULL").param("id",hv).query(Long.class).single()).isOne();
        repo=new HandoverEvidenceRepository(f.db);evidence=new HandoverEvidenceService(repo,new RoomLifecycleGuard(f.db),new PropertyImageStorage(System.getProperty("qa.artifact.root","../target")+"/unused-validator"));
    }
    MockMultipartFile picture(String format) throws Exception {var out=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(4,3,BufferedImage.TYPE_INT_RGB),format,out);return new MockMultipartFile("file","room."+(format.equals("jpeg")?"jpg":format),"image/"+format,out.toByteArray());}
    HandoverEvidenceService.Evidence upload(long c) throws Exception {var file=picture("png");return f.inTx(()->evidence.upload(f.owner,c,f.key(),file));}
    Handover request(ContractOnboardingMysqlTest.Case a,List<Long> ids,String paper){long version=f.db.sql("SELECT version FROM rental_checkins WHERE id=:id").param("id",a.checkin()).query(Long.class).single();return new Handover(version,LocalDate.now(),BigDecimal.ZERO,BigDecimal.ZERO,1,paper,null,"Good","Inspected",true,null,ids);}
    Map<String,Object> doc(ContractOnboardingMysqlTest.Case a){return f.onboarding.handoverDocument(f.owner,a.contract(),f.db.sql("SELECT MAX(version) FROM handover_versions WHERE checkin_id=:id").param("id",a.checkin()).query(Long.class).single());}
    @Test void imagesBindAtomicallyAndTenantConfirmsBeforeActivation() throws Exception {
        var a=b.draft();f.ready(a.contract(),a.checkin());var first=upload(a.contract());var second=upload(a.contract());
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(first.id(),second.id()),"")));
        var d=doc(a);assertThat(d.get("code").toString()).matches("BBBG-[0-9]{8}-[0-9]{4,}");assertThat((List<?>)d.get("evidenceFiles")).hasSize(2);assertThat(d).containsEntry("current",true).containsEntry("integrityValid",true);
        assertThat(f.db.sql("SELECT status FROM contracts WHERE id=:id").param("id",a.contract()).query(String.class).single()).isEqualTo("PENDING_CONFIRMATION");
        f.error("HANDOVER_NOT_CONFIRMED",()->b.complete(a));
        f.run(()->f.onboarding.confirmHandover(f.tenant,a.contract(),new Confirmation(((Number)d.get("version")).longValue(),d.get("contentHash").toString())));
        f.run(()->f.lifecycle.completeCheckin(f.owner,a.checkin(),new com.thangit.boardinghouse.dto.request.lifecycle.RentalLifecycleRequests.CompleteCheckin(true,true,true,BigDecimal.ZERO,BigDecimal.ZERO,1,"Actually received",((Number)d.get("version")).longValue())));assertThat(f.db.sql("SELECT status FROM contracts WHERE id=:id").param("id",a.contract()).query(String.class).single()).isEqualTo("ACTIVE");
        assertThat(evidence.file(f.tenant,first.id()).bytes()).isNotEmpty();assertThat(doc(a)).containsEntry("current",true);
    }
    @Test void changedPicturesKeepOldVersionsAndIdempotentSaveAllocatesNoExtraCode() throws Exception {
        var a=b.draft();var image=upload(a.contract());var r=request(a,List.of(image.id()),"");f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),r));var old=doc(a);
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")));assertThat(doc(a).get("id")).isEqualTo(old.get("id"));
        var added=upload(a.contract());f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id(),added.id()),"")));
        assertThat(doc(a).get("code")).isNotEqualTo(old.get("code"));assertThat((List<?>)f.onboarding.handoverDocument(f.tenant,a.contract(),((Number)old.get("version")).longValue()).get("evidenceFiles")).hasSize(1);
        assertThatThrownBy(()->f.run(()->evidence.delete(f.owner,image.id()))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.error("HANDOVER_VERSION_CONFLICT",()->f.run(()->f.onboarding.confirmHandover(f.tenant,a.contract(),new Confirmation(((Number)old.get("version")).longValue(),old.get("contentHash").toString()))));
    }
    @Test void rollbackRestoresReportCounterSnapshotConfirmationAndPendingFiles() throws Exception {
        var a=b.draft();var image=upload(a.contract());long reports=f.db.sql("SELECT COUNT(*) FROM handover_versions").query(Long.class).single();
        var counters=f.db.sql("SELECT * FROM handover_code_counters WHERE code_kind='REPORT' ORDER BY code_date").query().listOfRows();long confirmations=f.db.sql("SELECT COUNT(*) FROM rental_confirmations").query(Long.class).single();
        f.db.sql("CREATE TRIGGER fail_handover_attach BEFORE INSERT ON handover_version_evidence FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='isolated rollback test'").update();
        try {assertThatThrownBy(()->f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")))).isInstanceOf(Exception.class);}
        finally {f.db.sql("DROP TRIGGER fail_handover_attach").update();}
        assertThat(f.db.sql("SELECT COUNT(*) FROM handover_versions").query(Long.class).single()).isEqualTo(reports);assertThat(repo.find(image.id(),false).orElseThrow().get("state")).isEqualTo("PENDING");
        assertThat(f.db.sql("SELECT version FROM rental_checkins WHERE id=:id").param("id",a.checkin()).query(Long.class).single()).isZero();
        assertThat(f.db.sql("SELECT * FROM handover_code_counters WHERE code_kind='REPORT' ORDER BY code_date").query().listOfRows()).isEqualTo(counters);assertThat(f.db.sql("SELECT COUNT(*) FROM rental_confirmations").query(Long.class).single()).isEqualTo(confirmations);
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")));assertThat(doc(a)).containsEntry("current",true);
        var nearExpiry=upload(a.contract());long versionId=((Number)doc(a).get("id")).longValue();
        f.error("HANDOVER_EVIDENCE_EXPIRED",()->f.run(()->{
            HandoverEvidenceService.prepare(f.db,f.owner,a.contract(),a.booking().room(),List.of(nearExpiry.id()));
            f.db.sql("UPDATE handover_evidence_files SET expires_at=DATE_SUB(NOW(6),INTERVAL 1 SECOND) WHERE id=:id").param("id",nearExpiry.id()).update();repo.bind(versionId,nearExpiry.id(),1);
        }));assertThat(repo.files(versionId)).hasSize(1);assertThat(repo.find(nearExpiry.id(),false).orElseThrow()).containsEntry("state","PENDING");
    }
    @Test void authorizationStagingAndCrossContractAreEnforced() throws Exception {
        var a=b.draft();var foreign=b.draft();var image=upload(a.contract());
        assertThatThrownBy(()->evidence.file(f.tenant,image.id())).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        var other=new AuthenticatedUser(6L,"other@test.invalid",RoleCode.OWNER);
        assertThatThrownBy(()->evidence.file(other,image.id())).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.error("HANDOVER_EVIDENCE_NOT_FOUND",()->f.run(()->f.onboarding.saveHandover(f.owner,foreign.contract(),request(foreign,List.of(image.id()),""))));
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")));
        assertThat(evidence.file(f.tenant,image.id()).bytes()).isNotEmpty();
        f.error("HANDOVER_EVIDENCE_NOT_FOUND",()->evidence.file(new AuthenticatedUser(6L,"other@test.invalid",RoleCode.TENANT),image.id()));
        f.error("HANDOVER_EVIDENCE_NOT_FOUND",()->evidence.file(f.accountant,image.id()));
        f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT 2,id FROM roles WHERE code='MANAGER'").update();
        var manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);var permissions=new PropertyAuthorization(f.db,new SecurityAudit(f.db));
        f.run(()->permissions.assignManager(f.owner,a.booking().property(),new PropertyAuthorization.ManagerAssignment(2L,Set.of(),"Read only")));
        var png=picture("png");f.error("PROPERTY_CAPABILITY_DENIED",()->f.run(()->evidence.upload(manager,a.contract(),f.key(),png)));
        f.run(()->permissions.assignManager(f.owner,a.booking().property(),new PropertyAuthorization.ManagerAssignment(2L,Set.of(PropertyAuthorization.Capability.CONTRACT_APPROVE),"Approval")));
        assertThat(f.inTx(()->evidence.upload(manager,a.contract(),f.key(),png)).id()).isPositive();
    }
    @Test void manualPaperAndScopedSearchRemainCompatible(){
        var a=b.draft();f.error("HANDOVER_EVIDENCE_REQUIRED",()->f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(),"   "))));
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of()," PAPER-ACTUAL ")));var d=doc(a);String code=d.get("code").toString();
        assertThat(evidence.search(f.owner,code.toLowerCase(Locale.ROOT),0)).extracting(r->((Number)r.get("contract_id")).longValue()).contains(a.contract());
        assertThat(evidence.search(f.tenant,a.booking().room()+"not-a-code",0)).isEmpty();
        assertThat(evidence.search(new AuthenticatedUser(6L,"other@test.invalid",RoleCode.TENANT),code,0)).isEmpty();
        assertThat(evidence.search(f.owner,"paper-actual",0)).isNotEmpty();
    }
    @Test void rejectsBadImagesAndEnforcesRetryExpiryAndDeletion() throws Exception {
        var a=b.draft();var valid=picture("jpeg");String key=f.key();var first=f.inTx(()->evidence.upload(f.owner,a.contract(),key,valid));assertThat(f.inTx(()->evidence.upload(f.owner,a.contract(),key,valid)).id()).isEqualTo(first.id());
        for(var bad:List.of(new MockMultipartFile("file","fake.png","image/png",new byte[]{1,2,3}),new MockMultipartFile("file","wrong.png","image/png",valid.getBytes()),new MockMultipartFile("file","large.png","image/png",new byte[5242881])))assertThatThrownBy(()->f.run(()->evidence.upload(f.owner,a.contract(),f.key(),bad))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.run(()->evidence.delete(f.owner,first.id()));assertThat(repo.find(first.id(),false).orElseThrow()).containsEntry("state","DELETED");
        var expired=upload(a.contract());f.db.sql("UPDATE handover_evidence_files SET expires_at=DATE_SUB(NOW(6),INTERVAL 1 HOUR) WHERE id=:id").param("id",expired.id()).update();f.run(()->evidence.cleanup());assertThat(repo.find(expired.id(),false).orElseThrow()).containsEntry("state","EXPIRED");
        f.error("HANDOVER_EVIDENCE_NOT_FOUND",()->evidence.file(f.owner,expired.id()));
    }
    @Test void webpOriginalBytesAreRetainedAndBoundCleanupDoesNotDeleteThem(){
        var a=b.draft();byte[] bytes=Base64.getDecoder().decode("UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoMAAgAAUAmJaACdLoB+AADsAD+7gpn/q0PlofLQ/hIf+dg2JdrwAAA");
        var file=new MockMultipartFile("file","room.webp","image/webp",bytes);var image=f.inTx(()->evidence.upload(f.owner,a.contract(),f.key(),file));
        f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")));
        f.db.sql("UPDATE handover_evidence_files SET expires_at=DATE_SUB(NOW(6),INTERVAL 1 HOUR) WHERE id=:id").param("id",image.id()).update();f.run(()->evidence.cleanup());
        assertThat(evidence.file(f.tenant,image.id()).bytes()).containsExactly(bytes);
    }
    @Test void concurrentCountersGrowPast9999AndUseVietnamDay() throws Exception {
        var day=LocalDate.of(2099,1,2);f.db.sql("INSERT INTO handover_code_counters VALUES(:day,'REPORT',9999)").param("day",day).update();
        var executor=Executors.newFixedThreadPool(8);try{List<Future<String>> tasks=new ArrayList<>();for(int i=0;i<16;i++)tasks.add(executor.submit(()->f.inTx(()->repo.reserve(day,"REPORT"))));Set<String> codes=new HashSet<>();for(var t:tasks)assertThat(codes.add(t.get(30,TimeUnit.SECONDS))).isTrue();assertThat(codes).hasSize(16).contains("BBBG-20990102-10000","BBBG-20990102-10015");}finally{executor.shutdownNow();}
        var a=b.draft();Object old=ReflectionTestUtils.getField(BusinessTime.class,"clock");try{ReflectionTestUtils.setField(BusinessTime.class,"clock",Clock.fixed(Instant.parse("2099-02-01T17:00:00Z"),ZoneOffset.UTC));assertThat(upload(a.contract()).code()).startsWith("ANH-BG-20990202-");}finally{ReflectionTestUtils.setField(BusinessTime.class,"clock",old);}
    }
    @Test void concurrentSuccessfulReportsAndUploadsHaveDifferentOfficialCodes() throws Exception {
        var cases=new ArrayList<ContractOnboardingMysqlTest.Case>();for(int i=0;i<8;i++)cases.add(b.draft());
        var executor=Executors.newFixedThreadPool(8);var gate=new CountDownLatch(1);
        try {
            List<Future<String>> tasks=new ArrayList<>();for(var a:cases)tasks.add(executor.submit(()->{gate.await();var image=upload(a.contract());f.run(()->f.onboarding.saveHandover(f.owner,a.contract(),request(a,List.of(image.id()),"")));return doc(a).get("code")+"/"+image.code();}));
            gate.countDown();Set<String> reports=new HashSet<>(),images=new HashSet<>();for(var t:tasks){String[] codes=t.get(45,TimeUnit.SECONDS).split("/");assertThat(reports.add(codes[0])).isTrue();assertThat(images.add(codes[1])).isTrue();}assertThat(reports).hasSize(8);assertThat(images).hasSize(8);
        } finally {executor.shutdownNow();}
    }
    @Test void largeImagePartsValidateWholeContentKeepRetryAndAreCleanedAfterSuccess() throws Exception {
        var a=b.draft();var picture=new BufferedImage(1280,1280,BufferedImage.TYPE_INT_RGB);var random=new Random(17);for(int y=0;y<1280;y++)for(int x=0;x<1280;x++)picture.setRGB(x,y,random.nextInt());
        var output=new ByteArrayOutputStream();ImageIO.write(picture,"png",output);byte[] bytes=output.toByteArray();assertThat(bytes.length).isBetween(4194305,5242880);
        String hash=HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));String key=f.key();int total=(bytes.length+1048575)/1048576;
        HandoverEvidenceService.PartResult result=null;
        for(int i=0;i<total;i++){final int index=i;var part=new MockMultipartFile("file","part.bin","application/octet-stream",Arrays.copyOfRange(bytes,i*1048576,Math.min(bytes.length,(i+1)*1048576)));result=f.inTx(()->{try{return evidence.uploadPart(f.owner,a.contract(),key,index,total,"room.png","image/png",hash,part);}catch(java.io.IOException e){throw new RuntimeException(e);}});if(i<total-1)assertThat(result.complete()).isFalse();}
        assertThat(result.complete()).isTrue();assertThat(evidence.file(f.owner,result.evidence().id()).bytes()).containsExactly(bytes);
        assertThat(f.db.sql("SELECT COUNT(*) FROM handover_upload_parts WHERE request_key=:key").param("key",key).query(Long.class).single()).isZero();
        var last=new MockMultipartFile("file","part.bin","application/octet-stream",new byte[]{1});var retry=f.inTx(()->{try{return evidence.uploadPart(f.owner,a.contract(),key,total-1,total,"room.png","image/png",hash,last);}catch(java.io.IOException e){throw new RuntimeException(e);}});assertThat(retry.evidence().id()).isEqualTo(result.evidence().id());
    }
    @Test void corruptWholeImageRollsBackFinalPartAndExpiredPartsArePurged() throws Exception {
        var a=b.draft();String key=f.key();var part=new MockMultipartFile("file","part.bin","application/octet-stream",new byte[]{1,2,3});String expected="a".repeat(64);
        assertThat(f.inTx(()->{try{return evidence.uploadPart(f.owner,a.contract(),key,0,2,"room.png","image/png",expected,part);}catch(java.io.IOException e){throw new RuntimeException(e);}}).complete()).isFalse();
        f.error("HANDOVER_EVIDENCE_INVALID",()->f.run(()->{try{evidence.uploadPart(f.owner,a.contract(),key,1,2,"room.png","image/png",expected,part);}catch(java.io.IOException e){throw new RuntimeException(e);}}));
        assertThat(f.db.sql("SELECT COUNT(*) FROM handover_upload_parts WHERE request_key=:key").param("key",key).query(Long.class).single()).isOne();
        f.db.sql("UPDATE handover_upload_parts SET expires_at=DATE_SUB(NOW(6),INTERVAL 1 HOUR) WHERE request_key=:key").param("key",key).update();f.run(()->evidence.cleanup());assertThat(f.db.sql("SELECT COUNT(*) FROM handover_upload_parts WHERE request_key=:key").param("key",key).query(Long.class).single()).isZero();
    }
}
