package com.thangit.boardinghouse.service;
import static org.assertj.core.api.Assertions.*;
import java.util.*;
import java.math.BigDecimal;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
@EnabledIfSystemProperty(named="invoice.proofs.mysql",matches="true")
class InvoiceProofMigrationMysqlTest {
    @Test void v54ToV55PreservesEveryLegacyProofColumnBlobPaymentAndHistory()throws Exception{
        var f=new DepositLedgerMysqlTest();f.setup("invoice_proof_v54_restore_","54");
        var contract=f.db.sql("SELECT c.id,r.id room,r.property_id property FROM contracts c JOIN rooms r ON r.id=c.room_id WHERE c.id=:id").param("id",f.legacyContract).query().singleRow();
        long invoice=f.insert("INSERT INTO invoices(property_id,room_id,contract_id,tenant_id,code,billing_period,total_amount,paid_amount,remaining_amount,status,due_date) VALUES("+contract.get("property")+","+contract.get("room")+","+f.legacyContract+",5,'HD-LEGACY-UNMODIFIED',DATE_FORMAT(CURRENT_DATE,'%Y-%m-01'),1000,0,1000,'ISSUED',DATE_ADD(CURRENT_DATE,INTERVAL 7 DAY))");
        for(String status:List.of("PENDING","APPROVED","REJECTED"))f.db.sql("INSERT INTO tenant_payment_proofs(invoice_id,tenant_id,amount,transferred_at,original_name,mime_type,file_size,file_content,status) VALUES(:invoice,5,1000,CURRENT_TIMESTAMP,'legacy.pdf','application/pdf',:size,:bytes,:status)")
            .param("invoice",invoice).param("size",25).param("bytes","%PDF-1.4 historical proof".getBytes(java.nio.charset.StandardCharsets.UTF_8)).param("status",status).update();
        var before=f.db.sql("SELECT id,invoice_id,tenant_id,amount,transferred_at,original_name,mime_type,file_size,SHA2(file_content,256) content_hash,status,created_at,updated_at FROM tenant_payment_proofs ORDER BY id").query().listOfRows();
        var flywayBefore=f.db.sql("SELECT * FROM flyway_schema_history ORDER BY installed_rank").query().listOfRows();
        BigDecimal debt=f.db.sql("SELECT remaining_amount FROM invoices WHERE id=:id").param("id",invoice).query(BigDecimal.class).single();
        var migrate=Flyway.configure().dataSource(f.dataSource).target("55").load().migrate();assertThat(migrate.migrationsExecuted).isOne();
        assertThat(f.db.sql("SELECT id,invoice_id,tenant_id,amount,transferred_at,original_name,mime_type,file_size,SHA2(file_content,256) content_hash,status,created_at,updated_at FROM tenant_payment_proofs ORDER BY id").query().listOfRows()).isEqualTo(before);
        assertThat(f.db.sql("SELECT * FROM flyway_schema_history WHERE CAST(version AS UNSIGNED)<=54 ORDER BY installed_rank").query().listOfRows()).isEqualTo(flywayBefore);
        assertThat(f.db.sql("SELECT COUNT(*) FROM tenant_payment_proofs WHERE payment_id IS NOT NULL OR submission_key IS NOT NULL OR file_sha256 IS NOT NULL OR version<>0").query(Long.class).single()).isZero();
        assertThat(f.db.sql("SELECT remaining_amount FROM invoices WHERE id=:id").param("id",invoice).query(BigDecimal.class).single()).isEqualByComparingTo(debt);
        assertThat(f.db.sql("SELECT COUNT(*) FROM payments WHERE invoice_id=:id").param("id",invoice).query(Long.class).single()).isZero();
        assertThat(Flyway.configure().dataSource(f.dataSource).target("55").load().migrate().migrationsExecuted).isZero();
    }
}
