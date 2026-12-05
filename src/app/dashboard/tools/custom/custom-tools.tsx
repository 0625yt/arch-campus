"use client";

import { ArrowRight, NotebookPen, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CustomAssignmentTool, type CustomAssignmentToolT } from "@/lib/assignment-chat";
import { AssignmentChat } from "../assignment-chat/workspace";

const templates = [
  {
    name: "논문 읽기 노트",
    starter: "첨부한 읽기 자료의 핵심 주장과 근거를 정리해 줘.",
    instructions:
      "핵심 주장, 연구 방법, 이 자료로 답할 수 없는 질문을 구분해 줘. 근거에는 원문과 쪽수를 표시해 줘.",
  },
  {
    name: "실험 보고서 검토",
    starter: "내가 적은 실험 방법과 결과를 검토해 줘.",
    instructions:
      "통제 변인, 재현 절차, 측정 단위, 횟수, 불확실성을 확인하고, 위험한 해석부터 수정 순서를 정해 줘.",
  },
  {
    name: "팀플 역할·회의 정리",
    starter: "내 회의 메모에서 결정과 남은 일을 정리해 줘.",
    instructions:
      "합의한 내용과 미합의 사항을 분리하고, 실제로 정해진 담당자와 마감만 적어 줘. 미정이라면 확인 질문을 남겨 줘.",
  },
];

const empty = { name: "", starter: "", instructions: "" };
const limit = 12;
const field =
  "mt-2 w-full rounded-xl border border-[var(--color-apple-hairline)] bg-transparent px-3.5 py-2.5 text-sm leading-relaxed";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--color-apple-ink)] px-4 py-2 text-sm wght-620 text-[var(--color-apple-pearl)] disabled:opacity-45";
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[var(--color-apple-hairline)] px-4 py-2 text-sm wght-560 disabled:opacity-45";

