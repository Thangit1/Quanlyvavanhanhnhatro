package com.thangit.boardinghouse.controller;
import com.thangit.boardinghouse.common.base.ApiResponse;
import com.thangit.boardinghouse.dto.request.accountant.AccountantRequests.*;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.InvoicePaymentProofService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/admin/invoices/{invoiceId}/payment-proofs")
public class InvoicePaymentProofController {
    private final InvoicePaymentProofService service;
    public InvoicePaymentProofController(InvoicePaymentProofService service){this.service=service;}
    @GetMapping public ApiResponse<List<Map<String,Object>>> list(@AuthenticationPrincipal AuthenticatedUser actor,@PathVariable long invoiceId){return ApiResponse.success("Đã lấy minh chứng thanh toán.",service.list(actor,invoiceId));}
    @PostMapping("/{id}/approve") public ApiResponse<Map<String,Object>> approve(@AuthenticationPrincipal AuthenticatedUser actor,@PathVariable long invoiceId,@PathVariable long id,@RequestHeader("Idempotency-Key") String key,@Valid @RequestBody ProofDecision request){return ApiResponse.success("Đã đối soát và ghi nhận khoản thu.",service.approve(actor,id,invoiceId,key,request));}
    @PostMapping("/{id}/reject") public ApiResponse<Map<String,Object>> reject(@AuthenticationPrincipal AuthenticatedUser actor,@PathVariable long invoiceId,@PathVariable long id,@Valid @RequestBody Reason request){return ApiResponse.success("Đã từ chối minh chứng, không ghi nhận tiền.",service.reject(actor,id,invoiceId,request));}
}
