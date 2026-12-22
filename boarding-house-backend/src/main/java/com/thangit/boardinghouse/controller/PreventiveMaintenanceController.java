package com.thangit.boardinghouse.controller;

import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.dto.response.maintenance.PreventiveMaintenanceModels.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.PreventiveMaintenanceService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/maintenance/preventive-plans")
public class PreventiveMaintenanceController {
    private final PreventiveMaintenanceService service;
    public PreventiveMaintenanceController(PreventiveMaintenanceService service){this.service=service;}
    @GetMapping public ApiResponse<Page> list(@AuthenticationPrincipal AuthenticatedUser p,@ModelAttribute Filter f){return ApiResponse.success("Danh sách kế hoạch bảo trì.",service.list(p,f));}
    @GetMapping("/calendar") public ApiResponse<java.util.List<Plan>> calendar(@AuthenticationPrincipal AuthenticatedUser p,@RequestParam(required=false) Long propertyId,@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to){return ApiResponse.success("Kế hoạch chưa phát sinh công việc trong kỳ.",service.calendar(p,propertyId,from,to));}
    @GetMapping("/{id}") public ApiResponse<Plan> detail(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){return ApiResponse.success("Chi tiết kế hoạch bảo trì.",service.detail(p,id));}
    @PostMapping public ApiResponse<Plan> create(@AuthenticationPrincipal AuthenticatedUser p,@Valid @RequestBody Input r){return ApiResponse.success("Đã tạo kế hoạch bảo trì.",service.create(p,r));}
    @PutMapping("/{id}") public ApiResponse<Plan> update(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@Valid @RequestBody Input r){return ApiResponse.success("Đã cập nhật kế hoạch.",service.update(p,id,r));}
    @PostMapping("/{id}/pause") public ApiResponse<Plan> pause(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@Valid @RequestBody Change r){return ApiResponse.success("Đã tạm dừng phát sinh công việc mới.",service.state(p,id,"PAUSED",r));}
    @PostMapping("/{id}/resume") public ApiResponse<Plan> resume(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@Valid @RequestBody Change r){return ApiResponse.success("Đã tiếp tục kế hoạch.",service.state(p,id,"ACTIVE",r));}
    @PostMapping("/{id}/finish") public ApiResponse<Plan> finish(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@Valid @RequestBody Change r){return ApiResponse.success("Đã kết thúc kế hoạch; lịch sử được giữ nguyên.",service.state(p,id,"COMPLETED",r));}
    @PostMapping("/{id}/generate") public ApiResponse<Generation> generate(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){return ApiResponse.success("Đã lấy công việc của kỳ bảo trì; không tạo trùng.",service.generate(p,id));}
}
