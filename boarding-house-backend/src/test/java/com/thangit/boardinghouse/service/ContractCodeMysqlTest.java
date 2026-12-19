package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.AdminContractRepository;
import com.thangit.boardinghouse.repository.TenantContractRepository;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

@EnabledIfSystemProperty(named="contract.codes.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ContractCodeMysqlTest {
    final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
    @BeforeAll void setup() throws Exception {
        int port=Integer.getInteger("prompt03.mysql.port",0);
        if(port<=0||port==3306)throw new IllegalArgumentException("An explicit isolated MySQL port is required");
        f.setup("contract_codes_test_","50");
        long room=f.db.sql("SELECT room_id FROM contracts WHERE id=:id").param("id",f.legacyContract).query(Long.class).single();
        f.db.sql("INSERT INTO contracts(room_id,tenant_id,code,start_date,end_date,status) VALUES(:room,5,'HD-2026-NT01-P101-007','2001-01-01','2002-01-01','TERMINATED')").param("room",room).update();
        f.db.sql("INSERT INTO contract_versions(contract_id,version,content,content_hash,reason,created_by) VALUES(:id,1,'Legacy issued content','"+"a".repeat(64)+"','Fixture',1)").param("id",f.legacyContract).update();
        f.db.sql("INSERT INTO contract_documents(contract_id,original_name,content_type,file_size,file_content,uploaded_by) VALUES(:id,'legacy.pdf','application/pdf',3,X'010203',1)").param("id",f.legacyContract).update();
        var tables=List.of("contracts","invoices","payments","tenant_deposits","deposit_transactions","contract_versions","rental_checkins","rental_checkouts","communication_deliveries","notifications");
        Map<String,List<Map<String,Object>>> before=new HashMap<>();
        Map<String,String> originalColumns=new HashMap<>();
        for(String table:tables)originalColumns.put(table,String.join(",",f.db.sql("SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=:table ORDER BY ordinal_position").param("table",table).query(String.class).list().stream().map(column->"`"+column+"`").toList()));
        for(String table:tables)before.put(table,f.db.sql("SELECT * FROM "+table+" ORDER BY id").query().listOfRows());
        byte[] document=f.db.sql("SELECT file_content FROM contract_documents WHERE contract_id=:id").param("id",f.legacyContract).query(byte[].class).single();
        Flyway.configure().dataSource(f.dataSource).target("51").load().migrate();
        for(String table:tables)assertThat(f.db.sql("SELECT * FROM "+table+" ORDER BY id").query().listOfRows()).as("V51 preserves %s",table).isEqualTo(before.get(table));
        assertThat(f.db.sql("SELECT file_content FROM contract_documents WHERE contract_id=:id").param("id",f.legacyContract).query(byte[].class).single()).containsExactly(document);
        // Exercise the current services on the latest schema, while comparing every original column.
        Flyway.configure().dataSource(f.dataSource).load().migrate();
        for(String table:tables)assertThat(f.db.sql("SELECT "+originalColumns.get(table)+" FROM "+table+" ORDER BY id").query().listOfRows()).as("Later migrations preserve all original columns in %s",table).isEqualTo(before.get(table));
        assertThat(f.db.sql("SELECT file_content FROM contract_documents WHERE contract_id=:id").param("id",f.legacyContract).query(byte[].class).single()).containsExactly(document);
    }
    @Test void migrationSeedsExistingReadableSequenceWithoutRenamingLegacyCodes(){
        assertThat(f.codes.reserve("HD-2026-NT01-P101")).isEqualTo("HD-2026-NT01-P101-008");
        assertThat(f.db.sql("SELECT code FROM contracts WHERE id=:id").param("id",f.legacyContract).query(String.class).single()).isEqualTo("LEGACY");
    }
    @Test void rolledBackCreationCannotReuseAnAllocatedCode(){
        var issued=new AtomicReference<String>();
        assertThatThrownBy(()->f.run(()->{issued.set(f.codes.reserve("HD-2026-ROLLBACK-P101"));throw new IllegalStateException("fixture rollback");})).isInstanceOf(IllegalStateException.class);
        assertThat(issued.get()).endsWith("-001");assertThat(f.codes.reserve("HD-2026-ROLLBACK-P101")).endsWith("-002");
    }
    @Test void simultaneousParentsWithSmallPoolReceiveUniqueMonotonicNumbers() throws Exception {
        var pool=Executors.newFixedThreadPool(16);var start=new CountDownLatch(1);List<Future<String>> results=new ArrayList<>();
        try{
            for(int i=0;i<32;i++)results.add(pool.submit(()->{start.await();return f.inTx(()->{f.db.sql("SELECT 1").query(Integer.class).single();return f.codes.reserve("HD-2026-CONCURRENT-P101");});}));
            start.countDown();Set<String> codes=new HashSet<>();for(var result:results)assertThat(codes.add(result.get(30,TimeUnit.SECONDS))).isTrue();
            assertThat(codes).hasSize(32).contains("HD-2026-CONCURRENT-P101-001","HD-2026-CONCURRENT-P101-032");
        }finally{pool.shutdownNow();}
    }
    @Test void numberingGrowsBeyond999AndNeverWraps(){
        f.db.sql("INSERT INTO contract_code_counters(code_prefix,last_number) VALUES('HD-2026-GROW-P101',999),('HD-2026-LIMIT-P101',9223372036854775807)").update();
        assertThat(f.codes.reserve("HD-2026-GROW-P101")).isEqualTo("HD-2026-GROW-P101-1000");
        assertThatThrownBy(()->f.codes.reserve("HD-2026-LIMIT-P101")).isInstanceOf(com.thangit.boardinghouse.common.exception.AuthException.class);
    }
    @Test void longestRoomAndPropertyCodesFitTheExpandedColumn(){
        String code=f.codes.reserve(ContractCodeService.prefix(2026,"N".repeat(30),"P".repeat(50)));
        assertThat(code).hasSizeLessThanOrEqualTo(128).endsWith("-001");
    }
    @Test void creationYearUsesVietnamAtUtcYearBoundary(){
        Object previous=org.springframework.test.util.ReflectionTestUtils.getField(BusinessTime.class,"clock");
        try{
            org.springframework.test.util.ReflectionTestUtils.setField(BusinessTime.class,"clock",Clock.fixed(Instant.parse("2026-12-31T17:00:00Z"),ZoneOffset.UTC));
            long room=f.db.sql("SELECT room_id FROM contracts WHERE id=:id").param("id",f.legacyContract).query(Long.class).single();
            assertThat(f.codes.nextCode(room)).startsWith("HD-2027-");
        }finally{org.springframework.test.util.ReflectionTestUtils.setField(BusinessTime.class,"clock",previous);}
    }
    @Test void searchFindsNewAndOldCodesRoomTenantAndPropertyWithinScope(){
        var a=f.booking("0");long id=f.contract(a,"0");
        f.db.sql("UPDATE properties SET name='Unique Search House' WHERE id=:id").param("id",a.property()).update();
        f.db.sql("UPDATE tenant_profiles SET full_name='Unique Search Renter' WHERE id=:id").param("id",a.profile()).update();
        String code=f.db.sql("SELECT code FROM contracts WHERE id=:id").param("id",id).query(String.class).single();
        var admin=new AdminContractRepository(f.db);var tenant=new TenantContractRepository(f.db);
        for(String word:List.of(code.toLowerCase(Locale.ROOT),code.substring(code.length()-5),"unique search renter","UNIQUE SEARCH HOUSE","t")){
            assertThat(admin.list(1,RoleCode.OWNER,a.property(),null,word,null,null,0,50).content()).anyMatch(row->row.id()==id);
            assertThat(tenant.findContracts(5L,null,0,50,"endDate,desc",word)).anyMatch(row->row.id()==id);
            assertThat(admin.list(4,RoleCode.OWNER,null,null,word,null,null,0,50).content()).noneMatch(row->row.id()==id);
            assertThat(tenant.findContracts(6L,null,0,50,"endDate,desc",word)).isEmpty();
        }
        String legacy="HD-19af7ce7-61c9-4c5b-8535-bc47906fd4c4";
        f.db.sql("UPDATE contracts SET code=:code WHERE id=:id").param("code",legacy).param("id",id).update(); // Fixture legacy input only.
        assertThat(admin.list(1,RoleCode.OWNER,null,null,"19AF7CE7",null,null,0,50).content()).anyMatch(row->row.id()==id);
        assertThat(tenant.countContracts(5L,null,"19AF7CE7")).isOne();
    }
}
