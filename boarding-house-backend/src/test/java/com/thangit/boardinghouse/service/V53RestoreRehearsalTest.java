package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import java.nio.file.*;
import java.util.regex.Pattern;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Opt-in migration only on a verified private restore. Never starts application jobs. */
@EnabledIfSystemProperty(named="v53.rehearsal",matches="true")
class V53RestoreRehearsalTest {
    @Test void restoredV52MigratesOnceAndValidates() throws Exception {
        int port=Integer.getInteger("prompt03.mysql.port",0);
        if(port!=13319)throw new IllegalArgumentException("Rehearsal must use dedicated 13319");
        String artifacts=System.getProperty("qa.artifact.root","").replace('\\','/');
        String datadir=System.getProperty("qa.mysql.datadir","").replace('\\','/');
        if(!artifacts.startsWith("D:/DATN/test-data/artifacts/v53-final/")||!datadir.startsWith("D:/DATN/test-data/mysql/v53-final/"))throw new IllegalArgumentException("Private task paths required");
        String manifest=Files.readString(Path.of(artifacts,"restore-verified-private.json"));
        var match=Pattern.compile("\"schema\"\\s*:\\s*\"([a-zA-Z0-9_]+)\"").matcher(manifest);
        if(!match.find())throw new IllegalArgumentException("Verified restore manifest required");
        var ds=new DriverManagerDataSource("jdbc:mysql://127.0.0.1:"+port+"/"+match.group(1)+"?serverTimezone=UTC","root","");
        var db=JdbcClient.create(ds);
        assertThat(db.sql("SELECT @@datadir").query(String.class).single().replace('\\','/').replaceAll("/+$", "")).isEqualToIgnoringCase(datadir.replaceAll("/+$", ""));
        assertThat(db.sql("SELECT MAX(CAST(version AS UNSIGNED)) FROM flyway_schema_history WHERE success=1").query(Integer.class).single()).isEqualTo(52);
        var flyway=Flyway.configure().dataSource(ds).target("53").load();
        assertThat(flyway.info().pending()).extracting(info->info.getVersion().toString()).containsExactly("53");
        // Explicit validate treats pending migrations as an error; allow only the already asserted pending V53.
        Flyway.configure().dataSource(ds).target("53").ignoreMigrationPatterns("*:pending").load().validate();
        assertThat(flyway.migrate().migrationsExecuted).isOne();flyway.validate();
        assertThat(db.sql("SELECT MAX(CAST(version AS UNSIGNED)) FROM flyway_schema_history WHERE success=1").query(Integer.class).single()).isEqualTo(53);
        assertThat(db.sql("SELECT COUNT(*) FROM deposit_evidence_files").query(Long.class).single()).isZero();
        assertThat(db.sql("SELECT COUNT(*) FROM deposit_transactions WHERE confirmation_mode IS NOT NULL").query(Long.class).single()).isZero();
    }
}
