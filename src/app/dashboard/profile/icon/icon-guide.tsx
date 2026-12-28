"use client";

import { useState } from "react";
import styles from "./icon.module.css";

export type IconDevice = "ios" | "android" | "pc";

const GUIDES: Record<IconDevice, { name: string; steps: string[]; note: string }> = {
  ios: {
    name: "아이폰",
    steps: [
      "홈 화면에 arch가 이미 있으면 먼저 지워요.",
      "Safari에서 archcampus.kr에 로그인해요.",
      "공유 버튼을 누르고 홈 화면에 추가를 골라요.",
    ],
    note: "아이폰은 한번 추가한 아이콘을 바꿔 주지 않아요. 몽글이를 새로 꾸미면 지우고 다시 추가해 주세요. 자료와 일정은 계정에 있어서 지워지지 않고, 다시 로그인하면 돼요.",
  },
  android: {
    name: "안드로이드",
    steps: [
      "Chrome으로 이 화면을 열어요.",
      "오른쪽 위 메뉴에서 홈 화면에 추가를 골라요.",
      "이미 설치했다면 arch를 열어 두세요. 메뉴에 앱 업데이트가 보이면 눌러요.",
    ],
    note: "새로 꾸민 몽글이가 아이콘에 보이기까지 하루쯤 걸릴 수 있어요. 바로 바꾸려면 지우고 다시 추가해 주세요.",
  },
  pc: {
    name: "컴퓨터",
    steps: [
      "Chrome이나 Edge로 이 화면을 열어요.",
      "주소창 오른쪽의 설치 버튼을 눌러요.",
      "이미 설치했다면 지우고 다시 설치해요.",
    ],
    note: "Windows와 Mac용으로 따로 받은 arch 앱의 아이콘은 아직 바꿀 수 없어요.",
  },
};

export function IconGuide({ device }: { device: IconDevice }) {
  const [picked, setPicked] = useState(device);
  const guide = GUIDES[picked];
  return (
    <section className={styles.guide} aria-label="아이콘 바꾸는 방법">
      <fieldset className={styles.devices}>
        <legend className="sr-only">기기</legend>
        {(Object.keys(GUIDES) as IconDevice[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === picked}
            onClick={() => setPicked(key)}
          >
            {GUIDES[key].name}
          </button>
        ))}
      </fieldset>
      <ol className={styles.steps}>
        {guide.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className={styles.note}>{guide.note}</p>
    </section>
  );
}
