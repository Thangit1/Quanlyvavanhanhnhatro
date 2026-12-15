import type { OnboardingRow } from "@/types/contract-onboarding";
import {
  contractCycle,
  contractDate,
  contractLabel,
  contractMissing,
  contractMoney,
  contractValue,
  parseContractDocument,
  type ContractSnapshotRow,
} from "@/lib/contract-document";

function Charge({ row }: { row: ContractSnapshotRow }) {
  return (
    <li className="space-y-1 break-inside-avoid">
      <p>
        <strong>{contractValue(row.name)}</strong>:{" "}
        {contractMoney(row.unit_price)}
        {row.unit && <>/{row.unit}</>}. Cách tính:{" "}
        {contractLabel(row.calculation_method)}.
      </p>
      {row.quantity !== undefined && (
        <p>
          Số lượng: {contractValue(row.quantity)}
          {row.unit && <> {row.unit}</>}.
        </p>
      )}
      {row.billing_cycle && (
        <p>Chu kỳ thu: {contractCycle(row.billing_cycle)}.</p>
      )}
      {row.effective_date && (
        <p>Áp dụng từ: {contractDate(row.effective_date)}.</p>
      )}
      {row.end_date && <p>Áp dụng đến: {contractDate(row.end_date)}.</p>}
      {row.status && <p>Trạng thái: {contractLabel(row.status)}.</p>}
      {row.prorate !== undefined && (
        <p>Tính theo số ngày sử dụng: {contractLabel(row.prorate)}.</p>
      )}
      {row.description && (
        <p className="whitespace-pre-wrap">{row.description}</p>
      )}
      {row.note && <p className="whitespace-pre-wrap">Ghi chú: {row.note}</p>}
    </li>
  );
}

