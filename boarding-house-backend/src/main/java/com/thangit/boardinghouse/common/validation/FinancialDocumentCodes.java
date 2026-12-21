package com.thangit.boardinghouse.common.validation;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
/** New documents only. Database-generated IDs guarantee uniqueness under concurrent creation. */
public final class FinancialDocumentCodes {
    private FinancialDocumentCodes(){}
    public static String invoice(LocalDate period,long id){if(id<=0)throw new IllegalArgumentException("Persisted invoice ID required");return "HD-"+period.format(DateTimeFormatter.ofPattern("yyyyMM"))+"-"+String.format("%06d",id);}
    public static String payment(LocalDateTime at,long id){if(id<=0)throw new IllegalArgumentException("Persisted payment ID required");return "PT-"+at.format(DateTimeFormatter.BASIC_ISO_DATE)+"-"+String.format("%06d",id);}
}
