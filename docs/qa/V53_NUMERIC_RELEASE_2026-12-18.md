# Numeric baseline đã sửa — chốt release V53 chờ triển khai

## Kết quả

Đã xử lý lỗi numeric được người dùng duyệt. **Các kiểm tra nguồn/build được yêu cầu đã đạt**, không còn test numeric baseline thất bại. Chưa áp migration thật, restart dịch vụ chính, commit/push/deploy hoặc tạo giao dịch thật.

Baseline vẫn `5c0c0105f452fc8fa5765d6395f518a2a6d5d611`, branch develop. Backend, các test Backend và migration V53 khớp nguyên manifest trước lượt numeric; không build lại hoặc thay JAR đã kiểm chứng.

## Thay đổi đúng phạm vi

1. `boarding-house-frontend/src/components/admin/properties/property-structure.tsx`: thay native number input bằng `IntegerInput` hiện có, bỏ type="number" tại field này. Giữ draft dạng chuỗi, handler/validation/giới hạn/quyền/submit/payload như cũ. Chỉ chuyển thành số sau khi validate khi lưu; xóa giá trị không biến thành 0.
2. `boarding-house-frontend/scripts/property-structure.test.cjs`: cập nhật fixture import/selector để nhận diện IntegerInput thay native input. **63 assertion cũ giữ nguyên** theo đối chiếu AST; không skip/xóa test. File numeric-input.test.cjs nguyên byte so baseline.
3. `boarding-house-frontend/scripts/property-structure-browser.test.cjs`: thêm kiểm thử trên Chrome với React, dialog và IntegerInput thật; hooks/API là fixture tổng hợp, không gọi ứng dụng/DB thật. Profile/log chỉ ở test-data.

