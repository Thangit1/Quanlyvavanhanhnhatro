package com.thangit.boardinghouse.repository;

import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Evidence metadata never includes private file bytes; downloads use PrivateEvidenceService. */
@Repository
public class InvoicePaymentProofRepository {
    private final JdbcClient db;
    private final AdminInvoiceRepository invoices;
    public InvoicePaymentProofRepository(JdbcClient db) { this.db=db;this.invoices=new AdminInvoiceRepository(db); }
    public Optional<Long> invoiceId(long proof) {
        return db.sql("SELECT invoice_id FROM tenant_payment_proofs WHERE id=:id").param("id",proof).query(Long.class).optional();
    }
    public void lockInvoice(long invoice) { db.sql("SELECT id FROM invoices WHERE id=:id FOR UPDATE").param("id",invoice).query(Long.class).single(); }
    private static final String METADATA="""
        SELECT f.id,f.invoice_id,f.tenant_id,f.session_id,f.amount,f.transferred_at,f.bank_name,
        f.transaction_reference,f.original_name,f.mime_type,f.file_size,f.note,f.status,f.version,
        f.reviewed_by,f.reviewed_at,f.rejection_reason,f.review_note,f.created_at,f.payment_id,f.review_key,
        u.full_name tenant_name,reviewer.full_name reviewer_name,i.property_id,p.name property_name,r.code room_code,
        i.code invoice_code,i.status invoice_status,i.billing_period,i.total_amount,i.paid_amount,i.remaining_amount,
        py.amount received_amount,py.paid_at received_at,py.reference_code received_reference,py.receipt_code payment_code
        FROM tenant_payment_proofs f JOIN invoices i ON i.id=f.invoice_id
        JOIN properties p ON p.id=i.property_id JOIN rooms r ON r.id=i.room_id JOIN users u ON u.id=f.tenant_id
        LEFT JOIN users reviewer ON reviewer.id=f.reviewed_by LEFT JOIN payments py ON py.id=f.payment_id
        """;
    public Map<String,Object> proof(long id,boolean lock) {
        return dates(db.sql(METADATA+" WHERE f.id=:id"+(lock?" FOR UPDATE":"")).param("id",id).query().singleRow());
    }
    public List<Map<String,Object>> list(long invoice) {
        return db.sql(METADATA+" WHERE f.invoice_id=:invoice ORDER BY f.created_at DESC,f.id DESC").param("invoice",invoice).query().listOfRows().stream().map(InvoicePaymentProofRepository::dates).toList();
    }
    private static Map<String,Object> dates(Map<String,Object> row){row.replaceAll((key,value)->value instanceof java.sql.Timestamp t?t.toLocalDateTime():value instanceof java.sql.Date d?d.toLocalDate():value);return row;}
    public Map<String,Object> pending(List<Long> properties){
        if(properties.isEmpty())return Map.of("rows",List.of(),"totalElements",0);
        long count=db.sql("SELECT COUNT(*) FROM tenant_payment_proofs f JOIN invoices i ON i.id=f.invoice_id WHERE f.status='PENDING' AND i.property_id IN (:properties)").param("properties",properties).query(Long.class).single();
        var rows=db.sql(METADATA+" WHERE f.status='PENDING' AND i.property_id IN (:properties) ORDER BY f.created_at DESC,f.id DESC LIMIT 100").param("properties",properties).query().listOfRows().stream().map(InvoicePaymentProofRepository::dates).toList();
        return Map.of("rows",rows,"totalElements",count);
    }
    public boolean canReview(AuthenticatedUser actor,long property,boolean approve) {
        if(actor==null||!Set.of(RoleCode.OWNER,RoleCode.MANAGER,RoleCode.ACCOUNTANT).contains(actor.activeRole())||!invoices.canAccess(actor.id(),actor.activeRole(),property))return false;
        return switch(actor.activeRole()) {
            case OWNER -> true;
            case MANAGER -> invoices.managerCanWrite(actor.id(),property);
            case ACCOUNTANT -> invoices.capability(actor.id(),"can_review_proof")&&(!approve||invoices.capability(actor.id(),"can_record_payment"));
            default -> false;
        };
    }
    public int approve(long proof,long actor,long version,String key,String note) {
        return db.sql("UPDATE tenant_payment_proofs SET status='APPROVED',reviewed_by=:actor,reviewed_at=CURRENT_TIMESTAMP(6),review_key=:key,review_note=:note,rejection_reason=NULL,version=version+1 WHERE id=:id AND version=:version AND status='PENDING'")
            .param("actor",actor).param("key",key).param("note",note).param("id",proof).param("version",version).update();
    }
    public void linkPayment(long proof,long payment) {
        db.sql("UPDATE tenant_payment_proofs SET payment_id=:payment WHERE id=:id AND status='APPROVED' AND payment_id IS NULL").param("payment",payment).param("id",proof).update();
        db.sql("UPDATE tenant_payment_sessions s JOIN tenant_payment_proofs f ON f.session_id=s.id SET s.status='COMPLETED',s.completed_at=CURRENT_TIMESTAMP(6) WHERE f.id=:id").param("id",proof).update();
    }
    public int reject(long proof,long actor,long version,String reason) {
        int changed=db.sql("UPDATE tenant_payment_proofs SET status='REJECTED',reviewed_by=:actor,reviewed_at=CURRENT_TIMESTAMP(6),rejection_reason=:reason,version=version+1 WHERE id=:id AND version=:version AND status='PENDING'")
            .param("actor",actor).param("reason",reason).param("id",proof).param("version",version).update();
        if(changed==1)db.sql("UPDATE tenant_payment_sessions s JOIN tenant_payment_proofs f ON f.session_id=s.id SET s.status='REJECTED' WHERE f.id=:id").param("id",proof).update();
        return changed;
    }
    public Map<String,Object> payment(String key) {
        // A locking read must see a concurrent review committed after our initial scope read.
        return db.sql("SELECT id,invoice_id,amount,payment_method,reference_code,note,paid_at FROM payments WHERE idempotency_key=:key FOR UPDATE").param("key",key).query().singleRow();
    }
    public void history(long invoice,String action,String status,String reason,long actor) {
        // Full rejection reasons are retained on the proof and financial audit (1,000 chars).
        String excerpt=reason!=null&&reason.length()>500?reason.substring(0,450)+"… (xem đầy đủ trong minh chứng)":reason;
        invoices.history(invoice,action,status,status,excerpt,actor);
    }
    public void audit(Map<String,Object> proof,long actor,String action,String reason) {
        db.sql("INSERT INTO financial_audit_logs(property_id,actor_id,entity_type,entity_id,action,reason) VALUES(:property,:actor,'PAYMENT_PROOF',:id,:action,:reason)")
            .param("property",proof.get("property_id")).param("actor",actor).param("id",proof.get("id")).param("action",action).param("reason",reason).update();
    }
    public static List<Long> reviewers(JdbcClient db,long property) {
        return db.sql("""
            SELECT DISTINCT u.id FROM users u WHERE u.status='ACTIVE' AND (
              EXISTS(SELECT 1 FROM properties p WHERE p.id=:property AND p.owner_id=u.id) AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id WHERE ur.user_id=u.id AND rr.code='OWNER')
              OR EXISTS(SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id WHERE ur.user_id=u.id AND rr.code='MANAGER') AND EXISTS(SELECT 1 FROM property_managers pm JOIN manager_property_capabilities c
                ON c.manager_id=pm.manager_id AND c.property_id=pm.property_id WHERE pm.property_id=:property
                AND pm.manager_id=u.id AND c.capability='FINANCE_READ') AND EXISTS(
                  SELECT 1 FROM manager_property_capabilities c WHERE c.property_id=:property AND c.manager_id=u.id AND c.capability='FINANCE_WRITE')
              OR EXISTS(SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id WHERE ur.user_id=u.id AND rr.code='ACCOUNTANT') AND EXISTS(SELECT 1 FROM accountant_profiles ap JOIN accountant_property_assignments a ON a.accountant_id=ap.user_id
                WHERE ap.user_id=u.id AND a.property_id=:property AND ap.can_review_proof=TRUE)
            ) ORDER BY u.id
            """).param("property",property).query(Long.class).list();
    }
    /** A source guard is re-evaluated by the existing outbox worker before each send/retry. */
    public static boolean deliveryCurrent(JdbcClient db,Map<String,Object> delivery) {
        String[] parts=Objects.toString(delivery.get("source_key"),"").split(":");
        if(parts.length!=4||!"PROOF".equals(parts[0]))return false;
        long id;try{id=Long.parseLong(parts[1]);}catch(NumberFormatException e){return false;}
        var rows=db.sql("SELECT f.status,f.tenant_id,i.property_id FROM tenant_payment_proofs f JOIN invoices i ON i.id=f.invoice_id WHERE f.id=:id AND i.id=:invoice AND i.property_id=:property AND i.tenant_id=f.tenant_id")
            .param("id",id).param("invoice",delivery.get("source_id")).param("property",delivery.get("property_id")).query().listOfRows();
        if(rows.isEmpty())return false;
        var proof=rows.getFirst();if(!parts[2].equals(proof.get("status")))return false;
        long recipient=((Number)delivery.get("recipient_id")).longValue();
        return "PENDING".equals(parts[2])?reviewers(db,((Number)proof.get("property_id")).longValue()).contains(recipient):recipient==((Number)proof.get("tenant_id")).longValue();
    }
    public static void notifyProof(JdbcClient db,long id) {
        var row=db.sql("""
            SELECT f.id,f.status,f.amount,f.created_at,f.tenant_id,f.version,f.rejection_reason,
            i.id invoice_id,i.code,i.billing_period,i.property_id,p.name property_name,r.code room_code,u.full_name tenant_name
            FROM tenant_payment_proofs f JOIN invoices i ON i.id=f.invoice_id JOIN properties p ON p.id=i.property_id
            JOIN rooms r ON r.id=i.room_id JOIN users u ON u.id=f.tenant_id WHERE f.id=:id
            """).param("id",id).query().singleRow();
        boolean pending="PENDING".equals(row.get("status"));
        String title=pending?"Có giao dịch chuyển khoản chờ xác nhận.":"APPROVED".equals(row.get("status"))?"Minh chứng chuyển khoản đã được xác nhận":"Minh chứng chuyển khoản bị từ chối";
        String body=row.get("tenant_name")+" · "+row.get("property_name")+" · phòng "+row.get("room_code")+" · hóa đơn "+row.get("code")+" · kỳ "+row.get("billing_period")+" · khai báo "+row.get("amount")+" VNĐ · Chuyển khoản / VietQR · gửi "+row.get("created_at")+(row.get("rejection_reason")==null?"":" · Lý do: "+row.get("rejection_reason"));
        List<Long> recipients=pending?reviewers(db,((Number)row.get("property_id")).longValue()):List.of(((Number)row.get("tenant_id")).longValue());
        for(long recipient:recipients){
            String source="PROOF:"+id+":"+row.get("status")+":"+row.get("version");
            var channels=new ArrayList<String>();channels.add("IN_APP");
            channels.addAll(db.sql("""
                SELECT c.kind FROM integration_configs c JOIN properties p ON p.owner_id=c.owner_id
                WHERE p.id=:property AND c.enabled=TRUE AND (
                  c.kind='EMAIL' AND EXISTS(SELECT 1 FROM notification_preferences n WHERE n.user_id=:recipient AND n.email_enabled=TRUE)
                  OR c.kind='ZALO' AND EXISTS(SELECT 1 FROM notification_preferences n WHERE n.user_id=:recipient AND n.zalo_enabled=TRUE)
                  OR c.kind='WEB_PUSH' AND EXISTS(SELECT 1 FROM web_push_subscriptions w WHERE w.user_id=:recipient AND w.owner_id=p.owner_id AND w.enabled=TRUE))
                """).param("property",row.get("property_id")).param("recipient",recipient).query(String.class).list());
            for(String channel:channels){
                String key=com.thangit.boardinghouse.service.CommunicationService.hash(source+"|"+recipient+"|"+channel);
                db.sql("""
                    INSERT INTO communication_deliveries(property_id,recipient_id,channel,category,title,body,source_type,source_id,source_key,business_key,status,scheduled_at,next_attempt_at)
                    VALUES(:property,:recipient,:channel,'PAYMENT',:title,:body,'INVOICE',:invoice,:source,:key,'QUEUED',:at,:at)
                    ON DUPLICATE KEY UPDATE id=communication_deliveries.id
                    """).param("property",row.get("property_id")).param("recipient",recipient).param("channel",channel).param("title",title).param("body",body)
                    .param("invoice",row.get("invoice_id")).param("source",source).param("key",key).param("at",com.thangit.boardinghouse.service.BusinessTime.now()).update();
            }
        }
    }
    public void notifyReview(long id) { notifyProof(db,id); }
}
