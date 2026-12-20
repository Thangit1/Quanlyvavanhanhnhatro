# V54 — trình tự triển khai và rollback chờ phê duyệt

**Chưa thực hiện các bước production dưới đây.** Bằng chứng nghiệm thu và manifest: [QA_V54_READINESS_2026-12-20.md](QA_V54_READINESS_2026-12-20.md). Chỉ áp dụng sau khi người dùng chấp thuận triển khai; commit/push là quyền riêng, không suy ra từ chấp thuận nghiệm thu.

## 1. Điều kiện trước cửa sổ triển khai

1. Đối chiếu HEAD, allowlist `commit-files.txt`, SHA từng nguồn/artifact với `source-review.json`/`release-manifest.json`; dừng nếu nguồn hoặc V1–V54 thay đổi ngoài bản đã kiểm thử. Không ghi đè thay đổi chưa commit. Không tự sửa checksum, repair/clean/baseline Flyway.
2. Chốt phạm vi môi trường và người vận hành, cửa sổ tạm dừng ghi, phiên bản Backend/Frontend đi cùng nhau, người xác nhận smoke. Giữ nguyên cấu hình bảo mật, Database credentials, Tailscale, Vercel và launcher V53. Không chạy launcher cũ song song với tiến trình mới.
3. Kiểm tra endpoint thật, version53/success, migration CRC/SHA, dung lượng trống, transaction/metadata lock, tài khoản chạy migration và restore, cổng8080/3000 cùng PID/cây tiến trình. Nếu không thể đóng toàn bộ writer thì dừng tại đây.
4. Sau khi tạm dừng ghi bằng cơ chế vận hành được duyệt, sao lưu **mới** V53, bao gồm BLOB/routines/events/triggers và các file đính kèm ngoài Database nếu cấu hình thực tế sử dụng. Không ghi secret vào dòng lệnh/log. Băm SHA-256; phục hồi cách ly và đối chiếu. Backup nghiệm thu hiện có là bằng chứng diễn tập, không thay backup tại thời điểm chuyển đổi.
5. Chụp manifest dữ liệu/chi phí/chứng từ/lịch sử và snapshot cấu hình chạy hiện hữu vào vùng riêng hạn chế quyền. Xác minh binary/config rollback cụ thể; JAR HEAD V53 đã build là bản dự phòng đã biết, không mặc định giống binary đang chạy. Kiểm tra scheduler/outbox hiện hữu để không phát sinh gửi mail thật trong smoke.

## 2. Triển khai theo điểm dừng

1. Dừng đúng writer/Backend/Frontend được phê duyệt; xác minh cổng trống. Không dùng lệnh kill mọi java/node/mysql hoặc dừng MySQL production. Không restart Tailscale/Vercel/launcher để xử lý trùng cổng.
2. Trên endpoint đã xác nhận, validate V1–V53; V54 phải là migration pending duy nhất. Thực hiện migration qua cơ chế Flyway hiện có của release, với kiểm soát đích và tài khoản tương ứng. **Runner diễn tập chỉ cho13332; không sửa nó để chạy production.** Nếu dùng Backend boot để migrate, coi thao tác khởi động đó chính là bước DDL đã được phê duyệt; không migrate song song hai tiến trình.
3. Chờ Flyway54 thành công, không pending/failure, JPA validate thành công. Đối chiếu185→186 bảng và toàn bộ cột/hàng cũ; old costs LEGACY_TOTAL, new items rỗng ngay sau DDL. Nếu lệch, giữ đóng ghi và điều tra; không tự sửa dữ liệu.
4. Khởi động Backend/Frontend của cùng manifest; health/login/GET chi tiết/tổng hợp, mã phòng, trạng thái tiếng Việt, deep link đúng tab/task, preview ảnh, console/network, phân quyền hiển thị. Không upload hay phê duyệt thật để thử. Smoke cần ghi phải dùng tài khoản/dữ liệu test được cấp quyền riêng và phê duyệt cụ thể; không dùng BT thật hay gửi email thật.
5. Khi đối chiếu đạt và người vận hành xác nhận, mới mở ghi; theo dõi lỗi5xx, scope, duplicate/conflict, trạng thái công việc, tổng chi phí/chứng từ, scheduler và outbox. Không tự từ chối các đề xuất0đ thật; Chủ nhà xem xét từng đề xuất và lưu lý do theo nghiệp vụ.

Lệnh phát triển quen thuộc sau triển khai:

```powershell
Set-Location D:\DATN\Quanlyvavanhanhnhatro\boarding-house-backend
.\mvnw.cmd spring-boot:run
```

```powershell
Set-Location D:\DATN\Quanlyvavanhanhnhatro\boarding-house-frontend
npm.cmd run dev
```

Hai cửa sổ riêng, mỗi ứng dụng chỉ một phiên. Dừng phiên cũ bằng cơ chế vận hành trước khi chạy, không tự đổi cổng ứng dụng chính. Đối với production build Frontend đã chuẩn bị, sử dụng dist và môi trường chạy đã xác minh trong manifest; giữ `/api/backend` và proxy hiện hữu. Không đưa secret vào NEXT_PUBLIC.

## 3. Điều kiện rollback

| Thời điểm | Phương án |
| --- | --- |
| Trước migration | Giữ Database V53, khôi phục đúng artifact/config trước đợt chuyển; xác minh health rồi mở lại |
| Sau migration, vẫn đóng ghi và chứng minh chưa có ghi mới | Ưu tiên sửa tiến nếu phù hợp. Nếu cần rollback toàn bộ và được duyệt: dừng writer, giữ snapshot V54 để điều tra, phục hồi backup V53 mới nhất đã kiểm chứng, đối chiếu hash, chạy cặp Backend/Frontend V53 đã xác minh, smoke rồi mở ghi |
| Đã mở ghi hoặc xuất hiện ADDITIONAL/items/decision mới | **Không tự restore backup cũ hoặc hạ binary.** Đóng ghi theo quyết định vận hành, sao lưu V54 mới, lập đối soát mọi giao dịch mới và chọn sửa tiến hoặc kế hoạch chuyển đổi dữ liệu được duyệt. Không bỏ các chi phí/lịch sử mới |
| Migration lỗi giữa chừng | MySQL DDL có thể implicit commit; giữ đóng ghi, chụp trạng thái thực tế và điều tra. Không giả định transaction tự rollback, không repair/xóa history/drop cột để ép boot |

V54 bổ sung cấu trúc nhưng thay đổi ý nghĩa xử lý đề xuất độc lập. Chưa xác nhận binary V53 an toàn với mọi trạng thái V54; không dùng “migration chỉ thêm cột” làm lý do hạ riêng Backend. Không có down migration tự động, không xóa migration/history, không thay V1–V53.

Diễn tập đã chứng minh restore dump V53 nguyên vẹn và migrate clone lênV54; **chưa giả lập chuyển traffic production hoặc tự phục hồi Database production**. Mọi phục hồi production cần phê duyệt riêng với bằng chứng không mất ghi mới.
