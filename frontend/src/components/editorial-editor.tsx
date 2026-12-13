"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MarkdownEditor } from "@/components/markdown-editor";
import { ApiError } from "@/lib/api";
import { problemsApi } from "@/lib/problems-api";

// 서버(UpdateProblemEditorialRequest)의 상한과 같은 값이어야 한다.
const MAX_LENGTH = 20000;

/**
 * 어드민 문제 수정 화면의 해설 편집. 문제 본문 폼과 따로 저장한다 —
 * 해설만 바꾸는 API라 다른 필드를 다시 보낼 필요가 없다.
 */
export function EditorialEditor({ problemId }: { problemId: number }) {
  const qc = useQueryClient();
  const editorial = useQuery({
    queryKey: ["editorial", problemId],
    queryFn: () => problemsApi.getEditorial(problemId),
  });
  const [value, setValue] = useState("");

  useEffect(() => {
    if (editorial.data) setValue(editorial.data.content ?? "");
  }, [editorial.data]);

  const save = useMutation({
    mutationFn: (content: string) => problemsApi.saveEditorial(problemId, content),
    onSuccess: (r) => {
      toast.success(r.exists ? "해설 저장 완료" : "해설 삭제 완료");
      qc.setQueryData(["editorial", problemId], r);
    },
    onError: (err) => {
      if (err instanceof ApiError) toast.error(err.message);
      else toast.error("해설 저장 실패");
    },
  });

  const saved = editorial.data?.content ?? "";
  const dirty = value.trim() !== saved.trim();
  const tooLong = value.length > MAX_LENGTH;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          해설{" "}
          <span className="text-xs text-muted-foreground font-normal">
            (정답 처리한 사람에게만 보임 · 비우고 저장하면 삭제)
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {editorial.isLoading ? (
          <p className="text-sm text-muted-foreground">불러오는 중...</p>
        ) : (
          <MarkdownEditor
            id="editorial"
            value={value}
            onChange={setValue}
            minHeight={240}
          />
        )}
        <div className="flex items-center justify-end gap-3">
          <span
            className={`text-xs tabular-nums ${tooLong ? "text-destructive" : "text-muted-foreground"}`}
          >
            {value.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}
          </span>
          <Button
            type="button"
            disabled={!dirty || tooLong || save.isPending || editorial.isLoading}
            onClick={() => save.mutate(value)}
          >
            {save.isPending ? "저장 중..." : "해설 저장"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
