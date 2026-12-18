package com.thangit.boardinghouse.controller;

import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.DepositEvidenceService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/deposit-evidence")
public class DepositEvidenceController {
    private final DepositEvidenceService service;
    public DepositEvidenceController(DepositEvidenceService service){this.service=service;}
    @PostMapping(value="/deposits/{deposit}/parts",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<DepositEvidenceService.PartResult> part(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long deposit,@RequestHeader("Idempotency-Key") String key,@RequestParam int index,@RequestParam int total,@RequestParam String name,@RequestParam String mime,@RequestParam String hash,@RequestPart MultipartFile file) throws java.io.IOException {return ApiResponse.success("Đã nhận phần ảnh.",service.uploadPart(p,deposit,key,index,total,name,mime,hash,file));}
    @PostMapping(value="/deposits/{deposit}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<DepositEvidenceService.Evidence> upload(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long deposit,@RequestHeader("Idempotency-Key") String key,@RequestPart MultipartFile file){return ApiResponse.success("Đã tải ảnh minh chứng tiền cọc.",service.upload(p,deposit,key,file));}
    @GetMapping("/{id}/file") public ResponseEntity<byte[]> file(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="1048576") int length){
        if(offset<0||length<1||length>1048576)throw new com.thangit.boardinghouse.common.exception.AuthException(HttpStatus.BAD_REQUEST,"DEPOSIT_RANGE_INVALID","Phạm vi tải ảnh không hợp lệ.");
        var file=service.file(p,id);if(offset>=file.bytes().length)throw new com.thangit.boardinghouse.common.exception.AuthException(HttpStatus.BAD_REQUEST,"DEPOSIT_RANGE_INVALID","Phạm vi tải ảnh vượt quá dữ liệu.");
        byte[] bytes=java.util.Arrays.copyOfRange(file.bytes(),offset,Math.min(file.bytes().length,offset+length));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).contentType(MediaType.parseMediaType(file.mime())).header("X-File-Size",Integer.toString(file.bytes().length)).header("Access-Control-Expose-Headers","X-File-Size").header("X-Content-Type-Options","nosniff").header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.inline().filename(file.name(),java.nio.charset.StandardCharsets.UTF_8).build().toString()).body(bytes);
    }
    @DeleteMapping("/{id}") public ApiResponse<Void> delete(@AuthenticationPrincipal AuthenticatedUser p,@PathVariable long id){service.delete(p,id);return ApiResponse.success("Đã xóa ảnh chờ.",null);}
}
