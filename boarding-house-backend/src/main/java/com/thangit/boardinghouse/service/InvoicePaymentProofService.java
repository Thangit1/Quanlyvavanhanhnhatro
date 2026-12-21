package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.dto.request.accountant.AccountantRequests.*;
import com.thangit.boardinghouse.dto.request.invoice.AdminInvoiceRequests.RecordPayment;
import com.thangit.boardinghouse.repository.InvoicePaymentProofRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Both portals share one review workflow and the existing invoice ledger transaction. */
@Service
public class InvoicePaymentProofService {
    private final InvoicePaymentProofRepository repository;
    private final AdminInvoiceService invoices;
    public InvoicePaymentProofService(InvoicePaymentProofRepository repository,AdminInvoiceService invoices){this.repository=repository;this.invoices=invoices;}
    @Transactional(readOnly=true) public Map<String,Object> detail(AuthenticatedUser actor,long proof){
        long invoice=repository.invoiceId(proof).orElseThrow(()->error(HttpStatus.NOT_FOUND,"PROOF_NOT_FOUND","Không tìm thấy minh chứng."));
        invoices.detail(actor,invoice);return view(actor,repository.proof(proof,false));
    }
    @Transactional(readOnly=true) public List<Map<String,Object>> list(AuthenticatedUser actor,long invoice) {
        invoices.detail(actor,invoice);
        return repository.list(invoice).stream().map(row->view(actor,row)).toList();
    }
    @Transactional(readOnly=true) public Map<String,Object> pending(AuthenticatedUser actor,Long property){
        List<Long> ids=invoices.options(actor).properties().stream().map(p->p.id()).toList();
        if(property!=null){if(!ids.contains(property))throw error(HttpStatus.FORBIDDEN,"INVOICE_PROPERTY_DENIED","Không được xem giao dịch ngoài nhà trọ được phân quyền.");ids=List.of(property);}
        var result=new LinkedHashMap<>(repository.pending(ids));
        @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)result.get("rows");result.put("rows",rows.stream().map(row->view(actor,row)).toList());return result;
    }
    private Map<String,Object> view(AuthenticatedUser actor,Map<String,Object> proof) {
        var result=new LinkedHashMap<>(proof);result.remove("review_key");
        long property=number(proof,"property_id");boolean pending="PENDING".equals(proof.get("status"));
        boolean collectible=((BigDecimal)proof.get("remaining_amount")).signum()>0&&!Set.of("DRAFT","PENDING_REVIEW","PAID","CANCELLED").contains(proof.get("invoice_status"));
        result.put("can_approve",pending&&collectible&&repository.canReview(actor,property,true));
        result.put("can_reject",pending&&repository.canReview(actor,property,false));
        result.put("proof_code","MC-CK-"+String.format("%06d",number(proof,"id")));
        return result;
    }
    private Map<String,Object> locked(AuthenticatedUser actor,long id,Long expectedInvoice) {
        long invoice=repository.invoiceId(id).orElseThrow(()->error(HttpStatus.NOT_FOUND,"PROOF_NOT_FOUND","Không tìm thấy minh chứng."));
        if(expectedInvoice!=null&&invoice!=expectedInvoice)throw error(HttpStatus.NOT_FOUND,"PROOF_NOT_FOUND","Minh chứng không thuộc hóa đơn này.");
        invoices.detail(actor,invoice);repository.lockInvoice(invoice);return repository.proof(id,true);
    }
    @Transactional public Map<String,Object> approve(AuthenticatedUser actor,long id,Long invoice,String key,ProofDecision request) {
        if(key==null||key.isBlank()||key.length()>100)throw error(HttpStatus.BAD_REQUEST,"IDEMPOTENCY_KEY_REQUIRED","Thiếu khóa chống ghi nhận trùng.");
        var proof=locked(actor,id,invoice);requireReview(actor,proof,true);
        if(!request.receivedVerified())throw error(HttpStatus.BAD_REQUEST,"PAYMENT_RECEIPT_VERIFICATION_REQUIRED","Cần xác nhận đã đối soát khoản tiền thực nhận tại ngân hàng.");
        BigDecimal amount=request.receivedAmount()==null?(BigDecimal)proof.get("amount"):request.receivedAmount();
        LocalDateTime at=request.receivedAt()==null?time(proof.get("transferred_at")):request.receivedAt();
        String reference=clean(request.referenceCode()==null?(String)proof.get("transaction_reference"):request.referenceCode());
        InvoicePaymentRules.requireReceipt(amount,"BANK_TRANSFER",at,reference);
        String normalized=key.trim();
        if("APPROVED".equals(proof.get("status"))&&normalized.equals(proof.get("review_key"))){
            var payment=repository.payment(normalized);
            if(amount.compareTo((BigDecimal)payment.get("amount"))!=0||!Objects.equals(reference,clean((String)payment.get("reference_code")))||!Objects.equals(at.withNano(at.getNano()/1000*1000),time(payment.get("paid_at")))||!Objects.equals(clean(request.note()),clean((String)payment.get("note"))))throw error(HttpStatus.CONFLICT,"IDEMPOTENCY_KEY_REUSED","Khóa xét duyệt đã được dùng với nội dung khác.");
            return view(actor,proof);
        }
        if(!"PENDING".equals(proof.get("status"))||request.version()!=number(proof,"version"))throw stale();
        if(request.note()==null||request.note().isBlank())throw error(HttpStatus.BAD_REQUEST,"PROOF_REVIEW_NOTE_REQUIRED","Cần ghi chú kết quả đối soát thực tế.");
        if(repository.approve(id,actor.id(),request.version(),normalized,request.note().trim())!=1)throw stale();
        // Marking the locked proof first lets the normal ledger reject other pending proofs
        // with this reference. Any ledger failure rolls this decision back atomically.
        invoices.payment(actor,number(proof,"invoice_id"),normalized,new RecordPayment(amount,"BANK_TRANSFER",at,reference,request.note(),null),request.issueReceipt());
        repository.linkPayment(id,number(repository.payment(normalized),"id"));
        var detail=invoices.detail(actor,number(proof,"invoice_id"));
        repository.history(detail.id(),"PAYMENT_PROOF_APPROVED",detail.status(),request.note(),actor.id());
        repository.audit(proof,actor.id(),"APPROVED",request.note());repository.notifyReview(id);
        return view(actor,repository.proof(id,false));
    }
    @Transactional public Map<String,Object> reject(AuthenticatedUser actor,long id,Long invoice,Reason request) {
        var proof=locked(actor,id,invoice);requireReview(actor,proof,false);
        if(request.reason()==null||request.reason().isBlank()||request.reason().length()>1000)throw error(HttpStatus.BAD_REQUEST,"PROOF_REJECTION_REASON_REQUIRED","Cần lý do từ chối, tối đa 1.000 ký tự.");
        if(!"PENDING".equals(proof.get("status"))||repository.reject(id,actor.id(),request.version(),request.reason().trim())!=1)throw stale();
        var detail=invoices.detail(actor,number(proof,"invoice_id"));
        repository.history(detail.id(),"PAYMENT_PROOF_REJECTED",detail.status(),request.reason(),actor.id());
        repository.audit(proof,actor.id(),"REJECTED",request.reason());repository.notifyReview(id);
        return view(actor,repository.proof(id,false));
    }
    private void requireReview(AuthenticatedUser actor,Map<String,Object> proof,boolean approve){if(!repository.canReview(actor,number(proof,"property_id"),approve))throw error(HttpStatus.FORBIDDEN,"PROOF_REVIEW_DENIED","Bạn chưa được cấp quyền đối soát minh chứng trong nhà trọ này.");}
    private static long number(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    private static LocalDateTime time(Object value){return value instanceof LocalDateTime t?t:((java.sql.Timestamp)value).toLocalDateTime();}
    private static String clean(String value){return value==null||value.isBlank()?null:value.trim();}
    private static AuthException stale(){return error(HttpStatus.CONFLICT,"PROOF_ALREADY_REVIEWED","Minh chứng đã thay đổi hoặc đã được xử lý. Hãy tải lại dữ liệu.");}
    private static AuthException error(HttpStatus status,String code,String message){return new AuthException(status,code,message);}
}
