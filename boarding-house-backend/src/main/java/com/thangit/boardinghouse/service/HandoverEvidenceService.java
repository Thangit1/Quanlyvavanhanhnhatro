package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.HandoverEvidenceRepository;
import com.thangit.boardinghouse.security.*;
import java.util.*;
import java.security.MessageDigest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class HandoverEvidenceService {
    public record Evidence(long id,String code,String name,String mime,long size,String state){}
    public record File(String name,String mime,byte[] bytes){}
    private final HandoverEvidenceRepository repository;
    private final RoomLifecycleGuard rooms;
    private final PropertyImageStorage images;
    public HandoverEvidenceService(HandoverEvidenceRepository repository,RoomLifecycleGuard rooms,PropertyImageStorage images){this.repository=repository;this.rooms=rooms;this.images=images;}
    private static AuthException denied(){return new AuthException(HttpStatus.NOT_FOUND,"HANDOVER_EVIDENCE_NOT_FOUND","Không tìm thấy ảnh bàn giao trong phạm vi được phép.");}
    private static AuthException invalid(String message){return new AuthException(HttpStatus.CONFLICT,"HANDOVER_EVIDENCE_INVALID",message);}
    private Map<String,Object> access(AuthenticatedUser p,long contract,boolean write){
        return access(p,contract,write,false);
    }
    private Map<String,Object> access(AuthenticatedUser p,long contract,boolean write,boolean current){
        if(p==null)throw denied();var c=repository.contract(contract,current).orElseThrow(HandoverEvidenceService::denied);
        if(p.activeRole()==RoleCode.TENANT){if(write||number(c,"tenant_id")!=p.id())throw denied();}
        else if(Set.of(RoleCode.OWNER,RoleCode.MANAGER).contains(p.activeRole())){rooms.access(p,number(c,"property_id"));if(write&&p.activeRole()==RoleCode.MANAGER)rooms.capability(p,number(c,"property_id"),PropertyAuthorization.Capability.CONTRACT_APPROVE);}
        else throw denied();
        if(write&&!"PENDING_CONFIRMATION".equals(c.get("status")))throw invalid("Chỉ tải hoặc thay đổi ảnh trước khi hoàn tất nhận phòng.");
        return c;
    }
    @Transactional
    public Evidence upload(AuthenticatedUser p,long contract,String key,MultipartFile file){
        access(p,contract,true);rooms.lockContract(contract);repository.lock(contract);var c=access(p,contract,true,true);
        if(key==null||key.isBlank()||key.length()>100)throw invalid("Khóa tải lại ảnh không hợp lệ.");
        byte[] bytes=images.validateEvidence(file);String hash=hash(bytes);
        var prior=repository.retry(p.id(),key);
        if(prior.isPresent()){var row=prior.get();if(number(row,"contract_id")!=contract||!hash.equals(row.get("content_hash"))||!Set.of("PENDING","BOUND").contains(row.get("state"))||("PENDING".equals(row.get("state"))&&expired(row)))throw invalid("Khóa tải ảnh đã dùng cho nội dung khác hoặc ảnh đã hết hạn.");return metadata(row);}
        if(repository.pending(p.id(),contract)>=20)throw invalid("Tối đa 20 ảnh chờ cho mỗi người và hợp đồng; hãy xóa ảnh không dùng.");
        String code=repository.reserve(BusinessTime.today(BusinessTime.ZONE),"IMAGE");
        String name=Objects.toString(file.getOriginalFilename(),"handover-image").replaceAll("[\\r\\n\\\\/]","_");name=name.substring(0,Math.min(180,name.length()));
        var values=new HashMap<String,Object>();values.put("code",code);values.put("contract",contract);values.put("property",c.get("property_id"));values.put("room",c.get("room_id"));values.put("name",name);values.put("mime",file.getContentType());values.put("bytes",bytes);values.put("size",bytes.length);values.put("hash",hash);values.put("key",key);values.put("actor",p.id());
        long id=repository.insert(values);return new Evidence(id,code,name,file.getContentType(),bytes.length,"PENDING");
    }
    @Transactional(readOnly=true) public File file(AuthenticatedUser p,long id){
        var row=repository.find(id,false).orElseThrow(HandoverEvidenceService::denied);long contract=number(row,"contract_id");access(p,contract,false);
        if("BOUND".equals(row.get("state"))){if(!repository.linked(id,contract))throw denied();}
        else if(!"PENDING".equals(row.get("state"))||p.activeRole()==RoleCode.TENANT||number(row,"uploaded_by")!=p.id()||expired(row))throw denied();
        if(p.activeRole()!=RoleCode.TENANT)rooms.access(p,number(row,"property_id"));
        return new File(row.get("original_name").toString(),row.get("mime_type").toString(),repository.content(id).orElseThrow(HandoverEvidenceService::denied));
    }
    @Transactional public void delete(AuthenticatedUser p,long id){
        var row=repository.find(id,false).orElseThrow(HandoverEvidenceService::denied);long contract=number(row,"contract_id");access(p,contract,true);rooms.lockContract(contract);repository.lock(contract);access(p,contract,true,true);row=repository.find(id,true).orElseThrow(HandoverEvidenceService::denied);
        if(number(row,"uploaded_by")!=p.id())throw denied();if(Set.of("DELETED","EXPIRED").contains(row.get("state")))return;
        if(repository.cancel(id,p.id())!=1)throw invalid("Ảnh đã gắn biên bản lịch sử, không thể xóa hoặc ghi đè.");
    }
    @Transactional public int cleanup(){return repository.cleanup();}
    public record PartResult(boolean complete,Evidence evidence){}
    @Transactional(rollbackFor=Exception.class)
    public PartResult uploadPart(AuthenticatedUser p,long contract,String key,int index,int total,String name,String mime,String expectedHash,MultipartFile part) throws java.io.IOException {
        access(p,contract,true);rooms.lockContract(contract);repository.lock(contract);access(p,contract,true,true);
        if(key==null||key.isBlank()||key.length()>100||index<0||index>=total||total<1||total>5||name==null||name.length()>180||!name.toLowerCase(Locale.ROOT).matches(".*\\.(jpe?g|png|webp)$")||!Set.of("image/jpeg","image/png","image/webp").contains(mime)||expectedHash==null||!expectedHash.matches("[a-f0-9]{64}")||part==null||part.isEmpty()||part.getSize()>1048576)throw invalid("Phần ảnh tải lên không hợp lệ; tối đa 5 MB cho ảnh hoàn chỉnh.");
        var retry=repository.retry(p.id(),key);
        if(retry.isPresent()){var old=retry.get();if(number(old,"contract_id")!=contract||!expectedHash.equals(old.get("content_hash"))||!Set.of("PENDING","BOUND").contains(old.get("state"))||("PENDING".equals(old.get("state"))&&expired(old)))throw invalid("Khóa tải ảnh đã dùng hoặc hết hạn.");return new PartResult(true,metadata(old));}
        var db=repository.database();byte[] bytes=part.getBytes();String partHash=hash(bytes);
        db.sql("DELETE FROM handover_upload_parts WHERE uploaded_by=:actor AND request_key=:key AND expires_at<NOW(6)").param("actor",p.id()).param("key",key).update();
        long pending=db.sql("SELECT COUNT(DISTINCT request_key) FROM handover_upload_parts WHERE uploaded_by=:actor AND contract_id=:contract").param("actor",p.id()).param("contract",contract).query(Long.class).single();
        var parts=db.sql("SELECT * FROM handover_upload_parts WHERE uploaded_by=:actor AND request_key=:key ORDER BY part_index FOR UPDATE").param("actor",p.id()).param("key",key).query().listOfRows();
        if(parts.isEmpty()&&pending>=20)throw invalid("Có quá nhiều ảnh đang tải; chờ ảnh tạm hết hạn hoặc hoàn tất lượt tải.");
        for(var old:parts)if(number(old,"contract_id")!=contract||number(old,"total_parts")!=total||!name.equals(old.get("original_name"))||!mime.equals(old.get("mime_type"))||!expectedHash.equals(old.get("expected_hash"))||(number(old,"part_index")==index&&!partHash.equals(old.get("part_hash"))))throw invalid("Nội dung hoặc khóa phần ảnh không khớp lượt tải.");
        db.sql("INSERT INTO handover_upload_parts(uploaded_by,request_key,part_index,contract_id,original_name,mime_type,total_parts,expected_hash,part_hash,file_content,expires_at) VALUES(:actor,:key,:part,:contract,:name,:mime,:total,:expected,:hash,:bytes,DATE_ADD(NOW(6),INTERVAL 1 HOUR)) ON DUPLICATE KEY UPDATE request_key=request_key").param("actor",p.id()).param("key",key).param("part",index).param("contract",contract).param("name",name).param("mime",mime).param("total",total).param("expected",expectedHash).param("hash",partHash).param("bytes",bytes).update();
        parts=db.sql("SELECT * FROM handover_upload_parts WHERE uploaded_by=:actor AND request_key=:key ORDER BY part_index").param("actor",p.id()).param("key",key).query().listOfRows();
        if(parts.size()!=total)return new PartResult(false,null);
        var output=new java.io.ByteArrayOutputStream();for(var row:parts)output.write((byte[])row.get("file_content"));byte[] full=output.toByteArray();
        if(!hash(full).equals(expectedHash))throw invalid("Nội dung ảnh hoàn chỉnh không khớp checksum; hãy tải lại.");
        Evidence saved=upload(p,contract,key,new BytesFile(name,mime,full));
        db.sql("DELETE FROM handover_upload_parts WHERE uploaded_by=:actor AND request_key=:key").param("actor",p.id()).param("key",key).update();return new PartResult(true,saved);
    }
    private record BytesFile(String originalFilename,String contentType,byte[] bytes) implements MultipartFile {
        public String getName(){return "file";}public String getOriginalFilename(){return originalFilename;}public String getContentType(){return contentType;}public boolean isEmpty(){return bytes.length==0;}public long getSize(){return bytes.length;}public byte[] getBytes(){return bytes;}public java.io.InputStream getInputStream(){return new java.io.ByteArrayInputStream(bytes);}public void transferTo(java.io.File target) throws java.io.IOException {java.nio.file.Files.write(target.toPath(),bytes);}
    }
    @Transactional(readOnly=true) public List<Map<String,Object>> search(AuthenticatedUser p,String keyword,int page){
        if(p==null)throw denied();if(page<0||page>10000||keyword==null||keyword.length()>128)throw invalid("Điều kiện tra cứu không hợp lệ.");
        String scope=switch(p.activeRole()){case OWNER->"p.owner_id=:actor";case MANAGER->"EXISTS(SELECT 1 FROM property_managers pm WHERE pm.property_id=p.id AND pm.manager_id=:actor)";case TENANT->"c.tenant_id=:actor";default->throw denied();};
        return repository.search(p.id(),scope,keyword,page);
    }
    /** Runs in the caller's saveHandover transaction after contract/checkin locks. */
    public static List<Map<String,Object>> prepare(org.springframework.jdbc.core.simple.JdbcClient db,AuthenticatedUser actor,long contract,long room,List<Long> ids){
        if(ids==null||ids.isEmpty())return List.of();
        if(ids.size()>20||ids.stream().anyMatch(Objects::isNull)||new HashSet<>(ids).size()!=ids.size())throw invalid("Chọn tối đa 20 ảnh riêng biệt.");
        var repo=new HandoverEvidenceRepository(db);var rows=new HashMap<Long,Map<String,Object>>();
        for(long id:ids.stream().sorted().toList()){
            var r=repo.find(id,true).orElseThrow(HandoverEvidenceService::denied);
            if(number(r,"contract_id")!=contract||number(r,"room_id")!=room)throw denied();
            if("PENDING".equals(r.get("state"))){if(number(r,"uploaded_by")!=actor.id()||expired(r))throw denied();}
            else if(!"BOUND".equals(r.get("state"))||!repo.linked(id,contract))throw denied();
            rows.put(id,r);
        }
        return ids.stream().map(rows::get).toList();
    }
    public static List<Map<String,Object>> manifest(List<Map<String,Object>> rows){return rows.stream().map(r->{Map<String,Object> m=new LinkedHashMap<>();for(String key:List.of("id","evidence_code","original_name","mime_type","file_size","content_hash"))m.put(key,r.get(key));return m;}).toList();}
    private static Evidence metadata(Map<String,Object> r){return new Evidence(number(r,"id"),r.get("evidence_code").toString(),r.get("original_name").toString(),r.get("mime_type").toString(),number(r,"file_size"),r.get("state").toString());}
    private static boolean expired(Map<String,Object> r){Object v=r.get("expired");return Boolean.TRUE.equals(v)||(v instanceof Number n&&n.intValue()!=0);}
    private static long number(Map<String,Object> r,String key){return ((Number)r.get(key)).longValue();}
    private static String hash(byte[] bytes){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
}
