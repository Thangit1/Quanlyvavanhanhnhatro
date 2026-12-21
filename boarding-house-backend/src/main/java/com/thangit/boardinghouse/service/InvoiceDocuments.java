package com.thangit.boardinghouse.service;
import com.thangit.boardinghouse.dto.response.invoice.AdminInvoiceResponses.InvoiceDetail;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.*;

/** Small OOXML workbook writer: strings are inline text, never executable spreadsheet formulas. */
public final class InvoiceDocuments {
    private InvoiceDocuments(){}
    private static String escape(Object value){return Objects.toString(value,"").replaceAll("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]","").replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;");}
    public static byte[] workbook(List<List<Object>> rows){
        try(var bytes=new ByteArrayOutputStream();var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)){
            entry(zip,"[Content_Types].xml","<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/></Types>");
            entry(zip,"_rels/.rels","<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            entry(zip,"xl/workbook.xml","<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"Hoa don\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            entry(zip,"xl/_rels/workbook.xml.rels","<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/></Relationships>");
            var sheet=new StringBuilder("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");int index=0;
            for(var row:rows){sheet.append("<row r=\"").append(++index).append("\">");for(Object cell:row){if(cell instanceof BigDecimal number)sheet.append("<c><v>").append(number.toPlainString()).append("</v></c>");else sheet.append("<c t=\"inlineStr\"><is><t xml:space=\"preserve\">").append(escape(cell)).append("</t></is></c>");}sheet.append("</row>");}
            entry(zip,"xl/worksheets/sheet1.xml",sheet.append("</sheetData></worksheet>").toString());zip.finish();return bytes.toByteArray();
        }catch(IOException e){throw new UncheckedIOException(e);}
    }
    private static void entry(ZipOutputStream zip,String path,String content)throws IOException{zip.putNextEntry(new ZipEntry(path));zip.write(("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"+content).getBytes(StandardCharsets.UTF_8));zip.closeEntry();}
    public static String status(String code){return switch(code){case "DRAFT"->"Bản nháp";case "PENDING_REVIEW"->"Chờ kiểm tra";case "ISSUED"->"Đã phát hành";case "UNPAID"->"Chưa thanh toán";case "PARTIALLY_PAID"->"Đã thanh toán một phần";case "PAID"->"Đã thanh toán";case "OVERDUE"->"Quá hạn";case "CANCELLED"->"Đã hủy";default->"Trạng thái đang cập nhật";};}
    private static String day(java.time.LocalDate value){return value==null?"Chưa ghi":value.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));}
    private static String description(String value){return value==null?"":value.replace("FULL_MONTH","Tính trọn tháng").replace("FIXED","Phí cố định").replace("PRORATED","Tính theo ngày");}
    public static byte[] receipt(InvoiceDetail invoice,Map<String,Object> receipt){
        String method="BANK_TRANSFER".equals(receipt.get("payment_method"))?"Chuyển khoản / VietQR":"CASH".equals(receipt.get("payment_method"))?"Tiền mặt":"Phương thức thanh toán khác";
        String body="<!doctype html><html lang='vi'><meta charset='utf-8'><title>Biên nhận khoản thu</title><style>body{font:16px Arial;max-width:850px;margin:30px auto;padding:15px;overflow-wrap:anywhere}</style><body><h1>BIÊN NHẬN "+escape(receipt.get("receipt_code"))+"</h1><p>Hóa đơn: "+escape(invoice.invoiceCode())+"</p><p>Nhà trọ: "+escape(invoice.property().name())+" · Phòng: "+escape(invoice.room().name())+"</p><p>Người thuê: "+escape(invoice.tenant().name())+"</p><p>Thực nhận đã xác nhận: "+escape(receipt.get("amount"))+" VNĐ</p><p>Phương thức: "+method+"</p><p>Thời điểm nhận: "+escape(receipt.get("paid_at"))+" (giờ Việt Nam)</p><p>Mã ngân hàng/chứng từ: "+escape(receipt.get("reference_code"))+"</p><p>Người ghi nhận: "+escape(receipt.get("receiver_name"))+"</p><small>Biên nhận khoản thu nội bộ đã ghi sổ; không phải minh chứng chuyển khoản tự khai báo.</small></body></html>";
        return body.getBytes(StandardCharsets.UTF_8);
    }
    public static byte[] print(InvoiceDetail invoice){
        var body=new StringBuilder("<!doctype html><html lang='vi'><meta charset='utf-8'><title>").append(escape(invoice.invoiceCode())).append("</title><style>body{font:14px Arial,sans-serif;color:#172033;max-width:1000px;margin:24px auto}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd5e1;padding:9px;text-align:left}small{display:block;color:#64748b}.totals{margin-left:auto;max-width:400px}h1{font-size:24px;overflow-wrap:anywhere}p{overflow-wrap:anywhere}td:nth-child(n+2),th:nth-child(n+2){text-align:right}@page{size:A4;margin:15mm}</style><body><h1>PHIẾU TÍNH TIỀN ").append(escape(invoice.invoiceCode())).append("</h1>");
        body.append("<p>").append(escape(invoice.property().name())).append(" · ").append(escape(invoice.property().secondary())).append("</p><p>Phòng: ").append(escape(invoice.room().name())).append(" · Người thuê: ").append(escape(invoice.tenant().name())).append(" · Hợp đồng: ").append(escape(invoice.contract().name())).append("</p><p>Kỳ sử dụng: ").append(escape(day(invoice.periodStartDate()))).append(" → ").append(escape(day(invoice.periodEndDate()))).append("<br>Ngày lập: ").append(escape(day(invoice.issueDate()))).append("<br>Thanh toán từ: ").append(escape(day(invoice.paymentAvailableFrom()==null?invoice.issueDate():invoice.paymentAvailableFrom()))).append(" đến hết ").append(escape(day(invoice.dueDate()))).append(" (Asia/Ho_Chi_Minh). Quá hạn vẫn được thanh toán số dư hợp lệ.</p><table><thead><tr><th>Khoản thu / công thức</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền (VND)</th></tr></thead><tbody>");
        for(var item:invoice.items())body.append("<tr><td>").append(escape(item.name())).append("<small>").append(escape(description(item.description()))).append("</small></td><td>").append(escape(item.quantity())).append(" ").append(escape(item.unit())).append("</td><td>").append(escape(item.unitPrice())).append("</td><td>").append(escape(item.amount())).append("</td></tr>");
        body.append("</tbody></table><div class='totals'><p>Tổng phải thu: ").append(escape(invoice.totalAmount())).append(" VND</p><p>Đã thanh toán: ").append(escape(invoice.paidAmount())).append(" VND</p><h3>Còn phải thu: ").append(escape(invoice.remainingAmount())).append(" VND</h3></div><p>Trạng thái: ").append(escape(status(invoice.status()))).append("</p><small>Chứng từ quản lý nội bộ; không phải hóa đơn điện tử thuế. Số dư lấy từ hệ thống, không cộng lại tiền cọc hoặc nợ cũ.</small></body></html>");
        return body.toString().getBytes(StandardCharsets.UTF_8);
    }
}
