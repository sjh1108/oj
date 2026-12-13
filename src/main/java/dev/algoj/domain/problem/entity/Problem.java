package dev.algoj.domain.problem.entity;

import dev.algoj.domain.user.entity.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.BatchSize;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

// Class-level @BatchSize batches lazy Problem proxy loads (e.g. a submission's
// problem) across a list page into one IN query instead of N SELECTs.
@Entity
@Table(name = "problems")
@BatchSize(size = 50)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Problem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String title;

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String inputDescription;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String outputDescription;

    // 해설. 정답 처리한 사람·관리자에게만 내려간다(ProblemEditorialService) —
    // ProblemDetailResponse에는 절대 싣지 않는다.
    @Lob
    @Column(columnDefinition = "TEXT")
    private String editorial;

    @Column(nullable = false)
    private Integer timeLimit;

    @Column(nullable = false)
    private Integer memoryLimit;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Difficulty difficulty;

    // Free-form classification tags ("DP", "그래프", ...). @BatchSize keeps the
    // problem-list page from firing one collection query per row.
    @ElementCollection
    @CollectionTable(name = "problem_tags", joinColumns = @JoinColumn(name = "problem_id"))
    @Column(name = "tag", nullable = false, length = 30)
    @BatchSize(size = 50)
    private Set<String> tags = new LinkedHashSet<>();

    // Author proxies are batch-loaded via @BatchSize on the User entity class.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;

    @OneToMany(mappedBy = "problem", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<TestCase> testCases = new ArrayList<>();

    @OneToMany(mappedBy = "problem", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("orderIndex ASC")
    private List<Subtask> subtasks = new ArrayList<>();

    @Column(nullable = false)
    private Boolean isPublic;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    @Column(nullable = false)
    private LocalDateTime updatedAt;

    public enum Difficulty {
        BRONZE, SILVER, GOLD, PLATINUM, DIAMOND
    }

    @Builder
    private Problem(String title,
                    String description,
                    String inputDescription,
                    String outputDescription,
                    Integer timeLimit,
                    Integer memoryLimit,
                    Difficulty difficulty,
                    Collection<String> tags,
                    User author,
                    Boolean isPublic) {
        this.title = title;
        this.description = description;
        this.inputDescription = inputDescription;
        this.outputDescription = outputDescription;
        this.timeLimit = timeLimit;
        this.memoryLimit = memoryLimit;
        this.difficulty = difficulty;
        if (tags != null) {
            this.tags = new LinkedHashSet<>(tags);
        }
        this.author = author;
        this.isPublic = isPublic;
    }

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }

    public void update(String title,
                       String description,
                       String inputDescription,
                       String outputDescription,
                       Integer timeLimit,
                       Integer memoryLimit,
                       Difficulty difficulty,
                       Collection<String> tags,
                       Boolean isPublic) {
        this.title = title;
        this.description = description;
        this.inputDescription = inputDescription;
        this.outputDescription = outputDescription;
        this.timeLimit = timeLimit;
        this.memoryLimit = memoryLimit;
        this.difficulty = difficulty;
        if (tags != null) {
            this.tags.clear();
            this.tags.addAll(tags);
        }
        this.isPublic = isPublic;
    }

    /** 빈 값(null·공백)은 해설 삭제로 본다. */
    public void updateEditorial(String editorial) {
        String trimmed = editorial == null ? "" : editorial.strip();
        this.editorial = trimmed.isEmpty() ? null : trimmed;
    }

    /** Test cases eligible for judging/serving — excludes drafts still being chunk-uploaded. */
    public List<TestCase> getActiveTestCases() {
        return this.testCases.stream()
                .filter(tc -> !Boolean.TRUE.equals(tc.getIsDraft()))
                .toList();
    }

    public void addTestCase(TestCase testCase) {
        this.testCases.add(testCase);
        testCase.assignProblem(this);
    }

    public void addSubtask(Subtask subtask) {
        this.subtasks.add(subtask);
        subtask.assignProblem(this);
    }

    public boolean removeTestCase(Long testCaseId) {
        return this.testCases.removeIf(tc -> tc.getId() != null && tc.getId().equals(testCaseId));
    }
}
