package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.response.maintenance.PreventiveMaintenanceModels.*;
import com.thangit.boardinghouse.dto.request.maintenance.AdminMaintenanceRequests.InspectionRequest;
import com.thangit.boardinghouse.dto.request.maintenance.TechnicianRequests;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.impl.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** Synthetic isolated MySQL only; never reads production credentials or schema. */
@EnabledIfSystemProperty(named="preventive.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PreventiveMaintenanceMysqlTest {
    final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
    final AuthenticatedUser manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);
    final AuthenticatedUser tech=new AuthenticatedUser(6L,"tech@test.invalid",RoleCode.TECHNICIAN);
    final AuthenticatedUser other=new AuthenticatedUser(4L,"outside@test.invalid",RoleCode.OWNER);
    PreventiveMaintenanceRepository repository;AdminMaintenanceRepository maintenance;
    PreventiveMaintenanceService service;AdminMaintenanceServiceImpl admin;TechnicianPortalServiceImpl portal;
    long property,foreign,room,asset;
    @BeforeAll void setup()throws Exception{
        f.setup("preventive_cycle_test_",null);
        f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT 6,id FROM roles WHERE code='TECHNICIAN'").update();
        repository=new PreventiveMaintenanceRepository(f.db);
        maintenance=new AdminMaintenanceRepository(f.db,new RoomLifecycleGuard(f.db));service=service();
        admin=new AdminMaintenanceServiceImpl(maintenance);admin.setPreventiveMaintenance(service);
        portal=new TechnicianPortalServiceImpl(new TechnicianPortalRepository(f.db),new BCryptPasswordEncoder(4),"none");
    }
    PreventiveMaintenanceService service(){return new PreventiveMaintenanceService(repository,maintenance,new JdbcTransactionManager(f.dataSource));}
    @BeforeEach void fixture(){
        property=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'"+f.key().substring(0,20)+"','Periodic synthetic house','Test')");
        foreign=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(4,'"+f.key().substring(0,20)+"','Outside synthetic house','Test')");
        room=f.insert("INSERT INTO rooms(property_id,code,monthly_rent) VALUES("+property+",'Periodic101',1000)");
        asset=f.insert("INSERT INTO room_assets(room_id,asset_code,name) VALUES("+room+",'A-"+f.key().substring(0,16)+"','Synthetic fan')");
        f.db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:id,2)").param("id",property).update();
        f.db.sql("INSERT INTO technician_property_assignments(technician_id,property_id,granted_by,can_update,can_record_cost) VALUES(6,:id,1,TRUE,TRUE)").param("id",property).update();
    }
    Input input(boolean automatic,LocalDate due,String frequency,int interval){return new Input(property,room,asset,"Synthetic periodic plan","OTHER","Inspect and clean synthetic fan",List.of("Inspect wiring","Run device safely"),frequency,interval,due.minusMonths(1),null,due,6L,"MEDIUM",BigDecimal.ZERO,3,"ACTIVE",automatic,null);}
    Plan create(boolean automatic,LocalDate due){return f.inTx(()->service.create(f.owner,input(automatic,due,"MONTHLY",1)));}
    Input copy(Plan p,LocalDate next,Long assignee,BigDecimal cost,long version){return new Input(p.propertyId(),p.roomId(),p.assetId(),p.name()+" updated",p.workType(),p.description(),p.checklist(),p.frequencyType(),p.frequencyInterval(),p.startDate(),p.endDate(),next,assignee,p.priority(),cost,p.reminderDaysBefore(),p.status().equals("INACTIVE")?"PAUSED":p.status(),p.autoCreate(),version);}
    long v(long id){return f.db.sql("SELECT version FROM maintenance_requests WHERE id=:id").param("id",id).query(Long.class).single();}
    long count(String table){return f.db.sql("SELECT COUNT(*) FROM "+table).query(Long.class).single();}
    void code(Runnable action,String expected){assertThatThrownBy(action::run).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo(expected));}

    @Test void createsAndUpdatesAPlanWithoutFinancialSideEffects(){
        long expenses=count("expenses"),payments=count("payments"),costs=count("maintenance_costs");var p=create(true,BusinessTime.today().plusDays(1));
        var changed=f.inTx(()->service.update(f.owner,p.id(),copy(p,p.nextRunDate().plusDays(1),6L,new BigDecimal("150000"),p.version())));
        assertThat(changed.version()).isEqualTo(p.version()+1);assertThat(changed.name()).endsWith("updated");assertThat(changed.estimatedCost()).isEqualByComparingTo("150000");
        assertThat(count("expenses")).isEqualTo(expenses);assertThat(count("payments")).isEqualTo(payments);assertThat(count("maintenance_costs")).isEqualTo(costs);
        code(()->f.inTx(()->service.update(f.owner,p.id(),copy(p,p.nextRunDate(),6L,BigDecimal.ZERO,p.version()))),"PLAN_VERSION_CONFLICT");
    }
    @Test void schedulerCreatesOneRealScheduledTaskWithChecklistAndOneAssignmentNotice(){
        var p=create(true,BusinessTime.today());assertThat(service.scan(BusinessTime.today())).isPositive();
        var details=service.detail(f.owner,p.id());long task=details.currentTaskId();
        var row=maintenance.request(task,false).orElseThrow();assertThat(row.get("maintenance_type")).isEqualTo("PREVENTIVE");assertThat(row.get("asset_id").toString()).isEqualTo(Long.toString(asset));assertThat(row.get("status")).isEqualTo("SCHEDULED");
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_checklist_items WHERE maintenance_request_id=:id").param("id",task).query(Long.class).single()).isEqualTo(2);
        assertThat(f.db.sql("SELECT COUNT(*) FROM notifications WHERE user_id=6 AND reference_type='MAINTENANCE_REQUEST' AND reference_id=:id").param("id",task).query(Long.class).single()).isOne();
        assertThat(portal.detail(tech,task).task().id()).isEqualTo(task);
        service.scan(BusinessTime.today());assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
    }
    @Test void concurrentGenerationAndNewServiceInstanceReuseThePersistedCycle()throws Exception{
        var p=create(false,BusinessTime.today());var pool=Executors.newFixedThreadPool(8);var gate=new CountDownLatch(1);
        try{List<Future<Generation>> jobs=new ArrayList<>();for(int i=0;i<8;i++)jobs.add(pool.submit(()->{gate.await();return f.inTx(()->service().generate(f.owner,p.id()));}));gate.countDown();Set<Long> ids=new HashSet<>();int created=0;for(var job:jobs){var result=job.get(25,TimeUnit.SECONDS);ids.add(result.taskId());if(result.created())created++;}assertThat(ids).hasSize(1);assertThat(created).isOne();
            var restarted=f.inTx(()->service().generate(f.owner,p.id()));assertThat(restarted.created()).isFalse();assertThat(ids).contains(restarted.taskId());assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
        }finally{pool.shutdownNow();}
    }
    @Test void databaseUniqueConstraintAlsoRejectsAnIndependentDuplicateInsert(){
        var p=create(false,BusinessTime.today());var g=f.inTx(()->service.generate(f.owner,p.id()));
        assertThatThrownBy(()->f.inTx(()->f.insert("INSERT INTO maintenance_requests(property_id,code,title,issue_type,preventive_plan_id,preventive_due_date) VALUES("+property+",'DUP-"+f.key().substring(0,12)+"','Duplicate','OTHER',"+p.id()+",'"+g.dueDate()+"')"))).isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
        assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
    }
    @Test void pauseResumeAndFinishControlNewWorkWithoutDeletingThePlan(){
        var p=create(true,BusinessTime.today());var paused=f.inTx(()->service.state(f.owner,p.id(),"PAUSED",new Change(p.version(),"Pause synthetic plan")));
        service.scan(BusinessTime.today());assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();
        code(()->f.inTx(()->service.generate(f.owner,p.id())),"PLAN_NOT_ACTIVE");
        var resumed=f.inTx(()->service.state(f.owner,p.id(),"ACTIVE",new Change(paused.version(),"Resume synthetic plan")));service.scan(BusinessTime.today());assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
        var ended=f.inTx(()->service.state(f.owner,p.id(),"COMPLETED",new Change(resumed.version(),"End synthetic plan")));assertThat(ended.status()).isEqualTo("COMPLETED");assertThat(ended.jobs()).hasSize(1);
        code(()->f.inTx(()->service.state(f.owner,p.id(),"ACTIVE",new Change(ended.version(),"Cannot resume ended plan"))),"PLAN_FINISHED");
    }
    @Test void manualPlanDoesNotGenerateAutomaticallyAndFutureReminderIsSentOnce(){
        var p=create(false,BusinessTime.today().plusDays(2));service.scan(BusinessTime.today());service.scan(BusinessTime.today());
        assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();assertThat(f.db.sql("SELECT COUNT(*) FROM notifications WHERE reference_type='PREVENTIVE_PLAN' AND reference_id=:id AND user_id=6").param("id",p.id()).query(Long.class).single()).isOne();
        service.scan(BusinessTime.today().plusDays(2));assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();
    }
    @Test void scopeChecksRejectForeignPropertyAssetAndNonTechnicianAssignee(){
        var p=create(false,BusinessTime.today());code(()->service.detail(other,p.id()),"PLAN_SCOPE_DENIED");code(()->service.list(tech,new Filter(null,null,null,null,null,null,0,20)),"PLAN_SCOPE_DENIED");
        var bad=new Input(foreign,room,asset,"Invalid scope","OTHER","Inspect",List.of("Check"),"WEEKLY",1,BusinessTime.today(),null,BusinessTime.today(),6L,"MEDIUM",BigDecimal.ZERO,1,"ACTIVE",true,null);
        code(()->f.inTx(()->service.create(f.owner,bad)),"PLAN_SCOPE_DENIED");
        var invalid=input(false,BusinessTime.today(),"DAILY",1);var otherAsset=f.insert("INSERT INTO room_assets(room_id,asset_code,name) VALUES("+f.insert("INSERT INTO rooms(property_id,code,monthly_rent) VALUES("+foreign+",'Outside',1000)")+",'AS-"+f.key().substring(0,12)+"','Outside asset')");
        var wrong=new Input(property,room,otherAsset,invalid.name(),invalid.workType(),invalid.description(),invalid.checklist(),invalid.frequencyType(),1,invalid.startDate(),null,invalid.nextRunDate(),6L,"MEDIUM",BigDecimal.ZERO,1,"ACTIVE",false,null);
        code(()->f.inTx(()->service.create(f.owner,wrong)),"PLAN_ASSET_INVALID");
        code(()->f.inTx(()->service.update(f.owner,p.id(),copy(p,p.nextRunDate(),5L,BigDecimal.ZERO,p.version()))),"TECHNICIAN_SCOPE_INVALID");
    }
    @Test void revokedOrReadOnlyTechnicianAssignmentBlocksAutomaticWork(){
        var p=create(true,BusinessTime.today());f.db.sql("UPDATE technician_property_assignments SET revoked_at=NOW() WHERE technician_id=6 AND property_id=:id").param("id",property).update();service.scan(BusinessTime.today());assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();
        code(()->f.inTx(()->service.generate(f.owner,p.id())),"TECHNICIAN_SCOPE_INVALID");
        f.db.sql("UPDATE technician_property_assignments SET revoked_at=NULL,can_update=FALSE WHERE technician_id=6 AND property_id=:id").param("id",property).update();service.scan(BusinessTime.today());assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();
    }
    @Test void managerCanManagePlansButCannotInventFinancialPermission(){
        var p=create(false,BusinessTime.today());var updated=f.inTx(()->service.update(manager,p.id(),copy(p,p.nextRunDate(),6L,null,p.version())));assertThat(updated.estimatedCost()).isNull();
        code(()->f.inTx(()->service.update(manager,p.id(),copy(updated,updated.nextRunDate(),6L,BigDecimal.TEN,updated.version()))),"PLAN_SCOPE_DENIED");
        assertThat(service.list(manager,new Filter(property,null,null,null,null,"Synthetic",0,20)).content()).extracting(Plan::id).contains(p.id());
    }
    @Test void openCycleLocksScheduleAndOriginButStillAllowsPausing(){
        var p=create(false,BusinessTime.today());f.inTx(()->service.generate(f.owner,p.id()));
        code(()->f.inTx(()->service.update(f.owner,p.id(),copy(p,p.nextRunDate().plusDays(7),6L,BigDecimal.ZERO,p.version()))),"PLAN_WORK_IN_PROGRESS");
        var stopped=f.inTx(()->service.state(f.owner,p.id(),"PAUSED",new Change(p.version(),"Pause next cycle")));assertThat(stopped.jobs()).hasSize(1);
    }
    @Test void fullTechnicianChecklistPhotoCompletionAndOwnerInspectionAdvanceExactlyOnce(){
        var p=create(false,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();
        f.inTx(()->portal.accept(tech,task,new TechnicianRequests.Versioned(v(task))));
        f.inTx(()->portal.start(tech,task,new TechnicianRequests.Versioned(v(task))));
        f.inTx(()->portal.diagnosis(tech,task,new TechnicianRequests.Diagnosis(v(task),"Routine dirt","Dust","Usage","Routine","LOW",true,false,false,false,false,"Clean and test")));
        f.inTx(()->portal.workLog(tech,task,new TechnicianRequests.WorkLog(v(task),"MAINTENANCE","Cleaned synthetic fan","Normal operation",90,30,"Synthetic evidence")));
        byte[] image=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
        f.inTx(()->portal.upload(tech,task,v(task),"BEFORE","Before synthetic maintenance","before.png","image/png",image));
        var items=portal.detail(tech,task).checklist().stream().map(x->new TechnicianRequests.ChecklistItem(x.id(),"PASSED","Checked synthetic device")).toList();
        f.inTx(()->portal.checklist(tech,task,new TechnicianRequests.Checklist(v(task),items)));
        f.inTx(()->portal.upload(tech,task,v(task),"AFTER","After synthetic maintenance","after.png","image/png",image));
        f.inTx(()->portal.complete(tech,task,new TechnicianRequests.Complete(v(task),"Routine maintenance","Cleaned and tested",null,null,"GOOD","Pass",false,null,null,"Synthetic complete")));
        assertThat(service.detail(f.owner,p.id()).nextRunDate()).isEqualTo(p.nextRunDate());
        long version=v(task);f.inTx(()->admin.inspect(f.owner,task,new InspectionRequest("PASSED",5,"Synthetic inspection",true,true,version)));
        var completed=service.detail(f.owner,p.id());assertThat(completed.nextRunDate()).isEqualTo(p.nextRunDate().plusMonths(1));assertThat(completed.completedJobs()).isOne();
        assertThat(f.db.sql("SELECT last_maintained_at FROM room_assets WHERE id=:id").param("id",asset).query(LocalDate.class).single()).isEqualTo(BusinessTime.today());
        var restarted=service();f.inTx(()->{restarted.inspected(task,1);return null;});assertThat(service.detail(f.owner,p.id()).nextRunDate()).isEqualTo(completed.nextRunDate());
        code(()->f.inTx(()->admin.inspect(f.owner,task,new InspectionRequest("PASSED",5,"Repeat",true,true,version))),"MAINTENANCE_VERSION_CONFLICT");
        assertThat(new TechnicianPortalRepository(f.db).plans(6)).filteredOn(x->x.id()==p.id()).singleElement().satisfies(x->assertThat(x.tasks()).extracting(t->t.id()).contains(task));
    }
    @Test void failedInspectionDoesNotAdvanceAndNoNewCycleIsCreatedWhileReopened(){
        var p=create(false,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();
        f.db.sql("UPDATE maintenance_requests SET status='INSPECTION_PENDING' WHERE id=:id").param("id",task).update();
        f.inTx(()->admin.inspect(f.owner,task,new InspectionRequest("FAILED",2,"Synthetic needs rework",false,false,v(task))));
        assertThat(service.detail(f.owner,p.id()).nextRunDate()).isEqualTo(p.nextRunDate());assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
        assertThat(f.inTx(()->service.generate(f.owner,p.id())).taskId()).isEqualTo(task);
    }
    @Test void wholeGenerationRollsBackWhenCallerTransactionFails(){
        var p=create(false,BusinessTime.today());long notices=count("notifications");
        assertThatThrownBy(()->f.inTx(()->{service.generate(f.owner,p.id());throw new IllegalStateException("Synthetic rollback");})).isInstanceOf(IllegalStateException.class);
        assertThat(service.detail(f.owner,p.id()).jobs()).isEmpty();assertThat(count("notifications")).isEqualTo(notices);
        assertThat(f.inTx(()->service.generate(f.owner,p.id())).created()).isTrue();
    }
    @Test void passedInspectionCannotBypassPeriodicChecklistOrEvidence(){
        var p=create(false,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();f.db.sql("UPDATE maintenance_requests SET status='INSPECTION_PENDING' WHERE id=:id").param("id",task).update();
        code(()->f.inTx(()->admin.inspect(f.owner,task,new InspectionRequest("PASSED",5,"Missing evidence",true,true,v(task)))),"PLAN_INSPECTION_INCOMPLETE");
        assertThat(service.detail(f.owner,p.id()).nextRunDate()).isEqualTo(p.nextRunDate());
    }
    @Test void approvedPeriodicCostIsNotAPaidVoucherOrActualCashPayment(){
        var p=create(false,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();
        f.inTx(()->portal.accept(tech,task,new TechnicianRequests.Versioned(v(task))));f.inTx(()->portal.start(tech,task,new TechnicianRequests.Versioned(v(task))));
        long vouchers=count("payment_vouchers"),payments=count("payments");
        f.inTx(()->portal.cost(tech,task,new TechnicianRequests.CostProposal(v(task),List.of(new TechnicianRequests.CostItem("LABOR","Routine inspection",BigDecimal.ONE,new BigDecimal("100000"),"Synthetic labor proposal")),"OWNER","Await review")));
        long proposal=f.db.sql("SELECT id FROM maintenance_costs WHERE maintenance_request_id=:task").param("task",task).query(Long.class).single();
        var audit=new com.thangit.boardinghouse.security.SecurityAudit(f.db);
        var ops=new OperationsWorkspaceService(f.db,audit,new com.thangit.boardinghouse.security.PropertyAuthorization(f.db,audit));
        f.run(()->ops.reviewCost(f.owner,proposal,new OperationsWorkspaceService.Decision(v(task),true,"Synthetic cost permission only")));
        assertThat(count("payment_vouchers")).isEqualTo(vouchers);assertThat(count("payments")).isEqualTo(payments);
        assertThat(f.db.sql("SELECT actual_cost FROM maintenance_requests WHERE id=:task").param("task",task).query(BigDecimal.class).single()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(f.db.sql("SELECT approval_status FROM maintenance_costs WHERE id=:id").param("id",proposal).query(String.class).single()).isEqualTo("APPROVED");
    }
    @Test void legacyPlansRemainManualAndCalendarSeparatesScheduledWork(){
        long id=f.insert("INSERT INTO preventive_maintenance_plans(property_id,name,asset_category,frequency_type,frequency_interval,start_date,next_run_date,created_by) VALUES("+property+",'Legacy synthetic','OTHER','MONTHLY',1,CURRENT_DATE,CURRENT_DATE,1)");
        service.scan(BusinessTime.today());assertThat(service.detail(f.owner,id).autoCreate()).isFalse();assertThat(service.detail(f.owner,id).jobs()).isEmpty();
        assertThat(service.calendar(f.owner,property,BusinessTime.today(),BusinessTime.today().plusMonths(1))).extracting(Plan::id).contains(id);
        var p=create(false,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();
        assertThat(admin.calendar(f.owner,BusinessTime.today(),BusinessTime.today())).filteredOn(x->x.id()==task).singleElement().satisfies(x->{assertThat(x.maintenanceType()).isEqualTo("PREVENTIVE");assertThat(x.planId()).isEqualTo(p.id());});
        assertThat(service.calendar(f.owner,property,BusinessTime.today(),BusinessTime.today())).extracting(Plan::id).doesNotContain(p.id());
    }
    @Test void commonAreaPlanCanGenerateWithoutInventingARoomOrAsset(){
        var r=new Input(property,null,null,"Common area inspection","COMMON_AREA","Inspect shared passage",List.of("Check lighting"),"WEEKLY",1,BusinessTime.today(),null,BusinessTime.today(),6L,"MEDIUM",BigDecimal.ZERO,1,"ACTIVE",false,null);
        var p=f.inTx(()->service.create(f.owner,r));var g=f.inTx(()->service.generate(f.owner,p.id()));
        assertThat(maintenance.request(g.taskId(),false).orElseThrow().get("room_id")).isNull();
        assertThat(maintenance.request(g.taskId(),false).orElseThrow().get("asset_id")).isNull();
        assertThat(portal.detail(tech,g.taskId()).task().id()).isEqualTo(g.taskId());
    }
    @Test void successfulInspectionAdvancesAPausedPlanWithoutResumingAutomation(){
        var p=create(true,BusinessTime.today());long task=f.inTx(()->service.generate(f.owner,p.id())).taskId();
        f.inTx(()->service.state(f.owner,p.id(),"PAUSED",new Change(p.version(),"Finish current job but pause future cycles")));
        f.db.sql("UPDATE maintenance_checklist_items SET result='PASSED' WHERE maintenance_request_id=:id").param("id",task).update();
        f.db.sql("INSERT INTO maintenance_attachments(maintenance_request_id,attachment_type,file_name,file_url,mime_type,file_size,file_content,uploaded_by) VALUES(:id,'AFTER','synthetic.png','private','image/png',4,:bytes,6)").param("id",task).param("bytes",new byte[]{(byte)0x89,0x50,0x4e,0x47}).update();
        f.db.sql("UPDATE maintenance_requests SET status='INSPECTION_PENDING' WHERE id=:id").param("id",task).update();
        f.inTx(()->admin.inspect(f.owner,task,new InspectionRequest("PASSED",5,"Synthetic inspection while paused",true,true,v(task))));
        var after=service.detail(f.owner,p.id());assertThat(after.status()).isEqualTo("PAUSED");assertThat(after.nextRunDate()).isAfter(p.nextRunDate());
        service.scan(after.nextRunDate());assertThat(service.detail(f.owner,p.id()).jobs()).hasSize(1);
    }
}
