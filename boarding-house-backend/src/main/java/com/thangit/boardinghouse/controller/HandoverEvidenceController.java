package com.thangit.boardinghouse.controller;

import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.HandoverEvidenceService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/handover-evidence")
public class HandoverEvidenceController {
    private final HandoverEvidenceService service;
    public HandoverEvidenceController(HandoverEvidenceService service){this.service=service;}
    @PostMapping(value="/contracts/{contract}/parts",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<HandoverEvidenceService.PartResult> part(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long contract,@RequestHeader("Idempotency-Key") String key,@RequestParam int index,@RequestParam int total,@RequestParam String name,@RequestParam String mime,@RequestParam String hash,@RequestPart MultipartFile file) throws java.io.IOException {return ApiResponse.success("Đã nhận phần ảnh.",service.uploadPart(p,contract,key,index,total,name,mime,hash,file));}
    @GetMapping("/reports") public ApiResponse<java.util.List<java.util.Map<String,Object>>> search(@AuthenticationPrincipal AuthenticatedUser p,@RequestParam(defaultValue="") String keyword,@RequestParam(defaultValue="0") int page){return ApiResponse.success("Tra cứu biên bản bàn giao.",service.search(p,keyword,page));}
    @PostMapping(value="/contracts/{contract}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<HandoverEvidenceService.Evidence> upload(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long contract,@RequestHeader("Idempotency-Key") String key,@RequestPart MultipartFile file){return ApiResponse.success("Đã tải ảnh minh chứng bàn giao.",service.upload(p,contract,key,file));}
    @GetMapping("/{id}/file") public ResponseEntity<byte[]> file(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="1048576") int length){
        if(offset<0||length<1||length>1048576)throw new com.thangit.boardinghouse.common.exception.AuthException(HttpStatus.BAD_REQUEST,"HANDOVER_RANGE_INVALID","Phạm vi tải ảnh không hợp lệ.");
        var file=service.file(p,id);if(offset>=file.bytes().length)throw new com.thangit.boardinghouse.common.exception.AuthException(HttpStatus.BAD_REQUEST,"HANDOVER_RANGE_INVALID","Phạm vi tải ảnh vượt quá dữ liệu.");
        byte[] bytes=java.util.Arrays.copyOfRange(file.bytes(),offset,Math.min(file.bytes().length,offset+length));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).contentType(MediaType.parseMediaType(file.mime())).header("X-File-Size",Integer.toString(file.bytes().length)).header("Access-Control-Expose-Headers","X-File-Size").header("X-Content-Type-Options","nosniff").header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.inline().filename(file.name(),java.nio.charset.StandardCharsets.UTF_8).build().toString()).body(bytes);
    }
    @DeleteMapping("/{id}") public ApiResponse<Void> delete(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){service.delete(p,id);return ApiResponse.success("Đã xóa ảnh chờ.",null);}
}
