"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronDown, Lock } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { problemsApi } from "@/lib/problems-api";
import { cn } from "@/lib/utils";

/**
 * 문제 해설. 해설이 없으면 아무것도 그리지 않는다.
 * 안 푼 사람에게는 잠금 안내만, 푼 사람에게는 접힌 해설을 보여 준다 —
 * 같은 화면의 "다른 사람 풀이"와 열람 조건이 같다.
 */
export function EditorialSection({ problemId }: { problemId: number }) {
  const [open, setOpen] = useState(false);
  const editorial = useQuery({
    queryKey: ["editorial", problemId],
    queryFn: () => problemsApi.getEditorial(problemId),
    retry: false,
  });

  const e = editorial.data;
  if (!e || !e.exists) return null;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">해설</h2>
      {e.locked ? (
        <Card>
          <CardContent className="p-6 flex items-center justify-center gap-2 text-muted-foreground text-sm">
            <Lock className="size-4" />이 문제를 정답 처리하면 해설을 볼 수 있습니다.
          </CardContent>
        </Card>
      ) : (
        <Card className="py-0">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex w-full items-center gap-2 px-4 py-3 text-sm font-medium hover:bg-muted/40"
          >
            <BookOpen className="size-4" />
            {open ? "해설 접기" : "해설 보기"}
            <ChevronDown
              className={cn("ml-auto size-4 transition-transform", open && "rotate-180")}
            />
          </button>
          {open && (
            <CardContent className="border-t p-4">
              <Markdown>{e.content ?? ""}</Markdown>
            </CardContent>
          )}
        </Card>
      )}
    </section>
  );
}
