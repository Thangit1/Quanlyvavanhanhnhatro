package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.maintenance.TechnicianRequests.*;
import com.thangit.boardinghouse.dto.request.maintenance.AdminMaintenanceRequests.CostRequest;
import com.thangit.boardinghouse.dto.request.maintenance.AdminMaintenanceRequests.InspectionRequest;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.*;
import com.thangit.boardinghouse.service.OperationsWorkspaceService.Decision;
import com.thangit.boardinghouse.service.impl.*;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@EnabledIfSystemProperty(named="maintenance.approvals.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MaintenanceApprovalsMysqlTest {
 final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
 final AuthenticatedUser owner=f.owner,manager=new AuthenticatedUser(2L,"manager",RoleCode.MANAGER),accountant=f.accountant,tech=new AuthenticatedUser(6L,"tech",RoleCode.TECHNICIAN),foreign=new AuthenticatedUser(4L,"other",RoleCode.OWNER);
 OperationsWorkspaceService ops;TechnicianPortalRepository repo;TechnicianPortalServiceImpl technical;AdminMaintenanceServiceImpl admin;
 long property,room,task;
 BigDecimal n(String v){return new BigDecimal(v);}
 @BeforeAll void setup()throws Exception{
  f.setup("maintenance_approvals_test_",null);var audit=new SecurityAudit(f.db);ops=new OperationsWorkspaceService(f.db,audit,new PropertyAuthorization(f.db,audit));repo=new TechnicianPortalRepository(f.db);technical=new TechnicianPortalServiceImpl(repo,new BCryptPasswordEncoder(4),"none");admin=new AdminMaintenanceServiceImpl(new AdminMaintenanceRepository(f.db,new RoomLifecycleGuard(f.db)));
  for(var r:Map.of(1,"OWNER",2,"MANAGER",3,"ACCOUNTANT",6,"TECHNICIAN").entrySet())f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code=:role").param("id",r.getKey()).param("role",r.getValue()).update();
 }
 @BeforeEach void fixture(){
  property=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'"+f.key().substring(0,20)+"','Scoped house','Test')");room=f.insert("INSERT INTO rooms(property_id,code,monthly_rent) VALUES("+property+",'P101',1000)");
  task=f.insert("INSERT INTO maintenance_requests(property_id,room_id,code,title,issue_type,priority,status,assigned_to,created_by,estimated_cost,actual_cost) VALUES("+property+","+room+",'"+f.key().substring(0,20)+"','Repair','OTHER','HIGH','IN_PROGRESS',6,1,200000,100000)");
  f.db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:id,2)").param("id",property).update();f.db.sql("INSERT INTO accountant_property_assignments(accountant_id,property_id,granted_by) VALUES(3,:id,1)").param("id",property).update();f.db.sql("INSERT INTO technician_property_assignments(technician_id,property_id,granted_by,can_update,can_record_cost) VALUES(6,:id,1,TRUE,TRUE)").param("id",property).update();
 }
 long version(){return f.db.sql("SELECT version FROM maintenance_requests WHERE id=:id").param("id",task).query(Long.class).single();}
 String status(){return f.db.sql("SELECT status FROM maintenance_requests WHERE id=:id").param("id",task).query(String.class).single();}
 long count(String table){return f.db.sql("SELECT COUNT(*) FROM "+table+" WHERE maintenance_request_id=:id").param("id",task).query(Long.class).single();}
 CostProposal proposal(long version,String name,String amount){return new CostProposal(version,List.of(new CostItem("MATERIAL",name,n("1.00"),n(amount),"Repair component")),"OWNER","Proposal note");}
 long propose(String name,String amount){f.run(()->technical.cost(tech,task,proposal(version(),name,amount)));return f.db.sql("SELECT MAX(id) FROM maintenance_costs WHERE maintenance_request_id=:id").param("id",task).query(Long.class).single();}
 long legacy(int proposer,String amount){f.db.sql("UPDATE maintenance_requests SET status='WAITING_APPROVAL' WHERE id=:id").param("id",task).update();return f.insert("INSERT INTO maintenance_costs(maintenance_request_id,proposed_by,labor_cost,total_cost) VALUES("+task+","+proposer+","+amount+","+amount+")");}
 void decide(AuthenticatedUser actor,long id,boolean approve){f.run(()->ops.reviewCost(actor,id,new Decision(version(),approve,"Checked supporting evidence")));}
 @SuppressWarnings("unchecked") List<Map<String,Object>> rows(AuthenticatedUser actor,String tab,Long propertyId){return (List<Map<String,Object>>)ops.read(actor,tab,propertyId,null,null,null,null,null,0,20,task).get("rows");}
 @Test void ownerCanApproveTechnicianCostWithinActualProperty(){long id=propose("Fan connector","100000.00");decide(owner,id,true);assertThat(status()).isEqualTo("IN_PROGRESS");assertThat(rows(owner,"costs",property).getFirst().get("status")).isEqualTo("APPROVED");}
 @Test void ownerCanApproveOwnProposalWithReasonAndAudit(){long id=legacy(1,"200000");decide(owner,id,true);assertThat(f.db.sql("SELECT COUNT(*) FROM security_audit_logs WHERE resource_type='MAINTENANCE_COST' AND resource_id=:id").param("id",id).query(Long.class).single()).isPositive();assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_history WHERE maintenance_request_id=:id AND action='COST_REVIEWED'").param("id",task).query(Long.class).single()).isOne();}
 @Test void foreignOwnerCannotReadOrApprove(){long id=propose("Repair","100000");assertThatThrownBy(()->decide(foreign,id,true)).isInstanceOf(AuthException.class);assertThat(rows(foreign,"costs",null)).isEmpty();assertThatThrownBy(()->rows(foreign,"costs",property)).isInstanceOf(AuthException.class);assertThat(status()).isEqualTo("WAITING_APPROVAL");}
 @Test void allPropertiesAndSpecificPropertyReturnSameTaskAndRoom(){propose("Repair","100000");assertThat(rows(owner,"costs",null)).hasSize(1);assertThat(rows(owner,"costs",property)).hasSize(1);assertThat(rows(owner,"costs",null).getFirst().get("room_code")).isEqualTo("P101");}
 @Test void managerAccountantAndTechnicianCannotApproveCost(){long id=propose("Repair","100000");for(var actor:List.of(manager,accountant,tech))assertThatThrownBy(()->decide(actor,id,true)).isInstanceOf(AuthException.class);assertThat(rows(accountant,"costs",property)).hasSize(1);assertThat(rows(manager,"costs",property)).isEmpty();}
 @Test void zeroCostRejectedWithoutRowOrVersionChange(){assertThatThrownBy(()->propose("Free","0")).isInstanceOf(AuthException.class).hasMessageContaining("lớn hơn 0");assertThat(count("maintenance_costs")).isZero();assertThat(version()).isZero();}
 @Test void sameVersionRetryCreatesOneProposal(){var request=proposal(0,"Repair","100000");f.run(()->technical.cost(tech,task,request));assertThatThrownBy(()->f.run(()->technical.cost(tech,task,request))).isInstanceOf(AuthException.class);assertThat(count("maintenance_costs")).isOne();}
 @Test void refreshedVersionCannotResubmitIdenticalPendingProposal(){propose("Repair","100000");long v=version();assertThatThrownBy(()->propose("Repair","100000")).isInstanceOf(AuthException.class).hasMessageContaining("đã được gửi");assertThat(version()).isEqualTo(v);assertThat(count("maintenance_costs")).isOne();}
 @Test void concurrentDuplicateSubmissionsOnlyCreateOne()throws Exception{var request=proposal(0,"Concurrent","100000");var pool=Executors.newFixedThreadPool(2);try{var calls=new ArrayList<Future<Boolean>>();for(int i=0;i<2;i++)calls.add(pool.submit(()->{try{f.run(()->technical.cost(tech,task,request));return true;}catch(AuthException e){return false;}}));assertThat(calls.get(0).get()^calls.get(1).get()).isTrue();assertThat(count("maintenance_costs")).isOne();}finally{pool.shutdownNow();}}
 @Test void independentItemsAreNotMistakenForDuplicatesAndApprovedOnce(){long a=propose("Connector","100000"),b=propose("Motor","100000");decide(owner,a,true);assertThat(status()).isEqualTo("WAITING_APPROVAL");decide(owner,b,true);assertThat(status()).isEqualTo("IN_PROGRESS");assertThat(rows(owner,"costs",property).getFirst().get("approved_amount")).isEqualTo(n("200000.00"));assertThatThrownBy(()->decide(owner,b,true)).isInstanceOf(AuthException.class);}
 @Test void proposalPreservesBaselineActualAndLineDetails(){propose("Named part","100000.00");var row=rows(owner,"costs",property).getFirst();assertThat(row.get("estimated_cost")).isEqualTo(n("200000.00"));assertThat(row.get("actual_cost")).isEqualTo(n("100000.00"));assertThat((List<?>)row.get("line_items")).hasSize(1);assertThat(technical.detail(tech,task).costs().getFirst().items().getFirst().name()).isEqualTo("Named part");}
 @Test void legacyZerosCanBeRejectedButNeverApprovedAndHistoryRetained(){long zero=legacy(6,"0"),latest=legacy(1,"200000");assertThatThrownBy(()->decide(owner,zero,true)).isInstanceOf(AuthException.class);decide(owner,latest,true);assertThat(status()).isEqualTo("WAITING_APPROVAL");decide(owner,zero,false);assertThat(count("maintenance_costs")).isEqualTo(2);assertThat(status()).isEqualTo("IN_PROGRESS");}
 @Test void supersededLegacyCanBeRejectedWithoutUnblockingRemainingProposal(){long old=legacy(6,"50000");legacy(1,"200000");assertThatThrownBy(()->decide(owner,old,true)).isInstanceOf(AuthException.class).hasMessageContaining("phiên bản");decide(owner,old,false);assertThat(status()).isEqualTo("WAITING_APPROVAL");}
 @Test void rejectedCostCreatesNoExpenseAndAllowsCorrectedResubmission(){long id=propose("Repair","100000");decide(owner,id,false);assertThat(rows(owner,"costs",property).getFirst().get("expense_id")).isNull();propose("Repair","100000");assertThat(count("maintenance_costs")).isEqualTo(2);}
 @Test void approvalNeverPaysOrChangesActualCostOrStock(){long id=propose("Repair","100000");decide(owner,id,true);var row=rows(owner,"costs",property).getFirst();assertThat(row.get("actual_cost")).isEqualTo(n("100000.00"));assertThat(((Number)row.get("paid_amount")).doubleValue()).isZero();assertThat(f.db.sql("SELECT COUNT(*) FROM payment_vouchers WHERE expense_id=:id").param("id",row.get("expense_id")).query(Long.class).single()).isZero();}
 @Test void missingReviewReasonDoesNotApprove(){long id=propose("Repair","100000");assertThatThrownBy(()->f.run(()->ops.reviewCost(owner,id,new Decision(version(),true," ")))).isInstanceOf(AuthException.class).hasMessageContaining("lý do");}
 @Test void fullLengthReviewReasonIsPreservedWithoutOverflow(){long id=legacy(1,"200000");String reason="x".repeat(1000);f.run(()->ops.reviewCost(owner,id,new Decision(version(),true,reason)));assertThat(f.db.sql("SELECT reason FROM security_audit_logs WHERE resource_type='MAINTENANCE_COST' AND resource_id=:id AND action='MAINTENANCE_COST_SELF_REVIEWED'").param("id",id).query(String.class).single()).isEqualTo(reason);assertThat(status()).isEqualTo("IN_PROGRESS");}
 MaterialRequest material(long version){return new MaterialRequest(version,List.of(new MaterialItem(null,"Connector",n("2"),"piece","Repair")),null,"HIGH","Needed");}
 long materialProposal(){f.run(()->technical.materialRequest(tech,task,material(version())));return f.db.sql("SELECT MAX(id) FROM maintenance_material_requests WHERE maintenance_request_id=:id").param("id",task).query(Long.class).single();}
 @Test void duplicateMaterialRequestIsBlockedAcrossVersions(){materialProposal();assertThatThrownBy(()->materialProposal()).isInstanceOf(AuthException.class).hasMessageContaining("đang chờ duyệt");assertThat(count("maintenance_material_requests")).isOne();}
 @Test void scopedManagerCanApproveMaterialsButAccountantAndTechCannot(){long id=materialProposal();for(var actor:List.of(accountant,tech,foreign))assertThatThrownBy(()->f.run(()->ops.reviewMaterial(actor,id,new Decision(0,true,"Checked")))).isInstanceOf(AuthException.class);f.run(()->ops.reviewMaterial(manager,id,new Decision(0,true,"Checked")));assertThat(rows(owner,"approvals",property).getFirst().get("status")).isEqualTo("APPROVED");}
 @Test void pendingApprovalsGiveSpecificCompletionReason(){materialProposal();assertThatThrownBy(()->f.run(()->technical.complete(tech,task,new Complete(version(),"Root","Repair",null,null,"GOOD","Works",false,null,"","")))).isInstanceOf(AuthException.class).hasMessageContaining("vật tư chờ duyệt");}
 @Test void approveThenCompleteAndInspectSameTaskWithEvidence(){
  long id=propose("Repair","100000");decide(owner,id,true);
  f.run(()->technical.diagnosis(tech,task,new Diagnosis(version(),"Fault","Stopped","Connector","Connector","LOW",false,false,false,false,false,"Reconnect")));
  f.run(()->technical.workLog(tech,task,new WorkLog(version(),"REPAIR","Reconnected","Works",90,30,"Verified")));
  byte[] image=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
  f.run(()->technical.upload(tech,task,version(),"AFTER","Result","result.png","image/png",image));
  f.run(()->technical.complete(tech,task,new Complete(version(),"Root","Repair",null,null,"GOOD","Works",false,null,"","")));
  assertThat(status()).isEqualTo("INSPECTION_PENDING");
  f.run(()->admin.inspect(owner,task,new InspectionRequest("PASSED",5,"Verified",true,true,version())));
  assertThat(status()).isEqualTo("RESOLVED");assertThat(technical.detail(tech,task).task().status()).isEqualTo("RESOLVED");
 }

 @Test void realApprovalApiUsesProposalScopeForAllAndSpecificPropertyFilters()throws Exception{
  long id=propose("API repair","100000");
  var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new com.thangit.boardinghouse.controller.OperationsWorkspaceController(ops))
   .setCustomArgumentResolvers(new org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver())
   .setControllerAdvice(new com.thangit.boardinghouse.common.exception.GlobalExceptionHandler()).build();
  api(mvc,owner,org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/admin/operations").param("tab","costs").param("maintenanceId",Long.toString(task)),200);
  api(mvc,owner,org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/admin/operations").param("tab","costs").param("propertyId",Long.toString(property)).param("maintenanceId",Long.toString(task)),200);
  var denied=org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admin/operations/costs/"+id+"/review").contentType("application/json").content("{\"version\":"+version()+",\"approve\":true,\"reason\":\"Reviewed API evidence\"}");
  api(mvc,foreign,denied,403);
  for(var actor:List.of(manager,accountant,tech))api(mvc,actor,org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admin/operations/costs/"+id+"/review").contentType("application/json").content("{\"version\":"+version()+",\"approve\":true,\"reason\":\"Not authorized\"}"),403);
  api(mvc,owner,org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admin/operations/costs/"+id+"/review").contentType("application/json").content("{\"version\":"+version()+",\"approve\":true,\"reason\":\"Reviewed API evidence\"}"),200);
  assertThat(rows(owner,"costs",property).getFirst().get("status")).isEqualTo("APPROVED");
 }
 void api(org.springframework.test.web.servlet.MockMvc mvc,AuthenticatedUser actor,org.springframework.test.web.servlet.RequestBuilder request,int expected){
  org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(actor,null,List.of()));
  try{f.inTx(()->{try{return mvc.perform(request).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().is(expected)).andReturn();}catch(Exception e){throw new IllegalStateException(e);}});}finally{org.springframework.security.core.context.SecurityContextHolder.clearContext();}
 }

}
