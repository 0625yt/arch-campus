"use client";

import { useRef, useState } from "react";
import { FeedbackTriggerButton } from "@/components/feedback-trigger-button";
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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <fieldset className="flex flex-wrap gap-1">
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
              className="min-h-10 rounded-lg border border-[var(--color-apple-hairline)] bg-white px-3 text-[13px] wght-560 text-[var(--color-apple-ink)] aria-pressed:border-[var(--color-apple-action)] aria-pressed:text-[var(--color-apple-action)]"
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
            <p className="mb-3 text-xs text-[var(--color-apple-muted)] print:hidden">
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
        <section
          className="rounded-[18px] border border-[var(--glass-border)] bg-[color-mix(in_srgb,var(--color-bg)_92%,transparent)] shadow-[var(--glass-shadow)] p-5 sm:p-7"
          aria-busy={loading}
        >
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
              <button
                type="button"
                onClick={requestCore}
                className="mt-4 min-h-11 rounded-full bg-[var(--color-apple-action)] px-4 text-sm wght-560 text-on-accent"
              >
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
    <article
      data-summary-view="core"
      className="arch-print-target rounded-[18px] border border-[var(--glass-border)] bg-[color-mix(in_srgb,var(--color-bg)_92%,transparent)] shadow-[var(--glass-shadow)] p-5 sm:p-7"
    >
      <p className="rounded-xl bg-[var(--color-apple-pearl)] px-4 py-3 text-[15px] wght-560 leading-relaxed">
        {core.overview}
      </p>
      {keyedItems(core.sections).map(({ item: section, key }) => (
        <section key={key} className="mt-6 border-b border-[var(--color-apple-hairline)] pb-5">
          <h2 className="text-[17px] wght-620 leading-snug break-keep">{section.title}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed">
            {keyedItems(section.points).map(({ item, key: pointKey }) => (
              <li key={pointKey}>{item}</li>
            ))}
          </ul>
          {section.details.length > 0 && (
            <div className="mt-3 rounded-lg border border-[var(--color-apple-hairline)] px-3 py-2.5">
              <p className="text-xs wght-620">공식·조건·주의할 점</p>
              <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed">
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
                    p.{page}
                  </span>
                ),
              )}
            </div>
          )}
        </section>
      ))}
      {core.review.length > 0 && (
        <section className="mt-5">
          <h2 className="text-[15px] wght-620">스스로 확인해 보기</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-relaxed">
            {keyedItems(core.review).map(({ item, key }) => (
              <li key={key}>{item}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-5">
        <WizardWatermark modelText={watermark} />
      </div>
      <div className="mt-2 flex justify-end print:hidden">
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
    <article
      data-summary-view="full"
      className="arch-print-target rounded-[18px] border border-[var(--glass-border)] bg-[color-mix(in_srgb,var(--color-bg)_92%,transparent)] shadow-[var(--glass-shadow)] p-5 sm:p-7"
    >
      {materialId && (
        <div className="mb-2 flex justify-end print:hidden">
          <FeedbackTriggerButton
            targetType="summary"
            targetId={materialId}
            generationId={generationId}
            label="이 요약 피드백"
          />
        </div>
      )}
      <p
        className="text-[15px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.022em" }}
      >
        {summary.leadSentence}
      </p>

      <SummaryCoverage coverage={summary.coverage} />
      <div className="mt-8 flex flex-col gap-6">
        {keyedItems(summary.blocks).map(({ item: block, key: contentKey0 }) => (
          <BlockRow key={contentKey0} block={block} onPageClick={onPageClick} />
        ))}
      </div>

      {summary.reviewSpots.length > 0 && (
        <div className="mt-10 rounded-[12px] bg-[var(--color-apple-pearl)] p-5 sm:p-6">
          <p className="text-[11px] wght-560 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
            복습 포인트
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {keyedItems(summary.reviewSpots).map(({ item: spot, key: contentKey1 }) => (
              <li key={contentKey1}>
                <p
                  className="text-[14px] wght-560 text-[var(--color-apple-ink)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  {spot.title}
                </p>
                <p
                  className="mt-1 text-[13px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
                  style={{ letterSpacing: "-0.022em" }}
                >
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
      <span className="text-xs text-[var(--color-apple-muted)]">p.{sourcePage}</span>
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
        <h2
          className="text-[20px] wght-620 text-[var(--color-apple-ink)] sm:text-[22px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {block.content}
        </h2>
        {chip}
      </div>
    );
  }
  if (block.type === "para") {
    return (
      <div>
        <p
          className="text-[15px] leading-[1.65] wght-450 text-[var(--color-apple-ink)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {block.content}
        </p>
        {chip && <div className="mt-2">{chip}</div>}
      </div>
    );
  }
  if (block.type === "bullets") {
    return (
      <div>
        <ul className="flex flex-col gap-2">
          {keyedItems(block.items).map(({ item, key: contentKey2 }) => (
            <li
              key={contentKey2}
              className="flex gap-2 text-[14.5px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--color-apple-muted)]" />
              <span>{item}</span>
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
      ? "bg-[color-mix(in_srgb,#e0445e_8%,transparent)] border-[color-mix(in_srgb,#e0445e_30%,transparent)]"
      : block.tone === "tip"
        ? "bg-[color-mix(in_srgb,#34c759_10%,transparent)] border-[color-mix(in_srgb,#34c759_35%,transparent)]"
        : "bg-[color-mix(in_srgb,#0066cc_7%,transparent)] border-[color-mix(in_srgb,#0066cc_25%,transparent)]";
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
    <div className={`rounded-[12px] border p-4 ${toneClass}`}>
      <p className={`mb-1 text-[12px] wght-620 ${toneText}`}>{toneLabel}</p>
      <p
        className="text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {block.content}
      </p>
      {chip && <div className="mt-2">{chip}</div>}
    </div>
  );
}
