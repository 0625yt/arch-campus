import type { LectureRecordingSummary, LectureRecordingView } from "@/lib/data/lecture-recordings";

const SPOKEN = [
  "자, 지난 시간에 스택까지 했고 오늘은 큐를 보겠습니다.",
  "스택은 나중에 넣은 게 먼저 나왔죠. 큐는 반대예요. 먼저 들어온 게 먼저 나갑니다.",
  "카페에서 줄 서는 걸 떠올리면 됩니다. 먼저 온 사람이 먼저 받아 가잖아요.",
  "넣는 쪽을 rear, 빼는 쪽을 front라고 부릅니다.",
  "그럼 이걸 배열로 만들어 볼게요.",
  "넣을 때마다 rear를 한 칸씩 뒤로, 뺄 때마다 front를 한 칸씩 뒤로 보냅니다.",
  "그런데 이렇게 하면 문제가 하나 생겨요.",
  "앞쪽 칸이 비었는데도 rear가 끝에 닿아서 더 넣을 수가 없습니다.",
  "그래서 배열의 끝과 처음을 이어 붙입니다. 이게 원형 큐예요.",
  "나머지 연산을 쓰면 끝에 닿았을 때 다시 0번으로 돌아갑니다.",
  "여기서 가득 찬 상태와 빈 상태를 어떻게 구분하는지가 중요해요. 시험에 꼭 나옵니다.",
  "둘 다 front와 rear가 같아지거든요.",
  "한 칸을 일부러 비워 두는 방법이 있고, 개수를 따로 세는 방법이 있어요.",
  "교재는 한 칸을 비우는 쪽으로 설명합니다.",
  "프린터 대기열도 큐예요. 먼저 누른 문서가 먼저 나오죠.",
  "운영체제가 프로세스 순서를 정할 때도 큐를 씁니다.",
];
const STEP = 12;
const MINUTES = 48;

