package com.thangit.boardinghouse.common.validation;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

/** Field-local strict conversion: never truncate decimal JSON numbers into floor integers. */
public final class FloorNumberDeserializer extends ValueDeserializer<Integer> {
    public static final String MESSAGE="Số tầng phải là số nguyên lớn hơn hoặc bằng 0.";
    @Override public Integer deserialize(JsonParser parser,DeserializationContext context) {
        if(parser.currentToken()!=JsonToken.VALUE_NUMBER_INT)
            return context.reportInputMismatch(Integer.class,MESSAGE);
        var value=parser.getBigIntegerValue();
        if(value.signum()<0||value.compareTo(java.math.BigInteger.valueOf(Integer.MAX_VALUE))>0)
            return context.reportInputMismatch(Integer.class,MESSAGE);
        return value.intValue();
    }
}
