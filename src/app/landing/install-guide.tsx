"use client";

import { Check, Copy, ExternalLink, FileBox, Lock } from "lucide-react";
import { useState } from "react";
import styles from "./home.module.css";

export type GuideOs = "mac" | "windows";

const MAC_COMMAND = "curl -fsSL https://archcampus.kr/install-mac.sh | bash";
/** macOS 13 이후 시스템 설정의 개인정보 보호 및 보안 화면. 브라우저가 열기 전에 한 번 묻는다. */
const MAC_PRIVACY_PANE = "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension";

/**
 * 서명 전 설치 파일이 처음 한 번 막히는 과정을 그림으로 미리 보여 준다.
 * 실제 창을 단순화한 그림이라 글자는 화면과 조금 다를 수 있다.
 */
export function InstallGuide({ os, onChange }: { os: GuideOs; onChange: (os: GuideOs) => void }) {
  return (
    <div id="install-guide" className={styles.guide}>
      <div className={styles.guideHead}>
        <div>
          <h3 className={styles.guideTitle} tabIndex={-1}>
            처음 한 번만 이렇게 열어 주세요
          </h3>
          <p className={styles.guideLede}>
            아직 앱 서명 전이라, 처음 설치할 때 컴퓨터가 확인을 요청할 수 있어요. 보통 아래 순서대로
            하면 열리고, 학교·회사 PC는 정책 때문에 막힐 수 있어요. 그림은 실제 창을 단순화한
            거예요.
          </p>
        </div>
        <div className={styles.guideTabs} role="tablist" aria-label="운영체제 고르기">
          {(["mac", "windows"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={os === key}
              className={styles.guideTab}
              onClick={() => onChange(key)}
            >
              {key === "mac" ? "Mac" : "Windows"}
            </button>
          ))}
        </div>
      </div>
      {os === "mac" ? <MacSteps /> : <WindowsSteps />}
    </div>
  );
}

function MacSteps() {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <ol className={styles.guideSteps}>
        <li>
          <Figure>
            <div className={styles.mockFile}>
              <FileBox size={34} aria-hidden />
              <span>arch-campus-mac.pkg</span>
            </div>
          </Figure>
          <StepText no={1} title="받은 pkg 파일을 두 번 눌러요">
            다운로드 폴더나 브라우저 아래쪽에서 찾을 수 있어요
          </StepText>
        </li>
        <li>
          <Figure>
            <div className={styles.mockDialog}>
              <p className={styles.mockDialogTitle}>‘arch-campus-mac.pkg’을(를) 열 수 없습니다</p>
              <p className={styles.mockDialogBody}>Apple이 악성 코드를 확인할 수 없는 앱이에요</p>
              <div className={styles.mockButtons}>
                <span>휴지통으로 이동</span>
                <span data-hit>완료</span>
              </div>
            </div>
          </Figure>
          <StepText no={2} title="막혔다는 창이 뜨면 완료를 눌러요">
            휴지통으로 이동은 누르지 마세요. 서명 전 앱이라 뜨는 확인 창이에요
          </StepText>
        </li>
        <li>
          <Figure>
            <div className={styles.mockSettings}>
              <p className={styles.mockSettingsHead}>개인정보 보호 및 보안</p>
              <p className={styles.mockSettingsRow}>
                ‘arch-campus-mac.pkg’이(가) 차단되었습니다
                <span data-hit>그래도 열기</span>
              </p>
            </div>
          </Figure>
          <StepText no={3} title="개인정보 보호 및 보안에서 그래도 열기">
            시스템 설정을 열고 맨 아래까지 내리면 보여요
          </StepText>
          <a href={MAC_PRIVACY_PANE} className={styles.guideAction}>
            <ExternalLink size={15} aria-hidden />
            설정 바로 열기
          </a>
        </li>
        <li>
          <Figure>
            <div className={styles.mockDialog}>
              <Lock size={22} aria-hidden className={styles.mockLock} />
              <p className={styles.mockDialogBody}>설치하려면 암호를 입력하세요</p>
              <span className={styles.mockField} />
              <div className={styles.mockButtons}>
                <span>취소</span>
                <span data-hit>확인</span>
              </div>
            </div>
          </Figure>
          <StepText no={4} title="Mac 암호를 넣으면 설치가 끝나요">
            설치가 끝나면 arch-campus가 저절로 열리고 설정 도우미가 이어서 안내해요
          </StepText>
        </li>
      </ol>
      <div className={styles.guideAdvanced}>
        <p>터미널이 익숙하다면 한 줄 명령으로 설치할 수도 있어요</p>
        <div className={styles.guideCode}>
          <code>{MAC_COMMAND}</code>
          <button
            type="button"
            aria-label={copied ? "복사했어요" : "설치 명령 복사"}
            onClick={async () => {
              await navigator.clipboard?.writeText(MAC_COMMAND).catch(() => {});
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
          </button>
        </div>
      </div>
    </>
  );
}

function WindowsSteps() {
  return (
    <ol className={styles.guideSteps}>
      <li>
        <Figure>
          <div className={styles.mockFile}>
            <FileBox size={34} aria-hidden />
            <span>arch-campus-windows-x64.exe</span>
          </div>
        </Figure>
        <StepText no={1} title="받은 exe 파일을 실행해요">
          브라우저 다운로드 목록에서 바로 열어도 돼요
        </StepText>
      </li>
      <li>
        <Figure>
          <div className={styles.mockSmart}>
            <p className={styles.mockSmartTitle}>Windows의 PC 보호</p>
            <p className={styles.mockSmartBody}>인식할 수 없는 앱의 시작을 막았어요</p>
            <span data-hit className={styles.mockLink}>
              추가 정보
            </span>
          </div>
        </Figure>
        <StepText no={2} title="파란 창이 뜨면 추가 정보를 눌러요">
          창 가운데 글자 아래쪽에 있는 작은 링크예요
        </StepText>
      </li>
      <li>
        <Figure>
          <div className={styles.mockSmart}>
            <p className={styles.mockSmartTitle}>Windows의 PC 보호</p>
            <p className={styles.mockSmartBody}>앱: arch-campus-windows-x64.exe</p>
            <div className={styles.mockButtons} data-win>
              <span data-hit>실행</span>
              <span>실행 안 함</span>
            </div>
          </div>
        </Figure>
        <StepText no={3} title="실행을 눌러요">
          설치가 진행되고 바탕화면과 시작 메뉴에 arch-campus가 생겨요
        </StepText>
      </li>
    </ol>
  );
}

function Figure({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.guideFigure} aria-hidden>
      {children}
    </div>
  );
}

function StepText({
  no,
  title,
  children,
}: {
  no: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.guideText}>
      <p className={styles.guideStepTitle}>
        <span>{no}</span>
        {title}
      </p>
      <p className={styles.guideStepBody}>{children}</p>
    </div>
  );
}
