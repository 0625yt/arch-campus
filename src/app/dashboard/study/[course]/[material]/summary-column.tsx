"use client";

import { useRef, useState } from "react";
import { FeedbackTriggerButton } from "@/components/feedback-trigger-button";
import plain from "@/components/plain.module.css";
import { SummaryCoverage, SummaryVisual } from "@/components/summary-visual";
import { WizardWatermark } from "@/components/wizard-shell";
import type { CoreSummaryT } from "@/lib/core-summary";
import { keyedItems } from "@/lib/keyed-items";
import type { SummarizeOutputT } from "@/lib/schemas";
import { DownloadSummaryButton } from "./download-summary-button";
import { PageChip } from "./material-view";

export function SummaryPane({
  summary,
  coreSummary,
  onPageClick,
  materialId,
  materialTitle,
  className,
}: {
  summary: SummarizeOutputT;
  coreSummary?: CoreSummaryT | null;
  onPageClick?: (page: number) => void;
  materialId: string;
  materialTitle: string;
  className?: string;
}) {
  const [view, setView] = useState<"full" | "core">(
    summary.requestedScope === "core" ? "core" : "full",
  );
  const [core, setCore] = useState(coreSummary ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const inFlight = useRef(false);

  async function requestCore() {
    if (core || inFlight.current) return;
    inFlight.current = true;
    setError(undefined);
    setLoading(true);
    try {
      const response = await fetch(`/api/materials/${materialId}/core-summary`, { method: "POST" });
      const result = (await response.json()) as
        | { ok: true; summary: CoreSummaryT }
        | { ok: false; error: string };
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCore(result.summary);
    } catch {
      setError("연결을 확인한 뒤 핵심 요약을 다시 시도해 주세요.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return (
    <div className={className}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <fieldset className={`${plain.segments} mb-0!`}>
          <legend className="sr-only">요약 보기</legend>
          {(["full", "core"] as const).map((option) => (
            <button
              type="button"
              key={option}
              aria-pressed={view === option}
              onClick={() => {
                setView(option);
                if (option === "core" && !error) void requestCore();
              }}
            >
              {option === "full" ? "전체 요약" : "핵심 요약"}
            </button>
          ))}
        </fieldset>
        {(view === "full" || core) && <DownloadSummaryButton filename={`${materialTitle} 요약`} />}
      </div>
      {view === "full" ? (
        <>
          {!core && (
            <p className="mb-4 text-[15px] text-sub print:hidden">
              핵심 요약은 처음 선택할 때 AI가 한 번 정리하고 저장해요.
            </p>
          )}
          <SummaryColumn summary={summary} onPageClick={onPageClick} materialId={materialId} />
        </>
      ) : core ? (
        <CoreSummaryArticle
          core={core}
          watermark={summary.watermark}
          onPageClick={onPageClick}
          materialId={materialId}
        />
      ) : (
        <section className="bg-bg" aria-busy={loading}>
          {loading ? (
            <p role="status" className="text-sm">
              저장된 요약을 읽고 핵심을 정리 중이에요.
            </p>
          ) : (
            <>
              <p className="text-sm text-[var(--color-apple-muted)]">
                주요 개념이 어떻게 이어지는지 쉬운 문장으로 정리해요. 처음 만들 때 AI를 한 번
                사용해요.
              </p>
              {error && (
                <p role="alert" className="mt-3 text-sm text-[var(--color-urgent-strong)]">
                  {error}
                </p>
              )}
              <button type="button" onClick={requestCore} className={`${plain.main} mt-4`}>
                {error ? "핵심 요약 다시 시도" : "핵심 요약 만들기"}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function CoreSummaryArticle({
  core,
  watermark,
  onPageClick,
  materialId,
}: {
  core: CoreSummaryT;
  watermark: string;
  onPageClick?: (page: number) => void;
  materialId: string;
}) {
  return (
    <article data-summary-view="core" className="arch-print-target max-w-[720px] break-keep bg-bg">
      <p className="text-[19px] leading-[29px] tracking-[-0.03em] wght-560">{core.overview}</p>
      {keyedItems(core.sections).map(({ item: section, key }) => (
        <section key={key} className="mt-10">
          <h2 className="text-[22px] leading-[29px] tracking-[-0.04em] wght-700 break-keep">
            {section.title}
          </h2>
          <ul className="mt-2 space-y-2.5 text-[17px] leading-[27px] tracking-[-0.02em]">
            {keyedItems(section.points).map(({ item, key: pointKey }) => (
              <li key={pointKey}>{item}</li>
            ))}
          </ul>
          {section.details.length > 0 && (
            <div className="mt-4 rounded-[20px] bg-group px-5 py-4">
              <p className="text-[16px] wght-620">공식, 조건, 주의할 점</p>
              <ul className="mt-1.5 space-y-1.5 text-[16px] leading-[25px] tracking-[-0.02em]">
                {keyedItems(section.details).map(({ item, key: detailKey }) => (
                  <li key={detailKey}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {section.pages.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {section.pages.map((page) =>
                onPageClick ? (
                  <PageChip key={page} page={page} onClick={() => onPageClick(page)} />
                ) : (
                  <span key={page} className="text-xs text-[var(--color-apple-muted)]">
                    {page}쪽
                  </span>
                ),
              )}
            </div>
          )}
        </section>
      ))}
      {core.review.length > 0 && (
        <section className="mt-5">
          <h2 className="text-[22px] tracking-[-0.04em] wght-700">스스로 확인해 보기</h2>
          <ul className="mt-2 space-y-2.5 text-[17px] leading-[27px] tracking-[-0.02em]">
            {keyedItems(core.review).map(({ item, key }) => (
              <li key={key}>{item}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-5">
        <WizardWatermark modelText={watermark} />
      </div>
      <div className="mt-1 flex print:hidden">
        <FeedbackTriggerButton targetType="summary" targetId={materialId} label="이 요약 피드백" />
      </div>
    </article>
  );
}

export function SummaryColumn({
  summary,
  onPageClick,
  materialId,
  generationId,
}: {
  summary: SummarizeOutputT;
  onPageClick?: (page: number) => void;
  materialId?: string;
  generationId?: string;
}) {
  return (
    <article data-summary-view="full" className="arch-print-target max-w-[720px] break-keep bg-bg">
      <p className="text-[19px] leading-[29px] tracking-[-0.03em] wght-500 text-fg">
        {summary.leadSentence}
      </p>

      <SummaryCoverage coverage={summary.coverage} />
      <div className="mt-8 flex flex-col gap-6">
        {keyedItems(summary.blocks).map(({ item: block, key: contentKey0 }) => (
          <BlockRow key={contentKey0} block={block} onPageClick={onPageClick} />
        ))}
      </div>

      {summary.reviewSpots.length > 0 && (
        <div className="mt-12">
          <p className={plain.title}>복습 포인트</p>
          <ul className="mt-3 flex flex-col gap-3">
            {keyedItems(summary.reviewSpots).map(({ item: spot, key: contentKey1 }) => (
              <li key={contentKey1}>
                <p className="text-[17px] leading-[25px] tracking-[-0.03em] wght-600 text-fg">
                  {spot.title}
                </p>
                <p className="mt-0.5 text-[16px] leading-[25px] tracking-[-0.02em] text-sub">
                  {spot.why}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6">
        <WizardWatermark modelText={summary.watermark} />
      </div>
      {materialId && (
        <div className="mt-1 flex print:hidden">
          <FeedbackTriggerButton
            targetType="summary"
            targetId={materialId}
            generationId={generationId}
            label="이 요약 피드백"
          />
        </div>
      )}
    </article>
  );
}

function BlockRow({
  block,
  onPageClick,
}: {
  block: SummarizeOutputT["blocks"][number];
  onPageClick?: (page: number) => void;
}) {
  const sourcePage = "sourcePage" in block ? block.sourcePage : null;
  const chip = sourcePage ? (
    onPageClick ? (
      <PageChip page={sourcePage} onClick={() => onPageClick(sourcePage)} />
    ) : (
      <span className="text-xs text-[var(--color-apple-muted)]">{sourcePage}쪽</span>
    )
  ) : null;

  if (block.type === "table" || block.type === "flow")
    return (
      <div>
        <SummaryVisual block={block} />
        {chip && <div className="mt-2">{chip}</div>}
      </div>
    );
  if (block.type === "h2") {
    return (
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="mt-5 text-[23px] leading-[31px] tracking-[-0.04em] wght-700 break-keep text-fg">
          {block.content}
        </h2>
        {chip}
      </div>
    );
  }
  if (block.type === "para") {
    return (
      <div>
        <p className="text-[17px] leading-[28px] tracking-[-0.02em] wght-450 text-fg">
          {block.content}
        </p>
        {chip && <div className="mt-2">{chip}</div>}
      </div>
    );
  }
  if (block.type === "bullets") {
    return (
      <div>
        <ul className="flex flex-col gap-3">
          {keyedItems(block.items).map(({ item, key: contentKey2 }) => (
            <li
              key={contentKey2}
              className="text-[17px] leading-[27px] tracking-[-0.02em] wght-450 text-fg"
            >
              {item}
            </li>
          ))}
        </ul>
        {chip && <div className="mt-2">{chip}</div>}
      </div>
    );
  }
  // callout
  const toneClass =
    block.tone === "warn"
      ? "bg-[color-mix(in_srgb,#e0445e_8%,transparent)]"
      : block.tone === "tip"
        ? "bg-[color-mix(in_srgb,#34c759_10%,transparent)]"
        : "bg-[color-mix(in_srgb,#0066cc_7%,transparent)]";
  // Translucent tints follow the page in both themes; the label carries the tone
  // for readers who cannot tell the tints apart.
  const toneLabel = block.tone === "warn" ? "주의" : block.tone === "tip" ? "팁" : "참고";
  const toneText =
    block.tone === "warn"
      ? "text-[var(--color-urgent-strong)]"
      : block.tone === "tip"
        ? "text-[color-mix(in_srgb,var(--color-apple-success)_60%,var(--color-fg))]"
        : "text-[var(--color-apple-action)]";
  return (
    <div className={`rounded-[22px] px-5 py-4.5 ${toneClass}`}>
      <p className={`mb-1 text-[15px] wght-620 ${toneText}`}>{toneLabel}</p>
      <p className="text-[16px] leading-[26px] tracking-[-0.02em] wght-450 text-fg">
        {block.content}
      </p>
      {chip && <div className="mt-2">{chip}</div>}
    </div>
  );
}
