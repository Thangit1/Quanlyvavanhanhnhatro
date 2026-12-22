package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.response.maintenance.PreventiveMaintenanceModels.*;
import com.thangit.boardinghouse.repository.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import java.math.BigDecimal;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class PreventiveMaintenanceService {
    private static final Set<String> FREQUENCIES=Set.of("DAILY","WEEKLY","MONTHLY","QUARTERLY","YEARLY");
    private static final Set<String> WORK=Set.of("ELECTRICAL","WATER","INTERNET","AIR_CONDITIONER","WATER_HEATER","DOOR_LOCK","FURNITURE","APPLIANCE","STRUCTURE","LEAKAGE","SANITATION","SECURITY","FIRE_SAFETY","COMMON_AREA","ELEVATOR","OTHER");
    private final PreventiveMaintenanceRepository plans;
    private final AdminMaintenanceRepository maintenance;
    private final TransactionTemplate tx;
    public PreventiveMaintenanceService(PreventiveMaintenanceRepository plans,AdminMaintenanceRepository maintenance,PlatformTransactionManager manager){this.plans=plans;this.maintenance=maintenance;this.tx=new TransactionTemplate(manager);}

    @Transactional(readOnly=true) public Page list(AuthenticatedUser actor,Filter filter){
        manager(actor);if(filter.propertyId()!=null)property(actor,filter.propertyId());
        int page=filter.page()==null?0:filter.page(),size=filter.size()==null?20:filter.size();
        if(page<0||size<1||size>100||filter.keyword()!=null&&filter.keyword().length()>200)throw bad("PLAN_FILTER_INVALID","Bộ lọc kế hoạch không hợp lệ.");
        if(filter.status()!=null&&!filter.status().isBlank()&&!Set.of("ACTIVE","PAUSED","INACTIVE","COMPLETED").contains(filter.status()))throw bad("PLAN_STATUS_INVALID","Trạng thái kế hoạch không hợp lệ.");
        var rows=plans.filtered(actor,filter);var today=BusinessTime.today();
        var summary=new Summary(rows.size(),rows.stream().filter(p->active(p)&&!p.nextRunDate().isBefore(today)&&!p.nextRunDate().isAfter(today.plusDays(p.reminderDaysBefore()))).count(),rows.stream().filter(p->active(p)&&p.nextRunDate().isBefore(today)).count(),rows.stream().filter(p->p.status().equals("COMPLETED")).count(),rows.stream().mapToLong(Plan::completedJobs).sum());
        long offset=(long)page*size;var content=rows.stream().skip(offset).limit(size).map(p->decorate(actor,p,false)).toList();
        return new Page(content,rows.size(),page,size,summary);
    }
    @Transactional(readOnly=true) public Plan detail(AuthenticatedUser actor,long id){return decorate(actor,accessible(actor,id),true);}
    @Transactional(readOnly=true) public List<Plan> calendar(AuthenticatedUser actor,Long propertyId,LocalDate from,LocalDate to){manager(actor);if(propertyId!=null)property(actor,propertyId);if(from==null||to==null||to.isBefore(from)||ChronoUnit.DAYS.between(from,to)>366)throw bad("PLAN_CALENDAR_RANGE_INVALID","Khoảng xem lịch không hợp lệ.");return plans.filtered(actor,new Filter(propertyId,null,null,null,"ACTIVE",null,0,100)).stream().filter(p->p.currentTaskId()==null&&!p.nextRunDate().isBefore(from)&&!p.nextRunDate().isAfter(to)).map(p->decorate(actor,p,false)).toList();}
    @Transactional public Plan create(AuthenticatedUser actor,Input r){
        manager(actor);property(actor,r.propertyId());validate(r);
        if(!Set.of("ACTIVE","PAUSED").contains(r.status()))throw bad("PLAN_STATUS_INVALID","Kế hoạch mới phải đang áp dụng hoặc tạm dừng.");
        BigDecimal cost=r.estimatedCost()==null?BigDecimal.ZERO:r.estimatedCost();costPermission(actor,r.propertyId(),BigDecimal.ZERO,cost);
        long id=plans.insert(actor,r,cost);plans.event(id,"CREATED",actor.id(),"Tạo kế hoạch bảo trì; chưa ghi nhận thực chi.");return detail(actor,id);
    }
    @Transactional public Plan update(AuthenticatedUser actor,long id,Input r){
        accessible(actor,id);Plan old=plans.current(id).orElseThrow(this::missing);property(actor,old.propertyId());checkVersion(old,r.version());
        if(old.status().equals("COMPLETED"))throw conflict("PLAN_FINISHED","Kế hoạch đã kết thúc, không thể chỉnh sửa.");
        property(actor,r.propertyId());validate(r);
        if(!normalStatus(old.status()).equals(r.status()))throw bad("PLAN_STATE_ACTION_REQUIRED","Dùng thao tác tạm dừng hoặc tiếp tục để đổi trạng thái.");
        boolean place=old.propertyId()!=r.propertyId()||!Objects.equals(old.roomId(),r.roomId())||!Objects.equals(old.assetId(),r.assetId());
        if(place&&!plans.jobs(id).isEmpty())throw conflict("PLAN_ORIGIN_LOCKED","Kế hoạch đã phát sinh công việc; không thể đổi nhà, phòng hoặc tài sản gốc.");
        boolean schedule=!old.nextRunDate().equals(r.nextRunDate())||!old.frequencyType().equals(r.frequencyType())||old.frequencyInterval()!=r.frequencyInterval()||!old.startDate().equals(r.startDate());
        if(plans.openWork(id)&&(place||schedule||!Objects.equals(old.assigneeId(),r.assigneeId())))throw conflict("PLAN_WORK_IN_PROGRESS","Có công việc chưa nghiệm thu; chưa thể đổi lịch, nơi thực hiện hoặc người phụ trách.");
        BigDecimal cost=r.estimatedCost()==null?old.estimatedCost():r.estimatedCost();costPermission(actor,r.propertyId(),old.estimatedCost(),cost);
        plans.update(id,r,cost,schedule,schedule||!Objects.equals(old.assigneeId(),r.assigneeId())||old.reminderDaysBefore()!=r.reminderDaysBefore());plans.event(id,"UPDATED",actor.id(),"Cập nhật kế hoạch; công việc đã phát sinh giữ nguyên nội dung và lịch sử.");return detail(actor,id);
    }
    @Transactional public Plan state(AuthenticatedUser actor,long id,String next,Change r){
        accessible(actor,id);var p=plans.current(id).orElseThrow(this::missing);property(actor,p.propertyId());checkVersion(p,r.version());
        if(!Set.of("ACTIVE","PAUSED","COMPLETED").contains(next))throw bad("PLAN_STATUS_INVALID","Trạng thái không hợp lệ.");
        if(p.status().equals("COMPLETED"))throw conflict("PLAN_FINISHED","Kế hoạch đã kết thúc.");
        if(normalStatus(p.status()).equals(next))throw conflict("PLAN_STATE_UNCHANGED","Kế hoạch đã ở trạng thái này.");
        if(next.equals("ACTIVE")){
            if(p.endDate()!=null&&p.endDate().isBefore(BusinessTime.today()))throw bad("PLAN_EXPIRED","Cần cập nhật ngày kết thúc trước khi tiếp tục.");
            if(p.autoCreate()&&(p.assigneeId()==null||!maintenance.technicianAt(p.assigneeId(),p.propertyId())))throw bad("TECHNICIAN_SCOPE_INVALID","Nhân viên kỹ thuật không còn quyền làm việc tại nhà trọ.");
        }
        plans.state(id,next);plans.event(id,next.equals("ACTIVE")?"RESUMED":next.equals("PAUSED")?"PAUSED":"FINISHED",actor.id(),r.reason().trim());return detail(actor,id);
    }
    @Transactional public Generation generate(AuthenticatedUser actor,long id){accessible(actor,id);var p=plans.current(id).orElseThrow(this::missing);property(actor,p.propertyId());return generateLocked(p,actor.id(),BusinessTime.today(),false);}

    /** Each plan commits independently. The row lock and persisted unique cycle key survive restarts. */
    public int scan(LocalDate today){int created=0;for(long id:plans.candidates(today)){
        try{Boolean made=tx.execute(s->{var row=plans.lock(id);if(row.isEmpty())return false;var p=plans.current(id).orElseThrow();if(!active(p))return false;
            long owner=plans.owner(p.propertyId());
            if(p.endDate()!=null&&p.endDate().isBefore(today)&&!plans.openWork(id)){plans.state(id,"COMPLETED");plans.event(id,"FINISHED",owner,"Kết thúc theo ngày áp dụng.");return false;}
            if(p.assigneeId()==null||!maintenance.technicianAt(p.assigneeId(),p.propertyId()))return false;
            Object reminder=row.get().get("last_reminder_date");LocalDate reminded=reminder instanceof java.sql.Date d?d.toLocalDate():reminder instanceof LocalDate d?d:null;
            if(!p.nextRunDate().isBefore(today)&&!p.nextRunDate().isAfter(today.plusDays(p.reminderDaysBefore()))&&!p.nextRunDate().equals(reminded)&&plans.cycle(id,p.nextRunDate()).isEmpty())plans.reminder(p,p.nextRunDate(),owner);
            if(!p.autoCreate()||p.nextRunDate().isAfter(today))return false;
            return generateLocked(p,owner,today,true).created();});if(Boolean.TRUE.equals(made))created++;
        }catch(AuthException e){LOG.warn("Preventive plan skipped planId={} code={}",id,e.code());}
        catch(Exception e){LOG.warn("Preventive plan transaction rolled back planId={} errorType={}",id,e.getClass().getSimpleName());}
    }return created;}
    private static final org.slf4j.Logger LOG=org.slf4j.LoggerFactory.getLogger(PreventiveMaintenanceService.class);
    private Generation generateLocked(Plan p,long actor,LocalDate today,boolean automatic){
        if(!active(p))throw conflict("PLAN_NOT_ACTIVE","Kế hoạch đang tạm dừng hoặc đã kết thúc.");
        var existing=plans.cycle(p.id(),p.nextRunDate());if(existing.isPresent())return new Generation(p.id(),existing.get(),p.nextRunDate(),false);
        if(plans.openWork(p.id()))throw conflict("PLAN_WORK_IN_PROGRESS","Kỳ trước còn công việc chưa nghiệm thu.");
        if(p.endDate()!=null&&(p.nextRunDate().isAfter(p.endDate())||today.isAfter(p.endDate())))throw bad("PLAN_EXPIRED","Kế hoạch đã hết thời gian áp dụng.");
        if(p.assigneeId()==null||!maintenance.technicianAt(p.assigneeId(),p.propertyId()))throw bad("TECHNICIAN_SCOPE_INVALID","Chọn nhân viên kỹ thuật đang được phép làm việc tại nhà trọ.");
        if(p.assetId()!=null&&!plans.assetAt(p.assetId(),p.propertyId(),p.roomId()))throw bad("PLAN_ASSET_INVALID","Tài sản không còn thuộc vị trí của kế hoạch hoặc đã ngừng sử dụng.");
        var start=p.nextRunDate().atTime(9,0);
        long task=plans.createTask(p,actor);maintenance.history(task,"CREATED",null,"NEW","Phát sinh từ kế hoạch #"+p.id()+", kỳ "+p.nextRunDate(),actor);
        if(maintenance.assign(task,p.assigneeId(),actor,"Theo kế hoạch bảo trì định kỳ #"+p.id(),0)!=1)throw conflict("PLAN_TASK_ASSIGN_FAILED","Không thể phân công công việc.");
        maintenance.history(task,"ASSIGNED","NEW","ASSIGNED","Phân công kỹ thuật theo kế hoạch định kỳ.",actor);
        if(maintenance.schedule(task,start,start.plusHours(1),60,false,"Kỳ bảo trì "+p.nextRunDate(),1)!=1)throw conflict("PLAN_TASK_SCHEDULE_FAILED","Không thể lập lịch công việc.");
        maintenance.history(task,"SCHEDULED","ASSIGNED","SCHEDULED","Lịch bảo trì theo kỳ; chi phí chỉ là dự kiến.",actor);
        plans.checklist(task,p.checklist());maintenance.notifyTechnician(task,p.assigneeId());
        plans.event(p.id(),"GENERATED",actor,(automatic?"Tự động":"Thủ công")+" tạo công việc #"+task+" cho kỳ "+p.nextRunDate()+"; chưa ghi nhận thực chi.");
        return new Generation(p.id(),task,p.nextRunDate(),true);
    }
    /** Called in the SAME transaction as inspection; failed/repeated inspection never advances a cycle. */
    public void lockBeforeInspection(AuthenticatedUser actor,long task){var r=maintenance.request(task,false).orElseThrow(this::missing);Object id=r.get("preventive_plan_id");if(id==null)return;accessible(actor,((Number)id).longValue());plans.lock(((Number)id).longValue()).orElseThrow(this::missing);}
    public void validateInspection(long task,String result,boolean assetWorking){var r=maintenance.request(task,false).orElseThrow(this::missing);if(r.get("preventive_plan_id")==null||!result.equals("PASSED"))return;if(!plans.inspectionReady(task))throw bad("PLAN_INSPECTION_INCOMPLETE","Cần hoàn tất checklist và ảnh sau bảo trì trước khi nghiệm thu đạt.");if(r.get("asset_id")!=null&&!assetWorking)throw bad("PLAN_ASSET_NOT_WORKING","Thiết bị chưa hoạt động tốt, chưa thể nghiệm thu đạt kỳ bảo trì.");}
    @Transactional public void inspected(long task,long actor){
        var request=maintenance.request(task,false).orElseThrow(this::missing);Object value=request.get("preventive_plan_id");if(value==null)return;
        if(!"RESOLVED".equals(request.get("status")))return;
        long id=((Number)value).longValue();var raw=plans.lock(id).orElseThrow(this::missing);var p=plans.current(id).orElseThrow();
        Object dueRaw=request.get("preventive_due_date");LocalDate due=dueRaw instanceof java.sql.Date d?d.toLocalDate():(LocalDate)dueRaw;
        if(!p.nextRunDate().equals(due))return;
        Object anchorRaw=raw.get("cycle_anchor_date");LocalDate anchor=anchorRaw instanceof java.sql.Date d?d.toLocalDate():anchorRaw instanceof LocalDate d?d:p.startDate();
        LocalDate next=nextDate(anchor,due,p.frequencyType(),p.frequencyInterval(),BusinessTime.today());
        plans.advance(id,next,p.status().equals("COMPLETED")||p.endDate()!=null&&next.isAfter(p.endDate()));
        plans.event(id,"INSPECTED",actor,"Nghiệm thu đạt công việc #"+task+"; kỳ tiếp theo "+next+". Không cộng dồn các kỳ đã bỏ lỡ.");
    }
    public static LocalDate nextDate(LocalDate anchor,LocalDate due,String frequency,int interval,LocalDate today){
        LocalDate after=due.isAfter(today)?due:today;LocalDate next;
        if(frequency.equals("DAILY")||frequency.equals("WEEKLY")){long step=(long)interval*(frequency.equals("WEEKLY")?7:1);long n=Math.max(0,ChronoUnit.DAYS.between(anchor,after)/step)+1;return anchor.plusDays(n*step);}
        long months=(long)interval*(frequency.equals("YEARLY")?12:frequency.equals("QUARTERLY")?3:1);
        long n=Math.max(0,ChronoUnit.MONTHS.between(YearMonth.from(anchor),YearMonth.from(after))/months);
        do{var ym=YearMonth.from(anchor).plusMonths(n++*months);next=ym.atDay(Math.min(anchor.getDayOfMonth(),ym.lengthOfMonth()));}while(!next.isAfter(after));
        return next;
    }
    private void validate(Input r){
        if(!FREQUENCIES.contains(r.frequencyType())||r.frequencyInterval()<1||r.frequencyInterval()>3650)throw bad("PLAN_FREQUENCY_INVALID","Chu kỳ không hợp lệ.");
        if(!WORK.contains(r.workType())||!Set.of("LOW","MEDIUM","HIGH","URGENT").contains(r.priority()))throw bad("PLAN_WORK_INVALID","Loại bảo trì hoặc mức ưu tiên không hợp lệ.");
        if(r.nextRunDate().isBefore(r.startDate())||r.endDate()!=null&&(r.endDate().isBefore(r.startDate())||r.nextRunDate().isAfter(r.endDate())))throw bad("PLAN_DATE_INVALID","Ngày bảo trì phải nằm trong thời gian áp dụng.");
        if(r.roomId()!=null&&!plans.roomAt(r.roomId(),r.propertyId()))throw bad("PLAN_ROOM_INVALID","Phòng không thuộc nhà trọ đã chọn.");
        if(r.assetId()!=null&&(r.roomId()==null||!plans.assetAt(r.assetId(),r.propertyId(),r.roomId())))throw bad("PLAN_ASSET_INVALID","Thiết bị không thuộc phòng và nhà trọ đã chọn.");
        if(r.assigneeId()!=null&&!maintenance.technicianAt(r.assigneeId(),r.propertyId()))throw bad("TECHNICIAN_SCOPE_INVALID","Nhân viên kỹ thuật chưa được giao nhà trọ này.");
        if(r.autoCreate()&&r.assigneeId()==null)throw bad("PLAN_ASSIGNEE_REQUIRED","Chế độ tự động cần nhân viên kỹ thuật phụ trách.");
        if(r.checklist()==null||r.checklist().isEmpty()||r.checklist().size()>50||r.checklist().stream().anyMatch(s->s==null||s.isBlank()||s.length()>500))throw bad("PLAN_CHECKLIST_INVALID","Cần 1–50 mục checklist hợp lệ.");
    }
    private Plan accessible(AuthenticatedUser p,long id){manager(p);var plan=plans.find(id).orElseThrow(this::missing);property(p,plan.propertyId());return plan;}
    private Plan decorate(AuthenticatedUser actor,Plan p,boolean detail){boolean read=maintenance.finance(actor.id(),actor.activeRole(),p.propertyId(),false),write=maintenance.finance(actor.id(),actor.activeRole(),p.propertyId(),true);return p.decorate(true,read,write,detail?plans.jobs(p.id()):List.of(),detail?plans.events(p.id()):List.of());}
    private void property(AuthenticatedUser p,long property){if(!maintenance.canAccess(p.id(),p.activeRole(),property))throw denied();}
    private void manager(AuthenticatedUser p){if(p==null||!Set.of(RoleCode.OWNER,RoleCode.MANAGER).contains(p.activeRole()))throw denied();}
    private void costPermission(AuthenticatedUser p,long property,BigDecimal before,BigDecimal after){if(before.compareTo(after)!=0&&!maintenance.finance(p.id(),p.activeRole(),property,true))throw denied();}
    private void checkVersion(Plan p,Long version){if(version==null||p.version()!=version)throw conflict("PLAN_VERSION_CONFLICT","Kế hoạch đã thay đổi, vui lòng tải lại trước khi thao tác.");}
    private static boolean active(Plan p){return p.status().equals("ACTIVE");}
    private static String normalStatus(String status){return status.equals("INACTIVE")?"PAUSED":status;}
    private AuthException missing(){return new AuthException(HttpStatus.NOT_FOUND,"PLAN_NOT_FOUND","Không tìm thấy kế hoạch bảo trì.");}
    private static AuthException bad(String code,String message){return new AuthException(HttpStatus.BAD_REQUEST,code,message);}
    private static AuthException conflict(String code,String message){return new AuthException(HttpStatus.CONFLICT,code,message);}
    private static AuthException denied(){return new AuthException(HttpStatus.FORBIDDEN,"PLAN_SCOPE_DENIED","Bạn không có quyền quản lý kế hoạch tại nhà trọ này.");}
}
