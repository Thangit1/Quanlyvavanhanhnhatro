package com.thangit.boardinghouse.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {
    static final String BEARER = "bearerAuth";

    /**
     * Swagger "Authorize" chỉ nhận access token đã có sẵn (lấy từ frontend hoặc scripts/smoke-integrations.mjs).
     * Không đăng nhập trực tiếp trong Swagger: AuthCsrfFilter chỉ tin Origin của frontend.
     */
    @Bean
    OpenAPI boardingHouseOpenApi() {
        return new OpenAPI().info(new Info()
                        .title("Boarding House Management API")
                        .description("API quản lý và vận hành nhà trọ. Bấm Authorize và dán access token (không kèm chữ Bearer).")
                        .version("v1"))
                .components(new Components().addSecuritySchemes(BEARER, new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList(BEARER));
    }
}
