package com.thangit.boardinghouse.service;
import static org.assertj.core.api.Assertions.*;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
class PreventiveRecurrenceTest {
    LocalDate d(String s){return LocalDate.parse(s);}
    @Test void monthEndKeepsOriginalDayAndLeapYearAnchor(){
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-31"),d("2027-01-31"),"MONTHLY",1,d("2027-01-31"))).isEqualTo(d("2027-02-28"));
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-31"),d("2027-02-28"),"MONTHLY",1,d("2027-02-28"))).isEqualTo(d("2027-03-31"));
        assertThat(PreventiveMaintenanceService.nextDate(d("2024-02-29"),d("2027-02-28"),"YEARLY",1,d("2027-02-28"))).isEqualTo(d("2028-02-29"));
    }
    @Test void lateInspectionSkipsMissedPeriodsAndEarlyInspectionDoesNotPullCycleForward(){
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-31"),d("2027-01-31"),"MONTHLY",1,d("2027-04-02"))).isEqualTo(d("2027-04-30"));
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-31"),d("2027-01-31"),"MONTHLY",1,d("2027-01-20"))).isEqualTo(d("2027-02-28"));
    }
    @Test void dailyWeeklyAndLegacyQuarterlyIntervalsRemainAnchored(){
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-01"),d("2027-01-01"),"DAILY",3,d("2027-01-09"))).isEqualTo(d("2027-01-10"));
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-01"),d("2027-01-01"),"WEEKLY",2,d("2027-01-01"))).isEqualTo(d("2027-01-15"));
        assertThat(PreventiveMaintenanceService.nextDate(d("2027-01-31"),d("2027-01-31"),"QUARTERLY",1,d("2027-01-31"))).isEqualTo(d("2027-04-30"));
    }
}
