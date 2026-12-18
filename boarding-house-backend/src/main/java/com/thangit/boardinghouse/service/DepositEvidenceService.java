package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.DepositEvidenceRepository;
import com.thangit.boardinghouse.security.*;
import java.util.*;
import java.security.MessageDigest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.web.multipart.MultipartFile;

@Service
public class DepositEvidenceService {
    public record Evidence(long id,String code,String name,String mime,long size,String state){}
    public record File(String name,String mime,byte[] bytes){}
    private final DepositEvidenceRepository repository;
    private final DepositLedgerService ledger;
    private final PropertyImageStorage images;
    public DepositEvidenceService(DepositEvidenceRepository repository,DepositLedgerService ledger,PropertyImageStorage images){this.repository=repository;this.ledger=ledger;this.images=images;}
    private static AuthException denied(){return new AuthException(HttpStatus.NOT_FOUND,"DEPOSIT_EVIDENCE_NOT_FOUND","Không tìm thấy ảnh tiền cọc trong phạm vi được phép.");}
    private static AuthException invalid(String message){return new AuthException(HttpStatus.CONFLICT,"DEPOSIT_EVIDENCE_INVALID",message);}
    private Map<String,Object> access(AuthenticatedUser p,long deposit,boolean write){return access(p,deposit,write,false);}
    private Map<String,Object> access(AuthenticatedUser p,long deposit,boolean write,boolean current){return ledger.evidenceAccess(p,deposit,write);}
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Evidence upload(AuthenticatedUser p,long deposit,String key,MultipartFile file){
        access(p,deposit,true);var c=access(p,deposit,true,true);
        if(key==null||key.isBlank()||key.length()>100)throw invalid("Khóa tải lại ảnh không hợp lệ.");
        byte[] bytes=images.validateEvidence(file);String hash=hash(bytes);
        var prior=repository.retry(p.id(),key);
        if(prior.isPresent()){var row=prior.get();if(number(row,"deposit_id")!=deposit||!hash.equals(row.get("content_hash"))||!Set.of("PENDING","BOUND").contains(row.get("state"))||("PENDING".equals(row.get("state"))&&expired(row)))throw invalid("Khóa tải ảnh đã dùng cho nội dung khác hoặc ảnh đã hết hạn.");return metadata(row);}
        if(repository.pending(p.id(),deposit)>=20)throw invalid("Tối đa 20 ảnh chờ cho mỗi người và sổ cọc; hãy xóa ảnh không dùng.");
        String code=repository.reserve(BusinessTime.today(BusinessTime.ZONE),"IMAGE");
        String name=Objects.toString(file.getOriginalFilename(),"deposit-image").replaceAll("[\\r\\n\\\\/]","_");name=name.substring(0,Math.min(180,name.length()));
        var values=new HashMap<String,Object>();values.put("code",code);values.put("deposit",deposit);values.put("property",c.get("property_id"));values.put("owner",repository.database().sql("SELECT owner_id FROM properties WHERE id=:id").param("id",c.get("property_id")).query(Long.class).single());values.put("contract",c.get("contract_id"));values.put("booking",c.get("booking_id"));values.put("name",name);values.put("mime",file.getContentType());values.put("bytes",bytes);values.put("size",bytes.length);values.put("hash",hash);values.put("key",key);values.put("actor",p.id());
        long id=repository.insert(values);return new Evidence(id,code,name,file.getContentType(),bytes.length,"PENDING");
    }
    @Transactional(readOnly=true) public File file(AuthenticatedUser p,long id){
        var row=repository.find(id,false).orElseThrow(DepositEvidenceService::denied);long deposit=number(row,"deposit_id");access(p,deposit,false);
        if(Set.of("BOUND","SUBMITTED").contains(row.get("state"))){
            if(repository.database().sql("SELECT COUNT(*) FROM deposit_evidence_links WHERE evidence_id=:id").param("id",id).query(Long.class).single()!=1)throw denied();
        } else if(!"PENDING".equals(row.get("state"))||number(row,"uploaded_by")!=p.id()||expired(row))throw denied();
        return new File(row.get("original_name").toString(),row.get("mime_type").toString(),repository.content(id).orElseThrow(DepositEvidenceService::denied));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) public void delete(AuthenticatedUser p,long id){
        var row=repository.find(id,false).orElseThrow(DepositEvidenceService::denied);long deposit=number(row,"deposit_id");access(p,deposit,true);access(p,deposit,true,true);row=repository.find(id,true).orElseThrow(DepositEvidenceService::denied);
        if(number(row,"uploaded_by")!=p.id())throw denied();if(Set.of("DELETED","EXPIRED").contains(row.get("state")))return;
        if(repository.cancel(id,p.id())!=1)throw invalid("Ảnh đã gắn giao dịch lịch sử, không thể xóa hoặc ghi đè.");
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) public int cleanup(){return repository.cleanup();}
    public record PartResult(boolean complete,Evidence evidence){}
    @Transactional(rollbackFor=Exception.class,isolation=Isolation.READ_COMMITTED)
    public PartResult uploadPart(AuthenticatedUser p,long deposit,String key,int index,int total,String name,String mime,String expectedHash,MultipartFile part) throws java.io.IOException {
        access(p,deposit,true);access(p,deposit,true,true);
        if(key==null||key.isBlank()||key.length()>100||index<0||index>=total||total<1||total>5||name==null||name.length()>180||!name.toLowerCase(Locale.ROOT).matches(".*\\.(jpe?g|png|webp)$")||!Set.of("image/jpeg","image/png","image/webp").contains(mime)||expectedHash==null||!expectedHash.matches("[a-f0-9]{64}")||part==null||part.isEmpty()||part.getSize()>1048576)throw invalid("Phần ảnh tải lên không hợp lệ; tối đa 5 MB cho ảnh hoàn chỉnh.");
        var retry=repository.retry(p.id(),key);
        if(retry.isPresent()){var old=retry.get();if(number(old,"deposit_id")!=deposit||!expectedHash.equals(old.get("content_hash"))||!Set.of("PENDING","BOUND").contains(old.get("state"))||("PENDING".equals(old.get("state"))&&expired(old)))throw invalid("Khóa tải ảnh đã dùng hoặc hết hạn.");return new PartResult(true,metadata(old));}
        var db=repository.database();byte[] bytes=part.getBytes();String partHash=hash(bytes);
        db.sql("DELETE FROM deposit_upload_parts WHERE uploaded_by=:actor AND request_key=:key AND expires_at<NOW(6)").param("actor",p.id()).param("key",key).update();
        long pending=db.sql("SELECT COUNT(DISTINCT request_key) FROM deposit_upload_parts WHERE uploaded_by=:actor AND deposit_id=:deposit FOR UPDATE").param("actor",p.id()).param("deposit",deposit).query(Long.class).single();
        var parts=db.sql("SELECT * FROM deposit_upload_parts WHERE uploaded_by=:actor AND request_key=:key ORDER BY part_index FOR UPDATE").param("actor",p.id()).param("key",key).query().listOfRows();
        if(parts.isEmpty()&&pending>=20)throw invalid("Có quá nhiều ảnh đang tải; chờ ảnh tạm hết hạn hoặc hoàn tất lượt tải.");
        for(var old:parts)if(number(old,"deposit_id")!=deposit||number(old,"total_parts")!=total||!name.equals(old.get("original_name"))||!mime.equals(old.get("mime_type"))||!expectedHash.equals(old.get("expected_hash"))||(number(old,"part_index")==index&&!partHash.equals(old.get("part_hash"))))throw invalid("Nội dung hoặc khóa phần ảnh không khớp lượt tải.");
        db.sql("INSERT INTO deposit_upload_parts(uploaded_by,request_key,part_index,deposit_id,original_name,mime_type,total_parts,expected_hash,part_hash,file_content,expires_at) VALUES(:actor,:key,:part,:deposit,:name,:mime,:total,:expected,:hash,:bytes,DATE_ADD(NOW(6),INTERVAL 1 HOUR)) ON DUPLICATE KEY UPDATE request_key=request_key").param("actor",p.id()).param("key",key).param("part",index).param("deposit",deposit).param("name",name).param("mime",mime).param("total",total).param("expected",expectedHash).param("hash",partHash).param("bytes",bytes).update();
        parts=db.sql("SELECT * FROM deposit_upload_parts WHERE uploaded_by=:actor AND request_key=:key ORDER BY part_index").param("actor",p.id()).param("key",key).query().listOfRows();
        if(parts.size()!=total)return new PartResult(false,null);
        var output=new java.io.ByteArrayOutputStream();for(var row:parts)output.write((byte[])row.get("file_content"));byte[] full=output.toByteArray();
        if(!hash(full).equals(expectedHash))throw invalid("Nội dung ảnh hoàn chỉnh không khớp checksum; hãy tải lại.");
        Evidence saved=upload(p,deposit,key,new BytesFile(name,mime,full));
        db.sql("DELETE FROM deposit_upload_parts WHERE uploaded_by=:actor AND request_key=:key").param("actor",p.id()).param("key",key).update();return new PartResult(true,saved);
    }
    private record BytesFile(String originalFilename,String contentType,byte[] bytes) implements MultipartFile {
        public String getName(){return "file";}public String getOriginalFilename(){return originalFilename;}public String getContentType(){return contentType;}public boolean isEmpty(){return bytes.length==0;}public long getSize(){return bytes.length;}public byte[] getBytes(){return bytes;}public java.io.InputStream getInputStream(){return new java.io.ByteArrayInputStream(bytes);}public void transferTo(java.io.File target) throws java.io.IOException {java.nio.file.Files.write(target.toPath(),bytes);}
    }
    /** Caller already holds the owner payment scope and deposit locks. */
    public static void attach(org.springframework.jdbc.core.simple.JdbcClient db,AuthenticatedUser actor,long deposit,List<Long> ids,Long request,Long transaction){
        if(ids==null||ids.isEmpty()||ids.size()>20||ids.stream().anyMatch(Objects::isNull)||new HashSet<>(ids).size()!=ids.size())throw invalid("Cần từ 1 đến 20 ảnh minh chứng riêng biệt.");
        var repo=new DepositEvidenceRepository(db);
        var hashes=new HashSet<String>();
        for(long id:ids.stream().sorted().toList()){
            var f=repo.find(id,true).orElseThrow(DepositEvidenceService::denied);
            if(number(f,"deposit_id")!=deposit)throw denied();
            var links=db.sql("SELECT * FROM deposit_evidence_links WHERE evidence_id=:id FOR UPDATE").param("id",id).query().listOfRows();
            boolean submitted="SUBMITTED".equals(f.get("state"))&&request!=null&&!links.isEmpty()&&Objects.equals(((Number)links.getFirst().get("request_id")).longValue(),request)&&links.getFirst().get("transaction_id")==null;
            if(!submitted&&(!"PENDING".equals(f.get("state"))||number(f,"uploaded_by")!=actor.id()||expired(f)))throw invalid("Ảnh đã dùng, hết hạn hoặc không thuộc người gửi.");
            String hash=f.get("content_hash").toString();
            if(!hashes.add(hash)||db.sql("SELECT COUNT(*) FROM deposit_evidence_files WHERE owner_id=:owner AND content_hash=:hash AND state='BOUND'").param("owner",f.get("owner_id")).param("hash",hash).query(Long.class).single()>0)throw invalid("Ảnh này đã dùng cho một giao dịch khác.");
            if(submitted){if(transaction==null)throw invalid("Yêu cầu đã gửi.");db.sql("UPDATE deposit_evidence_links SET transaction_id=:tx WHERE evidence_id=:id AND transaction_id IS NULL").param("tx",transaction).param("id",id).update();}
            else db.sql("INSERT INTO deposit_evidence_links(evidence_id,request_id,transaction_id) VALUES(:id,:request,:tx)").param("id",id).param("request",request).param("tx",transaction).update();
            try {
                int changed=db.sql("UPDATE deposit_evidence_files SET state=:state WHERE id=:id AND (state='SUBMITTED' OR (state='PENDING' AND expires_at>=NOW(6)))").param("state",transaction==null?"SUBMITTED":"BOUND").param("id",id).update();
                if(changed!=1)throw invalid("Ảnh đã hết hạn trước khi xác nhận.");
            } catch(org.springframework.dao.DuplicateKeyException duplicate){throw invalid("Ảnh đã được dùng cho một giao dịch khác.");}
        }
    }
    private static Evidence metadata(Map<String,Object> r){return new Evidence(number(r,"id"),r.get("evidence_code").toString(),r.get("original_name").toString(),r.get("mime_type").toString(),number(r,"file_size"),r.get("state").toString());}
    private static boolean expired(Map<String,Object> r){Object v=r.get("expired");return Boolean.TRUE.equals(v)||(v instanceof Number n&&n.intValue()!=0);}
    private static long number(Map<String,Object> r,String key){return ((Number)r.get(key)).longValue();}
    private static String hash(byte[] bytes){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
}
