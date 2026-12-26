import Link from "next/link";
import plain from "@/components/plain.module.css";
import type { MaterialListItem } from "@/lib/data/materials";

/**
 * 자료 상세 페이지 상단 — 같은 과목의 다른 자료들 가로 chip rail.
 *
 * 사용자 요청 (2026-05-30): 한 자료 보다가 같은 과목 다른 자료로 가려면 뒤로 → 다시 진입.
 * → 자료 페이지 위에 형제 자료 chip 가로로 쭉. 현재 자료는 검은 active.
 *
 * 톤:
 *  - chip pill (rounded-full)
 *  - 숫자 단서 (1, 2, 3 ...) + 문서 아이콘 + 제목 (truncate)
 *  - 현재 자료는 bg ink + 흰 글자
 *  - 가로 overflow scroll + scrollbar-hidden
 *  - 우측 "N / M 개 자료" 라벨
 */
export function MaterialTabs({
  courseLabel,
  materials,
  currentMaterialId,
}: {
  courseLabel: string;
  materials: MaterialListItem[];
  currentMaterialId: string;
}) {
  if (materials.length <= 1) return null;

  return (
    <nav aria-label="같은 과목 자료" className="fade-up fade-up-1 -mx-5 mt-3 sm:-mx-8 md:mx-0">
      <ul
        className="flex gap-2 overflow-x-auto scroll-pl-5 px-5 sm:scroll-pl-8 sm:px-8 md:scroll-pl-0 md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ scrollSnapType: "x proximity" }}
      >
        {materials.map((m) => {
          const isActive = m.id === currentMaterialId;
          return (
            <li key={m.id} className="shrink-0" style={{ scrollSnapAlign: "start" }}>
              <Link
                href={`/dashboard/study/${encodeURIComponent(courseLabel)}/${m.id}`}
                aria-current={isActive ? "page" : undefined}
                className={`${plain.chip} whitespace-nowrap`}
              >
                {m.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