Không tạo component nhập số mới, không đổi NumberInput dùng chung, utility floor-number, Backend, API hoặc schema. Field trước đó đã giữ chuỗi khi gõ; lỗi kiểm thử có hai tín hiệu: native number input và regex “Number(” bắt cả tên setter `setFloorNumber(...)`. Không sửa regex/assertion để bỏ qua; sử dụng shared IntegerInput đúng chuẩn giải quyết nguyên nhân native control, vẫn giữ cách nhập nháp an toàn.

Quy tắc giữ nguyên: trống là tùy chọn, 0 là tầng trệt, chỉ số nguyên không âm ≤2.147.483.647; chặn số âm, thập phân kể cả 1.0, dấu +, exponent, ký tự lạ, khoảng trắng và overflow. Dãy/tòa tùy chọn, scope/quyền Owner/Manager và sửa riêng số tầng không đổi.

## Kiểm thử và production build

| Kiểm tra | Kết quả |
|---|---|
| numeric-input.test.cjs, gồm testcase từng thất bại | 9/9 đạt; script/assertions không đổi |
| Bộ Node regression 20 file như lượt trước | **126/126 đạt**, 0 skip |
| property-structure.test.cjs | 19/19 đạt, toàn bộ 63 assertion cũ giữ nguyên |
| Chrome thực, dialog và shared input thực | Đạt; 0 lỗi JS, 0 live API calls |
| Next typegen + TypeScript đầy đủ | Đạt, generated output do Next tạo chuẩn |
| ESLint | 0 error; 2 warning baseline trong script checkout/integration ngoài phạm vi |
| Prettier toàn source/config | Đạt, generated/node_modules được ignore chuẩn |
| `npm run build -- --webpack` | Đạt; 128 trang static |
| Git diff check và manifest SHA-256 | Đạt |

Browser kiểm tra: xóa rồi nhập lại bằng phím thật, giữ leading zeros khi đang nhập và normalize khi blur, payload edit chỉ đổi số tầng, blank/0/max ở cả tầng trực thuộc nhà trọ và dãy/tòa, Owner/Manager, chặn Tenant, nhấn lưu kép, invalid typing/paste/Unicode/exponent/giá trị quá lớn, sửa lại hợp lệ, chặn forced submit khi invalid, không tràn ngang ở 1280/768/390 px.

Workspace mới: `D:/DATN/test-data/workspaces/v53-numeric/20261218-220831/frontend`. Không copy .env hoặc output Next cũ. Next typegen/build tạo output riêng; không sửa tay generated hoặc restart Frontend chính.

Build ID mới: `AAgnBUnVfRm42mbl_2i_g`. Log/proof ở `test-data/artifacts/v53-numeric/20261218-220831/`; browser profile ở nhóm browsers cùng task. Registry: `test-data/registry/v53-numeric-current.json` và `v53-numeric-browser.json`. Harness đã dừng browser/HTTP fixture của nó; không xóa profile/workspace. Không khởi động instance MySQL hoặc Backend trong lượt này.

## Artifact Backend giữ nguyên

Đã kiểm tra lại **24 file Backend/test/migration** trong manifest trước: tất cả SHA-256 khớp, bao gồm V53. V1–V52 không sửa.

JAR đã được kiểm chứng và giữ nguyên:

`D:/DATN/test-data/workspaces/v53-final/20261218-151844/backend-package/boarding-house-backend-0.0.1-SNAPSHOT-exec.jar`

- Size: 86.043.878 byte.
- SHA-256: `79A06E5E07D05FD369EAD4FD9157D84C9C8E8C7E7D3F43E525858FEFF0C4DE8B`.
- Bằng chứng Backend/restore đã đạt ở [readiness](V53_FINAL_READINESS_2026-12-18.md) vẫn áp dụng cho nguồn Backend không đổi; không chạy lại DB/test Backend trong lượt chỉ sửa Frontend này.

## Manifest và allowlist chính xác

- [Manifest mã nguồn cuối](V53_FINAL_SOURCE_MANIFEST_2026-12-18.json): **39 file mã/test/migration**, gồm 36 file release V53 trước đó và 3 file numeric nêu trên. Mỗi file có SHA-256.
- [Allowlist commit](V53_RELEASE_COMMIT_ALLOWLIST_2026-12-18.txt): **44 đường dẫn chính xác**, gồm 39 file trên và 5 tài liệu release: readiness, runbook, source manifest, báo cáo numeric này và allowlist.
- Chưa stage file nào. Không dùng `git add .`, không stage theo toàn thư mục docs/qa.
- Không nằm trong allowlist: docs/bo-nho, tài liệu kiểm kê workspace, inventory/preflight nội bộ, các report/manifest QA cũ chưa chọn; toàn bộ test-data, local-backups/local-operations, dump, log, JAR, ảnh, profile, .env/secret và generated output. Các file này giữ nguyên ở workspace, không bị xóa để làm Git sạch.
- Chỉ staging allowlist không thay thế review diff: source/Backend/V53/Frontend phải cùng release. Nếu có thay đổi ngoài manifest sau lượt này, dừng và kiểm tra lại trước commit.

## Lệnh Git — chỉ thực hiện sau phê duyệt

Chưa chạy các lệnh stage/commit/push dưới đây. **Push phải ở đúng bước trong [runbook](RUNBOOK_V53_RELEASE_2026-12-18.md), sau khi migration và Backend thật đã được phép triển khai**, vì push develop có thể kích hoạt Vercel. Nếu HEAD/branch/index khác trạng thái đã review, dừng; không reset hoặc force push để vượt guard.

PowerShell, bước kiểm tra và staging sau phê duyệt:

```powershell
Set-Location -LiteralPath 'D:/DATN/Quanlyvavanhanhnhatro'
if ((git rev-parse --show-toplevel) -ne 'D:/DATN/Quanlyvavanhanhnhatro') { throw 'Sai repository' }
if ((git branch --show-current) -ne 'develop') { throw 'Sai branch' }
if ((git rev-parse HEAD) -ne '5c0c0105f452fc8fa5765d6395f518a2a6d5d611') { throw 'Baseline đã đổi; cần review lại' }
if (@(git diff --cached --name-only).Count) { throw 'Index đã có dữ liệu; cần kiểm tra riêng' }

$releaseManifest = Get-Content -LiteralPath 'docs/qa/V53_FINAL_SOURCE_MANIFEST_2026-12-18.json' -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($entry in $releaseManifest) {
    if ((Get-FileHash -LiteralPath $entry.path -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Source đã đổi: $($entry.path)" }
}
$releasePaths = @(Get-Content -LiteralPath 'docs/qa/V53_RELEASE_COMMIT_ALLOWLIST_2026-12-18.txt' -Encoding UTF8)
if ($releasePaths.Count -ne 44) { throw 'Allowlist đã đổi' }
foreach ($file in $releasePaths) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Thiếu file release: $file" }
}
git status --short
git add --pathspec-from-file=docs/qa/V53_RELEASE_COMMIT_ALLOWLIST_2026-12-18.txt
if ($LASTEXITCODE -ne 0) { throw 'Staging thất bại' }
$stagedPaths = @(git -c core.quotepath=false diff --cached --name-only)
if ($stagedPaths.Count -ne 44 -or @($stagedPaths | Where-Object { $_ -notin $releasePaths }).Count) { throw 'Index khác allowlist; kiểm tra thủ công' }
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Diff check thất bại' }
git diff --cached --stat
git diff --cached
```

Dừng để review nội dung staged, xác nhận không có thông tin nhạy cảm. Sau khi review và được phép commit/push ở bước triển khai:

```powershell
git commit -m "feat: release V53 manual deposits and shared floor numeric input"
if ($LASTEXITCODE -ne 0) { throw 'Commit thất bại; chưa push' }
git show --stat --oneline HEAD
git push origin develop
if ($LASTEXITCODE -ne 0) { throw 'Push thất bại; giữ cửa sổ triển khai và kiểm tra remote' }
```

Không force push, tự merge/reset hoặc thêm file ngoài allowlist khi có xung đột. Nếu remote develop tiến thêm, phải review/kiểm thử lại bản hợp nhất trước deployment.

## Mức độ sẵn sàng

**Đã sẵn sàng về mã nguồn/build trong phạm vi numeric + V53 được yêu cầu.** Không còn lỗi numeric baseline phải xin ngoại lệ. Còn 2 ESLint warning có sẵn, không có lỗi build hoặc test trong bộ được yêu cầu.

Chưa phải xác nhận đã triển khai production. Cần phê duyệt riêng, preflight V52/checksum/quyền/dung lượng/locks và backup đủ mới trước rollout; backup/restore rehearsal trước đó phản ánh thời điểm chạy, không mặc định còn mới. Chưa smoke Vercel/Tailscale production trong lượt này. Giữ thứ tự freeze → V53 → Backend đúng artifact → commit/push Frontend → Vercel → smoke → mở nghiệp vụ như runbook; không bỏ kiểm tra ảnh/consent.

**Dừng tại đây, chờ người dùng phê duyệt triển khai chính thức.**
