package com.thangit.boardinghouse.service;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.repository.TenantInvoiceRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

/** Manual deposit declarations delegate every monetary posting to DepositLedgerService. */
@Service
public class DepositTransferService {
    public record Proof(@Size(max=100) String bankReference,@Size(max=500) String evidence,
        @NotNull @DecimalMin("0.01") @Digits(integer=13,fraction=2) BigDecimal amount,
        @NotBlank @Pattern(regexp="CASH|BANK_TRANSFER") String method,
        @NotNull java.time.LocalDateTime occurredAt,List<@Positive Long> evidenceIds){public Proof(String ref,String text){this(ref,text,null,"BANK_TRANSFER",null,List.of());}}
    public record Review(@com.fasterxml.jackson.annotation.JsonProperty(required=true) boolean approve,@NotBlank @Size(max=1000) String reason,
        BigDecimal actualAmount,boolean confirmed,@NotNull Long version){public Review(boolean approve,String reason){this(approve,reason,null,false,0L);}}
    private final JdbcClient db;private final DepositLedgerService ledger;private final ContractOnboardingService onboarding;private final BankTransferService bank;
    public DepositTransferService(JdbcClient db,DepositLedgerService ledger,ContractOnboardingService onboarding,BankTransferService bank){this.db=db;this.ledger=ledger;this.onboarding=onboarding;this.bank=bank;}
    static AuthException bad(String code,String text){return new AuthException(HttpStatus.CONFLICT,code,text);}
    static long n(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    static BigDecimal amount(Map<String,Object> d){return ((BigDecimal)d.get("required_amount")).subtract((BigDecimal)d.get("balance_amount")).max(BigDecimal.ZERO);}
    void ready(AuthenticatedUser actor,Map<String,Object>d){
        if(d.get("contract_id")!=null&&!Boolean.TRUE.equals(onboarding.detail(actor,n(d,"contract_id")).get("contractConfirmed")))throw bad("CONTRACT_NOT_CONFIRMED","Hai bên cần xác nhận cùng phiên bản trước khi nộp cọc hợp đồng.");
        if(d.get("contract_id")==null&&db.sql("SELECT COUNT(*) FROM rental_bookings WHERE id=:id AND status IN ('RESERVED','DEPOSITED') AND reservation_end>:today").param("id",d.get("booking_id")).param("today",BusinessTime.today()).query(Long.class).single()!=1)throw bad("BOOKING_NOT_COLLECTIBLE","Booking đã hết hiệu lực.");
        if(!"VERIFIED".equals(d.get("reconciliation_status"))||amount(d).signum()<=0)throw bad("DEPOSIT_NOT_PAYABLE","Không còn khoản cọc phải nộp hoặc sổ cọc cần đối soát.");
    }
    @Transactional(readOnly=true)
    public Map<String,Object> instructions(AuthenticatedUser actor,long id){
        var d=ledger.detail(actor,id);ready(actor,d);long owner=db.sql("SELECT owner_id FROM properties WHERE id=:p").param("p",d.get("property_id")).query(Long.class).single();
        var settings=new TenantInvoiceRepository(db).paymentSettings(owner);String reference="CD"+Long.toString(id,36).toUpperCase(Locale.ROOT);
        var result=new LinkedHashMap<String,Object>();result.put("amount",amount(d));result.put("transferContent",reference);result.put("confirmation","MANUAL_RECONCILIATION_REQUIRED");result.put("cashAvailable",true);
        result.put("bankAvailable",Boolean.TRUE.equals(settings.get("bankTransferEnabled")));for(String key:List.of("bankName","accountName","accountNumber"))result.put(key,Objects.toString(settings.get(key),""));
        result.put("qr",bank.instructions(settings,amount(d),reference));return result;
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> requests(AuthenticatedUser actor,long id){ledger.evidenceAccess(actor,id,false);var rows=db.sql("SELECT q.*,u.full_name reviewer_name FROM deposit_transfer_requests q LEFT JOIN users u ON u.id=q.reviewed_by WHERE q.deposit_id=:id ORDER BY q.id DESC").param("id",id).query().listOfRows();var repo=new com.thangit.boardinghouse.repository.DepositEvidenceRepository(db);for(var row:rows)row.put("images",repo.files("request_id",n(row,"id")));return rows;}
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Map<String,Object> declare(AuthenticatedUser actor,long id,String key,Proof proof){
        if(actor==null||actor.activeRole()!=RoleCode.TENANT)throw new AuthException(HttpStatus.FORBIDDEN,"DEPOSIT_TRANSFER_DENIED","Chỉ người thuê gửi minh chứng cọc của mình.");
        if(key==null||!key.matches("[a-zA-Z0-9:_-]{8,100}"))throw bad("IDEMPOTENCY_REQUIRED","Thiếu mã yêu cầu.");
        var d=ledger.evidenceAccess(actor,id,true);
        String hash=InitialPasswordService.tokenHash(id+"|"+proof);
        var previous=db.sql("SELECT * FROM deposit_transfer_requests WHERE tenant_id=:user AND request_key=:key FOR UPDATE").param("user",actor.id()).param("key",key).query().listOfRows();
        if(!previous.isEmpty()){if(!hash.equals(previous.getFirst().get("request_hash")))throw bad("IDEMPOTENCY_CONFLICT","Mã yêu cầu đã dùng với nội dung khác.");return row(id,n(previous.getFirst(),"id"));}
        ready(actor,d);
        if(proof.amount()==null||proof.amount().signum()<=0||proof.amount().scale()>2||proof.amount().compareTo(amount(d))>0||proof.method()==null||!Set.of("CASH","BANK_TRANSFER").contains(proof.method())||proof.occurredAt()==null||proof.occurredAt().isAfter(BusinessTime.now()))throw bad("DEPOSIT_DECLARATION_INVALID","Số tiền hoặc thời gian khai báo không hợp lệ.");
        if(db.sql("SELECT COUNT(*) FROM deposit_transfer_requests WHERE deposit_id=:id AND status='PENDING'").param("id",id).query(Long.class).single()>0)throw bad("DEPOSIT_TRANSFER_PENDING","Đã có yêu cầu chờ xác nhận. Không gửi lại giao dịch.");
        var generated=new GeneratedKeyHolder();db.sql("INSERT INTO deposit_transfer_requests(deposit_id,tenant_id,request_key,request_hash,amount,bank_reference,evidence,payment_method,occurred_at) VALUES(:id,:user,:key,:hash,:amount,:ref,:evidence,:method,:at)")
            .param("id",id).param("user",actor.id()).param("key",key).param("hash",hash).param("amount",proof.amount()).param("ref",proof.bankReference()==null||proof.bankReference().isBlank()?null:proof.bankReference().trim()).param("evidence",Objects.toString(proof.evidence(),"")) .param("method",proof.method()).param("at",proof.occurredAt()).update(generated,"id");
        long request=generated.getKey().longValue();DepositEvidenceService.attach(db,actor,id,proof.evidenceIds(),request,null);return row(id,request);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Map<String,Object> review(AuthenticatedUser actor,long id,long request,Review review){
        ledger.reviewAccount(actor,id);
        var row=db.sql("SELECT * FROM deposit_transfer_requests WHERE id=:request AND deposit_id=:id FOR UPDATE").param("request",request).param("id",id).query().listOfRows().stream().findFirst().orElseThrow(()->bad("DEPOSIT_REQUEST_NOT_FOUND","Không tìm thấy yêu cầu."));
        String hash=InitialPasswordService.tokenHash(review.toString());
        if(!"PENDING".equals(row.get("status"))){if(hash.equals(row.get("review_hash")))return row(id,request);throw bad("DEPOSIT_REVIEW_CONFLICT","Yêu cầu đã được xử lý với quyết định khác.");}
        if(review.version()==null||review.version()!=n(row,"version")||review.reason()==null||review.reason().isBlank())throw bad("DEPOSIT_REVIEW_STALE","Nội dung đã thay đổi hoặc thiếu lý do; tải lại yêu cầu.");
        Long transaction=null;
        if(review.approve()){
            if(!review.confirmed())throw bad("DEPOSIT_MANUAL_CONFIRMATION_REQUIRED","Cần xác nhận đã kiểm tra ảnh và số tiền thực nhận.");
            var ids=new com.thangit.boardinghouse.repository.DepositEvidenceRepository(db).files("request_id",request).stream().map(f->n(f,"id")).toList();
            var posted=ledger.collectRequest(actor,id,"DEPOSIT-TRANSFER-"+request,new DepositLedgerService.Cash(review.actualAmount(),Objects.toString(row.get("payment_method"),"BANK_TRANSFER"),BusinessTime.now(),Objects.toString(row.get("bank_reference"),null),Objects.toString(row.get("evidence"),""),review.reason(),true,ids),request);
            transaction=n(posted,"id");
        }
        db.sql("UPDATE deposit_transfer_requests SET status=:status,reviewed_by=:actor,reviewed_at=UTC_TIMESTAMP(6),review_reason=:reason,ledger_transaction_id=:tx,actual_confirmed_amount=:amount,version=version+1,review_hash=:hash WHERE id=:id")
            .param("status",review.approve()?"CONFIRMED":"REJECTED").param("actor",actor.id()).param("reason",review.reason()).param("tx",transaction).param("amount",review.approve()?review.actualAmount():null).param("hash",hash).param("id",request).update();return row(id,request);
    }
    Map<String,Object> row(long id,long request){return db.sql("SELECT * FROM deposit_transfer_requests WHERE id=:request AND deposit_id=:id").param("id",id).param("request",request).query().singleRow();}
}
