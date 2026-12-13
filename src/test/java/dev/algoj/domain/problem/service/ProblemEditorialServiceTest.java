package dev.algoj.domain.problem.service;

import dev.algoj.domain.problem.dto.ProblemEditorialResponse;
import dev.algoj.domain.problem.dto.UpdateProblemEditorialRequest;
import dev.algoj.domain.problem.entity.Problem;
import dev.algoj.domain.problem.repository.ProblemRepository;
import dev.algoj.domain.submission.entity.Submission;
import dev.algoj.domain.submission.repository.SubmissionRepository;
import dev.algoj.domain.user.entity.User;
import dev.algoj.global.exception.BusinessException;
import dev.algoj.global.exception.ErrorCode;
import dev.algoj.global.security.UserPrincipal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProblemEditorialServiceTest {

    @Mock
    ProblemRepository problemRepository;
    @Mock
    SubmissionRepository submissionRepository;

    @InjectMocks
    ProblemEditorialService service;

    @Test
    void get_solver_seesContent() {
        givenProblem(true, "## 해설\n$O(N)$");
        when(submissionRepository.existsByUserIdAndProblemIdAndStatus(1L, 7L, Submission.Status.ACCEPTED))
                .thenReturn(true);

        ProblemEditorialResponse r = service.get(7L, principal(User.Role.USER));

        assertThat(r.exists()).isTrue();
        assertThat(r.locked()).isFalse();
        assertThat(r.content()).isEqualTo("## 해설\n$O(N)$");
    }

    @Test
    void get_unsolved_isLockedWithoutContent() {
        givenProblem(true, "스포일러");
        when(submissionRepository.existsByUserIdAndProblemIdAndStatus(1L, 7L, Submission.Status.ACCEPTED))
                .thenReturn(false);

        ProblemEditorialResponse r = service.get(7L, principal(User.Role.USER));

        assertThat(r.exists()).isTrue();
        assertThat(r.locked()).isTrue();
        assertThat(r.content()).isNull();
    }

    @Test
    void get_admin_seesContentWithoutSolving() {
        givenProblem(false, "해설");

        ProblemEditorialResponse r = service.get(7L, principal(User.Role.ADMIN));

        assertThat(r.content()).isEqualTo("해설");
        verify(submissionRepository, never())
                .existsByUserIdAndProblemIdAndStatus(anyLong(), anyLong(), eq(Submission.Status.ACCEPTED));
    }

    @Test
    void get_noEditorial_reportsAbsent() {
        givenProblem(true, null);

        ProblemEditorialResponse r = service.get(7L, principal(User.Role.USER));

        assertThat(r.exists()).isFalse();
        assertThat(r.locked()).isFalse();
        assertThat(r.content()).isNull();
    }

    @Test
    void get_privateProblem_forbiddenForUser() {
        givenProblem(false, "해설");

        assertThatThrownBy(() -> service.get(7L, principal(User.Role.USER)))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PROBLEM_NOT_ACCESSIBLE);
    }

    @Test
    void update_setsAndTrims_onlyEditorial() {
        Problem p = givenProblem(true, null);

        ProblemEditorialResponse r = service.update(7L, new UpdateProblemEditorialRequest("  해설 본문 \n"));

        assertThat(r.content()).isEqualTo("해설 본문");
        assertThat(p.getEditorial()).isEqualTo("해설 본문");
        assertThat(p.getDescription()).isEqualTo("본문");
    }

    @Test
    void update_blank_clears() {
        Problem p = givenProblem(true, "옛 해설");

        ProblemEditorialResponse r = service.update(7L, new UpdateProblemEditorialRequest("   "));

        assertThat(r.exists()).isFalse();
        assertThat(p.getEditorial()).isNull();
    }

    private Problem givenProblem(boolean isPublic, String editorial) {
        Problem p = Problem.builder()
                .title("함정 징검다리의 마법 말")
                .description("본문")
                .difficulty(Problem.Difficulty.SILVER)
                .timeLimit(1000)
                .memoryLimit(262144)
                .isPublic(isPublic)
                .build();
        p.updateEditorial(editorial);
        when(problemRepository.findById(7L)).thenReturn(Optional.of(p));
        return p;
    }

    private UserPrincipal principal(User.Role role) {
        UserPrincipal principal = mock(UserPrincipal.class);
        lenient().when(principal.getId()).thenReturn(1L);
        when(principal.getRole()).thenReturn(role);
        return principal;
    }
}
