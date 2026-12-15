package com.thangit.boardinghouse.controller;

import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.MeterEvidenceService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/admin/meter-evidence")
public class MeterEvidenceController {
    private final MeterEvidenceService service;
    public MeterEvidenceController(MeterEvidenceService service){this.service=service;}
    @PostMapping(value="/rooms/{room}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<MeterEvidenceService.Evidence> upload(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long room,@RequestParam String type,@RequestParam String purpose,@RequestParam String stage,@RequestHeader("Idempotency-Key") String key,@RequestPart MultipartFile file) throws java.io.IOException {
        return ApiResponse.success("Đã lưu ảnh minh chứng công tơ.",service.upload(p,room,type,purpose,stage,key,file));
    }
    @GetMapping("/{id}/file") public ResponseEntity<byte[]> file(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){
        var file=service.file(p,id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType(file.mime()))
            .header("X-Content-Type-Options","nosniff").header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.inline().filename(file.name(),java.nio.charset.StandardCharsets.UTF_8).build().toString()).body(file.bytes());
    }
    @DeleteMapping("/{id}") public ApiResponse<Void> delete(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){service.delete(p,id);return ApiResponse.success("Đã xóa ảnh chờ.",null);}
    @GetMapping("/rooms/{room}/history") public ApiResponse<java.util.List<java.util.Map<String,Object>>> history(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long room,@RequestParam(defaultValue="0") int page){return ApiResponse.success("Lịch sử công tơ và ảnh minh chứng.",service.history(p,room,page));}
}
