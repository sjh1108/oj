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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 문제 해설. 열람 조건은 "다른 사람 풀이"와 같다 — 정답 처리한 사람과 관리자.
 * 안 푼 사람에게는 해설이 있다는 사실만 알려 주고 내용은 보내지 않는다.
 */
@Service
@RequiredArgsConstructor
public class ProblemEditorialService {

    private final ProblemRepository problemRepository;
    private final SubmissionRepository submissionRepository;

    @Transactional(readOnly = true)
    public ProblemEditorialResponse get(Long problemId, UserPrincipal principal) {
        boolean isAdmin = principal.getRole() == User.Role.ADMIN;
        Problem problem = requireProblem(problemId);
        if (!problem.getIsPublic() && !isAdmin) {
            throw new BusinessException(ErrorCode.PROBLEM_NOT_ACCESSIBLE);
        }
        String editorial = problem.getEditorial();
        if (editorial == null) {
            return ProblemEditorialResponse.of(null, false);
        }
        boolean canView = isAdmin || submissionRepository.existsByUserIdAndProblemIdAndStatus(
                principal.getId(), problemId, Submission.Status.ACCEPTED);
        return ProblemEditorialResponse.of(editorial, canView);
    }

    /** 관리자 전용(컨트롤러에서 막는다). 다른 필드는 건드리지 않는다. */
    @Transactional
    public ProblemEditorialResponse update(Long problemId, UpdateProblemEditorialRequest request) {
        Problem problem = requireProblem(problemId);
        problem.updateEditorial(request.content());
        return ProblemEditorialResponse.of(problem.getEditorial(), true);
    }

    private Problem requireProblem(Long problemId) {
        return problemRepository.findById(problemId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PROBLEM_NOT_FOUND));
    }
}
