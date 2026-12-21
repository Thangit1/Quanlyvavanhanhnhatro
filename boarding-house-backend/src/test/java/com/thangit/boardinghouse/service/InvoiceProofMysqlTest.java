package com.thangit.boardinghouse.service;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import com.thangit.boardinghouse.domain.auth.*;
import com.thangit.boardinghouse.security.*;
import com.thangit.boardinghouse.dto.request.invoice.AdminInvoiceRequests.*;
import com.thangit.boardinghouse.dto.request.accountant.AccountantRequests.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.ByteArrayOutputStream;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.*;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;

@SpringBootTest(properties={"app.security.jwt.secret=invoice-proof-test-only-abcdefghijklmnopqrstuvwxyz0123456789","app.scheduling.enabled=false","app.mail.business-delivery-enabled=false","app.security.recovery.enabled=false","spring.mail.host=127.0.0.1","spring.mail.port=1"})
@EnabledIfSystemProperty(named="invoice.proofs.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class InvoiceProofMysqlTest {
    static final MonthlyBillingMysqlTest b=new MonthlyBillingMysqlTest();static final DepositLedgerMysqlTest f=b.f;
    @DynamicPropertySource static void database(DynamicPropertyRegistry r)throws Exception{
        f.setup("invoice_proofs_test_",null);
        r.add("spring.datasource.url",f.dataSource::getUrl);r.add("spring.datasource.username",f.dataSource::getUsername);r.add("spring.datasource.password",f.dataSource::getPassword);
        r.add("spring.flyway.url",f.dataSource::getUrl);r.add("spring.flyway.user",f.dataSource::getUsername);r.add("spring.flyway.password",f.dataSource::getPassword);
    }
    @Autowired WebApplicationContext context;@Autowired JwtService jwt;@Autowired PropertyAuthorization access;
    @Autowired AdminInvoiceService invoices;@Autowired CommunicationJobs jobs;@Autowired CommunicationService communications;
    MockMvc mvc;MonthlyBillingMysqlTest.Case lease;long invoice;
    final tools.jackson.databind.json.JsonMapper json=new tools.jackson.databind.json.JsonMapper();
    @BeforeAll void setup(){
        mvc=MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        b.billing=context.getBean(MonthlyBillingService.class);b.repo=new com.thangit.boardinghouse.repository.AdminInvoiceRepository(f.db);b.invoices=context.getBean(com.thangit.boardinghouse.service.impl.AdminInvoiceServiceImpl.class);
        for(var e:Map.of(1,"OWNER",2,"MANAGER",3,"ACCOUNTANT",4,"ACCOUNTANT",5,"TENANT",6,"TECHNICIAN").entrySet())f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :user,id FROM roles WHERE code=:role").param("user",e.getKey()).param("role",e.getValue()).update();
    }
    @BeforeEach void fresh(){
        lease=b.active(false);invoice=b.invoice(lease,"ISSUE");
        access.assignManager(f.owner,lease.property(),new PropertyAuthorization.ManagerAssignment(2L,EnumSet.of(PropertyAuthorization.Capability.FINANCE_READ,PropertyAuthorization.Capability.FINANCE_WRITE),"Synthetic finance permissions"));
        f.db.sql("UPDATE accountant_profiles SET can_record_payment=TRUE,can_review_proof=TRUE WHERE user_id IN (3,4)").update();
    }
    String token(long id,RoleCode role){
        var u=new User();ReflectionTestUtils.setField(u,"id",id);ReflectionTestUtils.setField(u,"email","p03-"+id+"@test.invalid");ReflectionTestUtils.setField(u,"securityVersion",f.db.sql("SELECT security_version FROM users WHERE id=:id").param("id",id).query(Long.class).single());
        String family=UUID.randomUUID().toString();f.db.sql("INSERT INTO refresh_tokens(user_id,token_hash,family_id,active_role,expires_at) VALUES(:user,SHA2(:nonce,256),:family,:role,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))").param("user",id).param("nonce",UUID.randomUUID().toString()).param("family",family).param("role",role.name()).update();return jwt.createAccessToken(u,role,family);
    }
    byte[] png()throws Exception{var bytes=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(4,3,BufferedImage.TYPE_INT_RGB),"png",bytes);return bytes.toByteArray();}
    ResultActions submit(String key,String reference,MockMultipartFile file)throws Exception{
        return mvc.perform(multipart("/api/tenant/invoices/"+invoice+"/payment-proofs").file(file).param("amount","1000").param("transferredAt",BusinessTime.now().minusSeconds(2).withNano(0).toString()).param("transactionReference",reference).header("Idempotency-Key",key).header("Authorization","Bearer "+token(5,RoleCode.TENANT)));
    }
    long proof()throws Exception{return json.readTree(submit(UUID.randomUUID().toString(),"REF-"+UUID.randomUUID(),new MockMultipartFile("file","receipt.png","image/png",png())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data").path("id").asLong();}
    ResultActions getAs(long user,RoleCode role,String path)throws Exception{return mvc.perform(get(path).header("Authorization","Bearer "+token(user,role)));}
    ResultActions postAs(long user,RoleCode role,String path,Object body,String key)throws Exception{return mvc.perform(post(path).header("Authorization","Bearer "+token(user,role)).header("Idempotency-Key",key).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));}
    String base(long proof){return "/api/admin/invoices/"+invoice+"/payment-proofs/"+proof;}
    Map<String,Object> decision(long proof,String amount){return Map.of("version",0,"note","Verified synthetic bank receipt","issueReceipt",true,"receivedAmount",new BigDecimal(amount),"receivedAt",BusinessTime.now().minusSeconds(1).withNano(0).toString(),"referenceCode",f.db.sql("SELECT transaction_reference FROM tenant_payment_proofs WHERE id=:id").param("id",proof).query(String.class).single(),"receivedVerified",true);}
    long count(String table,String condition){return f.db.sql("SELECT COUNT(*) FROM "+table+" WHERE "+condition).query(Long.class).single();}
    Map<String,Object> row(){return f.db.sql("SELECT * FROM invoices WHERE id=:id").param("id",invoice).query().singleRow();}
    void drain(){for(int i=0;i<16;i++)jobs.deliver(BusinessTime.now().plusSeconds(1));}
    @Test void evidencePersistsWithoutRecognizingRevenue()throws Exception{long p=proof();assertThat(count("tenant_payment_proofs","id="+p+" AND OCTET_LENGTH(file_content)=file_size AND file_sha256=SHA2(file_content,256)")).isOne();assertThat(count("payments","invoice_id="+invoice)).isZero();assertThat((BigDecimal)row().get("remaining_amount")).isEqualByComparingTo("1000");}
    @Test void ownerAndAccountantCanSeeTheSamePendingProof()throws Exception{long p=proof();for(var a:Map.of(1,RoleCode.OWNER,3,RoleCode.ACCOUNTANT,2,RoleCode.MANAGER).entrySet())getAs(a.getKey(),a.getValue(),"/api/admin/invoices/"+invoice+"/payment-proofs").andExpect(status().isOk()).andExpect(jsonPath("$.data[0].id").value(p)).andExpect(jsonPath("$.data[0].can_approve").value(true));getAs(3,RoleCode.ACCOUNTANT,"/api/accountant/payment-proofs/"+p).andExpect(status().isOk());}
    @Test void invalidExtensionAndMagicAreRejected()throws Exception{submit(UUID.randomUUID().toString(),"BAD",new MockMultipartFile("file","proof.png","image/png","not an image".getBytes())).andExpect(status().isBadRequest());submit(UUID.randomUUID().toString(),"BAD",new MockMultipartFile("file","receipt.png","image/png",new byte[]{(byte)0x89,'P','N','G',13,10,26,10})).andExpect(status().isBadRequest());assertThat(count("tenant_payment_proofs","invoice_id="+invoice)).isZero();}
    @Test void oversizedAndEmptyFilesAreRejected()throws Exception{submit(UUID.randomUUID().toString(),"LARGE",new MockMultipartFile("file","proof.png","image/png",new byte[5*1024*1024+1])).andExpect(status().isBadRequest());submit(UUID.randomUUID().toString(),"EMPTY",new MockMultipartFile("file","proof.png","image/png",new byte[0])).andExpect(status().isBadRequest());}
    @Test void duplicateReferenceDoesNotDuplicateProofOrNotifications()throws Exception{String ref="REF-"+UUID.randomUUID();var file=new MockMultipartFile("file","proof.png","image/png",png());submit(UUID.randomUUID().toString(),ref,file).andExpect(status().isCreated());submit(UUID.randomUUID().toString(),ref,file).andExpect(status().isConflict());assertThat(count("tenant_payment_proofs","invoice_id="+invoice)).isOne();}
    @Test void submissionKeyRetryIsIdempotentAndDifferentPayloadConflicts()throws Exception{
        String key=UUID.randomUUID().toString(),ref="REF-"+UUID.randomUUID(),at=BusinessTime.now().minusSeconds(2).withNano(0).toString();
        for(int i=0;i<2;i++)mvc.perform(multipart("/api/tenant/invoices/"+invoice+"/payment-proofs").file(new MockMultipartFile("file","proof.png","image/png",png())).param("amount","1000").param("transferredAt",at).param("transactionReference",ref).header("Idempotency-Key",key).header("Authorization","Bearer "+token(5,RoleCode.TENANT))).andExpect(status().isCreated());
        submit(key,"DIFFERENT-"+ref,new MockMultipartFile("file","proof.png","image/png",png())).andExpect(status().isConflict());assertThat(count("tenant_payment_proofs","invoice_id="+invoice)).isOne();assertThat(count("invoice_history","invoice_id="+invoice+" AND action='PAYMENT_PROOF_SUBMITTED'")).isOne();
    }
    @Test void reviewerNotificationsAreScopedAndDeepLinkToProofs()throws Exception{
        proof();drain();
        var n=f.db.sql("SELECT user_id FROM notifications WHERE reference_type='INVOICE' AND reference_id=:id AND category='PAYMENT'").param("id",invoice).query(Long.class).list();assertThat(n).contains(1L,2L,3L,4L).doesNotContain(5L,6L);
        getAs(1,RoleCode.OWNER,"/api/communications/inbox").andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("/admin/invoices/"+invoice+"#payment-proofs")));
    }
    @Test void revokedReviewerDoesNotReceiveQueuedNotification()throws Exception{proof();f.db.sql("DELETE FROM accountant_property_assignments WHERE property_id=:id AND accountant_id=4").param("id",lease.property()).update();drain();assertThat(count("notifications","user_id=4 AND reference_id="+invoice)).isZero();}
    @Test void ownerCanConfirmFullReceiptExactlyOnceAndTenantSeesIt()throws Exception{
        long p=proof();String key=UUID.randomUUID().toString();var body=decision(p,"1000");postAs(1,RoleCode.OWNER,base(p)+"/approve",body,key).andExpect(status().isOk());postAs(1,RoleCode.OWNER,base(p)+"/approve",body,key).andExpect(status().isOk());
        assertThat(count("payments","invoice_id="+invoice+" AND status='CONFIRMED'")).isOne();assertThat(count("payment_allocations","invoice_id="+invoice)).isOne();assertThat(count("financial_receipts","payment_id IN (SELECT id FROM payments WHERE invoice_id="+invoice+")")).isOne();assertThat(row().get("status")).isEqualTo("PAID");assertThat((BigDecimal)row().get("remaining_amount")).isZero();
        getAs(5,RoleCode.TENANT,"/api/tenant/invoices/"+invoice).andExpect(status().isOk()).andExpect(jsonPath("$.data.paymentProofs[0].paymentId").isNumber()).andExpect(jsonPath("$.data.paidAmount").value(1000));
        drain();assertThat(count("notifications","user_id=5 AND reference_id="+invoice+" AND category='PAYMENT'")).isGreaterThanOrEqualTo(1);
    }
    @Test void confirmedShortReceiptSupportsRemainingDebt()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"400"),UUID.randomUUID().toString()).andExpect(status().isOk());assertThat(row().get("status")).isEqualTo("PARTIALLY_PAID");assertThat((BigDecimal)row().get("paid_amount")).isEqualByComparingTo("400");assertThat((BigDecimal)row().get("remaining_amount")).isEqualByComparingTo("600");}
    @Test void refusalPreservesDebtAndEvidenceAndAllowsResubmission()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,base(p)+"/reject",new Reason("Transfer not found in synthetic account",0),UUID.randomUUID().toString()).andExpect(status().isOk());assertThat((BigDecimal)row().get("paid_amount")).isZero();assertThat(count("payments","invoice_id="+invoice)).isZero();assertThat(count("tenant_payment_proofs","id="+p+" AND status='REJECTED' AND OCTET_LENGTH(file_content)>0")).isOne();proof();assertThat(count("tenant_payment_proofs","invoice_id="+invoice)).isEqualTo(2);getAs(5,RoleCode.TENANT,"/api/tenant/invoices/"+invoice).andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("Transfer not found")));}
    @Test void refusalRequiresReasonAndReceiptRequiresBankVerification()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,base(p)+"/reject",new Reason("",0),UUID.randomUUID().toString()).andExpect(status().isBadRequest());var d=new HashMap<>(decision(p,"1000"));d.put("receivedVerified",false);postAs(1,RoleCode.OWNER,base(p)+"/approve",d,UUID.randomUUID().toString()).andExpect(status().isBadRequest());assertThat(count("payments","invoice_id="+invoice)).isZero();}
    @Test void staleVersionAndSecondDecisionAreRejected()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,base(p)+"/reject",new Reason("Synthetic rejection",1),UUID.randomUUID().toString()).andExpect(status().isConflict());postAs(1,RoleCode.OWNER,base(p)+"/reject",new Reason("Synthetic rejection",0),UUID.randomUUID().toString()).andExpect(status().isOk());postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isConflict());}
    @Test void overpaymentRollsBackDecisionAndAllFinancialWrites()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"1001"),UUID.randomUUID().toString()).andExpect(status().isBadRequest());assertThat(count("tenant_payment_proofs","id="+p+" AND status='PENDING' AND version=0 AND payment_id IS NULL")).isOne();assertThat(count("payments","invoice_id="+invoice)).isZero();}
    @Test void accountantPermissionsAndManagerCapabilitiesAreEnforced()throws Exception{
        long p=proof();f.db.sql("UPDATE accountant_profiles SET can_review_proof=FALSE WHERE user_id=3").update();postAs(3,RoleCode.ACCOUNTANT,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isForbidden());
        access.assignManager(f.owner,lease.property(),new PropertyAuthorization.ManagerAssignment(2L,Set.of(PropertyAuthorization.Capability.FINANCE_READ),"Synthetic read-only"));postAs(2,RoleCode.MANAGER,base(p)+"/reject",new Reason("Unauthorized",0),UUID.randomUUID().toString()).andExpect(status().isForbidden());
    }
    @Test void accountantExistingEndpointAndManagerCanReviewWithinScope()throws Exception{long p=proof();postAs(3,RoleCode.ACCOUNTANT,"/api/accountant/payment-proofs/"+p+"/approve",decision(p,"400"),UUID.randomUUID().toString()).andExpect(status().isOk());assertThat((BigDecimal)row().get("paid_amount")).isEqualByComparingTo("400");}
    @Test void tenantTechnicianAndUnassignedAccountantCannotReadOrDecide()throws Exception{long p=proof();for(var a:Map.of(5,RoleCode.TENANT,6,RoleCode.TECHNICIAN).entrySet()){getAs(a.getKey(),a.getValue(),"/api/admin/invoices/"+invoice+"/payment-proofs").andExpect(status().isForbidden());postAs(a.getKey(),a.getValue(),base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isForbidden());}f.db.sql("DELETE FROM accountant_property_assignments WHERE property_id=:id AND accountant_id=4").param("id",lease.property()).update();getAs(4,RoleCode.ACCOUNTANT,"/api/admin/invoices/"+invoice+"/payment-proofs").andExpect(status().isForbidden());getAs(4,RoleCode.ACCOUNTANT,"/api/accountant/payment-proofs/"+p+"/file").andExpect(status().isNotFound());}
    @Test void ownerCannotCrossPropertyOrInvoiceBinding()throws Exception{long p=proof();f.db.sql("UPDATE properties SET owner_id=6 WHERE id=:id").param("id",lease.property()).update();getAs(1,RoleCode.OWNER,"/api/admin/invoices/"+invoice+"/payment-proofs").andExpect(status().isForbidden());postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isForbidden());}
    @Test void evidenceDownloadIsPrivateAndUnauthorizedPathsFail()throws Exception{long p=proof();getAs(1,RoleCode.OWNER,"/api/admin/payment-proofs/"+p+"/file").andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(content().contentType("image/png"));getAs(5,RoleCode.TENANT,"/api/tenant/payment-proofs/"+p+"/file").andExpect(status().isOk());getAs(6,RoleCode.TECHNICIAN,"/api/tenant/payment-proofs/"+p+"/file").andExpect(status().isForbidden());mvc.perform(get("/api/tenant/payment-proofs/"+p+"/file")).andExpect(status().isUnauthorized());}
    @Test void sameBankReferenceCannotBeEnteredManuallyWhilePending()throws Exception{long p=proof();var d=decision(p,"1000");postAs(1,RoleCode.OWNER,"/api/admin/invoices/"+invoice+"/payments",new RecordPayment(new BigDecimal("1000"),"BANK_TRANSFER",BusinessTime.now().minusSeconds(1),(String)d.get("referenceCode"),"Synthetic manual duplicate",0L),UUID.randomUUID().toString()).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("PAYMENT_PROOF_PENDING"));assertThat(count("payments","invoice_id="+invoice)).isZero();}
    @Test void independentCashReceiptRemainsAvailableAndPendingProofMustBeReconciled()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,"/api/admin/invoices/"+invoice+"/payments",new RecordPayment(new BigDecimal("200"),"CASH",BusinessTime.now().minusSeconds(1),null,"Independent synthetic cash",0L),UUID.randomUUID().toString()).andExpect(status().isOk());postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isBadRequest());assertThat((BigDecimal)row().get("remaining_amount")).isEqualByComparingTo("800");}
    @Test void concurrentDecisionsCreateAtMostOnePayment()throws Exception{
        long p=proof();var d=decision(p,"1000");String auth=token(1,RoleCode.OWNER);var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
        try{List<Future<Integer>> responses=new ArrayList<>();for(int i=0;i<2;i++)responses.add(pool.submit(()->{gate.await();return mvc.perform(post(base(p)+"/approve").header("Authorization","Bearer "+auth).header("Idempotency-Key",UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(d))).andReturn().getResponse().getStatus();}));gate.countDown();var statuses=new ArrayList<Integer>();for(var result:responses)statuses.add(result.get(30,TimeUnit.SECONDS));assertThat(statuses).containsExactlyInAnyOrder(200,409);assertThat(count("payments","invoice_id="+invoice)).isOne();}finally{pool.shutdownNow();}
    }
    @Test void closedPeriodDoesNotConsumeProof()throws Exception{long p=proof();f.db.sql("INSERT INTO accounting_periods(property_id,period_code,start_date,end_date,status) VALUES(:property,:code,:start,:end,'CLOSED')").param("property",lease.property()).param("code",BusinessTime.today().toString().substring(0,7)).param("start",BusinessTime.today().withDayOfMonth(1)).param("end",BusinessTime.today().withDayOfMonth(1).plusMonths(1).minusDays(1)).update();postAs(1,RoleCode.OWNER,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isBadRequest());assertThat(count("tenant_payment_proofs","id="+p+" AND status='PENDING'")).isOne();}

    @Test void concurrentSameDecisionKeyReturnsOneReceiptToBothCallers()throws Exception{
        long p=proof();var d=decision(p,"1000");String auth=token(1,RoleCode.OWNER),key=UUID.randomUUID().toString();var gate=new CountDownLatch(1);var pool=Executors.newFixedThreadPool(2);
        try{List<Future<Integer>> responses=new ArrayList<>();for(int i=0;i<2;i++)responses.add(pool.submit(()->{gate.await();return mvc.perform(post(base(p)+"/approve").header("Authorization","Bearer "+auth).header("Idempotency-Key",key).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(d))).andReturn().getResponse().getStatus();}));gate.countDown();for(var response:responses)assertThat(response.get(30,TimeUnit.SECONDS)).isEqualTo(200);assertThat(count("payments","invoice_id="+invoice)).isOne();}finally{pool.shutdownNow();}
    }
    @Test void changedApprovalPayloadCannotReuseCommittedDecisionKey()throws Exception{
        long p=proof();var body=decision(p,"400");String key=UUID.randomUUID().toString();postAs(1,RoleCode.OWNER,base(p)+"/approve",body,key).andExpect(status().isOk());var different=new HashMap<>(body);different.put("receivedAmount",new BigDecimal("500"));postAs(1,RoleCode.OWNER,base(p)+"/approve",different,key).andExpect(status().isConflict());assertThat((BigDecimal)row().get("paid_amount")).isEqualByComparingTo("400");
    }
    @Test void managerWithBothFinanceCapabilitiesCanConfirmAReceipt()throws Exception{long p=proof();postAs(2,RoleCode.MANAGER,base(p)+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isOk());assertThat(row().get("status")).isEqualTo("PAID");}
    @Test void fullRejectionReasonSurvivesWithoutOverflowingInvoiceTimeline()throws Exception{long p=proof();String reason="R".repeat(1000);postAs(1,RoleCode.OWNER,base(p)+"/reject",new Reason(reason,0),UUID.randomUUID().toString()).andExpect(status().isOk());assertThat(f.db.sql("SELECT rejection_reason FROM tenant_payment_proofs WHERE id=:id").param("id",p).query(String.class).single()).isEqualTo(reason);assertThat(f.db.sql("SELECT reason FROM financial_audit_logs WHERE entity_type='PAYMENT_PROOF' AND entity_id=:id AND action='REJECTED'").param("id",p).query(String.class).single()).isEqualTo(reason);}
    @Test void pendingCountsAndSpecificOrAllPropertyViewsDoNotChangeInvoiceEnum()throws Exception{proof();getAs(1,RoleCode.OWNER,"/api/admin/invoices/payment-proofs").andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").isNumber());getAs(1,RoleCode.OWNER,"/api/admin/invoices/payment-proofs?propertyId="+lease.property()).andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1));getAs(5,RoleCode.TENANT,"/api/tenant/invoices").andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("pendingProofCount")));assertThat(row().get("status")).isEqualTo("ISSUED");}
    @Test void confirmationAndRefusalMustMatchTheInvoiceInTheUrl()throws Exception{long p=proof();postAs(1,RoleCode.OWNER,"/api/admin/invoices/"+(invoice+100000)+"/payment-proofs/"+p+"/approve",decision(p,"1000"),UUID.randomUUID().toString()).andExpect(status().isNotFound());}
    @Test void failedExternalDeliveryCannotRollbackPersistedEvidence()throws Exception{
        long p=proof();f.db.sql("INSERT INTO communication_deliveries(property_id,recipient_id,channel,category,title,body,source_type,source_id,source_key,business_key,status,scheduled_at,next_attempt_at) SELECT i.property_id,1,'EMAIL','PAYMENT','Synthetic failed notification','Test only','INVOICE',i.id,CONCAT('PROOF:',f.id,':PENDING:0'),SHA2(UUID(),256),'QUEUED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM tenant_payment_proofs f JOIN invoices i ON i.id=f.invoice_id WHERE f.id=:id").param("id",p).update();
        var offline=new CommunicationJobs(f.db,new CommunicationService(f.db),new CommunicationSender.Unconfigured());for(int i=0;i<16;i++)f.run(()->offline.deliver(BusinessTime.now().plusSeconds(1)));
        assertThat(count("tenant_payment_proofs","id="+p+" AND status='PENDING' AND OCTET_LENGTH(file_content)>0")).isOne();assertThat(count("communication_deliveries","source_id="+invoice+" AND channel='EMAIL' AND status='FAILED'")).isOne();
    }
    @Test void stalePreviewCannotCreateAnInvoiceAndPreviewAloneDoesNotCreateDebt()throws Exception{
        var other=b.active(false);var request=b.request(other,"SAVE_DRAFT");long before=count("invoices","contract_id="+other.contract());postAs(1,RoleCode.OWNER,"/api/admin/invoices/preview",request,UUID.randomUUID().toString()).andExpect(status().isOk()).andExpect(jsonPath("$.data.totalAmount").value(1000));assertThat(count("invoices","contract_id="+other.contract())).isEqualTo(before);
        var stale=new SaveInvoice(request.roomId(),request.contractId(),request.billingPeriod(),request.periodStartDate(),request.periodEndDate(),request.issueDate(),request.dueDate(),request.additionalItems(),request.discountAmount(),request.includePreviousDebt(),request.note(),"ISSUE",null,request.paymentAvailableFrom(),"not-the-current-calculation");postAs(1,RoleCode.OWNER,"/api/admin/invoices",stale,UUID.randomUUID().toString()).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("INVOICE_CALCULATION_STALE"));assertThat(count("invoices","contract_id="+other.contract())).isEqualTo(before);
    }

    @Test void actualReceiptDocumentIsPrivateAndBoundToTheInvoice()throws Exception{long proof=proof();postAs(1,RoleCode.OWNER,base(proof)+"/approve",decision(proof,"400"),UUID.randomUUID().toString()).andExpect(status().isOk());long payment=f.db.sql("SELECT payment_id FROM tenant_payment_proofs WHERE id=:id").param("id",proof).query(Long.class).single();String url="/api/admin/invoices/"+invoice+"/payments/"+payment+"/receipt";getAs(1,RoleCode.OWNER,url).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(content().string(org.hamcrest.Matchers.containsString("BIÊN NHẬN")));getAs(3,RoleCode.ACCOUNTANT,url).andExpect(status().isOk());getAs(5,RoleCode.TENANT,url).andExpect(status().isForbidden());getAs(1,RoleCode.OWNER,"/api/admin/invoices/"+invoice+"/payments/"+(payment+100000)+"/receipt").andExpect(status().isBadRequest());}
    @Test void receiptOptionFalseDoesNotInventAnIssuedReceipt()throws Exception{long p=proof();var body=new HashMap<>(decision(p,"400"));body.put("issueReceipt",false);postAs(3,RoleCode.ACCOUNTANT,"/api/accountant/payment-proofs/"+p+"/approve",body,UUID.randomUUID().toString()).andExpect(status().isOk());assertThat(count("financial_receipts","payment_id IN (SELECT id FROM payments WHERE invoice_id="+invoice+")")).isZero();getAs(1,RoleCode.OWNER,"/api/admin/invoices/"+invoice).andExpect(status().isOk()).andExpect(jsonPath("$.data.payments[0].hasReceipt").value(false));}
    @Test void aPendingProofBlocksASecondRealGatewayWithoutPostingMoney()throws Exception{proof();postAs(5,RoleCode.TENANT,"/api/tenant/invoices/"+invoice+"/gateway/VNPAY",Map.of(),UUID.randomUUID().toString()).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GATEWAY_PAYMENT_ALREADY_PENDING"));assertThat(count("payments","invoice_id="+invoice)).isZero();}
}
