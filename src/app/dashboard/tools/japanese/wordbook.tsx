"use client";

import { ArrowRight, Volume2 } from "lucide-react";
import { useState } from "react";
import { chapters } from "@/lib/japanese/curriculum";
import { searchWordbook, type WordbookEntry } from "@/lib/japanese/wordbook";
import type { Speak } from "./audio";
import s from "./studio.module.css";

export function Wordbook({
  speak,
  selectWeek,
}: {
  speak: Speak;
  selectWeek: (week: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [chapter, setChapter] = useState<number | "all">("all");
  const [kind, setKind] = useState<WordbookEntry["kind"] | "all">("all");
  const [limit, setLimit] = useState(20);
  const entries = searchWordbook(query, chapter, kind);
  return (
    <section className={s.card} aria-labelledby="jp-wordbook">
      <p className={s.eyebrow}>FIND IT IN CONTEXT</p>
      <h2 id="jp-wordbook">캠퍼스 어휘집</h2>
      <p>
        일본어 표기, 가나 읽는 법, 한국어 뜻으로 찾아보세요. 배운 장면을 열면 단어가 쓰이는 문맥도
        확인할 수 있어요.
      </p>
      <div className={s.wordbookFilters}>
        <label className={s.weekSelect}>
          단어·표현 검색
          <input
            type="search"
            placeholder="예: 도서관, としょかん"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(20);
            }}
          />
        </label>
        <label className={s.weekSelect}>
          학습 단계
          <select
            value={chapter}
            onChange={(event) => {
              setChapter(event.target.value === "all" ? "all" : Number(event.target.value));
              setLimit(20);
            }}
          >
            <option value="all">전체 단계</option>
            {chapters.map((item, index) => (
              <option key={item.title} value={index}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label className={s.weekSelect}>
          어휘 유형
          <select
            value={kind}
            onChange={(event) => {
              const value = event.target.value;
              setKind(value === "단어" || value === "표현" ? value : "all");
              setLimit(20);
            }}
          >
            <option value="all">전체 어휘</option>
            <option value="단어">단어</option>
            <option value="표현">표현</option>
          </select>
        </label>
      </div>
      <p className={s.small} role="status">
        {entries.length
          ? `${entries.length}개 어휘`
          : "찾는 어휘가 없어요. 검색어 또는 필터를 바꿔 보세요."}
      </p>
      <ul className={s.wordbookList}>
        {entries.slice(0, limit).map((entry) => (
          <li key={entry.id} className={s.featureLine}>
            <div>
              <p className={s.eyebrow}>
                {entry.kind} · {entry.week}주
              </p>
              <p lang="ja">{entry.japanese}</p>
              {entry.reading && (
                <p lang="ja" className={s.reading}>
                  {entry.reading}
                </p>
              )}
              <p>{entry.korean}</p>
              {entry.note && <p className={s.small}>{entry.note}</p>}
              <button type="button" className={s.secondary} onClick={() => selectWeek(entry.week)}>
                {entry.week}주 장면 열기 <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className={s.audio}
              aria-label={`${entry.japanese} 듣기`}
              onClick={() => speak([entry.reading ?? entry.japanese])}
            >
              <Volume2 size={17} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {entries.length > limit && (
        <button type="button" className={s.primary} onClick={() => setLimit(limit + 20)}>
          어휘 더 보기
        </button>
      )}
    </section>
  );
}
