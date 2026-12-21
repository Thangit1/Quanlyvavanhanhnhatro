package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.math.BigDecimal;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.*;

/** Real browser, HTTP login/JWT, BFF, controllers and isolated MySQL. No mocked API responses. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.DEFINED_PORT,properties={
    "server.address=127.0.0.1","server.port=18086",
    "app.cors.allowed-origins=http://localhost:3004,http://127.0.0.1:3004",
    "app.security.jwt.secret=v55-workflow-test-only-abcdefghijklmnopqrstuvwxyz0123456789",
    "app.scheduling.enabled=false","app.mail.business-delivery-enabled=false",
    "app.security.recovery.enabled=false","app.ai.provider=none",
    "app.security.login.rate-limit-max=1000","spring.mail.host=127.0.0.1","spring.mail.port=1"})
@EnabledIfSystemProperty(named="v55.workflow.http",matches="true")
class InvoiceProofWorkflowHttpTest {
    static final MonthlyBillingMysqlTest billing=new MonthlyBillingMysqlTest();
    static final DepositLedgerMysqlTest f=billing.f;
    @DynamicPropertySource static void database(DynamicPropertyRegistry r)throws Exception{
        f.setup("v55_live_invoice_",null);
        r.add("spring.datasource.url",f.dataSource::getUrl);r.add("spring.datasource.username",f.dataSource::getUsername);r.add("spring.datasource.password",f.dataSource::getPassword);
        r.add("spring.flyway.url",f.dataSource::getUrl);r.add("spring.flyway.user",f.dataSource::getUsername);r.add("spring.flyway.password",f.dataSource::getPassword);
    }
    @Autowired PasswordEncoder passwords;
    @Autowired MonthlyBillingService calculator;
    @Autowired com.thangit.boardinghouse.service.impl.AdminInvoiceServiceImpl invoices;
    @Autowired CommunicationJobs notifications;
    @Autowired tools.jackson.databind.json.JsonMapper json;

    @Test void browserRejectResubmitPartialAndFullReceiptReconcileExactlyOnce()throws Exception{
        billing.billing=calculator;billing.repo=new com.thangit.boardinghouse.repository.AdminInvoiceRepository(f.db);billing.invoices=invoices;
        String password="Synthetic-V55-"+UUID.randomUUID();
        for(var entry:Map.of(1,"OWNER",3,"ACCOUNTANT",5,"TENANT",6,"TECHNICIAN").entrySet()){
            f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :user,id FROM roles WHERE code=:role").param("user",entry.getKey()).param("role",entry.getValue()).update();
            f.db.sql("UPDATE users SET email=:email,password_hash=:password WHERE id=:id").param("id",entry.getKey()).param("email","p03-"+entry.getKey()+"@test.invalid").param("password",passwords.encode(password)).update();
        }
        for(var entry:Map.<String,Object>of("cashEnabled",false,"bankTransferEnabled",true,"qrEnabled",true,"bankBin","970436","bankName","VCB","accountNumber","TEST123","accountName","SYNTHETIC TEST ACCOUNT").entrySet())
            f.db.sql("INSERT INTO system_settings(owner_id,setting_group,setting_key,setting_value,value_type) VALUES(1,'payments',:key,:value,:type) ON DUPLICATE KEY UPDATE setting_value=:value,value_type=:type")
                .param("key",entry.getKey()).param("value",String.valueOf(entry.getValue())).param("type",entry.getValue() instanceof Boolean?"BOOLEAN":"STRING").update();
        var lease=billing.active(false);
        Path out=Path.of(System.getProperty("qa.artifact.root"));
        Path proofFile=out.resolve("synthetic-live-proof.png");
        if(!Files.exists(proofFile))javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(4,3,java.awt.image.BufferedImage.TYPE_INT_RGB),"png",proofFile.toFile());
        var config=Map.of("backend","http://127.0.0.1:18086/api","origin","http://localhost:3004","password",password,"invoiceRequest",billing.request(lease,"SAVE_DRAFT"),"property",lease.property(),"artifacts",out.toAbsolutePath().toString(),"proofFile",proofFile.toAbsolutePath().toString());
        var builder=new ProcessBuilder("node","scripts/v55-invoice-live-browser.test.cjs").directory(Path.of("../boarding-house-frontend").toFile()).redirectErrorStream(true).redirectOutput(out.resolve("invoice-live-browser.log").toFile());
        builder.environment().put("V55_LIVE_FIXTURE",json.writeValueAsString(config));
        builder.environment().put("V55_BROWSER_ROOT",System.getProperty("v55.browser.root"));
        Process browser=builder.start();
        try{
            long end=System.nanoTime()+TimeUnit.MINUTES.toNanos(8);
            while(!browser.waitFor(250,TimeUnit.MILLISECONDS)&&System.nanoTime()<end)notifications.deliver(BusinessTime.now().plusSeconds(1));
            assertThat(browser.isAlive()).as("Browser workflow timeout; see isolated invoice-live-browser.log").isFalse();
            assertThat(browser.exitValue()).as("Browser workflow log: "+Files.readString(out.resolve("invoice-live-browser.log"))).isZero();
        }finally{if(browser.isAlive())browser.destroyForcibly();}
        var evidence=json.readTree(Files.readString(out.resolve("invoice-live-browser-result.json")));long invoice=evidence.path("invoiceId").asLong();
        var row=f.db.sql("SELECT status,paid_amount,remaining_amount FROM invoices WHERE id=:id").param("id",invoice).query().singleRow();
        assertThat(row.get("status")).isEqualTo("PAID");assertThat((BigDecimal)row.get("paid_amount")).isEqualByComparingTo("1000");assertThat((BigDecimal)row.get("remaining_amount")).isEqualByComparingTo("0");
        assertThat(f.db.sql("SELECT COUNT(*) FROM payments WHERE invoice_id=:id AND status='CONFIRMED'").param("id",invoice).query(Long.class).single()).isEqualTo(2);
        assertThat(f.db.sql("SELECT SUM(amount) FROM payments WHERE invoice_id=:id AND status='CONFIRMED'").param("id",invoice).query(BigDecimal.class).single()).isEqualByComparingTo("1000");
        assertThat(f.db.sql("SELECT COUNT(*) FROM financial_receipts WHERE payment_id IN (SELECT id FROM payments WHERE invoice_id=:id) AND status='ISSUED'").param("id",invoice).query(Long.class).single()).isEqualTo(2);
        assertThat(f.db.sql("SELECT COUNT(*) FROM tenant_payment_proofs WHERE invoice_id=:id AND status='REJECTED'").param("id",invoice).query(Long.class).single()).isOne();
        assertThat(f.db.sql("SELECT COUNT(*) FROM tenant_payment_proofs WHERE invoice_id=:id AND status='APPROVED' AND payment_id IS NOT NULL").param("id",invoice).query(Long.class).single()).isEqualTo(2);
        assertThat(f.db.sql("SELECT COUNT(*) FROM tenant_payment_proofs WHERE invoice_id=:id AND OCTET_LENGTH(file_content)=file_size AND file_sha256=SHA2(file_content,256)").param("id",invoice).query(Long.class).single()).isEqualTo(3);
    }
}
