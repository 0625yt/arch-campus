import type { LectureRecordingView } from "@/lib/data/lecture-recordings";

const SPOKEN = [
  "지난 시간에 스택까지 했고 오늘은 큐를 보겠습니다.",
  "큐는 먼저 들어온 데이터가 먼저 나가는 구조예요.",
  "배열로 만들면 앞쪽 칸이 비는 문제가 생기는데, 그래서 원형 큐를 씁니다.",
  "가득 찬 상태와 빈 상태를 어떻게 구분하는지가 중요해요. 시험에 꼭 나옵니다.",
  "한 칸을 비워 두거나, 개수를 따로 세는 방법이 있어요.",
  "프린터 대기열을 떠올리면 쉽습니다.",
];

/** A two-minute lecture for design checks and E2E; no real class audio. */
export function demoLecture(processing = false): LectureRecordingView {
  const transcript = Array.from({ length: 24 }, (_, i) => ({
    start: i * 5,
    text: SPOKEN[i % SPOKEN.length],
  }));
  return {
    id: "preview-lecture",
    courseId: "preview-structures",
    title: "자료구조 12월 21일 강의",
    source: "upload",
    recordedAt: "2026-12-21T00:00:00Z",
    durationSeconds: 120,
    status: processing ? "processing" : "ready",
    stage: processing ? "transcribing" : null,
    errorMessage: null,
    hasServerAudio: false,
    headline: null,
    mimeType: "audio/wav",
    bookmarks: [{ at: 42, kind: "important", note: "" }],
    transcript: processing ? [] : transcript,
    linkedMaterialIds: [],
    notes: processing
      ? null
      : {
          summary: [
            "큐는 먼저 들어온 데이터가 먼저 나가는 구조다.",
            "배열로 만든 큐는 앞쪽 칸이 비어서 원형 큐로 해결한다.",
            "가득 찬 상태와 빈 상태를 구분하는 방법 두 가지를 비교했다.",
          ],
          keyConcepts: [
            { term: "원형 큐", explanation: "배열의 끝과 처음을 이어 쓰는 큐", at: 10 },
          ],
          sections: [
            {
              start: 0,
              title: "큐의 기본",
              summary: "스택과 비교하며 큐의 순서를 설명했다.",
              materialRefs: [],
              coverage: "not-in-material",
            },
          ],
          emphasis: [
            {
              at: 75,
              point: "가득 찬 상태와 빈 상태를 구분하는 방법",
              quote: "가득 찬 상태와 빈 상태를 어떻게 구분하는지가 중요해요.",
              reason: "exam",
            },
          ],
          beyondMaterial: [],
          reviewQuestions: [{ question: "원형 큐가 필요한 까닭은?", at: 10 }],
          materials: [],
          droppedItems: 0,
          generatedAt: "2026-12-21T02:00:00Z",
        },
  };
}
