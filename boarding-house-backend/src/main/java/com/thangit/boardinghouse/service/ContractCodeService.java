package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Business code only. Internal contract IDs and external document snapshots are never rewritten. */
@Service
public class ContractCodeService {
    private final JdbcClient db;
    private final JdbcClient counterDb;
    private final HikariDataSource counterPool;
    private final TransactionTemplate allocation;

    @Autowired
    public ContractCodeService(JdbcClient db,@Value("${spring.datasource.url}") String url,
            @Value("${spring.datasource.username}") String username,@Value("${spring.datasource.password}") String password) {
        this.db = db;
        // A separate small pool prevents REQUIRES_NEW from exhausting a pool held by parent transactions.
        counterPool=new HikariDataSource();counterPool.setJdbcUrl(url);counterPool.setUsername(username);counterPool.setPassword(password);
        counterPool.setMaximumPoolSize(2);counterPool.setMinimumIdle(0);counterPool.setConnectionTimeout(15000);
        counterPool.setPoolName("contract-code-allocations");
        counterDb=JdbcClient.create(counterPool);
        allocation = new TransactionTemplate(new JdbcTransactionManager(counterPool));
        allocation.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        allocation.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }
    /** Isolated fixtures reuse the same database configuration, never the parent's connection pool. */
    public ContractCodeService(JdbcClient db,DriverManagerDataSource source){this(db,source.getUrl(),source.getUsername(),source.getPassword());}
    @jakarta.annotation.PreDestroy public void close(){counterPool.close();}

    public String nextCode(long roomId) {
        // Read metadata in the caller's transaction, before suspending its room/user locks.
        var room = db.sql("SELECT p.code property_code,r.code room_code FROM rooms r JOIN properties p ON p.id=r.property_id WHERE r.id=:id")
                .param("id",roomId).query().singleRow();
        String prefix = prefix(BusinessTime.today(BusinessTime.ZONE).getYear(),
                room.get("property_code").toString(),room.get("room_code").toString());
        return reserve(prefix);
    }

    static String prefix(int year, String property, String room) {
        if(year<1000||year>9999||property==null||property.isBlank()||room==null||room.isBlank())
            throw new AuthException(HttpStatus.CONFLICT,"CONTRACT_CODE_CONTEXT_INVALID","Cần mã khu trọ và mã phòng hợp lệ để cấp mã hợp đồng.");
        String value="HD-"+year+"-"+property.trim().toUpperCase(Locale.ROOT)+"-"+room.trim().toUpperCase(Locale.ROOT);
        if(value.length()>108)throw new AuthException(HttpStatus.CONFLICT,"CONTRACT_CODE_CONTEXT_INVALID","Mã khu trọ và mã phòng vượt giới hạn cấp mã hợp đồng.");
        return value;
    }

    String reserve(String prefix) {
        return allocation.execute(status -> {
            counterDb.sql("INSERT INTO contract_code_counters(code_prefix,last_number) VALUES(:prefix,0) ON DUPLICATE KEY UPDATE last_number=last_number")
                    .param("prefix",prefix).update();
            long value=counterDb.sql("SELECT last_number FROM contract_code_counters WHERE code_prefix=:prefix FOR UPDATE")
                    .param("prefix",prefix).query(Long.class).single();
            String code;
            do {
                if(value==Long.MAX_VALUE)throw new AuthException(HttpStatus.CONFLICT,"CONTRACT_CODE_EXHAUSTED","Dãy mã hợp đồng đã hết khả năng cấp. Liên hệ quản trị viên.");
                value++;
                code=prefix+"-"+String.format(Locale.ROOT,"%03d",value);
                // Protect manually entered legacy codes too; never recycle an occupied code.
            } while(counterDb.sql("SELECT EXISTS(SELECT 1 FROM contracts WHERE code=:code)").param("code",code).query(Boolean.class).single());
            counterDb.sql("UPDATE contract_code_counters SET last_number=:value WHERE code_prefix=:prefix")
                    .param("value",value).param("prefix",prefix).update();
            return code;
        }); // Commit the allocation even if the caller later rolls back creation.
    }
}
