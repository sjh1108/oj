"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";

import { submissionsApi } from "@/lib/submissions-api";
import { useAuthStore } from "@/lib/auth-store";
import { ApiError } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { draftKey } from "@/lib/code-draft";
import {
  downloadTextFile,
  LANGUAGE_EXTENSION,
  sanitizeFilename,
} from "@/lib/download";
import { Badge } from "@/components/ui/badge";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CodeEditor } from "@/components/code-editor";
import { StatusBadge, isPending } from "@/components/status-badge";
import { formatDateTime } from "@/lib/utils";

export default function SubmissionDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const router = useRouter();

  const sub = useQuery({
    queryKey: ["submission", id],
    queryFn: () => submissionsApi.detail(id),
    enabled: !Number.isNaN(id),
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return false;
      return isPending(data) ? 1000 : false;
    },
  });

  const visibility = useMutation({
    mutationFn: (isPublic: boolean) =>
      submissionsApi.updateVisibility(id, { isPublic }),
    onSuccess: (updated) => {
      toast.success(updated.isPublic ? "공개로 변경" : "비공개로 변경");
      qc.invalidateQueries({ queryKey: ["submission", id] });
    },
    onError: (err) => {
      if (err instanceof ApiError) toast.error(err.message);
      else toast.error("변경 실패");
    },
  });

  const rejudge = useMutation({
    mutationFn: () => submissionsApi.rejudge(id),
    onSuccess: () => {
      toast.info("재채점 큐에 등록 — 채점 중...");
      qc.invalidateQueries({ queryKey: ["submission", id] });
    },
    onError: (err) => {
      if (err instanceof ApiError) toast.error(err.message);
      else toast.error("재채점 실패");
    },
  });

  if (sub.isLoading) {
    return (
      <main className="max-w-5xl mx-auto p-6 text-muted-foreground">
        불러오는 중...
      </main>
    );
  }
  if (sub.isError || !sub.data) {
    return (
      <main className="max-w-5xl mx-auto p-6 text-destructive">
        제출을 찾을 수 없습니다
      </main>
    );
  }

  const s = sub.data;
  const isOwner = user?.username === s.username;
  const isAdmin = user?.role === "ADMIN";

  return (
    <main className="max-w-5xl mx-auto p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">제출 #{s.id}</h1>
          <StatusBadge
            status={s.status}
            progress={s.progress}
            score={s.score}
            maxScore={s.maxScore}
          />
        </div>
        <div className="flex items-center gap-3">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (confirm(`제출 #${s.id} 재채점할까요?`)) {
                  rejudge.mutate();
                }
              }}
              disabled={rejudge.isPending || isPending(s)}
            >
              {rejudge.isPending ? "요청 중..." : "재채점"}
            </Button>
          )}
          <Link
            href={`/problems/${s.problemId}`}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← #{s.problemId} {s.problemTitle}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <Card>
          <CardContent className="p-4">
            <div className="text-muted-foreground">언어</div>
            <div className="font-medium">{s.language}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-muted-foreground">제출자</div>
            <div className="font-medium">{s.username}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-muted-foreground">실행 시간</div>
            <div className="font-medium">
              {s.runtime !== null ? `${s.runtime}ms` : "-"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-muted-foreground">메모리</div>
            <div className="font-medium">
              {s.memory !== null ? `${s.memory}KB` : "-"}
            </div>
          </CardContent>
        </Card>
        <Card className="col-span-2">
          <CardContent className="p-4">
            <div className="text-muted-foreground">제출 시간</div>
            <div className="font-medium tabular-nums">
              {formatDateTime(s.createdAt)}
            </div>
          </CardContent>
        </Card>
      </div>

      {s.maxScore != null && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">점수</CardTitle>
            <span className="text-lg font-semibold tabular-nums">
              {s.score ?? 0} / {s.maxScore}
            </span>
          </CardHeader>
          {s.subtaskResults.length > 0 && (
            <CardContent>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 font-medium">서브태스크</th>
                    <th className="py-1 font-medium">결과</th>
                    <th className="py-1 text-right font-medium">점수</th>
                  </tr>
                </thead>
                <tbody>
                  {s.subtaskResults.map((st, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-1.5">{st.label}</td>
                      <td className="py-1.5">
                        <span
                          className={
                            st.passed ? "text-green-500" : "text-red-500"
                          }
                        >
                          {st.passed ? "통과" : "실패"}
                        </span>
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {st.earned} / {st.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          )}
        </Card>
      )}

      {isOwner && (
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="font-medium">풀이 공개</div>
              <div className="text-sm text-muted-foreground">
                공개 시 같은 문제를 푼 다른 사용자가 이 제출의 코드를 볼 수
                있습니다
              </div>
            </div>
            <Button
              variant={s.isPublic ? "outline" : "default"}
              size="sm"
              onClick={() => visibility.mutate(!s.isPublic)}
              disabled={visibility.isPending}
            >
              {s.isPublic ? "비공개로 전환" : "공개로 전환"}
            </Button>
          </CardContent>
        </Card>
      )}

      {s.errorMessage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-destructive">
              에러 메시지
            </CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="text-sm bg-muted p-3 rounded whitespace-pre-wrap overflow-auto max-h-64">
              {s.errorMessage}
            </pre>
          </CardContent>
        </Card>
      )}

      {/* 정답 처리 시점의 메모. 남의 제출에서는 그때 공개로 둔 메모만 내려온다
          (SubmissionDetailResponse). */}
      {s.noteSnapshot && (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle className="text-base">
              {isOwner ? "이 문제를 풀 때 남긴 메모" : `${s.username} 님의 풀이 메모`}
            </CardTitle>
            <CardAction className="flex items-center gap-2">
              {isOwner && s.noteSnapshotPublic && (
                <Badge variant="outline" className="text-muted-foreground">
                  공개됨
                </Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(s.noteSnapshot ?? "", "메모")}
              >
                메모 복사
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {/* 메모는 마크다운·KaTeX로 렌더링한다(문제 지문과 같은 렌더러). */}
            <div className="bg-muted p-3 rounded overflow-auto max-h-96">
              <Markdown>{s.noteSnapshot}</Markdown>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              정답 처리된 시점의 사본입니다 — 이후 메모를 고쳐도 이 기록은 그대로 남습니다.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="text-base">소스 코드</CardTitle>
          <CardAction className="flex items-center gap-2">
            {isOwner && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  // 문제 화면 에디터의 작성 중 코드 자리에 이 제출 코드를 넣고 이동한다.
                  const key = draftKey(s.problemId, s.language);
                  try {
                    const current = localStorage.getItem(key);
                    if (
                      current?.trim() &&
                      current !== s.sourceCode &&
                      !confirm(
                        `문제 화면에 작성 중인 ${s.language} 코드가 있습니다. 이 제출 코드로 바꿀까요?`,
                      )
                    )
                      return;
                    localStorage.setItem(key, s.sourceCode);
                  } catch {
                    toast.error("코드를 불러올 수 없습니다");
                    return;
                  }
                  router.push(`/problems/${s.problemId}?lang=${s.language}`);
                }}
              >
                이 코드로 수정하기
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyToClipboard(s.sourceCode, "코드")}
            >
              코드 복사
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadTextFile(
                  `${s.problemId}_${sanitizeFilename(s.problemTitle)}.${LANGUAGE_EXTENSION[s.language]}`,
                  s.sourceCode,
                )
              }
            >
              코드 다운로드
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <CodeEditor
            language={s.language}
            value={s.sourceCode}
            readOnly
            height="500px"
          />
        </CardContent>
      </Card>
    </main>
  );
}
