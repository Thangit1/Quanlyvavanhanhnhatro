package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.maintenance.AdminMaintenanceRequests.*;
import com.thangit.boardinghouse.dto.request.maintenance.TechnicianRequests;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.impl.*;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@EnabledIfSystemProperty(named="maintenance.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MaintenanceWorkflowMysqlTest {
    final DepositLedgerMysqlTest f=new DepositLedgerMysqlTest();
    final AuthenticatedUser manager=new AuthenticatedUser(2L,"manager@test.invalid",RoleCode.MANAGER);
    final AuthenticatedUser tech=new AuthenticatedUser(6L,"tech@test.invalid",RoleCode.TECHNICIAN);
    final AuthenticatedUser second=new AuthenticatedUser(7L,"second@test.invalid",RoleCode.TECHNICIAN);
    final AuthenticatedUser outsider=new AuthenticatedUser(4L,"other@test.invalid",RoleCode.OWNER);
    AdminMaintenanceRepository repository;
    TechnicianPortalRepository technical;
    AdminMaintenanceServiceImpl admin;
    TechnicianPortalServiceImpl portal;
    long property,otherProperty,room,id;

    @BeforeAll void setup()throws Exception{
        f.setup("maintenance_workflow_test_",null);
        for(int user=7;user<=9;user++)f.db.sql("INSERT INTO users(id,email,password_hash,full_name,status) VALUES(:id,:email,'test-only',:name,:status)")
                .param("id",user).param("email","maintenance-"+user+"@test.invalid")
                .param("name","Synthetic technician "+user).param("status",user==8?"INACTIVE":"ACTIVE").update();
        for(int user:List.of(6,7,8,9))f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code='TECHNICIAN'").param("id",user).update();
        repository=new AdminMaintenanceRepository(f.db,new RoomLifecycleGuard(f.db));
        technical=new TechnicianPortalRepository(f.db);
        admin=new AdminMaintenanceServiceImpl(repository);
        portal=new TechnicianPortalServiceImpl(technical,new BCryptPasswordEncoder(4),"none");
    }

    @BeforeEach void fixture(){
        property=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'"+f.key().substring(0,20)+"','Synthetic house','Test')");
        otherProperty=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'"+f.key().substring(0,20)+"','Other synthetic house','Test')");
        room=f.insert("INSERT INTO rooms(property_id,code,monthly_rent) VALUES("+property+",'P101',3500000)");
        id=f.insert("INSERT INTO maintenance_requests(property_id,room_id,tenant_id,reporter_id,source,code,title,description,issue_type,priority,status,sla_due_at,created_by) VALUES("+property+","+room+",5,5,'TENANT','SC-"+f.key().substring(0,20)+"','Repair','Synthetic fault description','OTHER','HIGH','SUBMITTED',DATE_ADD(NOW(),INTERVAL 1 DAY),5)");
        f.db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:property,2)").param("property",property).update();
        grant(6,property);grant(7,property);grant(8,property);grant(9,otherProperty);
    }

    void grant(long user,long property){f.db.sql("INSERT INTO technician_property_assignments(technician_id,property_id,granted_by,can_update,can_record_cost) VALUES(:user,:property,1,TRUE,TRUE)").param("user",user).param("property",property).update();}
    long version(){return f.db.sql("SELECT version FROM maintenance_requests WHERE id=:id").param("id",id).query(Long.class).single();}
    long count(String table){return f.db.sql("SELECT COUNT(*) FROM "+table+" WHERE maintenance_request_id=:id").param("id",id).query(Long.class).single();}
    AssignRequest assignment(long technician,long version){var start=BusinessTime.now().plusDays(1);return new AssignRequest(technician,start,start.plusHours(1),"Inspect wiring first",version);}
    java.util.List<com.thangit.boardinghouse.dto.response.maintenance.TechnicianResponses.TaskRow> taskRows(AuthenticatedUser user){
        return portal.tasks(user,null,null,null,null,null,null,null,null,null,0,100,"newest").content();
    }
    void failure(Runnable operation,String code){assertThatThrownBy(operation::run).isInstanceOfSatisfying(AuthException.class,e->assertThat(e.code()).isEqualTo(code));}

    @Test void pendingIntakeThenAssignmentUsesOneRequestAndOneNotification(){
        String code=admin.detail(f.owner,id).request().requestCode();
        assertThat(taskRows(tech)).noneMatch(row->row.id()==id);
        assertThat(admin.summary(manager,property).newRequests()).isOne();
        assertThat(admin.list(manager,property,null,null,null,null,"PENDING_INTAKE",null,"newest",0,20).totalElements()).isOne();
        var assigned=f.inTx(()->admin.assign(manager,id,assignment(6,0)));
        assertThat(assigned.request().id()).isEqualTo(id);
        assertThat(assigned.request().requestCode()).isEqualTo(code).startsWith("SC-");
        assertThat(assigned.request().status()).isEqualTo("SCHEDULED");
        assertThat(assigned.request().version()).isEqualTo(3);
        assertThat(assigned.request().assignee().id()).isEqualTo(6);
        assertThat(assigned.history()).extracting(h->h.action()).contains("TRIAGED","ASSIGNED","SCHEDULED");
        assertThat(admin.summary(manager,property).newRequests()).isZero();
        assertThat(admin.list(manager,property,null,null,null,null,"PENDING_INTAKE",null,"newest",0,20).totalElements()).isZero();
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_requests WHERE room_id=:room").param("room",room).query(Long.class).single()).isOne();
        assertThat(count("maintenance_assignments")).isOne();
        assertThat(f.db.sql("SELECT assigned_to FROM maintenance_requests WHERE id=:id").param("id",id).query(Long.class).single()).isEqualTo(6);
        assertThat(f.db.sql("SELECT note FROM maintenance_assignments WHERE maintenance_request_id=:id").param("id",id).query(String.class).single()).isEqualTo("Inspect wiring first");
        assertThat(f.db.sql("SELECT COUNT(*) FROM notifications WHERE user_id=6 AND reference_type='MAINTENANCE_REQUEST' AND reference_id=:id").param("id",id).query(Long.class).single()).isOne();
        assertThat(technical.taskRow(6,id)).isPresent();assertThat(technical.taskRow(7,id)).isEmpty();
        assertThat(taskRows(tech)).filteredOn(row->row.id()==id).hasSize(1);
        assertThat(portal.tasks(tech,null,"NEW_ASSIGNMENT",null,null,property,null,null,null,null,0,100,"schedule").content()).filteredOn(row->row.id()==id).hasSize(1);
    }

    @Test void explicitTriageDoesNotAssignAndTechnicianCannotSeeItUntilAssigned(){
        f.inTx(()->admin.triage(manager,id,new TriageRequest("OTHER","HIGH",BusinessTime.now().plusDays(1),false,0L)));
        assertThat(admin.detail(manager,id).request().status()).isEqualTo("TRIAGED");
        assertThat(technical.taskRow(6,id)).isEmpty();
        f.inTx(()->admin.assign(manager,id,assignment(6,1)));
        assertThat(technical.taskRow(6,id)).isPresent();
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_history WHERE maintenance_request_id=:id AND action='TRIAGED'").param("id",id).query(Long.class).single()).isOne();
    }

    @Test void scopedOptionsExcludeInactiveForeignAndReadOnlyStaff(){
        assertThat(admin.options(manager,property).technicians()).extracting(x->x.id()).containsExactlyInAnyOrder(6L,7L);
        f.db.sql("UPDATE technician_property_assignments SET can_update=FALSE WHERE technician_id=7 AND property_id=:property").param("property",property).update();
        assertThat(admin.options(f.owner,property).technicians()).extracting(x->x.id()).containsExactly(6L);
        failure(()->f.inTx(()->admin.assign(manager,id,assignment(7,0))),"TECHNICIAN_INVALID");
        failure(()->admin.options(manager,otherProperty),"MAINTENANCE_PROPERTY_DENIED");
    }

    @Test void invalidStaffOrScheduleLeavesIntakeAndAssignmentsUntouched(){
        for(long invalid:List.of(8L,9L))failure(()->f.inTx(()->admin.assign(manager,id,assignment(invalid,0))),"TECHNICIAN_INVALID");
        var date=BusinessTime.now().plusDays(1);
        failure(()->f.inTx(()->admin.assign(manager,id,new AssignRequest(6L,date,null,"Incomplete",0L))),"SCHEDULE_INVALID");
        assertThat(version()).isZero();assertThat(count("maintenance_history")).isZero();assertThat(count("maintenance_assignments")).isZero();
        assertThat(admin.detail(f.owner,id).request().status()).isEqualTo("SUBMITTED");
        failure(()->f.inTx(()->admin.assign(outsider,id,assignment(6,0))),"MAINTENANCE_PROPERTY_DENIED");
    }

    @Test void staleRetryAndReassignmentNeverDuplicateWorkOrLeaveOldPrimaryAccess(){
        f.inTx(()->admin.assign(manager,id,assignment(6,0)));
        failure(()->f.inTx(()->admin.assign(manager,id,assignment(7,0))),"MAINTENANCE_VERSION_CONFLICT");
        assertThat(count("maintenance_assignments")).isOne();
        f.inTx(()->admin.assign(manager,id,assignment(7,version())));
        assertThat(technical.taskRow(6,id)).isEmpty();assertThat(technical.taskRow(7,id)).isPresent();
        failure(()->portal.detail(tech,id),"TECHNICIAN_TASK_NOT_FOUND");
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_assignments WHERE maintenance_request_id=:id AND assignment_role='PRIMARY' AND unassigned_at IS NULL").param("id",id).query(Long.class).single()).isOne();
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_schedules WHERE maintenance_request_id=:id AND status='ACTIVE'").param("id",id).query(Long.class).single()).isOne();
    }

    @Test void fullTechnicianWorkflowAndInspectionShareTheSameState(){
        f.inTx(()->admin.assign(f.owner,id,assignment(6,0)));
        long v=version();
        assertThat(portal.detail(tech,id).permissions().canAccept()).isTrue();
        assertThat(portal.detail(tech,id).permissions().canStart()).isFalse();
        failure(()->f.inTx(()->portal.start(tech,id,new TechnicianRequests.Versioned(v))),"TASK_ACCEPTANCE_REQUIRED");
        f.inTx(()->portal.accept(tech,id,new TechnicianRequests.Versioned(v)));
        assertThat(portal.tasks(tech,null,"NEW_ASSIGNMENT",null,null,property,null,null,null,null,0,100,"schedule").content()).noneMatch(row->row.id()==id);
        f.inTx(()->portal.start(tech,id,new TechnicianRequests.Versioned(v+1)));
        assertThat(admin.detail(manager,id).request().status()).isEqualTo("IN_PROGRESS");
        failure(()->f.inTx(()->admin.assign(manager,id,assignment(7,version()))),"MAINTENANCE_VERSION_CONFLICT");
        f.inTx(()->portal.diagnosis(tech,id,new TechnicianRequests.Diagnosis(v+2,"No power","Loose cable","Connector","Connector","LOW",false,false,false,false,false,"Reconnect")));
        f.inTx(()->portal.workLog(tech,id,new TechnicianRequests.WorkLog(v+3,"REPAIR","Reconnected cable","Runs normally",90,30,"Verified")));
        byte[] image=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
        f.inTx(()->portal.upload(tech,id,v+4,"AFTER","Test result","result.png","image/png",image));
        f.inTx(()->portal.complete(tech,id,new TechnicianRequests.Complete(v+5,"Connector","Reconnected",null,null,"GOOD","Pass",false,null,null,"Synthetic repair")));
        assertThat(admin.detail(manager,id).request().status()).isEqualTo("INSPECTION_PENDING");
        f.inTx(()->admin.inspect(manager,id,new InspectionRequest("PASSED",5,"Verified physically",true,false,version())));
        assertThat(portal.detail(tech,id).task().status()).isEqualTo("RESOLVED");
        assertThat(admin.summary(manager,property).openRequests()).isZero();
        assertThat(count("maintenance_inspections")).isOne();
    }

    @Test void aMissingOrRevokedPropertyGrantCannotUseAssignedToAsABypass(){
        f.inTx(()->admin.assign(f.owner,id,assignment(6,0)));
        f.db.sql("UPDATE technician_property_assignments SET revoked_at=NOW() WHERE technician_id=6 AND property_id=:property").param("property",property).update();
        failure(()->portal.detail(tech,id),"TECHNICIAN_TASK_NOT_FOUND");
        failure(()->f.inTx(()->portal.accept(tech,id,new TechnicianRequests.Versioned(version()))),"TECHNICIAN_TASK_NOT_FOUND");
        assertThat(technical.taskRow(6,id)).isEmpty();
        f.db.sql("UPDATE maintenance_requests SET assigned_to=9 WHERE id=:id").param("id",id).update();
        assertThat(technical.taskRow(9,id)).isEmpty();
        failure(()->f.run(()->technical.requireWorkPermission(9,property,false)),"TECHNICIAN_PERMISSION_DENIED");
    }

    @Test void concurrentAssignHasOneWinnerAndOneActivePrimary()throws Exception{
        var pool=Executors.newFixedThreadPool(2);
        try{
            var jobs=pool.invokeAll(List.of(
                    ()->attempt(6),()->attempt(7)));
            var outcomes=new ArrayList<>();for(var job:jobs)outcomes.add(job.get());
            assertThat(outcomes).containsExactlyInAnyOrder("OK","MAINTENANCE_VERSION_CONFLICT");
            assertThat(count("maintenance_assignments")).isOne();
            assertThat(count("maintenance_schedules")).isOne();
        }finally{pool.shutdownNow();}
    }
    @Test void maximumLengthInternalNoteDoesNotOverflowOrLeakIntoTenantHistory(){
        String note="x".repeat(1000);
        var date=BusinessTime.now().plusDays(1);
        f.inTx(()->admin.assign(manager,id,new AssignRequest(6L,date,date.plusHours(1),note,0L)));
        assertThat(f.db.sql("SELECT note FROM maintenance_assignments WHERE maintenance_request_id=:id").param("id",id).query(String.class).single()).isEqualTo(note);
        assertThat(f.db.sql("SELECT description FROM maintenance_history WHERE maintenance_request_id=:id AND visibility='TENANT_VISIBLE'").param("id",id).query(String.class).list()).noneMatch(text->text.contains("xxx"));
    }
    @Test void adminCreatedBtRequestShowsItsActualCreatorAsReporter(){
        var request=new CreateRequest(property,room,null,null,"ADMIN","CORRECTIVE","Independent staff report","Separate synthetic request","OTHER","MEDIUM",false,null,null,java.math.BigDecimal.ZERO,"OWNER");
        var created=f.inTx(()->admin.create(f.owner,request,f.key()));
        assertThat(created.requestCode()).startsWith("BT-");
        var row=admin.detail(manager,created.id()).request();
        assertThat(row.reporter().id()).isEqualTo(f.owner.id());
        assertThat(row.reporter().name()).isEqualTo(f.db.sql("SELECT full_name FROM users WHERE id=1").query(String.class).single());
        assertThat(admin.list(manager,property,null,null,null,null,null,null,"newest",0,20).content())
                .filteredOn(item->item.id()==created.id()).allSatisfy(item->assertThat(item.reporter().id()).isEqualTo(f.owner.id()));
    }
    String attempt(long user){try{f.inTx(()->admin.assign(manager,id,assignment(user,0)));return "OK";}catch(AuthException e){return e.code();}}

    @Test void realControllersPersistTheFullWorkflowAndEnforceActorScope()throws Exception{
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders
                .standaloneSetup(new com.thangit.boardinghouse.controller.AdminMaintenanceController(admin),new com.thangit.boardinghouse.controller.TechnicianPortalController(portal))
                .setCustomArgumentResolvers(new org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver())
                .setControllerAdvice(new com.thangit.boardinghouse.common.exception.GlobalExceptionHandler()).build();
        perform(mvc,manager,get("/api/admin/maintenance").param("propertyId",Long.toString(property)).param("status","PENDING_INTAKE"),status().isOk(),jsonPath("$.data.totalElements").value(1));
        var date=BusinessTime.now().plusDays(1).withNano(0);
        perform(mvc,manager,post("/api/admin/maintenance/"+id+"/triage").contentType("application/json")
                .content("{\"category\":\"OTHER\",\"priority\":\"HIGH\",\"safetyRisk\":false,\"slaDueAt\":\""+date+"\",\"version\":0}"),status().isOk(),jsonPath("$.data.request.status").value("TRIAGED"));
        perform(mvc,manager,post("/api/admin/maintenance/"+id+"/assign").contentType("application/json")
                .content("{\"technicianId\":6,\"plannedStart\":\""+date+"\",\"plannedEnd\":\""+date.plusHours(1)+"\",\"note\":\"Inspect fan\",\"version\":1}"),status().isOk(),jsonPath("$.data.request.status").value("SCHEDULED"));
        perform(mvc,tech,get("/api/technician/tasks").param("propertyId",Long.toString(property)).param("status","NEW_ASSIGNMENT"),status().isOk(),jsonPath("$.data.totalElements").value(1));
        perform(mvc,tech,post("/api/technician/tasks/"+id+"/accept").contentType("application/json").content("{\"version\":3}"),status().isOk(),jsonPath("$.data.status").value("ACCEPTED"));
        perform(mvc,tech,post("/api/technician/tasks/"+id+"/start").contentType("application/json").content("{\"version\":4}"),status().isOk(),jsonPath("$.data.status").value("IN_PROGRESS"));
        perform(mvc,tech,post("/api/technician/tasks/"+id+"/diagnosis").contentType("application/json").content("{\"version\":5,\"observedCondition\":\"No power\",\"damageLevel\":\"LOW\",\"assetUsable\":false,\"safetyRisk\":false,\"replacementRequired\":false,\"supportRequired\":false,\"externalVendorRequired\":false,\"recommendedSolution\":\"Reconnect\"}"),status().isOk());
        perform(mvc,tech,post("/api/technician/tasks/"+id+"/work-logs").contentType("application/json").content("{\"version\":6,\"activityType\":\"REPAIR\",\"description\":\"Reconnected\",\"progressPercent\":90,\"durationMinutes\":30}"),status().isOk());
        byte[] bytes=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
        var image=new org.springframework.mock.web.MockMultipartFile("file","result.png","image/png",bytes);
        perform(mvc,tech,multipart("/api/technician/tasks/"+id+"/attachments").file(image).param("version","7").param("type","AFTER"),status().isCreated());
        perform(mvc,tech,post("/api/technician/tasks/"+id+"/complete").contentType("application/json").content("{\"version\":8,\"rootCause\":\"Connector\",\"resolution\":\"Reconnected\",\"assetConditionAfter\":\"GOOD\",\"testResult\":\"Pass\",\"followUpRequired\":false}"),status().isOk(),jsonPath("$.data.status").value("INSPECTION_PENDING"));
        perform(mvc,manager,post("/api/admin/maintenance/"+id+"/inspect").contentType("application/json").content("{\"version\":9,\"result\":\"PASSED\",\"rating\":5,\"comment\":\"Verified\",\"assetWorking\":true,\"costConfirmed\":false}"),status().isOk(),jsonPath("$.data.request.status").value("RESOLVED"));
        perform(mvc,second,get("/api/technician/tasks/"+id),status().isNotFound());
        perform(mvc,manager,get("/api/admin/maintenance/options").param("propertyId",Long.toString(otherProperty)),status().isForbidden());
        assertThat(f.db.sql("SELECT COUNT(*) FROM maintenance_requests WHERE room_id=:room").param("room",room).query(Long.class).single()).isOne();
    }

    void perform(org.springframework.test.web.servlet.MockMvc mvc,AuthenticatedUser actor,
                 org.springframework.test.web.servlet.RequestBuilder request,
                 org.springframework.test.web.servlet.ResultMatcher... expectations){
        var context=org.springframework.security.core.context.SecurityContextHolder.getContext();
        context.setAuthentication(new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(actor,null,List.of()));
        try{f.inTx(()->{try{var response=mvc.perform(request);if(response.andReturn().getResponse().getStatus()>=400)System.out.println("Maintenance HTTP probe: "+response.andReturn().getResponse().getContentAsString());return response.andExpectAll(expectations).andReturn();}catch(Exception e){throw new IllegalStateException(e);}});}
        finally{org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }
}
