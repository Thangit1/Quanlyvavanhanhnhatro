package com.thangit.boardinghouse.repository;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class MeterEvidenceRepository {
    private static final String FIELDS="id,evidence_code,property_id,room_id,meter_type,purpose,stage,event_id,original_name,mime_type,file_size,content_hash,request_key,uploaded_by,uploaded_at,expires_at,state,expires_at<NOW(6) AS expired";
    private final JdbcClient db;
    public MeterEvidenceRepository(JdbcClient db){this.db=db;}
    public Optional<Long> roomProperty(long room){return db.sql("SELECT property_id FROM rooms WHERE id=:id").param("id",room).query(Long.class).optional();}
    public List<Map<String,Object>> retry(long actor,String key){return db.sql("SELECT "+FIELDS+" FROM meter_evidence_files WHERE uploaded_by=:actor AND request_key=:key").param("actor",actor).param("key",key).query().listOfRows();}
    public long pending(long actor,long room){return db.sql("SELECT COUNT(*) FROM meter_evidence_files WHERE uploaded_by=:actor AND room_id=:room AND state='PENDING'").param("actor",actor).param("room",room).query(Long.class).single();}
    /** Must run in a transaction. The counter row lock serializes every room/user for this type/day. */
    public int reserve(LocalDate day,String type){
        db.sql("INSERT INTO meter_evidence_counters(code_date,meter_type,last_number) VALUES(:day,:type,0) ON DUPLICATE KEY UPDATE last_number=last_number").param("day",day).param("type",type).update();
        int current=db.sql("SELECT last_number FROM meter_evidence_counters WHERE code_date=:day AND meter_type=:type FOR UPDATE").param("day",day).param("type",type).query(Integer.class).single();
        if(current>=9999)return 0;
        db.sql("UPDATE meter_evidence_counters SET last_number=:next WHERE code_date=:day AND meter_type=:type").param("next",current+1).param("day",day).param("type",type).update();return current+1;
    }
    public long insert(Map<String,Object> values){var key=new GeneratedKeyHolder();db.sql("INSERT INTO meter_evidence_files(evidence_code,property_id,room_id,meter_type,purpose,stage,original_name,mime_type,file_content,file_size,content_hash,request_key,uploaded_by,expires_at) VALUES(:code,:property,:room,:type,:purpose,:stage,:name,:mime,:bytes,:size,:hash,:key,:actor,DATE_ADD(NOW(6),INTERVAL 48 HOUR))").params(values).update(key,"id");return key.getKey().longValue();}
    public Optional<Map<String,Object>> find(long id){return db.sql("SELECT "+FIELDS+" FROM meter_evidence_files WHERE id=:id").param("id",id).query().listOfRows().stream().findFirst();}
    public Optional<Map<String,Object>> findForUpdate(long id){return db.sql("SELECT "+FIELDS+" FROM meter_evidence_files WHERE id=:id FOR UPDATE").param("id",id).query().listOfRows().stream().findFirst();}
    public List<Map<String,Object>> byCodeForUpdate(String code){return db.sql("SELECT "+FIELDS+" FROM meter_evidence_files WHERE evidence_code=:code FOR UPDATE").param("code",code).query().listOfRows();}
    public int cancel(long id,long actor){return db.sql("UPDATE meter_evidence_files SET state='DELETED',file_content=NULL WHERE id=:id AND uploaded_by=:actor AND state='PENDING' AND event_id IS NULL").param("id",id).param("actor",actor).update();}
    public int expire(){return db.sql("UPDATE meter_evidence_files SET state='EXPIRED',file_content=NULL WHERE state='PENDING' AND event_id IS NULL AND expires_at<NOW(6) ORDER BY id LIMIT 200").update();}
    public int purgeCancelled(){return db.sql("DELETE FROM meter_evidence_files WHERE state IN ('DELETED','EXPIRED') AND event_id IS NULL AND uploaded_at<DATE_SUB(NOW(6),INTERVAL 7 DAY) ORDER BY id LIMIT 200").update();}
    public Optional<byte[]> content(long id){return db.sql("SELECT file_content FROM meter_evidence_files WHERE id=:id AND (state='BOUND' OR (state='PENDING' AND expires_at>=NOW(6)))").param("id",id).query((r,n)->r.getBytes(1)).optional();}
    public int bind(Object id,long event){return db.sql("UPDATE meter_evidence_files SET state='BOUND',event_id=:event WHERE id=:id AND state='PENDING' AND event_id IS NULL AND expires_at>=NOW(6)").param("event",event).param("id",id).update();}
    public List<Map<String,Object>> eventFiles(long event){return db.sql("SELECT id,evidence_code,original_name,mime_type,file_size,stage FROM meter_evidence_files WHERE event_id=:id AND state='BOUND' ORDER BY id").param("id",event).query().listOfRows();}
    public List<Map<String,Object>> history(long room,int page){return db.sql("SELECT e.*,m.meter_type FROM utility_meter_events e JOIN utility_meters m ON m.id=e.meter_id WHERE m.room_id=:room ORDER BY e.id DESC LIMIT 20 OFFSET :offset").param("room",room).param("offset",page*20).query().listOfRows();}
}
