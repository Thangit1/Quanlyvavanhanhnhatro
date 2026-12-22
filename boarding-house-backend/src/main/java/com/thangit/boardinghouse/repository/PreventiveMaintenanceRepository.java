package com.thangit.boardinghouse.repository;

import com.thangit.boardinghouse.dto.response.maintenance.PreventiveMaintenanceModels.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class PreventiveMaintenanceRepository {
    private final JdbcClient db;
    private final JsonMapper json=new JsonMapper();
    public PreventiveMaintenanceRepository(JdbcClient db){this.db=db;}
    private static final String SELECT="""
        SELECT x.*,p.name property_name,r.code room_name,a.name asset_name,u.full_name assignee_name,
          (SELECT COUNT(*) FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.status='RESOLVED') completed_jobs,
          (SELECT m.id FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.preventive_due_date=x.next_run_date LIMIT 1) current_task_id,
          (SELECT m.status FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.preventive_due_date=x.next_run_date LIMIT 1) current_task_status
        FROM preventive_maintenance_plans x JOIN properties p ON p.id=x.property_id
        LEFT JOIN rooms r ON r.id=x.room_id LEFT JOIN room_assets a ON a.id=x.asset_id
        LEFT JOIN users u ON u.id=x.assignee_id
        """;
    private static final String SCOPE="(:owner=TRUE AND p.owner_id=:actor OR :owner=FALSE AND EXISTS(SELECT 1 FROM property_managers pm WHERE pm.manager_id=:actor AND pm.property_id=p.id))";
    public List<Plan> filtered(AuthenticatedUser actor,Filter f){
        return bind(db.sql(SELECT+" WHERE "+SCOPE+" AND (:property IS NULL OR x.property_id=:property) AND (:room IS NULL OR x.room_id=:room) AND (:asset IS NULL OR x.asset_id=:asset) AND (:assignee IS NULL OR x.assignee_id=:assignee) AND (:status IS NULL OR x.status=:status OR :status='PAUSED' AND x.status='INACTIVE') AND (:keyword IS NULL OR x.name LIKE :search OR a.name LIKE :search OR r.code LIKE :search) ORDER BY x.next_run_date,x.id"),actor,f).query(this::plan).list();
    }
    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec s,AuthenticatedUser actor,Filter f){return s.param("actor",actor.id()).param("owner",actor.activeRole()==RoleCode.OWNER).param("property",f.propertyId()).param("room",f.roomId()).param("asset",f.assetId()).param("assignee",f.assigneeId()).param("status",f.status()==null||f.status().isBlank()?null:f.status()).param("keyword",f.keyword()==null||f.keyword().isBlank()?null:f.keyword()).param("search","%"+(f.keyword()==null?"":f.keyword().trim())+"%");}
    public Optional<Plan> find(long id){return db.sql(SELECT+" WHERE x.id=:id").param("id",id).query(this::plan).optional();}
    public Optional<Plan> current(long id){return db.sql("""
        SELECT x.*,
          (SELECT p.name FROM properties p WHERE p.id=x.property_id) property_name,
          (SELECT r.code FROM rooms r WHERE r.id=x.room_id) room_name,
          (SELECT a.name FROM room_assets a WHERE a.id=x.asset_id) asset_name,
          (SELECT u.full_name FROM users u WHERE u.id=x.assignee_id) assignee_name,
          (SELECT COUNT(*) FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.status='RESOLVED') completed_jobs,
          (SELECT m.id FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.preventive_due_date=x.next_run_date LIMIT 1) current_task_id,
          (SELECT m.status FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.preventive_due_date=x.next_run_date LIMIT 1) current_task_status
        FROM preventive_maintenance_plans x WHERE x.id=:id FOR UPDATE
        """).param("id",id).query(this::plan).optional();}
    public Optional<Map<String,Object>> lock(long id){return db.sql("SELECT * FROM preventive_maintenance_plans WHERE id=:id FOR UPDATE").param("id",id).query().listOfRows().stream().findFirst();}
    public List<Long> candidates(LocalDate today){return db.sql("""
        SELECT x.id FROM preventive_maintenance_plans x WHERE x.status='ACTIVE' AND (
          ((x.auto_create=TRUE AND x.next_run_date<=:today OR x.assignee_id IS NOT NULL
             AND x.next_run_date BETWEEN :today AND DATE_ADD(:today,INTERVAL x.reminder_days_before DAY)
             AND (x.last_reminder_date IS NULL OR x.last_reminder_date<>x.next_run_date))
           AND NOT EXISTS(SELECT 1 FROM maintenance_requests m WHERE m.preventive_plan_id=x.id AND m.preventive_due_date=x.next_run_date))
          OR (x.end_date<:today AND NOT EXISTS(SELECT 1 FROM maintenance_requests m
            WHERE m.preventive_plan_id=x.id AND m.status NOT IN ('RESOLVED','REJECTED','CANCELLED')))
        ) ORDER BY x.next_run_date,x.id
        """).param("today",today).query(Long.class).list();}
    public long insert(AuthenticatedUser actor,Input r,BigDecimal cost){
        var keys=new GeneratedKeyHolder();
        bindInput(db.sql("""
            INSERT INTO preventive_maintenance_plans(property_id,room_id,asset_id,name,asset_category,work_type,description,checklist_template,
             frequency_type,frequency_interval,start_date,end_date,next_run_date,cycle_anchor_date,assignee_id,priority,
             reminder_days_before,estimated_cost,status,auto_create,created_by)
            VALUES(:property,:room,:asset,:name,:work,:work,:description,:checklist,:frequency,:interval,:start,:end,:next,:next,
             :assignee,:priority,:reminder,:cost,:status,:auto,:actor)
            """),r,cost).param("actor",actor.id()).update(keys,"id");return keys.getKey().longValue();
    }
    public void update(long id,Input r,BigDecimal cost,boolean resetAnchor,boolean resetReminder){bindInput(db.sql("""
        UPDATE preventive_maintenance_plans SET property_id=:property,room_id=:room,asset_id=:asset,name=:name,work_type=:work,
         asset_category=:work,description=:description,checklist_template=:checklist,frequency_type=:frequency,
         frequency_interval=:interval,start_date=:start,end_date=:end,next_run_date=:next,
         cycle_anchor_date=IF(:reset,:next,cycle_anchor_date),assignee_id=:assignee,priority=:priority,
         reminder_days_before=:reminder,estimated_cost=:cost,status=:status,auto_create=:auto,
         last_reminder_date=IF(:resetReminder,NULL,last_reminder_date),version=version+1 WHERE id=:id
        """),r,cost).param("reset",resetAnchor).param("resetReminder",resetReminder).param("id",id).update();}
    private JdbcClient.StatementSpec bindInput(JdbcClient.StatementSpec s,Input r,BigDecimal cost){return s.param("property",r.propertyId()).param("room",r.roomId()).param("asset",r.assetId()).param("name",r.name().trim()).param("work",r.workType()).param("description",r.description().trim()).param("checklist",json.writeValueAsString(r.checklist().stream().map(String::trim).toList())).param("frequency",r.frequencyType()).param("interval",r.frequencyInterval()).param("start",r.startDate()).param("end",r.endDate()).param("next",r.nextRunDate()).param("assignee",r.assigneeId()).param("priority",r.priority()).param("reminder",r.reminderDaysBefore()).param("cost",cost).param("status",r.status()).param("auto",r.autoCreate());}
    public void state(long id,String status){db.sql("UPDATE preventive_maintenance_plans SET status=:status,version=version+1 WHERE id=:id").param("status",status).param("id",id).update();}
    public void event(long id,String action,long actor,String text){db.sql("INSERT INTO preventive_plan_events(plan_id,action,actor_id,description) VALUES(:id,:action,:actor,:text)").param("id",id).param("action",action).param("actor",actor).param("text",text).update();}
    public List<Event> events(long id){return db.sql("SELECT e.*,u.full_name actor FROM preventive_plan_events e JOIN users u ON u.id=e.actor_id WHERE e.plan_id=:id ORDER BY e.id DESC LIMIT 100").param("id",id).query((r,n)->new Event(r.getLong("id"),r.getString("action"),r.getString("description"),r.getString("actor"),r.getObject("created_at",java.time.LocalDateTime.class))).list();}
    public List<Job> jobs(long id){return db.sql("SELECT id,code,title,status,preventive_due_date,resolved_at FROM maintenance_requests WHERE preventive_plan_id=:id ORDER BY preventive_due_date DESC,id DESC LIMIT 100").param("id",id).query((r,n)->new Job(r.getLong("id"),r.getString("code"),r.getString("title"),r.getString("status"),r.getObject("preventive_due_date",LocalDate.class),r.getObject("resolved_at",java.time.LocalDateTime.class))).list();}
    public Optional<Long> cycle(long plan,LocalDate due){return db.sql("SELECT id FROM maintenance_requests WHERE preventive_plan_id=:plan AND preventive_due_date=:due FOR UPDATE").param("plan",plan).param("due",due).query(Long.class).optional();}
    public boolean openWork(long id){return !db.sql("SELECT id FROM maintenance_requests WHERE preventive_plan_id=:id AND status NOT IN ('RESOLVED','REJECTED','CANCELLED') FOR UPDATE").param("id",id).query(Long.class).list().isEmpty();}
    public boolean roomAt(long room,long property){return db.sql("SELECT COUNT(*) FROM rooms WHERE id=:room AND property_id=:property").param("room",room).param("property",property).query(Long.class).single()==1;}
    public boolean assetAt(long asset,long property,Long room){return db.sql("SELECT COUNT(*) FROM room_assets a JOIN rooms r ON r.id=a.room_id WHERE a.id=:asset AND r.property_id=:property AND (:room IS NULL OR r.id=:room) AND a.lifecycle_status NOT IN ('DISPOSED','RETIRED')").param("asset",asset).param("property",property).param("room",room).query(Long.class).single()==1;}
    public long createTask(Plan p,long actor){
        var key=new GeneratedKeyHolder();var start=p.nextRunDate().atTime(9,0);
        String code="DK-"+Long.toString(p.id(),36).toUpperCase(Locale.ROOT)+"-"+p.nextRunDate().format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        db.sql("""
            INSERT INTO maintenance_requests(property_id,building_id,floor_id,room_id,asset_id,source,reporter_type,
             maintenance_type,code,title,description,issue_type,priority,preferred_service_time,sla_due_at,
             estimated_cost,cost_responsibility,created_by,preventive_plan_id,preventive_due_date)
            SELECT :property,r.building_id,r.floor_id,:room,:asset,'ADMIN','ADMIN','PREVENTIVE',:code,:name,
             :description,:work,:priority,:start,:end,:estimate,'OWNER',:actor,:plan,:due
            FROM (SELECT 1) x LEFT JOIN rooms r ON r.id=:room
            """).param("property",p.propertyId()).param("room",p.roomId()).param("asset",p.assetId()).param("code",code)
            .param("name",p.name()).param("description",p.description()==null?p.name():p.description()).param("work",p.workType())
            .param("priority",p.priority()).param("start",start).param("end",start.plusHours(1)).param("estimate",p.estimatedCost())
            .param("actor",actor).param("plan",p.id()).param("due",p.nextRunDate()).update(key,"id");return key.getKey().longValue();
    }
    public boolean inspectionReady(long task){return db.sql("SELECT NOT EXISTS(SELECT 1 FROM maintenance_checklist_items WHERE maintenance_request_id=:id AND required=TRUE AND (result IS NULL OR result NOT IN ('PASSED','NOT_APPLICABLE'))) AND EXISTS(SELECT 1 FROM maintenance_attachments WHERE maintenance_request_id=:id AND attachment_type='AFTER' AND mime_type LIKE 'image/%')").param("id",task).query(Boolean.class).single();}
    public void checklist(long task,List<String> labels){int i=0;for(String label:labels)db.sql("INSERT INTO maintenance_checklist_items(maintenance_request_id,label,required,display_order) VALUES(:task,:label,TRUE,:order)").param("task",task).param("label",label).param("order",i++).update();}
    public void reminder(Plan p,LocalDate due,long owner){if(p.assigneeId()==null)return;db.sql("INSERT INTO notifications(user_id,title,content,type,category,property_id,room_id,reference_type,reference_id) VALUES(:user,'Sắp đến kỳ bảo trì',:text,'MAINTENANCE','MAINTENANCE',:property,:room,'PREVENTIVE_PLAN',:id)").param("user",p.assigneeId()).param("text",p.name()+" · kỳ "+due).param("property",p.propertyId()).param("room",p.roomId()).param("id",p.id()).update();db.sql("UPDATE preventive_maintenance_plans SET last_reminder_date=:due WHERE id=:id").param("due",due).param("id",p.id()).update();}
    public long owner(long property){return db.sql("SELECT owner_id FROM properties WHERE id=:id").param("id",property).query(Long.class).single();}
    public void advance(long id,LocalDate next,boolean end){db.sql("UPDATE preventive_maintenance_plans SET next_run_date=:next,last_completed_at=NOW(),last_reminder_date=NULL,status=IF(:ended,'COMPLETED',status),version=version+1 WHERE id=:id").param("next",next).param("ended",end).param("id",id).update();}
    private Plan plan(ResultSet r,int n)throws SQLException{
        String raw=r.getString("checklist_template");List<String> checklist=raw==null?List.of("Kiểm tra và bảo trì thiết bị"):Arrays.asList(json.readValue(raw,String[].class));
        return new Plan(r.getLong("id"),r.getLong("property_id"),r.getString("property_name"),r.getObject("room_id",Long.class),r.getString("room_name"),r.getObject("asset_id",Long.class),r.getString("asset_name"),r.getString("name"),r.getString("work_type"),r.getString("description"),checklist,r.getString("frequency_type"),r.getInt("frequency_interval"),r.getObject("start_date",LocalDate.class),r.getObject("end_date",LocalDate.class),r.getObject("next_run_date",LocalDate.class),r.getObject("assignee_id",Long.class),r.getString("assignee_name"),r.getString("priority"),r.getBigDecimal("estimated_cost"),r.getInt("reminder_days_before"),r.getString("status"),r.getBoolean("auto_create"),r.getLong("version"),r.getObject("last_completed_at",java.time.LocalDateTime.class),r.getLong("completed_jobs"),r.getObject("current_task_id",Long.class),r.getString("current_task_status"),List.of(),List.of(),false,false);
    }
}
