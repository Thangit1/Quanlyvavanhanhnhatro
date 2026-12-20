package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.DepositLedgerService.Cash;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.mock.web.MockMultipartFile;

/** Synthetic fixtures only; explicit port/datadir gates before any schema creation. */
@EnabledIfSystemProperty(named="manual.deposit.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ManualDepositMysqlTest {
    final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
    DepositEvidenceService images; DepositEvidenceRepository repo; DepositTransferService transfers;
    final AtomicInteger serial=new AtomicInteger();
    @BeforeAll void setup() throws Exception {
        int port=Integer.getInteger("prompt03.mysql.port",0);if(port<=0||port==3306)throw new IllegalArgumentException("An isolated port is required");
        String expected=System.getProperty("qa.mysql.datadir","D:/DATN/test-data/mysql/manual-deposits/20261218/data/").replace('\\','/');
        if(!expected.startsWith("D:/DATN/test-data/mysql/"))throw new IllegalArgumentException("Datadir must be in test-data");
        var pre=new org.springframework.jdbc.datasource.DriverManagerDataSource("jdbc:mysql://127.0.0.1:"+port+"/?serverTimezone=UTC","root","");
        var gate=org.springframework.jdbc.core.simple.JdbcClient.create(pre).sql("SELECT @@datadir").query(String.class).single().replace('\\','/');
        if(!gate.replaceAll("/+$", "").equalsIgnoreCase(expected.replaceAll("/+$", "")))throw new IllegalArgumentException("Unexpected test datadir");
        System.setProperty("prompt03.mysql.user","root");System.setProperty("prompt03.mysql.password","");
        f.setup("manual_deposits_test_","52");
        var old=f.db.sql("SELECT * FROM deposit_transactions ORDER BY id").query().listOfRows();
        Flyway.configure().dataSource(f.dataSource).target("53").load().migrate();
        for(var row:old){var after=f.db.sql("SELECT * FROM deposit_transactions WHERE id=:id").param("id",row.get("id")).query().singleRow();for(var entry:row.entrySet())assertThat(after.get(entry.getKey())).isEqualTo(entry.getValue());}
        assertThat(f.db.sql("SELECT MAX(CAST(version AS UNSIGNED)) FROM flyway_schema_history WHERE success=1").query(Integer.class).single()).isEqualTo(53);
        repo=new DepositEvidenceRepository(f.db);images=new DepositEvidenceService(repo,f.ledger,new PropertyImageStorage(System.getProperty("qa.artifact.root","../target")+"/unused-validator"));
        transfers=new DepositTransferService(f.db,f.ledger,f.onboarding,null);
    }
    MockMultipartFile picture() throws Exception {var b=new BufferedImage(8,8,BufferedImage.TYPE_INT_RGB);b.setRGB(0,0,serial.incrementAndGet());var out=new ByteArrayOutputStream();ImageIO.write(b,"png",out);return new MockMultipartFile("file","receipt.png","image/png",out.toByteArray());}
    long upload(AuthenticatedUser actor,long deposit) throws Exception {var file=picture();return f.inTx(()->images.upload(actor,deposit,f.key(),file)).id();}
    Cash cash(String amount,String method,long image){return new Cash(new BigDecimal(amount),method,BusinessTime.now().minusSeconds(2),null,null,"Synthetic checked receipt",true,List.of(image));}
    long contract() {var booking=f.booking("0");return f.contract(booking,"1000");}
    void confirm(long contract){
        var d=f.onboarding.detail(f.owner,contract);
        @SuppressWarnings("unchecked") var v=(Map<String,Object>)d.get("contractVersion");
        var c=new ContractOnboardingService.Confirmation(((Number)v.get("version")).longValue(),v.get("content_hash").toString());
        f.run(()->f.onboarding.confirmContract(f.owner,contract,c));f.run(()->f.onboarding.confirmContract(f.tenant,contract,c));
    }
    @Test void bothMethodsOptionalReferenceConsentAndImagesAreRequired() throws Exception {
        for(String method:List.of("CASH","BANK_TRANSFER")){
            var b=f.booking("1000");long image=upload(f.accountant,b.deposit());var r=cash("400",method,image);
            f.error("DEPOSIT_MANUAL_CONFIRMATION_REQUIRED",()->f.run(()->f.ledger.collect(f.accountant,b.deposit(),f.key(),new Cash(r.amount(),method,r.occurredAt(),null,null,"",false,List.of(image)))));
            f.error("DEPOSIT_MANUAL_CONFIRMATION_REQUIRED",()->f.run(()->f.ledger.collect(f.accountant,b.deposit(),f.key(),new Cash(r.amount(),method,r.occurredAt(),null,null,"",true,List.of()))));
            String key=f.key();var tx=f.inTx(()->f.ledger.collect(f.accountant,b.deposit(),key,r));
            assertThat(tx.get("transaction_code").toString()).matches("PTC-\\d{8}-\\d{4,}");assertThat(tx).containsEntry("confirmation_mode","MANUAL");
            f.run(()->f.ledger.collect(f.accountant,b.deposit(),key,r));assertThat(f.balance(b.deposit())).isEqualByComparingTo("400");
            assertThat(f.ledger.detail(f.tenant,b.deposit())).containsEntry("collection_status","PARTIAL");
            long another=upload(f.owner,b.deposit());f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("600",method,another)));
            assertThat(f.ledger.detail(f.owner,b.deposit())).containsEntry("collection_status","FULL");
            assertThat(f.ledger.accounts(f.owner,tx.get("transaction_code").toString().toLowerCase(Locale.ROOT))).anyMatch(a->((Number)a.get("id")).longValue()==b.deposit());
            assertThat(f.db.sql("SELECT COUNT(*) FROM payments WHERE property_id=:id").param("id",b.property()).query(Long.class).single()).isZero();
        }
    }
    @Test void tenantClaimAndActualAmountOnlyConfirmOnceWithoutActivation() throws Exception {
        long c=contract(),d=f.contractDeposit(c);confirm(c);long image=upload(f.tenant,d);
        var claim=new DepositTransferService.Proof(null,"Synthetic cash receipt",new BigDecimal("600"),"CASH",BusinessTime.now().minusSeconds(1),List.of(image));String key=f.key();
        var request=f.inTx(()->transfers.declare(f.tenant,d,key,claim));long id=((Number)request.get("id")).longValue();
        f.run(()->transfers.declare(f.tenant,d,key,claim));assertThat(f.balance(d)).isZero();assertThat(images.file(f.owner,image).bytes()).isNotEmpty();
        var review=new DepositTransferService.Review(true,"Actually received only 500",new BigDecimal("500"),true,0L);
        f.run(()->transfers.review(f.owner,d,id,review));f.run(()->transfers.review(f.owner,d,id,review));assertThat(f.balance(d)).isEqualByComparingTo("500");
        var saved=transfers.requests(f.tenant,d).getFirst();assertThat(saved.get("amount").toString()).isEqualTo("600.00");assertThat(saved.get("actual_confirmed_amount").toString()).isEqualTo("500.00");
        f.error("DEPOSIT_REVIEW_CONFLICT",()->f.run(()->transfers.review(f.owner,d,id,new DepositTransferService.Review(false,"Changed decision",null,false,1L))));
        assertThat(f.db.sql("SELECT status FROM contracts WHERE id=:id").param("id",c).query(String.class).single()).isEqualTo("PENDING_CONFIRMATION");
    }
    @Test void crossScopeReuseBytesExpiredAndConfirmedDeletionAreBlocked() throws Exception {
        var b=f.booking("1000");var other=f.booking("1000");var file=picture();long image=f.inTx(()->images.upload(f.owner,b.deposit(),f.key(),file)).id();
        f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("100","CASH",image)));
        assertThatThrownBy(()->f.run(()->images.delete(f.owner,image))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        long copy=f.inTx(()->images.upload(f.owner,other.deposit(),f.key(),file)).id();
        assertThatThrownBy(()->f.run(()->f.ledger.collect(f.owner,other.deposit(),f.key(),cash("100","CASH",copy)))).hasMessageContaining("đã dùng");
        long fresh=upload(f.owner,b.deposit());assertThatThrownBy(()->f.run(()->f.ledger.collect(f.owner,other.deposit(),f.key(),cash("100","CASH",fresh)))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.db.sql("UPDATE deposit_evidence_files SET expires_at=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=:id").param("id",fresh).update();
        assertThatThrownBy(()->f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("100","CASH",fresh)))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        var intruder=new AuthenticatedUser(6L,"outside@test.invalid",RoleCode.OWNER);
        assertThatThrownBy(()->images.file(intruder,image)).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        assertThatThrownBy(()->f.run(()->f.ledger.collect(f.tenant,b.deposit(),f.key(),cash("1","CASH",fresh)))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
    }
    @Test void failureRollsBackPostingBalanceCounterAndBinding() throws Exception {
        var b=f.booking("1000");long image=upload(f.owner,b.deposit());var before=f.db.sql("SELECT * FROM deposit_document_counters ORDER BY code_date,code_kind").query().listOfRows();
        f.db.sql("CREATE TRIGGER manual_deposit_fail BEFORE INSERT ON deposit_evidence_links FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='isolated rollback test'").update();
        try{assertThatThrownBy(()->f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("100","CASH",image)))).isInstanceOf(Exception.class);}finally{f.db.sql("DROP TRIGGER manual_deposit_fail").update();}
        assertThat(f.balance(b.deposit())).isZero();assertThat(f.count("deposit_id="+b.deposit())).isZero();assertThat(repo.find(image,false).orElseThrow()).containsEntry("state","PENDING");
        assertThat(f.db.sql("SELECT * FROM deposit_document_counters ORDER BY code_date,code_kind").query().listOfRows()).isEqualTo(before);
    }
    @Test void parallelCollectionsCannotOverfundAndCodesGrowPast9999() throws Exception {
        var b=f.booking("100");long first=upload(f.owner,b.deposit()),second=upload(f.owner,b.deposit());
        f.run(()->{repo.reserve(BusinessTime.today(),"PTC");f.db.sql("UPDATE deposit_document_counters SET last_number=9999 WHERE code_date=:day AND code_kind='PTC'").param("day",BusinessTime.today()).update();});
        var gate=new CountDownLatch(1);try(var pool=Executors.newFixedThreadPool(2)){
            var jobs=new ArrayList<Future<Boolean>>();for(long image:List.of(first,second))jobs.add(pool.submit(()->{gate.await();try{f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("100","CASH",image)));return true;}catch(com.thangit.boardinghouse.common.exception.AuthException e){return false;}}));
            gate.countDown();int successes=0;for(var job:jobs)if(job.get(30,TimeUnit.SECONDS))successes++;assertThat(successes).isOne();
        }
        assertThat(f.balance(b.deposit())).isEqualByComparingTo("100");assertThat(f.db.sql("SELECT transaction_code FROM deposit_transactions WHERE deposit_id=:id").param("id",b.deposit()).query(String.class).single()).endsWith("-10000");
    }
    @Test void actualRefundAndBookingTransferProducePccAndBalancedDcc() throws Exception {
        var b=f.booking("1000");long image=upload(f.accountant,b.deposit());f.run(()->f.ledger.collect(f.accountant,b.deposit(),f.key(),cash("1000","CASH",image)));
        long refund=f.cancelAndRequest(b,"1000","0");f.run(()->f.ledger.approveRefund(f.owner,b.deposit(),refund));assertThat(f.balance(b.deposit())).isEqualByComparingTo("1000");
        long proof=upload(f.accountant,b.deposit());var paid=f.inTx(()->f.ledger.payRefund(f.accountant,b.deposit(),refund,f.key(),cash("400","BANK_TRANSFER",proof)));
        assertThat(paid.get("transaction_code").toString()).startsWith("PCC-");assertThat(f.balance(b.deposit())).isEqualByComparingTo("600");
        long rest=upload(f.owner,b.deposit());f.run(()->f.ledger.payRefund(f.owner,b.deposit(),refund,f.key(),cash("600","CASH",rest)));assertThat(f.balance(b.deposit())).isZero();
        var moved=f.booking("1000");long p=upload(f.owner,moved.deposit());f.run(()->f.ledger.collect(f.owner,moved.deposit(),f.key(),cash("1000","CASH",p)));long c=f.contract(moved,"2000");
        assertThat(f.balance(moved.deposit())).isZero();assertThat(f.balance(f.contractDeposit(c))).isEqualByComparingTo("1000");
        var doc=f.db.sql("SELECT z.code,a.amount out_amount,b.amount in_amount FROM deposit_transfer_documents z JOIN deposit_transactions a ON a.id=z.out_transaction_id JOIN deposit_transactions b ON b.id=z.in_transaction_id WHERE a.deposit_id=:id").param("id",moved.deposit()).query().singleRow();assertThat(doc.get("code").toString()).startsWith("DCC-");assertThat(doc.get("out_amount")).isEqualTo(doc.get("in_amount"));
    }
    @Test void chunkedImageOverFourMiBRoundTripsAndCannotBindAfterExpiry() throws Exception {
        var b=f.booking("1000");var picture=new BufferedImage(1250,1250,BufferedImage.TYPE_INT_RGB);var random=new Random(53);
        for(int y=0;y<1250;y++)for(int x=0;x<1250;x++)picture.setRGB(x,y,random.nextInt());
        var out=new ByteArrayOutputStream();ImageIO.write(picture,"png",out);byte[] bytes=out.toByteArray();assertThat(bytes.length).isBetween(4194305,5242880);
        String hash=HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes)),key=f.key();
        int total=(bytes.length+1048575)/1048576;DepositEvidenceService.PartResult saved=null;
        for(int i=0;i<total;i++){int index=i;var part=new MockMultipartFile("file","part.bin","application/octet-stream",Arrays.copyOfRange(bytes,i*1048576,Math.min(bytes.length,(i+1)*1048576)));saved=f.inTx(()->{try{return images.uploadPart(f.tenant,b.deposit(),key,index,total,"receipt.png","image/png",hash,part);}catch(Exception e){throw new RuntimeException(e);}});}
        assertThat(saved.complete()).isTrue();long id=saved.evidence().id();assertThat(images.file(f.tenant,id).bytes()).isEqualTo(bytes);
        var controller=new com.thangit.boardinghouse.controller.DepositEvidenceController(images);var joined=new ByteArrayOutputStream();
        for(int offset=0;offset<bytes.length;offset+=1048576){var response=controller.file(f.tenant,id,offset,1048576);assertThat(response.getHeaders().getFirst("X-File-Size")).isEqualTo(""+bytes.length);assertThat(response.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");assertThat(response.getBody().length).isLessThanOrEqualTo(1048576);joined.write(response.getBody());}
        assertThat(joined.toByteArray()).isEqualTo(bytes);
        assertThatThrownBy(()->f.run(()->images.upload(f.tenant,b.deposit(),f.key(),new MockMultipartFile("file","fake.png","image/png",new byte[5242881])))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        assertThatThrownBy(()->f.run(()->images.upload(f.tenant,b.deposit(),f.key(),new MockMultipartFile("file","fake.png","image/png","not a picture".getBytes())))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.db.sql("UPDATE deposit_evidence_files SET expires_at=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=:id").param("id",id).update();f.run(images::cleanup);
        assertThat(repo.find(id,false).orElseThrow()).containsEntry("state","EXPIRED");assertThatThrownBy(()->images.file(f.tenant,id)).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
    }
    @Test void rejectedAndStaleClaimsNeverPostAndTenantCannotReview() throws Exception {
        long c=contract(),d=f.contractDeposit(c);confirm(c);long image=upload(f.tenant,d);
        var claim=new DepositTransferService.Proof(null,"Fixture transfer",new BigDecimal("200"),"BANK_TRANSFER",BusinessTime.now().minusSeconds(1),List.of(image));
        long id=((Number)f.inTx(()->transfers.declare(f.tenant,d,f.key(),claim)).get("id")).longValue();
        var rejection=new DepositTransferService.Review(false,"Not actually received",null,false,0L);
        assertThatThrownBy(()->f.run(()->transfers.review(f.tenant,d,id,rejection))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.error("DEPOSIT_REVIEW_STALE",()->f.run(()->transfers.review(f.owner,d,id,new DepositTransferService.Review(false,"Stale",null,false,7L))));
        f.run(()->transfers.review(f.owner,d,id,rejection));assertThat(f.balance(d)).isZero();assertThat(f.count("deposit_id="+d)).isZero();assertThat(repo.find(image,false).orElseThrow()).containsEntry("state","SUBMITTED");
    }
    @Test void financialPermissionPeriodLockAndLegacyReconciliationRemainEnforced() throws Exception {
        var b=f.booking("1000");long image=upload(f.owner,b.deposit());var manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);
        assertThatThrownBy(()->f.run(()->images.upload(manager,b.deposit(),f.key(),pictureUnchecked()))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.db.sql("UPDATE accountant_profiles SET can_record_payment=FALSE WHERE user_id=4").update();
        assertThatThrownBy(()->f.run(()->images.upload(f.accountant2,b.deposit(),f.key(),pictureUnchecked()))).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
        f.db.sql("UPDATE accountant_profiles SET can_record_payment=TRUE WHERE user_id=4").update();
        f.error("DEPOSIT_RECONCILIATION_REQUIRED",()->f.run(()->f.ledger.collect(f.owner,f.legacyReviewDeposit,f.key(),cash("1","CASH",image))));
        f.db.sql("UPDATE tenant_deposits SET reconciliation_status='NEEDS_REVIEW' WHERE id=:id").param("id",b.deposit()).update();
        f.error("DEPOSIT_RECONCILIATION_REQUIRED",()->f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("1","CASH",image))));
        f.db.sql("UPDATE tenant_deposits SET reconciliation_status='VERIFIED' WHERE id=:id").param("id",b.deposit()).update();
        f.db.sql("INSERT INTO accounting_periods(property_id,period_code,start_date,end_date,status) VALUES(:id,DATE_FORMAT(CURRENT_DATE,'%Y-%m'),DATE_FORMAT(CURRENT_DATE,'%Y-%m-01'),LAST_DAY(CURRENT_DATE),'CLOSED')").param("id",b.property()).update();
        f.error("ACCOUNTING_PERIOD_CLOSED",()->f.run(()->f.ledger.collect(f.owner,b.deposit(),f.key(),cash("1","CASH",image))));
        assertThat(f.balance(b.deposit())).isZero();
    }
    MockMultipartFile pictureUnchecked(){try{return picture();}catch(Exception e){throw new RuntimeException(e);}}
    @Test void parallelReviewAndRefundAreIdempotentAndCannotDoublePay() throws Exception {
        var b=f.booking("1000");long image=upload(f.tenant,b.deposit());
        long request=((Number)f.inTx(()->transfers.declare(f.tenant,b.deposit(),f.key(),new DepositTransferService.Proof(null,"Synthetic booking receipt",new BigDecimal("1000"),"CASH",BusinessTime.now().minusSeconds(1),List.of(image)))).get("id")).longValue();
        var review=new DepositTransferService.Review(true,"Physical receipt checked",new BigDecimal("1000"),true,0L);
        var gate=new CountDownLatch(1);try(var pool=Executors.newFixedThreadPool(2)){
            var one=pool.submit(()->{gate.await();f.run(()->transfers.review(f.owner,b.deposit(),request,review));return true;});
            var two=pool.submit(()->{gate.await();f.run(()->transfers.review(f.accountant,b.deposit(),request,review));return true;});
            gate.countDown();assertThat(one.get(30,TimeUnit.SECONDS)).isTrue();assertThat(two.get(30,TimeUnit.SECONDS)).isTrue();
        }
        assertThat(f.balance(b.deposit())).isEqualByComparingTo("1000");assertThat(f.count("deposit_id="+b.deposit())).isOne();
        long refund=f.cancelAndRequest(b,"1000","0");f.run(()->f.ledger.approveRefund(f.owner,b.deposit(),refund));long a=upload(f.owner,b.deposit()),z=upload(f.accountant,b.deposit());
        var start=new CountDownLatch(1);try(var pool=Executors.newFixedThreadPool(2)){
            var jobs=new ArrayList<Future<Boolean>>();for(long proof:List.of(a,z))jobs.add(pool.submit(()->{start.await();try{f.run(()->f.ledger.payRefund(proof==a?f.owner:f.accountant,b.deposit(),refund,f.key(),cash("1000","CASH",proof)));return true;}catch(com.thangit.boardinghouse.common.exception.AuthException e){return false;}}));
            start.countDown();int success=0;for(var job:jobs)if(job.get(30,TimeUnit.SECONDS))success++;assertThat(success).isOne();
        }
        assertThat(f.balance(b.deposit())).isZero();assertThat(f.count("deposit_id="+b.deposit()+" AND transaction_type='REFUND'")).isOne();
    }
    @Test void authorizedManagerAndGlobalCounterAndLegacySearch() throws Exception {
        var b=f.booking("1000");var manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);
        f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT 2,id FROM roles WHERE code='MANAGER'").update();
        var rights=new com.thangit.boardinghouse.security.PropertyAuthorization(f.db,new com.thangit.boardinghouse.security.SecurityAudit(f.db));
        f.run(()->rights.assignManager(f.owner,b.property(),new com.thangit.boardinghouse.security.PropertyAuthorization.ManagerAssignment(2L,Set.of(com.thangit.boardinghouse.security.PropertyAuthorization.Capability.FINANCE_READ,com.thangit.boardinghouse.security.PropertyAuthorization.Capability.FINANCE_WRITE),"Synthetic authorized finance")));
        long image=upload(manager,b.deposit());f.run(()->f.ledger.collect(manager,b.deposit(),f.key(),cash("100","CASH",image)));assertThat(f.balance(b.deposit())).isEqualByComparingTo("100");
        try(var pool=Executors.newFixedThreadPool(4)){
            var jobs=new ArrayList<Future<String>>();for(int i=0;i<8;i++)jobs.add(pool.submit(()->f.inTx(()->repo.reserve(BusinessTime.today(),"PCC"))));
            var codes=new HashSet<String>();for(var job:jobs)assertThat(codes.add(job.get(30,TimeUnit.SECONDS))).isTrue();assertThat(codes).hasSize(8);
        }
        assertThat(f.ledger.accounts(f.owner,"legacy-receipt")).anyMatch(row->((Number)row.get("id")).longValue()==f.legacyReviewDeposit);
        assertThat(f.ledger.accounts(new AuthenticatedUser(6L,"other@test.invalid",RoleCode.OWNER),"legacy-receipt")).isEmpty();
    }
    @AfterAll void close(){if(f.codes!=null)f.codes.close();if(f.dataSource instanceof IsolatedMysqlDataSource ds)ds.close();}

    @Test void concurrentValidPartialReceiptsAndSameKeyRetryUseCurrentLedgerReads() throws Exception {
        for(boolean sameKey:List.of(false,true)){
            var b=f.booking("1000");long first=upload(f.owner,b.deposit()),second=sameKey?first:upload(f.owner,b.deposit());
            var one=cash("100","CASH",first);var two=sameKey?one:cash("100","CASH",second);
            String key=f.key();var snapshots=new CountDownLatch(2);
            try(var pool=Executors.newFixedThreadPool(2)){
                var futures=new ArrayList<Future<Map<String,Object>>>();int index=0;
                for(var receipt:List.of(one,two)){
                    String requestKey=sameKey||index++==0?key:f.key();
                    futures.add(pool.submit(()->f.inTx(()->{
                        // Deliberately establish REPEATABLE READ before waiting for the payment scope.
                        f.db.sql("SELECT COUNT(*) FROM deposit_transactions WHERE deposit_id=:id").param("id",b.deposit()).query(Long.class).single();
                        snapshots.countDown();try{if(!snapshots.await(10,TimeUnit.SECONDS))throw new IllegalStateException("Snapshot barrier timed out");}catch(InterruptedException e){throw new RuntimeException(e);}
                        return f.ledger.collect(f.owner,b.deposit(),requestKey,receipt);
                    })));
                }
                var firstResult=futures.get(0).get(30,TimeUnit.SECONDS);var secondResult=futures.get(1).get(30,TimeUnit.SECONDS);
                if(sameKey)assertThat(firstResult.get("id")).isEqualTo(secondResult.get("id"));
            }
            assertThat(f.balance(b.deposit())).isEqualByComparingTo(sameKey?"100":"200");
        }
    }

    @Test void concurrentUploadRetryDoesNotDuplicateOrFailOnAnOldSnapshot() throws Exception {
        var b=f.booking("1000");var file=picture();String key=f.key();var snapshots=new CountDownLatch(2);
        try(var pool=Executors.newFixedThreadPool(2)){
            var jobs=new ArrayList<Future<DepositEvidenceService.Evidence>>();
            for(int i=0;i<2;i++)jobs.add(pool.submit(()->f.inTx(()->{
                f.db.sql("SELECT COUNT(*) FROM deposit_evidence_files WHERE deposit_id=:id").param("id",b.deposit()).query(Long.class).single();snapshots.countDown();
                try{if(!snapshots.await(10,TimeUnit.SECONDS))throw new IllegalStateException("Upload snapshot barrier timed out");}catch(InterruptedException e){throw new RuntimeException(e);}
                return images.upload(f.owner,b.deposit(),key,file);
            })));
            assertThat(jobs.get(0).get(30,TimeUnit.SECONDS).id()).isEqualTo(jobs.get(1).get(30,TimeUnit.SECONDS).id());
        }
        assertThat(repo.pending(f.owner.id(),b.deposit())).isOne();assertThat(f.balance(b.deposit())).isZero();
    }
}
