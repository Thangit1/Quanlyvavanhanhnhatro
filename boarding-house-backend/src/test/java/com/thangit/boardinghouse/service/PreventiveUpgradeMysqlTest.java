package com.thangit.boardinghouse.service;
import static org.assertj.core.api.Assertions.*;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

@EnabledIfSystemProperty(named="preventive.mysql",matches="true")
class PreventiveUpgradeMysqlTest {
    @Test void additiveMigrationKeepsEveryOriginalColumnAndLegacyAutomationDisabled()throws Exception{
        var f=new DepositLedgerMysqlTest();f.setup("preventive_upgrade_test_","55");
        long property=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'OLD-PREVENTIVE','Legacy plan house','Test')");
        long plan=f.insert("INSERT INTO preventive_maintenance_plans(property_id,name,asset_category,frequency_type,frequency_interval,start_date,next_run_date,created_by) VALUES("+property+",'Legacy plan','AIR_CONDITIONER','QUARTERLY',2,'2026-01-31','2026-07-31',1)");
        var tables=f.db.sql("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME<>'flyway_schema_history' ORDER BY TABLE_NAME").query(String.class).list();
        Map<String,String> sql=new TreeMap<>();Map<String,List<String>> before=new TreeMap<>();
        for(String t:tables){var cols=f.db.sql("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=:table ORDER BY ORDINAL_POSITION").param("table",t).query(String.class).list();String expressions=String.join(",",cols.stream().map(c->"IF(`"+c+"` IS NULL,'N',CONCAT('V',HEX(`"+c+"`)))").toList());sql.put(t,"SELECT SHA2(CONCAT_WS('|',"+expressions+"),256) FROM `"+t+"` ORDER BY 1");before.put(t,f.db.sql(sql.get(t)).query(String.class).list());}
        Flyway.configure().dataSource(f.dataSource).load().migrate();
        for(String t:tables)assertThat(f.db.sql(sql.get(t)).query(String.class).list()).as("original rows and columns of %s",t).isEqualTo(before.get(t));
        assertThat(f.db.sql("SELECT auto_create FROM preventive_maintenance_plans WHERE id=:id").param("id",plan).query(Boolean.class).single()).isFalse();
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_requests WHERE preventive_plan_id IS NOT NULL").query(Long.class).single()).isZero();
        assertThat(Flyway.configure().dataSource(f.dataSource).load().migrate().migrationsExecuted).isZero();
    }
}
