package com.thangit.boardinghouse.repository;

import java.util.*;
import java.time.LocalDate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class DepositEvidenceRepository {
    private final JdbcClient db;
    private static final String FIELDS="id,evidence_code,deposit_id,property_id,owner_id,original_name,mime_type,file_size,content_hash,uploaded_by,uploaded_at,state,expires_at<NOW(6) expired";
    public DepositEvidenceRepository(JdbcClient db){this.db=db;}
    public JdbcClient database(){return db;}
    public long pending(long actor,long deposit){return db.sql("SELECT COUNT(*) FROM deposit_evidence_files WHERE uploaded_by=:actor AND deposit_id=:deposit AND state='PENDING' AND expires_at>=NOW(6) FOR UPDATE").param("actor",actor).param("deposit",deposit).query(Long.class).single();}
    public Optional<Map<String,Object>> retry(long actor,String key){return db.sql("SELECT "+FIELDS+" FROM deposit_evidence_files WHERE uploaded_by=:actor AND request_key=:key FOR UPDATE").param("actor",actor).param("key",key).query().listOfRows().stream().findFirst();}
    public Optional<Map<String,Object>> find(long id,boolean lock){return db.sql("SELECT "+FIELDS+" FROM deposit_evidence_files WHERE id=:id"+(lock?" FOR UPDATE":"")).param("id",id).query().listOfRows().stream().findFirst();}
    public String reserve(LocalDate date,String kind){
        db.sql("INSERT INTO deposit_document_counters(code_date,code_kind,last_number) VALUES(:day,:kind,0) ON DUPLICATE KEY UPDATE last_number=last_number").param("day",date).param("kind",kind).update();
        long last=db.sql("SELECT last_number FROM deposit_document_counters WHERE code_date=:day AND code_kind=:kind FOR UPDATE").param("day",date).param("kind",kind).query(Long.class).single();
        if(last==Long.MAX_VALUE)throw new com.thangit.boardinghouse.common.exception.AuthException(org.springframework.http.HttpStatus.CONFLICT,"DEPOSIT_CODES_EXHAUSTED","Đã hết miền số mã tiền cọc; không thể quay vòng mã.");
        db.sql("UPDATE deposit_document_counters SET last_number=:next WHERE code_date=:day AND code_kind=:kind").param("next",last+1).param("day",date).param("kind",kind).update();
        return ("IMAGE".equals(kind)?"ANH-COC-":kind+"-")+date.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE)+"-"+String.format(Locale.ROOT,"%04d",last+1);
    }
    public long insert(Map<String,Object> values){var key=new GeneratedKeyHolder();db.sql("INSERT INTO deposit_evidence_files(evidence_code,deposit_id,property_id,owner_id,contract_id,booking_id,original_name,mime_type,file_content,file_size,content_hash,request_key,uploaded_by,expires_at) VALUES(:code,:deposit,:property,:owner,:contract,:booking,:name,:mime,:bytes,:size,:hash,:key,:actor,DATE_ADD(NOW(6),INTERVAL 48 HOUR))").params(values).update(key,"id");return key.getKey().longValue();}
    public Optional<byte[]> content(long id){return db.sql("SELECT file_content FROM deposit_evidence_files WHERE id=:id AND (state IN ('BOUND','SUBMITTED') OR (state='PENDING' AND expires_at>=NOW(6)))").param("id",id).query((r,n)->r.getBytes(1)).optional();}
    public int cancel(long id,long actor){return db.sql("UPDATE deposit_evidence_files SET state='DELETED',file_content=NULL WHERE id=:id AND uploaded_by=:actor AND state='PENDING'").param("id",id).param("actor",actor).update();}
    public List<Map<String,Object>> files(String column,long id){
        if(!Set.of("request_id","transaction_id").contains(column))throw new IllegalArgumentException();
        return db.sql("SELECT f.id,f.evidence_code,f.original_name,f.mime_type,f.file_size,f.content_hash,f.uploaded_by,f.uploaded_at,u.full_name actor_name FROM deposit_evidence_links l JOIN deposit_evidence_files f ON f.id=l.evidence_id JOIN users u ON u.id=f.uploaded_by WHERE l."+column+"=:id ORDER BY f.id").param("id",id).query().listOfRows();
    }
    public int cleanup(){return db.sql("UPDATE deposit_evidence_files SET state='EXPIRED',file_content=NULL WHERE state='PENDING' AND expires_at<NOW(6) ORDER BY id LIMIT 200").update()+db.sql("DELETE FROM deposit_upload_parts WHERE expires_at<NOW(6) LIMIT 200").update();}
}
