/**
 * 랜딩의 가격·시간 문구를 한곳에서 바꾸기 위한 값.
 * 가격은 src/lib/plans.ts가 한 곳에서 정한다. 여기서는 가장 싼 유료 가격(플러스, AI 구독 할인)을 쓴다.
 * 시간은 실측이 아닌 예상치라 화면에도 계산 기준을 같이 보여 준다.
 */
import { formatWon, PLANS } from "@/lib/plans";

const cheapestPaid = Math.min(...PLANS.filter((p) => p.byoMonth > 0).map((p) => p.byoMonth));
export const PRICE_LABEL = `월 ${formatWon(cheapestPaid)}`;
const plus = PLANS.find((p) => p.id === "plus");
/** Plus with arch's AI, for the line under the starting price. */
export const PLUS_ARCH_LABEL = `월 ${formatWon(plus?.month ?? 0)}`;

export const ESTIMATE_BASIS =
  "과목 5개, 15주, 시험과 과제 6번인 한 학기 기준 예상치예요. 실제로 잰 값은 아니고 사람마다 달라요.";

/** 한 학기 동안 반복되는 학기 관리 일. 시간 단위는 시간(h). */
export const CHORES = [
  {
    tone: "blue",
    task: "시간표와 강의계획서 날짜를 캘린더에 옮겨 적기",
    manual: "학기 초 2시간",
    arch: "사진과 PDF를 올리고 확인만",
    manualHours: 2,
    archHours: 0.2,
  },
  {
    tone: "green",
    task: "새 채팅을 열 때마다 강의자료를 다시 올리고 설명하기",
    manual: "매주 30분",
    arch: "과목별로 쌓여서 한 번만",
    manualHours: 7.5,
    archHours: 1,
  },
  {
    tone: "orange",
    task: "시험 범위와 과제 조건을 공지에서 다시 찾아 읽기",
    manual: "시험과 과제 6번, 1시간씩",
    arch: "공지를 넣으면 조건표로",
    manualHours: 6,
    archHours: 1,
  },
  {
    tone: "pink",
    task: "복습할 문제를 만들고 언제 볼지 챙기기",
    manual: "매주 1시간",
    arch: "잊을 때쯤 복습 카드가 먼저",
    manualHours: 15,
    archHours: 3,
  },
] as const;

const total = (key: "manualHours" | "archHours") =>
  CHORES.reduce((sum, chore) => sum + chore[key], 0);

export const MANUAL_HOURS = Math.round(total("manualHours"));
export const ARCH_HOURS = Math.round(total("archHours"));
export const SAVED_HOURS = MANUAL_HOURS - ARCH_HOURS;
