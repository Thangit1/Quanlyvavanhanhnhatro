package com.thangit.boardinghouse.dto.request;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.dto.request.property.AdminPropertyRequests.*;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;

class FloorNumberValidationTest {
    @Test void bothFloorRequestsAcceptOptionalAndNonNegativeNumbersOnly(){
        try(var factory=Validation.buildDefaultValidatorFactory()){
            var validator=factory.getValidator();
            for(Integer number:new Integer[]{null,0,12}){
                assertThat(validator.validate(new SaveFloor("F","Floor",number,1))).isEmpty();
                assertThat(validator.validate(new SavePropertyFloor(null,"F","Floor",number,1))).isEmpty();
                assertThat(validator.validate(new SaveFloorNumber(number))).isEmpty();
            }
            for(Object request:new Object[]{new SaveFloor("F","Floor",-1,1),new SavePropertyFloor(null,"F","Floor",-1,1),new SaveFloorNumber(-1)}){
                assertThat(validator.validate(request)).anyMatch(v->v.getPropertyPath().toString().equals("floorNumber")&&v.getMessage().equals("Số tầng phải là số nguyên lớn hơn hoặc bằng 0."));
            }
        }
    }
}
