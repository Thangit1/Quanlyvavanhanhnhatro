package com.thangit.boardinghouse.security;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

class JwtPublicTokenFilterTest {
    @AfterEach void clear(){SecurityContextHolder.clearContext();}
    @Test void emailTokenEndpointsIgnoreUnrelatedOrExpiredBearerWithoutWeakeningOtherFilters()throws Exception{
        var jwt=mock(JwtService.class);var sessions=mock(LiveSessionVerifier.class);var filter=new JwtAuthenticationFilter(jwt,sessions);
        for(String path:new String[]{"/api/auth/password-setup","/api/auth/forgot-password","/api/auth/reset-password"}){
            SecurityContextHolder.clearContext();var request=new MockHttpServletRequest("POST",path);request.addHeader("Authorization","Bearer unrelated-fixture");var chain=mock(FilterChain.class);var response=new MockHttpServletResponse();filter.doFilter(request,response,chain);verify(chain).doFilter(request,response);assertThat(response.getStatus()).isEqualTo(200);
        }
        verifyNoInteractions(jwt,sessions);
    }
    @Test void businessEndpointStillVerifiesJwtAndEnforcesInitialPasswordChange()throws Exception{
        var jwt=mock(JwtService.class);var sessions=mock(LiveSessionVerifier.class);var owner=new AuthenticatedUser(1L,"fixture@test.invalid",RoleCode.OWNER);when(jwt.parseAccessToken("fixture")).thenReturn(owner);when(sessions.verify(owner)).thenReturn(owner);when(sessions.requiresPasswordChange(owner)).thenReturn(true);
        var request=new MockHttpServletRequest("GET","/api/admin/properties/options");request.addHeader("Authorization","Bearer fixture");var response=new MockHttpServletResponse();var chain=mock(FilterChain.class);new JwtAuthenticationFilter(jwt,sessions).doFilter(request,response,chain);assertThat(response.getStatus()).isEqualTo(403);assertThat(response.getContentAsString()).contains("PASSWORD_CHANGE_REQUIRED");verifyNoInteractions(chain);verify(sessions).verify(owner);
    }
}
