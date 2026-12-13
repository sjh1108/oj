package dev.algoj.domain.problem.dto;

/**
 * 문제 해설.
 *
 * @param exists  해설이 있는지. 안 푼 사람에게도 알려 준다("풀면 볼 수 있음" 안내용).
 * @param locked  아직 정답 처리하지 않아 내용을 볼 수 없는지.
 * @param content 해설 본문(마크다운). 없거나 잠겨 있으면 null.
 */
public record ProblemEditorialResponse(boolean exists, boolean locked, String content) {

    public static ProblemEditorialResponse of(String editorial, boolean canView) {
        boolean exists = editorial != null && !editorial.isBlank();
        if (!exists) return new ProblemEditorialResponse(false, false, null);
        return canView
                ? new ProblemEditorialResponse(true, false, editorial)
                : new ProblemEditorialResponse(true, true, null);
    }
}
