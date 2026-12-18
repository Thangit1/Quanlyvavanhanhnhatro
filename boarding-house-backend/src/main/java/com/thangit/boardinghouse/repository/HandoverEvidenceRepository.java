package com.thangit.boardinghouse.repository;

import java.util.*;
import java.time.LocalDate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class HandoverEvidenceRepository {
    private final JdbcClient db;
    private static final String FIELDS="id,evidence_code,contract_id,property_id,room_id,original_name,mime_type,file_size,content_hash,uploaded_by,uploaded_at,state,expires_at<NOW(6) expired";
    public HandoverEvidenceRepository(JdbcClient db){this.db=db;}
    public JdbcClient database(){return db;}
    public Optional<Map<String,Object>> contract(long id){return contract(id,false);}
    public Optional<Map<String,Object>> contract(long id,boolean current){return db.sql("SELECT c.id,c.tenant_id,c.room_id,c.status,r.property_id FROM contracts c JOIN rooms r ON r.id=c.room_id WHERE c.id=:id"+(current?" FOR UPDATE":"")).param("id",id).query().listOfRows().stream().findFirst();}
    public void lock(long contract){db.sql("SELECT id FROM contracts WHERE id=:id FOR UPDATE").param("id",contract).query(Long.class).single();}
    public long pending(long actor,long contract){return db.sql("SELECT COUNT(*) FROM handover_evidence_files WHERE uploaded_by=:actor AND contract_id=:contract AND state='PENDING' AND expires_at>=NOW(6)").param("actor",actor).param("contract",contract).query(Long.class).single();}
    public Optional<Map<String,Object>> retry(long actor,String key){return db.sql("SELECT "+FIELDS+" FROM handover_evidence_files WHERE uploaded_by=:actor AND request_key=:key").param("actor",actor).param("key",key).query().listOfRows().stream().findFirst();}
    public Optional<Map<String,Object>> find(long id,boolean lock){return db.sql("SELECT "+FIELDS+" FROM handover_evidence_files WHERE id=:id"+(lock?" FOR UPDATE":"")).param("id",id).query().listOfRows().stream().findFirst();}
    public String reserve(LocalDate date,String kind){
        db.sql("INSERT INTO handover_code_counters(code_date,code_kind,last_number) VALUES(:day,:kind,0) ON DUPLICATE KEY UPDATE last_number=last_number").param("day",date).param("kind",kind).update();
        long last=db.sql("SELECT last_number FROM handover_code_counters WHERE code_date=:day AND code_kind=:kind FOR UPDATE").param("day",date).param("kind",kind).query(Long.class).single();
        if(last==Long.MAX_VALUE)throw new com.thangit.boardinghouse.common.exception.AuthException(org.springframework.http.HttpStatus.CONFLICT,"HANDOVER_CODES_EXHAUSTED","Đã hết miền số mã bàn giao; không thể quay vòng mã.");
        db.sql("UPDATE handover_code_counters SET last_number=:next WHERE code_date=:day AND code_kind=:kind").param("next",last+1).param("day",date).param("kind",kind).update();
        return ("REPORT".equals(kind)?"BBBG-":"ANH-BG-")+date.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE)+"-"+String.format(Locale.ROOT,"%04d",last+1);
    }
    public long insert(Map<String,Object> values){var key=new GeneratedKeyHolder();db.sql("INSERT INTO handover_evidence_files(evidence_code,contract_id,property_id,room_id,original_name,mime_type,file_content,file_size,content_hash,request_key,uploaded_by,expires_at) VALUES(:code,:contract,:property,:room,:name,:mime,:bytes,:size,:hash,:key,:actor,DATE_ADD(NOW(6),INTERVAL 48 HOUR))").params(values).update(key,"id");return key.getKey().longValue();}
    public Optional<byte[]> content(long id){return db.sql("SELECT file_content FROM handover_evidence_files WHERE id=:id AND (state='BOUND' OR (state='PENDING' AND expires_at>=NOW(6)))").param("id",id).query((r,n)->r.getBytes(1)).optional();}
    public int cancel(long id,long actor){return db.sql("UPDATE handover_evidence_files SET state='DELETED',file_content=NULL WHERE id=:id AND uploaded_by=:actor AND state='PENDING'").param("id",id).param("actor",actor).update();}
    public void bind(long version,long id,int order){
        int changed=db.sql("UPDATE handover_evidence_files SET state='BOUND' WHERE id=:id AND state='PENDING' AND expires_at>=NOW(6)").param("id",id).update();
        if(changed!=1&&!"BOUND".equals(db.sql("SELECT state FROM handover_evidence_files WHERE id=:id FOR UPDATE").param("id",id).query(String.class).single()))throw new com.thangit.boardinghouse.common.exception.AuthException(org.springframework.http.HttpStatus.CONFLICT,"HANDOVER_EVIDENCE_EXPIRED","Ảnh chờ đã hết hạn trước khi gắn biên bản; vui lòng tải lại.");
        db.sql("INSERT INTO handover_version_evidence(handover_version_id,evidence_id,display_order) VALUES(:version,:id,:position)").param("version",version).param("id",id).param("position",order).update();
    }
    public List<Map<String,Object>> files(long version){return db.sql("SELECT f.id,f.evidence_code,f.original_name,f.mime_type,f.file_size,f.content_hash,f.uploaded_by,f.uploaded_at,u.full_name actor_name FROM handover_version_evidence v JOIN handover_evidence_files f ON f.id=v.evidence_id JOIN users u ON u.id=f.uploaded_by WHERE v.handover_version_id=:id ORDER BY v.display_order").param("id",version).query().listOfRows();}
    public boolean linked(long id,long contract){return db.sql("SELECT COUNT(*) FROM handover_version_evidence e JOIN handover_versions v ON v.id=e.handover_version_id JOIN rental_checkins ci ON ci.id=v.checkin_id WHERE e.evidence_id=:id AND ci.contract_id=:contract").param("id",id).param("contract",contract).query(Long.class).single()>0;}
    public int cleanup(){return db.sql("UPDATE handover_evidence_files SET state='EXPIRED',file_content=NULL WHERE state='PENDING' AND expires_at<NOW(6) ORDER BY id LIMIT 200").update()+db.sql("DELETE FROM handover_evidence_files WHERE state IN ('EXPIRED','DELETED') AND uploaded_at<DATE_SUB(NOW(6),INTERVAL 7 DAY) ORDER BY id LIMIT 200").update()+db.sql("DELETE FROM handover_upload_parts WHERE expires_at<NOW(6) LIMIT 200").update();}
    public List<Map<String,Object>> search(long actor,String scope,String keyword,int page){
        return db.sql("SELECT hv.report_code,hv.paper_reference,hv.version,hv.created_at,c.id contract_id,c.code contract_code,r.code room_code,p.name property_name,u.full_name actor_name FROM handover_versions hv JOIN rental_checkins ci ON ci.id=hv.checkin_id JOIN contracts c ON c.id=ci.contract_id JOIN rooms r ON r.id=c.room_id JOIN properties p ON p.id=r.property_id JOIN users u ON u.id=hv.created_by WHERE "+scope+" AND (LOWER(COALESCE(hv.report_code,'')) LIKE :q OR LOWER(COALESCE(hv.paper_reference,'')) LIKE :q OR LOWER(c.code) LIKE :q OR LOWER(r.code) LIKE :q OR CONCAT('bbbg-',c.id,'-',hv.version) LIKE :q) ORDER BY hv.id DESC LIMIT 21 OFFSET :offset").param("actor",actor).param("q","%"+keyword.trim().toLowerCase(Locale.ROOT)+"%").param("offset",page*20).query().listOfRows();
    }
}
