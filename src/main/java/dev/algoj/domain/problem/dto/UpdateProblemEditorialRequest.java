package dev.algoj.domain.problem.dto;

import jakarta.validation.constraints.Size;

/** content가 비었거나 공백뿐이면(null 포함) 해설을 지운다. */
public record UpdateProblemEditorialRequest(
        @Size(max = 20000, message = "해설은 20000자를 넘을 수 없습니다.")
        String content
) {
}
