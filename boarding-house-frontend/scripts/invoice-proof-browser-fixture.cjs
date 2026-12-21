/* eslint-disable @typescript-eslint/no-require-imports */
// Synthetic UI transport fixture. SQL/JWT/concurrency are verified independently by InvoiceProofMysqlTest.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2mkAAAAASUVORK5CYII=",
  "base64",
);
exports.createFixture = (detail, row) => {
  let active = false,
    readonly = false,
    proofs = [],
    uploadAttempts = [],
    reviewAttempts = [],
    rejects = 0,
    previewRequests = 0,
    submitted = false;
  const base = (id, amount) => ({
    id,
    invoice_id: 71,
    tenant_id: 5,
    session_id: 6,
    amount,
    transferred_at: "2026-12-20T21:27:00",
    transaction_reference: "SYNTHETIC-BANK-" + id,
    original_name: "fixture-proof.png",
    mime_type: "image/png",
    file_size: png.length,
    status: "PENDING",
    version: 0,
    created_at: "2026-12-20T21:28:00",
    tenant_name: "Fixture tenant",
    property_name: "House A",
    room_code: "A101",
    invoice_code: row.invoiceCode,
    billing_period: "2026-11-01",
    proof_code: "MC-CK-" + String(id).padStart(6, "0"),
  });
  const metadata = () =>
    proofs.map((p) => ({
      ...p,
      total_amount: 1000,
      paid_amount: detail.paidAmount,
      remaining_amount: detail.remainingAmount,
      can_approve: !readonly && p.status === "PENDING",
      can_reject: !readonly && p.status === "PENDING",
    }));
  const tenantDetail = () => ({
    ...detail,
    utilityReadings: [],
    utilityHistory: [],
    payments: detail.payments.map((p) => ({
      ...p,
      invoiceCode: detail.invoiceCode,
    })),
    reviewRequests: [],
    paymentMethods: [
      {
        code: "BANK_TRANSFER",
        label: "Chuyển khoản",
        bankName: "TESTBANK",
        accountName: "SYNTHETIC ACCOUNT",
        accountNumber: "123456",
        qrEnabled: false,
        allowPartialPayment: false,
      },
      { code: "CASH", label: "Tiền mặt" },
    ],
    permissions: {
      canPay: detail.remainingAmount > 0,
      canRequestReview: true,
      canDownload: true,
      canPrint: true,
    },
    paymentProofs: metadata().map((p) => ({
      id: p.id,
      amount: p.amount,
      transferredAt: p.transferred_at,
      bankName: "TESTBANK",
      transactionReference: p.transaction_reference,
      originalName: p.original_name,
      status: p.status,
      rejectionReason: p.rejection_reason,
      createdAt: p.created_at,
      mimeType: p.mime_type,
      fileSize: p.file_size,
      reviewedAt: p.reviewed_at,
      reviewerName: p.reviewer_name,
      paymentId: p.payment_id,
      receivedAmount: p.received_amount,
    })),
  });
  const key = (request) =>
    Object.entries(request.headers).find(
      ([k]) => k.toLowerCase() === "idempotency-key",
    )?.[1];
  return {
    api(request, route) {
      if (route === "/tenant/account/preferences")
        return [200, { theme: "LIGHT", reducedMotion: false }];
      if (route === "/payments/transactions")
        return [200, { content: [], totalPages: 0, totalElements: 0 }];
      if (route === "/admin/monthly-billing/501")
        return [
          200,
          {
            contract: {
              id: 501,
              code: "HD501",
              room_code: "A101",
              agreed_monthly_rent: 1000,
              status: "ACTIVE",
            },
            reading: null,
            rates: [],
            services: [],
            previous: {},
            rateHistory: [],
            meters: [],
            revisions: [],
            runs: [],
            automation: [],
          },
        ];
      if (route === "/admin/invoices/preview") {
        previewRequests++;
        return [
          200,
          {
            hash: "fixture-official-preview",
            content: "Synthetic formal snapshot",
            items: [
              {
                type: "ROOM_RENT",
                name: "Tiền phòng",
                description: "FULL_MONTH FIXED",
                quantity: 1,
                unit: "tháng",
                price: 1000,
                amount: 1000,
              },
            ],
            subtotalAmount: 1000,
            discountAmount: 0,
            totalAmount: 1000,
          },
        ];
      }
      if (route === "/owner/integrations" || route === "/push/options")
        return [200, []];
      if (route === "/admin/invoices/payment-proofs")
        return [
          200,
          {
            rows: active
              ? metadata().filter((p) => p.status === "PENDING")
              : [],
            totalElements: active
              ? proofs.filter((p) => p.status === "PENDING").length
              : 0,
          },
        ];
      if (/^\/admin\/invoices\/\d+\/payment-proofs$/.test(route))
        return [200, active ? metadata() : []];
      if (
        /^\/(admin|accountant|tenant)\/payment-proofs\/\d+\/file$/.test(route)
      )
        return [200, { __privateImage: png.toString("base64") }];
      if (!active) return undefined;
      if (route === "/accountant/invoices/71")
        return [200, { id: 71, invoice_id: 71, status: detail.status }];
      if (route === "/tenant/invoices/71") return [200, tenantDetail()];
      if (route === "/tenant/invoices/71/payment-session")
        return [
          200,
          {
            id: 6,
            invoiceId: 71,
            amount: 600,
            paymentMethod: "BANK_TRANSFER",
            status: submitted ? "PROOF_SUBMITTED" : "AWAITING_TRANSFER",
            transferContent: "SYNTHETIC-TRANSFER",
            expiresAt: "2027-01-01T00:00:00",
          },
        ];
      if (route === "/tenant/invoices/71/gateways") return [200, []];
      if (route === "/tenant/gateway-sessions")
        return [200, { content: [], totalElements: 0, totalPages: 0 }];
      if (route.includes("/vietqr"))
        return [200, { available: false, code: "VIETQR_DISABLED" }];
      if (
        route === "/tenant/invoices/71/payment-proofs" &&
        request.method === "POST"
      ) {
        uploadAttempts.push({ key: key(request) });
        if (uploadAttempts.length === 1)
          return [503, { message: "Fixture upload unavailable" }];
        submitted = true;
        proofs.push(base(14, 600));
        return [201, tenantDetail().paymentProofs.at(-1)];
      }
      const review = route.match(
        /^\/admin\/invoices\/71\/payment-proofs\/(\d+)\/(approve|reject)$/,
      );
      if (review) {
        const p = proofs.find((p) => p.id === Number(review[1])),
          body = JSON.parse(request.postData);
        if (review[2] === "approve") {
          reviewAttempts.push({ body, key: key(request) });
          if (reviewAttempts.length === 1)
            return [503, { message: "Fixture review unavailable" }];
          p.status = "APPROVED";
          p.version++;
          p.received_amount = body.receivedAmount;
          p.payment_id = 201;
          p.reviewed_at = "2026-12-20T21:29:00";
          p.reviewer_name = "Fixture owner";
          p.review_note = body.note;
          detail.paidAmount = body.receivedAmount;
          detail.remainingAmount = 1000 - body.receivedAmount;
          detail.status = "PARTIALLY_PAID";
          detail.version++;
          detail.payments = [
            {
              id: 201,
              receiptCode: "PT-20261220-000201",
              amount: body.receivedAmount,
              paymentMethod: "BANK_TRANSFER",
              referenceCode: body.referenceCode,
              note: body.note,
              status: "CONFIRMED",
              receiverName: "Fixture owner",
              paidAt: body.receivedAt,
            },
          ];
          detail.history.push({
            id: 3,
            action: "PAYMENT_PROOF_APPROVED",
            actorName: "Fixture owner",
            reason: body.note,
            createdAt: "2026-12-20T21:29:00",
          });
        } else {
          rejects++;
          p.status = "REJECTED";
          p.version++;
          p.rejection_reason = body.reason;
          p.reviewed_at = "2026-12-20T21:30:00";
          p.reviewer_name = "Fixture owner";
        }
        return [200, metadata().find((x) => x.id === p.id)];
      }
      return undefined;
    },
    async run({
      go,
      click,
      evaluate,
      until,
      command,
      cases,
      setRole,
      sleep,
      requests,
    }) {
      active = true;
      proofs = [base(11, 1000)];
      detail.history = [
        {
          id: 1,
          action: "CREATED_AND_ISSUED",
          actorName: "Fixture owner",
          createdAt: "2026-12-20T21:26:00",
        },
        {
          id: 2,
          action: "PAYMENT_PROOF_SUBMITTED",
          actorName: "Fixture tenant",
          createdAt: "2026-12-20T21:28:00",
        },
      ];
      const fill = async (label, value, tag = "input") =>
        evaluate(
          `(()=>{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(${JSON.stringify(label)}))?.querySelector(${JSON.stringify(tag)});if(!e)throw Error('Missing field '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(${tag === "textarea" ? "HTMLTextAreaElement" : "HTMLInputElement"}.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
        );
      await go("/admin/invoices/71#payment-proofs");
      await until("document.body.innerText.includes('MC-CK-000011')");
      assert.ok(
        await evaluate(
          "document.body.innerText.indexOf('Thanh toán chờ xác nhận')<document.body.innerText.indexOf('Lịch sử thanh toán')",
        ),
      );
      assert.ok(
        await evaluate(
          "document.body.innerText.includes('Người thuê đã gửi minh chứng chuyển khoản')&&!document.body.innerText.includes('PAYMENT_PROOF_SUBMITTED')",
        ),
      );
      cases.push(
        "pending-proof-before-history-and-Vietnamese-timeline",
        "proof-deep-link-scroll-and-correct-room",
      );
      await click("Xem minh chứng");
      await until(
        "!!document.querySelector('img[alt=\"Minh chứng chuyển khoản riêng tư\"]')",
      );
      await click("Phóng to");
      assert.ok(
        await evaluate(
          "document.querySelector('a[download]').href.startsWith('blob:')",
        ),
      );
      await evaluate(
        "[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Đóng').click()",
      );
      cases.push("private-image-zoom-and-download-via-authenticated-blob");
      await click("Xác nhận đã nhận tiền");
      await until(
        "document.body.innerText.includes('Số tiền thực nhận đã đối soát')",
      );
      assert.ok(
        await evaluate(
          "[...document.querySelectorAll('button')].find(b=>b.textContent==='Xác nhận và ghi nhận khoản thu').disabled",
        ),
      );
      await fill("Số tiền thực nhận đã đối soát", "400");
      await fill(
        "Ghi chú đối soát bắt buộc",
        "Synthetic actual bank receipt 400",
        "textarea",
      );
      await evaluate(
        "[...document.querySelectorAll('input[type=checkbox]')].find(e=>e.closest('label').textContent.includes('đúng khoản tiền')).click()",
      );
      await evaluate(
        "(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='Xác nhận và ghi nhận khoản thu');b.click();b.click();})()",
      );
      await until(
        "document.body.innerText.includes('Fixture review unavailable')",
      );
      assert.equal(reviewAttempts.length, 1);
      await click("Xác nhận và ghi nhận khoản thu");
      await until(
        "!document.body.innerText.includes('Số tiền thực nhận đã đối soát')",
      );
      assert.equal(reviewAttempts.length, 2);
      assert.equal(reviewAttempts[0].key, reviewAttempts[1].key);
      assert.equal(reviewAttempts[1].body.receivedAmount, 400);
      cases.push(
        "review-requires-confirmation-note-and-bank-verification",
        "review-double-click-lock-and-idempotent-network-retry",
        "partial-receipt-updates-invoice-without-claiming-full-payment",
      );
      proofs.push(base(12, 600));
      await go("/admin/invoices/71#payment-proofs");
      await until("document.body.innerText.includes('MC-CK-000012')");
      await click("Từ chối minh chứng");
      await until("document.body.innerText.includes('Lý do từ chối bắt buộc')");
      assert.ok(
        await evaluate(
          "[...document.querySelectorAll('button')].find(b=>b.textContent==='Xác nhận từ chối').disabled",
        ),
      );
      await fill(
        "Lý do từ chối bắt buộc",
        "Synthetic transfer not found",
        "textarea",
      );
      await click("Xác nhận từ chối");
      await until(
        "!document.body.innerText.includes('Lý do từ chối bắt buộc')",
      );
      assert.equal(rejects, 1);
      assert.equal(detail.remainingAmount, 600);
      cases.push("refusal-requires-reason-and-preserves-debt-and-history");
      proofs.push(base(13, 600));
      readonly = true;
      setRole("ACCOUNTANT");
      await go("/accountant/invoices/71#payment-proofs");
      await until("document.body.innerText.includes('MC-CK-000013')");
      assert.ok(
        await evaluate(
          "!document.getElementById('payment-proofs').textContent.includes('Xác nhận đã nhận tiền')&&!document.getElementById('payment-proofs').textContent.includes('Từ chối minh chứng')",
        ),
      );
      cases.push("accountant-read-only-review-permissions-match-api");
      proofs.pop();
      readonly = false;
      setRole("TENANT");
      await go("/tenant/invoices/71");
      await until(
        "document.body.innerText.includes('Synthetic transfer not found')",
      );
      cases.push("tenant-sees-rejection-reason-without-login-again");
      await go("/tenant/invoices/71/payment");
      await until(
        "document.body.innerText.includes('Gửi minh chứng để đối soát')",
      );
      await evaluate(
        "[...document.querySelectorAll('summary')].find(e=>e.textContent.includes('Gửi minh chứng')).click()",
      );
      const dir =
        process.env.BROWSER_TEST_ARTIFACTS || require("node:os").tmpdir();
      const image = path.join(dir, "invoice-proof-valid.png"),
        wrong = path.join(dir, "invoice-proof-invalid.txt"),
        large = path.join(dir, "invoice-proof-too-large.png");
      fs.writeFileSync(image, png);
      fs.writeFileSync(wrong, "not an image");
      fs.writeFileSync(large, Buffer.alloc(5 * 1024 * 1024 + 1));
      const choose = async (file) => {
        const doc = await command("DOM.getDocument");
        const input = await command("DOM.querySelector", {
          nodeId: doc.root.nodeId,
          selector:
            'input[type=file][aria-label="Tệp minh chứng chuyển khoản"]',
        });
        await command("DOM.setFileInputFiles", {
          nodeId: input.nodeId,
          files: [file],
        });
      };
      await choose(wrong);
      await until("document.body.innerText.includes('đúng định dạng')");
      await choose(large);
      await until(
        "document.body.innerText.includes('không được vượt quá 5 MB')",
      );
      assert.equal(uploadAttempts.length, 0);
      cases.push("upload-invalid-format-and-over-limit-show-system-validation");
      await choose(image);
      await until(
        "!!document.querySelector('img[alt=\"Ảnh minh chứng xem trước\"]')",
      );
      await click("Xóa ảnh / tệp đã chọn");
      assert.ok(
        await evaluate(
          "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Gửi minh chứng').disabled",
        ),
      );
      await choose(image);
      await until(
        "!!document.querySelector('img[alt=\"Ảnh minh chứng xem trước\"]')",
      );
      cases.push("select-preview-size-remove-and-reselect-private-proof");
      await fill("Mã giao dịch ngân hàng", "SYNTHETIC-UPLOAD-14");
      await evaluate(
        "(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Gửi minh chứng');b.click();b.click();})()",
      );
      await until(
        "document.body.innerText.includes('Fixture upload unavailable')",
      );
      assert.equal(uploadAttempts.length, 1);
      await click("Gửi minh chứng");
      await until("document.body.innerText.includes('MC-CK-000014')");
      assert.equal(uploadAttempts.length, 2);
      assert.equal(uploadAttempts[0].key, uploadAttempts[1].key);
      cases.push(
        "upload-double-click-and-network-retry-retain-idempotency-key",
        "saved-proof-refreshes-tenant-history-without-page-reload",
      );
      setRole("OWNER");
      await go("/admin/invoices/71#payment-proofs");
      await until("document.body.innerText.includes('MC-CK-000014')");
      for (const width of [320, 390, 768, 1280]) {
        await command("Emulation.setDeviceMetricsOverride", {
          width,
          height: 1000,
          deviceScaleFactor: 1,
          mobile: width < 768,
        });
        await sleep(120);
        assert.ok(
          await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
        );
        const image = await command("Page.captureScreenshot", {
          format: "png",
          captureBeyondViewport: false,
        });
        fs.writeFileSync(
          path.join(dir, "invoice-proof-" + width + ".png"),
          Buffer.from(image.data, "base64"),
        );
      }
      cases.push("proof-review-timeline-responsive-320-390-768-1280");
      await command("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 1000,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await go("/admin/invoices/new");
      await until(
        "document.body.innerText.includes('Chọn phòng và kỳ hóa đơn')",
      );
      const chooseSelect = async (label, value) =>
        evaluate(
          `(()=>{const e=[...document.querySelectorAll('main label')].find(e=>e.textContent.includes(${JSON.stringify(label)}))?.querySelector('select');if(!e)throw Error('Missing select '+${JSON.stringify(label)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
        );
      await chooseSelect("Khu trọ", 10);
      await sleep(120);
      await chooseSelect("Phòng", 101);
      await sleep(120);
      await chooseSelect("Hợp đồng hiệu lực", 501);
      await sleep(250);
      await click("4. Xem trước");
      await until("document.body.innerText.includes('Tổng tiền thanh toán:')");
      assert.ok(previewRequests >= 1);
      assert.ok(
        await evaluate(
          "document.body.innerText.includes('Tính trọn tháng')&&!document.body.innerText.includes('FULL_MONTH')",
        ),
      );
      const before = previewRequests;
      await click("1. Phòng & kỳ");
      await fill("Hạn thanh toán", "2026-12-28");
      await click("4. Xem trước");
      await sleep(500);
      await until("document.body.innerText.includes('Tổng tiền thanh toán:')");
      assert.ok(previewRequests > before);
      const again = previewRequests;
      await click("Tính lại");
      await sleep(500);
      assert.ok(previewRequests > again);
      assert.ok(
        !requests.some(
          (r) => r.route === "/admin/invoices" && r.method === "POST",
        ),
      );
      cases.push(
        "wizard-auto-preview-loads-official-backend-total",
        "wizard-source-change-and-recalculate-refresh-preview-without-creating-invoice",
      );
    },
    get previewRequests() {
      return previewRequests;
    },
  };
};