export function CustomTools({
  ownerId,
  materials,
}: {
  ownerId: string;
  materials: { id: string; title: string }[];
}) {
  const key = `arch-campus:custom-tools:v1:${ownerId}`;
  const [tools, setTools] = useState<CustomAssignmentToolT[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [running, setRunning] = useState<CustomAssignmentToolT | null>(null);
  const [failure, setFailure] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      if (Array.isArray(raw)) {
        setTools(
          raw.slice(0, limit).flatMap((item) => {
            const parsed = CustomAssignmentTool.safeParse(item);
            return parsed.success ? [parsed.data] : [];
          }),
        );
      }
    } catch {
      setFailure("이 브라우저에서 저장한 도구를 읽지 못했어요.");
    } finally {
      setLoaded(true);
    }
  }, [key]);

  function persist(next: CustomAssignmentToolT[]) {
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      setTools(next);
      setFailure("");
      return true;
    } catch {
      setFailure("브라우저 저장 공간을 확인해 주세요.");
      return false;
    }
  }

  function openEditor(tool?: CustomAssignmentToolT) {
    setForm(tool ?? empty);
    setEditing(tool?.id ?? null);
    setOpen(true);
    setFailure("");
  }

  function save() {
    if (!loaded || (!editing && tools.length >= limit)) return;
    const parsed = CustomAssignmentTool.safeParse({ ...form, id: editing ?? crypto.randomUUID() });
    if (!parsed.success) {
      setFailure("도구 이름은 2자, 작업 방식은 8자 이상 적어 주세요.");
      return;
    }
    const next = editing
      ? tools.map((tool) => (tool.id === editing ? parsed.data : tool))
      : [...tools, parsed.data];
    if (persist(next)) setOpen(false);
  }

  if (running) {
    return (
      <>
        <button type="button" className={`${secondary} mt-4`} onClick={() => setRunning(null)}>
          ‹ 내 도구 목록
        </button>
        <AssignmentChat key={running.id} materials={materials} custom={running} />
      </>
    );
  }

  return (
    <div className="mt-5 space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-apple-hairline)] pb-5">
        <div>
          <h1 className="text-3xl wght-700 tracking-tight sm:text-4xl">내 커스텀 도구</h1>
          <p className="mt-2 text-sm text-[var(--color-apple-muted)]">
            반복하는 과제 작업의 기준과 시작 질문을 이 브라우저에 저장해요.
          </p>
        </div>
        <button
          type="button"
          className={primary}
          disabled={!loaded || tools.length >= limit}
          onClick={() => openEditor()}
        >
          <Plus size={16} aria-hidden /> 내 도구 만들기
        </button>
      </header>

      {open && (
        <form
          className="native-card p-5 sm:p-7"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <h2 className="text-lg wght-700">{editing ? "도구 수정" : "새 도구"}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm wght-620">
              도구 이름
              <input
                autoComplete="off"
                value={form.name}
                className={field}
                maxLength={60}
                required
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>
            <label className="text-sm wght-620">
              시작 질문 (선택)
              <input
                value={form.starter}
                className={field}
                maxLength={500}
                onChange={(event) =>
                  setForm((current) => ({ ...current, starter: event.target.value }))
                }
              />
            </label>
          </div>
          <label className="mt-4 block text-sm wght-620">
            작업 방식
            <textarea
              value={form.instructions}
              className={field}
              rows={4}
              maxLength={1200}
              required
              placeholder="예: 주장의 근거와 반례를 찾아서 표 대신 세 문단으로 설명해 줘."
              onChange={(event) =>
                setForm((current) => ({ ...current, instructions: event.target.value }))
              }
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => setOpen(false)}>
              취소
            </button>
            <button type="submit" className={primary} disabled={!loaded}>
              저장
            </button>
          </div>
        </form>
      )}

      {failure && (
        <p role="alert" className="text-sm text-[var(--color-urgent)]">
          {failure}
        </p>
      )}
      <section aria-labelledby="saved-tools">
        <h2 id="saved-tools" className="text-base wght-700">
          저장한 도구{" "}
          <span className="text-sm text-[var(--color-apple-muted)]">
            {tools.length}/{limit}
          </span>
        </h2>
        {loaded && !tools.length && (
          <p className="mt-3 text-sm text-[var(--color-apple-muted)]">
            아래 예시를 불러오거나 직접 만들어 보세요.
          </p>
        )}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {tools.map((tool) => (
            <article key={tool.id} className="native-card p-5">
              <h3 className="flex items-center gap-2 break-words text-base wght-700">
                <NotebookPen size={16} aria-hidden />
                {tool.name}
              </h3>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm text-[var(--color-apple-muted)]">
                {tool.instructions}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={primary} onClick={() => setRunning(tool)}>
                  실행 <ArrowRight size={15} aria-hidden />
                </button>
                <button type="button" className={secondary} onClick={() => openEditor(tool)}>
                  수정
                </button>
                {removeId === tool.id ? (
                  <>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => {
                        if (persist(tools.filter((item) => item.id !== tool.id))) setRemoveId(null);
                      }}
                    >
                      삭제 확정
                    </button>
                    <button type="button" className={secondary} onClick={() => setRemoveId(null)}>
                      취소
                    </button>
                  </>
                ) : (
                  <button type="button" className={secondary} onClick={() => setRemoveId(tool.id)}>
                    삭제
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="tool-examples">
        <h2 id="tool-examples" className="text-base wght-700">
          템플릿으로 시작
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {templates.map((template) => (
            <button
              type="button"
              key={template.name}
              disabled={!loaded || tools.length >= limit}
              className="native-card p-4 text-left disabled:opacity-50"
              onClick={() => {
                openEditor();
                setForm(template);
              }}
            >
              <span className="block text-sm wght-700">{template.name}</span>
              <span className="mt-2 block text-xs leading-relaxed text-[var(--color-apple-muted)]">
                {template.instructions}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
