package com.thangit.boardinghouse.service;
import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.dto.response.maintenance.PreventiveMaintenanceModels.*;
import jakarta.validation.Validation;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
class PreventiveModelValidationTest {
    @Test void invalidPlanFieldsAndLifecycleRequestsHaveVietnameseValidationMessages(){
        try(var factory=Validation.buildDefaultValidatorFactory()){
            var validator=factory.getValidator();
            var input=new Input(null,null,null,"","","",List.of(""),"",0,null,null,null,null,"",BigDecimal.valueOf(-1),-1,"",true,-1L);
            var messages=validator.validate(input).stream().map(v->v.getMessage()).toList();
            assertThat(messages).hasSizeGreaterThanOrEqualTo(10).noneMatch(s->s.contains("must")||s.contains("blank")||s.contains("greater than"));
            assertThat(validator.validate(new Change(null,""))).extracting(v->v.getMessage()).contains("Thiếu phiên bản kế hoạch.","Vui lòng nhập lý do.");
        }
    }
}