/** A made-up 48-minute lecture for design checks and E2E; no real class audio. */
export function demoLecture(step: "processing" | "organizing" | null = null): LectureRecordingView {
  const processing = step !== null;
  const transcript = Array.from({ length: (MINUTES * 60) / STEP }, (_, i) => ({
    start: i * STEP,
    text: SPOKEN[i % SPOKEN.length],
  }));
  return {
    id: "preview-lecture",
    courseId: "preview-structures",
    title: "자료구조 12월 21일 강의",
    source: "record",
    recordedAt: "2026-12-21T00:00:00Z",
    durationSeconds: MINUTES * 60,
    status: processing ? "processing" : "ready",
    stage: step === "processing" ? "transcribing" : step === "organizing" ? "organizing" : null,
    errorMessage: null,
    hasServerAudio: false,
    headline: null,
    examPoints: [],
    materialId: "preview-lecture-material",
    mimeType: "audio/wav",
    bookmarks: [
      { at: 1262, kind: "memo", note: "나머지 연산 다시 보기" },
      { at: 1940, kind: "important", note: "이해가 안 된 부분" },
    ],
    transcript: step === "processing" ? [] : transcript,
    linkedMaterialIds: [],
    notes: processing
      ? null
      : {
          summary: [
            "큐는 먼저 들어온 데이터가 먼저 나가는 구조다.",
            "배열로 만든 큐는 앞쪽 칸이 비어도 쓸 수 없어서 원형 큐로 해결한다.",
            "원형 큐는 한 칸을 비우거나 개수를 세어 가득 참과 비어 있음을 구분한다.",
          ],
          keyConcepts: [
            { term: "front와 rear", explanation: "빼는 쪽과 넣는 쪽을 가리키는 위치", at: 36 },
            { term: "원형 큐", explanation: "배열의 끝과 처음을 이어 쓰는 큐", at: 96 },
          ],
          sections: [
            {
              start: 0,
              title: "스택과 큐의 차이",
              summary: "줄 서기에 빗대어 큐의 순서를 설명했다.",
              materialRefs: [{ material: "M1", page: 4 }],
              coverage: "in-material",
            },
            {
              start: 612,
              title: "배열로 만든 큐의 문제",
              summary: "앞쪽 칸이 비어도 rear가 끝에 닿으면 더 넣지 못한다.",
              materialRefs: [{ material: "M1", page: 11 }],
              coverage: "in-material",
            },
            {
              start: 1488,
              title: "원형 큐와 상태 구분",
              summary: "가득 찬 상태와 빈 상태를 구분하는 두 방법을 비교했다.",
              materialRefs: [],
              coverage: "not-in-material",
            },
          ],
          emphasis: [
            {
              at: 312,
              point: "가득 찬 상태와 빈 상태를 구분하는 방법",
              quote:
                "여기서 가득 찬 상태와 빈 상태를 어떻게 구분하는지가 중요해요. 시험에 꼭 나옵니다.",
              reason: "exam",
            },
            {
              at: 864,
              point: "앞쪽 칸이 비어도 더 넣을 수 없는 까닭",
              quote: "앞쪽 칸이 비었는데도 rear가 끝에 닿아서 더 넣을 수가 없습니다.",
              reason: "repeated",
            },
          ],
          beyondMaterial: [
            {
              at: 948,
              point: "운영체제도 프로세스 순서를 정할 때 큐를 쓴다",
              quote: "운영체제가 프로세스 순서를 정할 때도 큐를 씁니다.",
            },
          ],
          reviewQuestions: [
            { question: "배열로 만든 큐는 왜 앞쪽 칸이 비어도 더 넣을 수 없을까?", at: 276 },
            { question: "원형 큐에서 가득 찬 상태를 알아내는 두 가지 방법은?", at: 312 },
            { question: "스택과 큐에서 데이터가 나오는 순서는 어떻게 다를까?", at: 12 },
          ],
          announcements: [
            {
              at: 1476,
              quote: "다음 주 월요일에 여기까지로 퀴즈를 볼게요.",
              kind: "exam",
              title: "큐 단원 퀴즈",
              date: "2026-12-28",
              time: "10:30",
              detail: "공학관 302호, 큐와 원형 큐까지",
            },
            {
              at: 2856,
              quote: "원형 큐 구현 과제는 다음에 날짜를 알려 줄게요.",
              kind: "assignment",
              title: "원형 큐 구현 과제",
              date: "",
              time: "",
              detail: "",
            },
          ],
          materials: [{ key: "M1", id: "preview-material", title: "03. 스택과 큐", pageCount: 28 }],
          droppedItems: 0,
          generatedAt: "2026-12-21T02:00:00Z",
        },
  };
}

/** Four made-up weeks for the lecture list. */
export function demoLectureList(): LectureRecordingSummary[] {
  const weeks = [
    [
      "2026-12-21",
      "큐는 먼저 들어온 데이터가 먼저 나가는 구조다.",
      "가득 찬 상태와 빈 상태를 구분하는 방법",
      "어떻게 구분하는지가 중요해요. 시험에 꼭 나옵니다.",
    ],
    [
      "2026-12-14",
      "스택은 나중에 넣은 데이터가 먼저 나오고, 괄호 검사에 쓴다.",
      "후위 표기식을 스택으로 계산하는 순서",
      "이 계산 과정은 시험에 그대로 낼 거예요.",
    ],
    [
      "2026-11-30",
      "연결 리스트는 넣고 빼기가 쉽지만 원하는 자리를 바로 찾을 수 없다.",
      "배열과 연결 리스트의 시간 복잡도 비교",
      "표로 비교하는 문제, 시험에 자주 냅니다.",
    ],
    [
      "2026-11-23",
      "시간 복잡도는 입력이 커질 때 걸리는 시간이 늘어나는 정도다.",
      "반복문 두 개가 겹치면 왜 n제곱인지",
      "이유를 쓰라고 시험에 낼게요.",
    ],
  ];
  return weeks.map(([date, headline, point, quote], i) => ({
    id: `preview-lecture-${i}`,
    courseId: "preview-structures",
    title: `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 강의`,
    source: "upload",
    recordedAt: `${date}T00:00:00Z`,
    durationSeconds: 48 * 60,
    status: "ready",
    stage: null,
    errorMessage: null,
    hasServerAudio: false,
    headline,
    examPoints: [{ at: 312 + i * 200, point, quote }],
  }));
}
