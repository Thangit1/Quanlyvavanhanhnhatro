package com.thangit.boardinghouse.dto.response.maintenance;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class PreventiveMaintenanceModels {
    private PreventiveMaintenanceModels() {}
    public record Input(@NotNull(message="Vui lòng chọn nhà trọ.") @Positive(message="Nhà trọ không hợp lệ.") Long propertyId, Long roomId, Long assetId,
            @NotBlank(message="Vui lòng nhập tên kế hoạch.") @Size(max=200,message="Tên kế hoạch tối đa 200 ký tự.") String name,
            @NotBlank(message="Vui lòng chọn loại bảo trì.") String workType,
            @NotBlank(message="Vui lòng nhập nội dung thực hiện.") @Size(max=5000,message="Nội dung tối đa 5000 ký tự.") String description,
            @NotEmpty(message="Cần ít nhất một mục checklist.") @Size(max=50,message="Checklist tối đa 50 mục.") List<@NotBlank(message="Mục checklist không được để trống.") @Size(max=500,message="Mỗi mục checklist tối đa 500 ký tự.") String> checklist,
            @NotBlank(message="Vui lòng chọn chu kỳ.") String frequencyType,
            @Min(value=1,message="Khoảng lặp phải từ 1 trở lên.") @Max(value=3650,message="Khoảng lặp tối đa 3650.") int frequencyInterval,
            @NotNull(message="Vui lòng chọn ngày bắt đầu.") LocalDate startDate, LocalDate endDate,
            @NotNull(message="Vui lòng chọn ngày bảo trì tiếp theo.") LocalDate nextRunDate,
            Long assigneeId, @NotBlank(message="Vui lòng chọn mức ưu tiên.") String priority,
            @DecimalMin(value="0",message="Chi phí dự kiến không được âm.") @Digits(integer=13,fraction=2,message="Chi phí dự kiến tối đa 13 chữ số và 2 chữ số thập phân.") BigDecimal estimatedCost,
            @Min(value=0,message="Số ngày nhắc trước không được âm.") @Max(value=365,message="Nhắc trước tối đa 365 ngày.") int reminderDaysBefore,
            @NotBlank(message="Vui lòng chọn trạng thái áp dụng.") String status,
            boolean autoCreate, @Min(value=0,message="Phiên bản kế hoạch không hợp lệ.") Long version) {}
    public record Change(@NotNull(message="Thiếu phiên bản kế hoạch.") @Min(value=0,message="Phiên bản kế hoạch không hợp lệ.") Long version,
            @NotBlank(message="Vui lòng nhập lý do.") @Size(max=1000,message="Lý do tối đa 1000 ký tự.") String reason) {}
    public record Filter(Long propertyId, Long roomId, Long assetId, Long assigneeId,
            String status, String keyword, Integer page, Integer size) {}
    public record Summary(long total, long upcoming, long overdue, long completed, long completedJobs) {}
    public record Page(List<Plan> content, long totalElements, int page, int size, Summary summary) {}
    public record Job(long id, String code, String title, String status, LocalDate dueDate, LocalDateTime resolvedAt) {}
    public record Event(long id, String action, String description, String actor, LocalDateTime createdAt) {}
    public record Plan(long id, long propertyId, String propertyName, Long roomId, String roomName,
            Long assetId, String assetName, String name, String workType, String description,
            List<String> checklist, String frequencyType, int frequencyInterval, LocalDate startDate,
            LocalDate endDate, LocalDate nextRunDate, Long assigneeId, String assigneeName,
            String priority, BigDecimal estimatedCost, int reminderDaysBefore, String status,
            boolean autoCreate, long version, LocalDateTime lastCompletedAt, long completedJobs,
            Long currentTaskId, String currentTaskStatus, List<Job> jobs, List<Event> history,
            boolean canWrite, boolean canManageCost) {
        public Plan decorate(boolean write, boolean financeRead, boolean financeWrite, List<Job> tasks, List<Event> events) {
            return new Plan(id,propertyId,propertyName,roomId,roomName,assetId,assetName,name,workType,
                description,checklist,frequencyType,frequencyInterval,startDate,endDate,nextRunDate,
                assigneeId,assigneeName,priority,financeRead?estimatedCost:null,reminderDaysBefore,status,
                autoCreate,version,lastCompletedAt,completedJobs,currentTaskId,currentTaskStatus,tasks,events,write,financeWrite);
        }
    }
    public record Generation(long planId, long taskId, LocalDate dueDate, boolean created) {}
}
