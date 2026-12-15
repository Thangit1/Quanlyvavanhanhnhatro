package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.security.*;
import com.thangit.boardinghouse.repository.MeterEvidenceRepository;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MeterEvidenceService {
    public record Evidence(long id,String code,String name,String mime,long size,String stage,String state) {}
    public record File(String name,String mime,byte[] bytes) {}
    private final MeterEvidenceRepository repository;
    private final RoomLifecycleGuard rooms;
    private final PropertyImageStorage images;
    public MeterEvidenceService(MeterEvidenceRepository repository,RoomLifecycleGuard rooms,PropertyImageStorage images){this.repository=repository;this.rooms=rooms;this.images=images;}
    private static AuthException error(HttpStatus status,String code,String message){return new AuthException(status,code,message);}
    private static AuthException denied(){return error(HttpStatus.NOT_FOUND,"METER_EVIDENCE_NOT_FOUND","Không tìm thấy ảnh công tơ trong phạm vi được phép.");}
    private long access(AuthenticatedUser p,long room,String purpose,boolean write){
        if(p==null||!Set.of(RoleCode.OWNER,RoleCode.MANAGER).contains(p.activeRole()))throw denied();
        Long property=repository.roomProperty(room).orElseThrow(MeterEvidenceService::denied);
        rooms.access(p,property);
        if(write&&p.activeRole()==RoleCode.MANAGER)rooms.capability(p,property,"REPLACEMENT".equals(purpose)?PropertyAuthorization.Capability.FINANCE_WRITE:PropertyAuthorization.Capability.CONTRACT_APPROVE);
        return property;
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public Evidence upload(AuthenticatedUser p,long room,String type,String purpose,String stage,String key,MultipartFile file) throws java.io.IOException {
        long property=access(p,room,purpose,true);
        if(!Set.of("ELECTRICITY","WATER").contains(type)||!Set.of("INITIAL","REPLACEMENT","ONBOARDING").contains(purpose)||!Set.of("INSTALLATION","REMOVAL").contains(stage)||("INITIAL".equals(purpose)&&!"INSTALLATION".equals(stage))||key==null||key.isBlank()||key.length()>100)
            throw error(HttpStatus.BAD_REQUEST,"METER_EVIDENCE_INVALID","Loại công tơ, công đoạn và khóa gửi lại không hợp lệ.");
        // Reuse the real image decoder/size/dimension checks; retain original validated bytes as evidence.
        byte[] bytes=images.validateEvidence(file);
        String hash;
        try{hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(Exception e){throw new IllegalStateException(e);}
        rooms.lockRoom(room);
        var old=repository.retry(p.id(),key);
        if(!old.isEmpty()){
            var row=old.getFirst();
            if(number(row,"room_id")!=room||!type.equals(row.get("meter_type"))||!purpose.equals(row.get("purpose"))||!stage.equals(row.get("stage"))||!hash.equals(row.get("content_hash"))||!Set.of("PENDING","BOUND").contains(row.get("state"))||("PENDING".equals(row.get("state"))&&expired(row)))throw error(HttpStatus.CONFLICT,"METER_EVIDENCE_RETRY_CONFLICT","Khóa tải ảnh đã được dùng cho nội dung khác hoặc ảnh đã hết hạn.");
            return metadata(row);
        }
        if(repository.pending(p.id(),room)>=20)
            throw error(HttpStatus.CONFLICT,"METER_EVIDENCE_PENDING_LIMIT","Có quá nhiều ảnh chờ của phòng này. Hãy xóa ảnh không dùng trước khi tải tiếp.");
        LocalDate day=BusinessTime.today(ZoneId.of("Asia/Ho_Chi_Minh"));
        int next=repository.reserve(day,type);
        if(next==0)throw error(HttpStatus.CONFLICT,"METER_EVIDENCE_CODES_EXHAUSTED","Đã hết 9.999 mã minh chứng cho loại công tơ này trong ngày. Không thể cấp lại hoặc quay vòng mã.");
        String code="MC-"+("ELECTRICITY".equals(type)?"DIEN":"NUOC")+"-"+day.format(DateTimeFormatter.BASIC_ISO_DATE)+"-"+String.format(Locale.ROOT,"%04d",next);
        String name=Objects.toString(file.getOriginalFilename(),"meter-image").replaceAll("[\\r\\n\\\\/]","_");name=name.substring(0,Math.min(180,name.length()));
        long generated;
        var values=new HashMap<String,Object>();values.put("code",code);values.put("property",property);values.put("room",room);values.put("type",type);values.put("purpose",purpose);values.put("stage",stage);values.put("name",name);values.put("mime",file.getContentType());values.put("bytes",bytes);values.put("size",bytes.length);values.put("hash",hash);values.put("key",key);values.put("actor",p.id());
        try{generated=repository.insert(values);}
        catch(org.springframework.dao.DuplicateKeyException e){throw error(HttpStatus.CONFLICT,"METER_EVIDENCE_RETRY_CONFLICT","Yêu cầu tải ảnh đã được xử lý; gửi lại cùng khóa để lấy kết quả.");}
        return new Evidence(generated,code,name,file.getContentType(),bytes.length,stage,"PENDING");
    }
    @Transactional(readOnly=true) public File file(AuthenticatedUser p,long id){
        var row=find(id);access(p,number(row,"room_id"),Objects.toString(row.get("purpose")),false);
        if(!"BOUND".equals(row.get("state"))&&(!"PENDING".equals(row.get("state"))||number(row,"uploaded_by")!=p.id()||expired(row)))throw denied();
        return new File(row.get("original_name").toString(),row.get("mime_type").toString(),repository.content(id).orElseThrow(MeterEvidenceService::denied));
    }
    @Transactional public void delete(AuthenticatedUser p,long id){
        var row=find(id);access(p,number(row,"room_id"),Objects.toString(row.get("purpose")),true);
        rooms.lockRoom(number(row,"room_id"));
        var current=repository.findForUpdate(id).orElseThrow(MeterEvidenceService::denied);
        if(number(current,"uploaded_by")==p.id()&&Set.of("DELETED","EXPIRED").contains(current.get("state")))return;
        int changed=repository.cancel(id,p.id());
        if(changed!=1)throw error(HttpStatus.CONFLICT,"METER_EVIDENCE_LOCKED","Ảnh đã gắn lịch sử hoặc không còn là ảnh chờ của bạn; không thể xóa.");
    }
    @Transactional public int cleanup(){
        // Current writes recheck PENDING under row locks: attaching and expiry cannot both win.
        return repository.expire()+repository.purgeCancelled();
    }
    @Transactional(readOnly=true) public List<Map<String,Object>> history(AuthenticatedUser p,long room,int page){
        access(p,room,"INITIAL",false);
        if(page<0||page>10000)throw error(HttpStatus.BAD_REQUEST,"PAGE_INVALID","Trang không hợp lệ.");
        var events=repository.history(room,page);
        for(var event:events)event.put("evidenceFiles",repository.eventFiles(number(event,"id")));
        return events;
    }
    private Map<String,Object> find(long id){return repository.find(id).orElseThrow(MeterEvidenceService::denied);}
    private static boolean expired(Map<String,Object> row){Object value=row.get("expired");return Boolean.TRUE.equals(value)||(value instanceof Number n && n.intValue()!=0);}
    private static long number(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    private static Evidence metadata(Map<String,Object> r){return new Evidence(number(r,"id"),r.get("evidence_code").toString(),r.get("original_name").toString(),r.get("mime_type").toString(),number(r,"file_size"),r.get("stage").toString(),r.get("state").toString());}
    public static List<Map<String,Object>> forEvent(JdbcClient db,long event){return new MeterEvidenceRepository(db).eventFiles(event); }
    /** Called inside the existing event transaction AFTER its business validations and INSERT. */
    public static void attach(JdbcClient db,AuthenticatedUser p,long room,String type,String purpose,String reference,long event){
        if(reference==null||(!reference.startsWith("MC-DIEN-")&&!reference.startsWith("MC-NUOC-")))return; // Legacy manual evidence remains compatible.
        var repository=new MeterEvidenceRepository(db);
        String[] codes=reference.split(",",-1);
        if(codes.length>2||new HashSet<>(Arrays.asList(codes)).size()!=codes.length)throw error(HttpStatus.BAD_REQUEST,"METER_EVIDENCE_INVALID","Chỉ gắn tối đa một ảnh tháo và một ảnh lắp.");
        var stages=new HashSet<String>();
        for(String raw:codes){
            String code=raw.trim();
            if(!code.matches("MC-(DIEN|NUOC)-[0-9]{8}-[0-9]{4}"))throw denied();
            var rows=repository.byCodeForUpdate(code);
            if(rows.isEmpty())throw denied();var row=rows.getFirst();
            if(number(row,"room_id")!=room||number(row,"uploaded_by")!=p.id()||!type.equals(row.get("meter_type"))||!purpose.equals(row.get("purpose"))||!"PENDING".equals(row.get("state"))||expired(row)||!stages.add(row.get("stage").toString()))throw denied();
            if("INITIAL".equals(purpose)&&!"INSTALLATION".equals(row.get("stage")))throw denied();
            int updated=repository.bind(row.get("id"),event);
            if(updated!=1)throw denied();
        }
    }
}