export function ContractDocument({
  version,
  confirmations = [],
}: {
  version: OnboardingRow;
  confirmations?: OnboardingRow[];
}) {
  const snapshot = parseContractDocument(String(version.content ?? ""));
  const f = snapshot.fields;
  if (!snapshot.readable)
    return (
      <p
        role="alert"
        className="mt-4 rounded-lg border border-warning p-4 text-sm"
      >
        Chưa thể trình bày đầy đủ định dạng của phiên bản đã lưu. Vui lòng liên
        hệ bên quản lý để kiểm tra; nội dung và các xác nhận đã lưu vẫn được giữ
        nguyên.
      </p>
    );
  return (
    <article
      aria-label="Văn bản hợp đồng thuê phòng trọ"
      className="mx-auto mt-4 w-full min-w-0 max-w-[210mm] space-y-5 bg-white p-4 text-[16px] leading-relaxed text-black shadow-sm [overflow-wrap:anywhere] sm:min-h-[297mm] sm:p-8 lg:p-12"
      style={{
        fontFamily: '"Times New Roman", Times, serif',
        colorScheme: "light",
      }}
    >
      <header className="space-y-2 text-center">
        <p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p className="font-bold underline underline-offset-4">
          Độc lập – Tự do – Hạnh phúc
        </p>
        <h3 className="pt-4 text-xl font-bold sm:text-2xl">
          HỢP ĐỒNG THUÊ PHÒNG TRỌ
        </h3>
        <p>
          Mã hợp đồng: {contractValue(f.code)} · Phiên bản nội dung:{" "}
          {contractValue(version.version)}
        </p>
      </header>
      <section className="space-y-2">
        <h4 className="font-bold">BÊN CHO THUÊ (BÊN A)</h4>
        <p>Họ và tên: {contractValue(f.landlord_name)}.</p>
        <h4 className="pt-2 font-bold">BÊN THUÊ (BÊN B)</h4>
        <p>Họ và tên: {contractValue(f.tenant_name)}.</p>
        <p>Số điện thoại: {contractValue(f.tenant_phone)}.</p>
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 1. Thông tin phòng thuê</h4>
        <p>
          Phòng thuê: {contractValue(f.room_code)} tại nhà trọ{" "}
          {contractValue(f.property_name)}.
        </p>
        <p>Địa chỉ nhà trọ: {contractValue(f.address)}.</p>
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 2. Thời hạn thuê</h4>
        <p>
          Từ ngày {contractDate(f.start_date)} đến ngày{" "}
          {contractDate(f.end_date)}.
        </p>
        {f.expected_checkin_date && (
          <p>
            Ngày dự kiến nhận phòng: {contractDate(f.expected_checkin_date)}.
          </p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 3. Giá thuê và tiền đặt cọc</h4>
        <p>Giá thuê phòng: {contractMoney(f.agreed_monthly_rent)}/tháng.</p>
        <p>Tiền đặt cọc: {contractMoney(f.deposit_amount)}.</p>
        {f.discount_amount !== undefined && (
          <p>Khoản giảm giá đã lưu: {contractMoney(f.discount_amount)}.</p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 4. Chi phí điện, nước và dịch vụ</h4>
        <p className="font-bold">Đơn giá điện, nước</p>
        {snapshot.utilities.length ? (
          <ul className="list-disc space-y-3 pl-5">
            {snapshot.utilities.map((row, index) => (
              <Charge key={index} row={row} />
            ))}
          </ul>
        ) : (
          <p>Phiên bản này không ghi nhận đơn giá điện, nước.</p>
        )}
        <p className="font-bold">Các dịch vụ trong hợp đồng</p>
        {snapshot.services.length ? (
          <ul className="list-disc space-y-3 pl-5">
            {snapshot.services.map((row, index) => (
              <Charge key={index} row={row} />
            ))}
          </ul>
        ) : (
          <p>Phiên bản này không ghi nhận dịch vụ được lựa chọn.</p>
        )}
        {f.management_fee !== undefined && (
          <p>Phí quản lý đã lưu: {contractMoney(f.management_fee)}.</p>
        )}
        {f.fixed_service_fee !== undefined && (
          <p>
            Phí dịch vụ cố định đã lưu: {contractMoney(f.fixed_service_fee)}.
          </p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">
          Điều 5. Phương thức và thời hạn thanh toán
        </h4>
        <p>Phương thức thanh toán: {contractLabel(f.payment_method)}.</p>
        <p>Chu kỳ thanh toán: {contractCycle(f.payment_cycle)}.</p>
        <p>
          Ngày đến hạn thanh toán trong kỳ: {contractValue(f.payment_due_day)}.
        </p>
        {f.initial_payment_required !== undefined && (
          <p>
            Yêu cầu thanh toán ban đầu:{" "}
            {contractLabel(f.initial_payment_required)}.
          </p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 6. Quyền và nghĩa vụ của các bên</h4>
        <p>
          {snapshot.terms.length
            ? "Các điều khoản đã thỏa thuận được giữ nguyên văn dưới đây, theo thứ tự của phiên bản đã lưu:"
            : "Phiên bản này không lưu điều khoản riêng về quyền và nghĩa vụ của các bên."}
        </p>
        {snapshot.terms.map((term, index) => (
          <div key={index} className="space-y-1">
            <h5 className="whitespace-pre-wrap font-bold">{term.title}</h5>
            <p className="whitespace-pre-wrap">{term.content}</p>
          </div>
        ))}
        {snapshot.legacyText && (
          <p className="whitespace-pre-wrap">{snapshot.legacyText}</p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 7. Gia hạn và chấm dứt hợp đồng</h4>
        <p>
          Thời gian báo trước chấm dứt đã lưu:{" "}
          {f.notice_period_days
            ? `${f.notice_period_days} ngày`
            : contractMissing}
          .
        </p>
        <p>
          Các thỏa thuận gia hạn và chấm dứt khác, nếu có, được giữ nguyên trong
          nội dung điều khoản ở trên; không bổ sung điều khoản ngoài phiên bản
          này.
        </p>
      </section>
      <section className="space-y-2">
        <h4 className="font-bold">Điều 8. Xác nhận và hiệu lực hợp đồng</h4>
        <p>
          Nội dung điều khoản về xác nhận và hiệu lực, nếu có, được giữ nguyên ở
          trên. Việc trình bày lại văn bản không bổ sung điều kiện hiệu lực hoặc
          thay đổi xác nhận đã lưu.
        </p>
        {f.note && (
          <p className="whitespace-pre-wrap">Ghi chú đã lưu: {f.note}</p>
        )}
      </section>
      <footer className="space-y-5 border-t border-black/20 pt-4">
        <div className="grid gap-6 sm:grid-cols-2">
          {[
            ["LANDLORD", "BÊN CHO THUÊ", f.landlord_name],
            ["TENANT", "BÊN THUÊ", f.tenant_name],
          ].map(([party, label, name]) => {
            const confirmation = confirmations.find(
              (row) =>
                row.party === party &&
                row.content_hash === version.content_hash &&
                !!version.content_hash,
            );
            return (
              <div key={party} className="space-y-2 text-center">
                <p className="font-bold">{label}</p>
                <p>{contractValue(name)}</p>
                <p>
                  {confirmation
                    ? `Đã xác nhận nội bộ ngày ${contractDate(String(confirmation.confirmed_at ?? ""))}`
                    : "Chưa có xác nhận nội bộ cho phiên bản này"}
                </p>
                {confirmation?.actor_name && (
                  <p>Người xác nhận: {String(confirmation.actor_name)}</p>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-sm">
          Bản trình bày từ nội dung phiên bản đã lưu. Xác nhận trên hệ thống là
          xác nhận nội bộ, không phải chữ ký điện tử được chứng nhận.
        </p>
      </footer>
    </article>
  );
}
