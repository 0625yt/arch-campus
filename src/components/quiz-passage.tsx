import { QuizVisualView } from "@/components/quiz-visual";
import { RichText } from "@/components/rich-text";
import { keyedItems } from "@/lib/keyed-items";
import {
  formatQuizCode,
  normalizeQuizPassage,
  type QuizVisual,
  readQuizPassageCode,
  readQuizPassageTable,
  readQuizStemCode,
} from "@/lib/quiz-passage";
import { readQuizVisual } from "@/lib/quiz-visual";
import { hasRichContent } from "@/lib/rich-text";

const figureClassName =
  "my-5 min-w-0 rounded-xl border border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] px-4 py-3 text-sm leading-relaxed sm:px-5";

export function QuizQuestionPrompt({
  stem,
  passage,
  visual,
  className,
}: {
  stem: string;
  passage?: string | null;
  visual?: QuizVisual | null;
  className?: string;
}) {
  const passageCode =
    passage && !visual ? readQuizPassageCode(normalizeQuizPassage(passage)) : null;
  const stemCode = passageCode === null ? readQuizStemCode(stem) : null;
  const code = passageCode ?? stemCode?.code;
  const question = stemCode?.question ?? stem;

  return (
    <>
      {code !== undefined && <QuizCodeFigure code={code} />}
      {hasRichContent(question) ? (
        <div className={className}>
          <RichText text={question} />
        </div>
      ) : (
        <p className={className}>{question}</p>
      )}
      {passage && passageCode === null && <QuizPassage passage={passage} visual={visual} />}
    </>
  );
}

function QuizCodeFigure({ code }: { code: string }) {
  return (
    <figure className={figureClassName}>
      <figcaption className="mb-2 text-xs font-semibold">코드</figcaption>
      <section
        aria-label="문제 코드"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll area needs keyboard access.
        tabIndex={0}
        className="overflow-x-auto rounded-md bg-white p-3 text-[13px] leading-relaxed"
      >
        <pre>
          <code>{formatQuizCode(code)}</code>
        </pre>
      </section>
    </figure>
  );
}

export function QuizPassage({ passage, visual }: { passage: string; visual?: QuizVisual | null }) {
  const text = normalizeQuizPassage(passage);
  const data = visual ? readQuizVisual(text, visual) : null;
  const code = data ? null : readQuizPassageCode(text);
  if (code !== null) return <QuizCodeFigure code={code} />;
  const table = !data ? readQuizPassageTable(text) : null;
  const figure = !data && !table ? /^\[그림 설명\]\s*\n([\s\S]+)$/u.exec(text) : null;

  const caption =
    data?.type === "network"
      ? data.directed
        ? "가상 방향 그래프"
        : "가상 무방향 그래프"
      : data?.type === "line-graph"
        ? "선 그래프"
        : data?.type === "bar-chart"
          ? "막대 그래프"
          : figure
            ? "그림 설명"
            : "제시문";

  return (
    <figure className={figureClassName}>
      <figcaption className="mb-2 text-xs font-semibold">{caption}</figcaption>
      {data ? (
        <QuizVisualView data={data} />
      ) : table ? (
        <>
          {table.before && <p className="mb-2 whitespace-pre-wrap wrap-anywhere">{table.before}</p>}
          <section
            aria-label="제시문 표"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll area needs keyboard access.
            tabIndex={0}
            className="overflow-x-auto rounded-md border border-[var(--color-apple-hairline)] bg-white"
          >
            <table className="w-full border-collapse text-left">
              <thead className="bg-[var(--color-apple-pearl)]">
                <tr>
                  {keyedItems(table.headers).map(({ key, item }) => (
                    <th
                      key={key}
                      scope="col"
                      className="min-w-20 px-3 py-2 align-top wrap-anywhere"
                    >
                      {item}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {keyedItems(table.rows).map(({ key, item: row }) => (
                  <tr key={key} className="border-t border-[var(--color-apple-hairline)]">
                    {keyedItems(row).map(({ key: cellKey, item }) => (
                      <td key={cellKey} className="px-3 py-2 align-top wrap-anywhere">
                        {item}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {table.after && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{table.after}</p>}
        </>
      ) : (
        <p className="whitespace-pre-wrap wrap-anywhere">{figure?.[1] ?? text}</p>
      )}
    </figure>
  );
}
