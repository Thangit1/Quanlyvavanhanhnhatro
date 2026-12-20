package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Task row must be locked by the caller before checking/submitting/reviewing. */
public class MaintenanceProposalRules {
 private final JdbcClient db;
 public MaintenanceProposalRules(JdbcClient db){this.db=db;}
 public static AuthException invalid(String code,String message){return new AuthException(HttpStatus.CONFLICT,code,message);}
 public static String fingerprint(Object... fields){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Arrays.stream(fields).map(x->x instanceof BigDecimal n?n.stripTrailingZeros().toPlainString():Objects.toString(x,"").trim()).map(x->x.length()+":"+x).collect(java.util.stream.Collectors.joining()).getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 public void newCost(long task,BigDecimal total,String fingerprint){
  if(total==null||total.signum()<=0)throw invalid("MAINTENANCE_COST_POSITIVE_REQUIRED","Tổng đề xuất phải lớn hơn 0 đồng. Công việc không tốn phí không cần tạo đề xuất 0 đồng.");
  if(total.stripTrailingZeros().scale()>2||total.precision()-total.scale()>13)throw invalid("MAINTENANCE_COST_PRECISION","Số tiền vượt giới hạn hoặc có quá hai chữ số thập phân.");
  active(task);
  if(db.sql("SELECT COUNT(*) FROM maintenance_costs WHERE maintenance_request_id=:id AND submission_fingerprint=:fingerprint AND approval_status<>'REJECTED'").param("id",task).param("fingerprint",fingerprint).query(Long.class).single()>0)throw invalid("MAINTENANCE_COST_DUPLICATE","Đề xuất này đã được gửi hoặc phê duyệt. Không gửi lại cùng nội dung.");
  if(db.sql("SELECT COUNT(*) FROM maintenance_costs WHERE maintenance_request_id=:id AND proposal_kind='LEGACY_TOTAL' AND approval_status='PENDING' AND total_cost>0").param("id",task).query(Long.class).single()>0)throw invalid("MAINTENANCE_LEGACY_COST_PENDING","Cần xét duyệt đề xuất tổng chi phí cũ trước khi gửi khoản phát sinh mới.");
 }
 public void active(long task){
  String status=db.sql("SELECT status FROM maintenance_requests WHERE id=:id").param("id",task).query(String.class).single();
  if(List.of("RESOLVED","REJECTED","CANCELLED","COMPLETED","INSPECTION_PENDING").contains(status))throw invalid("MAINTENANCE_PROPOSAL_CLOSED","Công việc đã kết thúc hoặc đang chờ nghiệm thu; không thể gửi thêm đề xuất.");
 }
 public void requireReviewed(long task){
  List<String> blockers=new ArrayList<>();
  if(db.sql("SELECT COUNT(*) FROM maintenance_costs WHERE maintenance_request_id=:id AND approval_status='PENDING'").param("id",task).query(Long.class).single()>0)blockers.add("còn đề xuất chi phí chờ duyệt (kể cả bản ghi cũ 0 đồng)");
  if(db.sql("SELECT COUNT(*) FROM maintenance_material_requests WHERE maintenance_request_id=:id AND status='PENDING'").param("id",task).query(Long.class).single()>0)blockers.add("còn yêu cầu vật tư chờ duyệt");
  if(!blockers.isEmpty())throw invalid("MAINTENANCE_APPROVALS_PENDING","Chưa thể hoàn thành: "+String.join("; ",blockers)+".");
 }
 public void requireCompletionEvidence(long task){
  requireReviewed(task);
  List<String> blockers=new ArrayList<>();
  if(db.sql("SELECT COUNT(*) FROM maintenance_work_logs WHERE maintenance_request_id=:id").param("id",task).query(Long.class).single()==0)blockers.add("chưa có nhật ký xử lý");
  if(db.sql("SELECT COUNT(*) FROM maintenance_checklist_items WHERE maintenance_request_id=:id AND required=TRUE AND (result IS NULL OR result NOT IN ('PASSED','NOT_APPLICABLE'))").param("id",task).query(Long.class).single()>0)blockers.add("checklist bắt buộc chưa đạt");
  if(db.sql("SELECT COUNT(*) FROM maintenance_attachments WHERE maintenance_request_id=:id AND attachment_type IN ('AFTER','RESULT')").param("id",task).query(Long.class).single()==0)blockers.add("chưa có ảnh kết quả sau sửa chữa");
  if(!blockers.isEmpty())throw invalid("MAINTENANCE_COMPLETION_INCOMPLETE","Chưa thể hoàn thành: "+String.join("; ",blockers)+".");
 }
}
