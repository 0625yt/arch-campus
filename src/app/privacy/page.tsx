import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import {
  OPERATOR_NAME,
  orPending,
  PRIVACY_CONTACT_EMAIL,
  PRIVACY_EFFECTIVE_DATE,
  PRIVACY_OFFICER_NAME,
} from "@/lib/legal";

export const metadata = { title: "개인정보처리방침" };

const PROCESSORS = [
  [
    "Anthropic PBC",
    "미국",
    "AI 기능에 넣거나 고른 내용(자료 본문, 질문·채팅, 일정 문장, 과제 내용, 답안과 채점 기준, 받아쓰기·노트)과 답변에 필요한 과목명·다가오는 일정·최근 학습 기록, 의견 보내기 내용(운영자가 분류할 때)",
    "요약·문제 생성·질문 답변 등 AI 분석",
  ],
  [
    "Google LLC (Gemini API)",
    "미국",
    "위와 같은 AI 입력과 맥락 정보, 강의 녹음",
    "AI 분석, 받아쓰기",
  ],
  [
    "Supabase Inc.",
    "대한민국(서울 리전)",
    "계정 정보와 서비스 데이터 전체",
    "데이터베이스·파일 저장, 로그인",
  ],
  [
    "Vercel Inc.",
    "미국 (서비스 실행은 서울 리전)",
    "요청 처리 중의 데이터, 접속 기록",
    "웹 서비스 운영",
  ],
  ["Upstash Inc.", "미국", "사용자 식별값, 요청 횟수 통계", "과도한 요청 차단"],
  [
    "Render Services Inc.",
    "싱가포르",
    "변환을 요청한 HWP 파일과 파일 이름",
    "HWP 파일 변환(변환 후 삭제)",
  ],
  [
    "브라우저 제공 업체(Google·Apple 등)",
    "브라우저에 따라 국외",
    "녹음 중 음성(실시간 자막을 켠 경우), 일정을 말로 입력할 때의 음성",
    "브라우저 내장 음성 인식으로 자막·글자 변환",
  ],
  [
    "Google·Apple·Mozilla·Microsoft의 웹 푸시",
    "미국",
    "알림 구독 주소, 알림 문구",
    "알림 전달(알림을 켠 경우만)",
  ],
] as const;

const RETENTION = [
  ["계정 정보, 올린 자료, 일정·학습 기록", "계정 삭제 시 즉시 파기"],
  [
    "강의 녹음 원본",
    "받아쓰기를 마치면 바로 삭제. 처리에 실패하면 다시 시도할 수 있게 마지막 시도부터 최대 1일 보관하고, 서버가 10분마다 기간이 지난 녹음을 지움. 받아쓰기를 위해 Google에 보낸 사본은 처리 후 지우며, 지우지 못하면 Google이 48시간 안에 자동 삭제",
  ],
  [
    "보안 기록(사용자 식별값, IP, 브라우저 정보, 활동 종류, 파일 이름)",
    "1년 보관 후 파기 (개인정보의 안전성 확보조치 기준). 계정을 삭제해도 남은 기간 동안 보관",
  ],
  [
    "서비스 운영 업체(Vercel·Supabase)의 접속·오류 기록",
    "각 업체 정책에 따른 기간 동안 보관 후 자동 삭제",
  ],
  ["약관·개인정보 동의 기록", "계정이 있는 동안 보관, 계정 삭제 시 파기"],
] as const;

export default function PrivacyPage() {
  const contact = orPending(PRIVACY_CONTACT_EMAIL);
  return (
    <main className="min-h-screen bg-white px-5 py-8 text-[var(--color-apple-ink)] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[760px]">
        <Header title="개인정보처리방침" />

        <p className="mt-8 text-[14px] leading-[1.8] wght-450 text-[var(--color-apple-muted)]">
          arch(운영자: {orPending(OPERATOR_NAME)}, 이하 &ldquo;서비스&rdquo;)는 개인정보 보호법 등
          관련 법령을 지키며, 이용자의 개인정보를 아래와 같이 처리합니다.
        </p>

        <section className="mt-8 space-y-8 text-[14px] leading-[1.8] wght-450 text-[var(--color-apple-muted)]">
          <PolicyBlock title="1. 처리하는 개인정보">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                가입할 때(필수): 이메일, 비밀번호(암호화 저장). Google로 가입하면 Google 계정
                식별자와 이메일
              </li>
              <li>첫 설정에서: 표시 이름, 학교, 학과, 학년, 학기</li>
              <li>
                서비스를 쓰면서 직접 입력하거나 올린 것: 학습 자료(PDF·문서·이미지), 강의 녹음과
                받아쓰기, 일정, 문제·요약·질문 기록, 과제 작업 내용, 알림 구독 정보
              </li>
              <li>자동으로 생기는 것: 접속 IP, 브라우저 정보, 접속·이용 기록, 오류 기록</li>
            </ul>
            <p className="mt-2">
              민감정보와 고유식별정보(주민등록번호 등)는 받지 않습니다. 올린 자료에 다른 사람의
              정보가 들어 있다면 올리기 전에 지워 주세요.
            </p>
          </PolicyBlock>

          <PolicyBlock title="2. 처리 목적">
            회원 확인과 로그인, 자료 분석·요약·문제 생성 등 학습 기능 제공, 일정 정리, 복습 알림,
            부정 이용 방지와 보안, 오류 분석과 서비스 개선에 씁니다. 광고 목적으로는 쓰지 않으며,
            이용자 자료를 AI 모델 학습에 쓰지 않습니다.
          </PolicyBlock>

          <PolicyBlock title="3. 보유 기간과 파기">
            <Table head={["항목", "보유 기간"]} rows={RETENTION} />
            <p className="mt-2">
              보유 기간이 끝나거나 계정을 삭제하면 전자 파일은 복구할 수 없는 방법으로 지웁니다.
              다른 법령이 보관을 요구하는 정보는 그 기간 동안 따로 보관합니다.
            </p>
          </PolicyBlock>

          <PolicyBlock title="4. 제3자 제공">
            이용자의 개인정보를 제3자에게 제공하지 않습니다. 법령에 근거가 있거나 수사기관이 적법한
            절차로 요구하는 경우는 예외입니다. 개인정보를 판매하지 않습니다.
          </PolicyBlock>

          <PolicyBlock title="5. 처리 위탁과 국외 이전">
            <p>
              서비스 제공을 위해 아래 업체에 처리를 맡기며, 일부는 국외에 있습니다. 정보는 서비스를
              이용하는 시점에 암호화된 네트워크로 전송됩니다. 수탁 업체의 보유 기간은 위탁 목적을
              이룰 때까지이며, 각 업체의 정책에 따라 남용 감시용 기록이 일정 기간 남을 수 있습니다.
            </p>
            <Table head={["업체", "국가", "이전 항목", "목적"]} rows={PROCESSORS} />
            <p className="mt-2">
              AI 기능을 쓰지 않으면 Anthropic·Google로는 정보가 가지 않습니다(직접 보낸 의견은
              운영자가 AI로 분류할 수 있습니다). 다만 저장·운영 업체(Vercel, Upstash)로의 이전은
              서비스를 쓰는 데 필요해 막을 수 없습니다. 국외 이전을 원하지 않으면 계정을 삭제할 수
              있습니다. AI 분석은 서비스의 핵심 기능이라 이전 없이 제공하기 어렵습니다.
            </p>
          </PolicyBlock>

          <PolicyBlock title="6. 이용자의 권리와 행사 방법">
            이용자는 언제든 개인정보의 열람, 정정, 삭제, 처리 정지, 동의 철회, 다른 곳으로 옮기기를
            요구할 수 있습니다. 설정에서 정보를 고치고, 자료를 내려받고, 계정을 삭제할 수 있습니다.
            그 밖의 요구는 {contact}로 보내 주시면 10일 안에 처리 결과를 알려 드립니다. 대리인을
            통해서도 요구할 수 있습니다.
          </PolicyBlock>

          <PolicyBlock title="7. AI 사용과 자동화된 처리">
            서비스는 생성형 AI로 자료를 요약하고, 문제를 만들고, 답을 채점합니다. AI 결과는 학습을
            돕는 참고 자료이며 틀릴 수 있습니다. 이용자에게 법적 효과나 중대한 영향을 주는 결정을
            AI만으로 내리지 않습니다. AI 처리에 대해 설명을 요구하거나 이의를 제기할 수 있습니다.
          </PolicyBlock>

          <PolicyBlock title="8. 안전성 확보 조치">
            전송 구간 암호화(HTTPS), 비밀번호 암호화 저장, 본인 데이터만 볼 수 있는 접근 통제,
            관리자 2단계 인증, 관리자 원본 열람 기록, 접속 기록 보관을 적용합니다. 시간표·과제 검토
            등 일부 기능은 AI로 보내기 전에 학번·연락처를 자동으로 가리지만, 채팅·질문 입력과 올린
            파일, 녹음에는 자동 가림이 적용되지 않습니다. 다른 사람의 개인정보는 넣지 마세요.
          </PolicyBlock>

          <PolicyBlock title="9. 쿠키와 기기 저장소">
            로그인 상태를 유지하는 데 필요한 쿠키만 씁니다. 광고·분석용 쿠키는 쓰지 않습니다.
            브라우저 설정에서 쿠키를 막으면 로그인이 유지되지 않습니다. 녹음한 음성은 끊김에
            대비하고 다시 듣기를 할 수 있도록 이 기기의 브라우저 저장소에 남고, 과제 초안과 직접
            고친 글도 이 기기에 저장됩니다. 설정에서 &ldquo;인터넷 없이 공부하기&rdquo;를 켠
            기기에는 그 기기에서 연 요약과 문제가 저장되며, 원본 파일·녹음·AI 질문 기록은 저장하지
            않습니다. 저장한 요약과 문제는 로그아웃하거나, 같은 기기에서 다른 계정으로 로그인하거나,
            30일 동안 열지 않거나, 기능을 끄면 지워집니다. 과제 초안과 직접 고친 글은 로그아웃해도
            그 계정에서만 보이도록 남고, 설정에서 지우거나 그 기기에서 계정을 삭제하면 지워집니다.
            녹음한 음성과 다른 기기에 남은 정보는 계정을 삭제해도 지워지지 않으니, 공용 기기라면
            브라우저의 사이트 데이터를 지워 주세요.
          </PolicyBlock>

          <PolicyBlock title="10. 만 14세 미만">
            만 14세 미만은 가입할 수 없습니다. 이메일 가입은 가입 화면에서, Google 가입은 계정이
            만들어진 뒤 서비스를 쓰기 전에 만 14세 이상임을 본인이 확인합니다. 신고나 문의로 만 14세
            미만임이 확인되면 계정과 정보를 지웁니다.
          </PolicyBlock>

          <PolicyBlock title="11. 개인정보 보호책임자">
            보호책임자: {orPending(PRIVACY_OFFICER_NAME)} · 연락처: {contact}
            <br />
            개인정보와 관련한 문의, 불만, 피해 구제는 보호책임자에게 연락해 주세요.
          </PolicyBlock>

          <PolicyBlock title="12. 권익 침해 구제">
            개인정보분쟁조정위원회(1833-6972, kopico.go.kr), 개인정보침해신고센터(118,
            privacy.kisa.or.kr), 대검찰청(1301), 경찰청(182)에 도움을 요청할 수 있습니다.
          </PolicyBlock>

          <PolicyBlock title="13. 해외 이용자">
            유럽연합(GDPR)이나 미국 캘리포니아(CCPA) 등 해외 이용자도 6번의 방법으로 같은 권리를
            행사할 수 있습니다. 처리의 법적 근거는 서비스 제공 계약의 이행과 이용자의 동의입니다.
            감독기관에 민원을 낼 수도 있습니다.
          </PolicyBlock>

          <PolicyBlock title="14. 변경">
            이 방침은 {PRIVACY_EFFECTIVE_DATE}부터 시행합니다. 내용이 바뀌면 시행 7일 전(이용자에게
            불리하면 30일 전)에 서비스 안에서 알립니다. 이전 버전: 2026년 5월 27일.
          </PolicyBlock>
        </section>
      </div>
    </main>
  );
}

function Header({ title }: { title: string }) {
  return (
    <header>
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-[13px] wght-620 text-[var(--color-apple-muted)] transition-colors hover:text-[var(--color-apple-ink)]"
      >
        <BrandMark size={26} monochrome className="text-accent" />
        arch
      </Link>
      <h1 className="mt-12 text-[38px] leading-[1.06] wght-760 tracking-[-0.045em] sm:text-[52px]">
        {title}
      </h1>
      <p className="mt-4 text-[13px] wght-450 text-[var(--color-apple-muted)]">
        시행일: {PRIVACY_EFFECTIVE_DATE}
      </p>
    </header>
  );
}

function PolicyBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="border-t border-[var(--color-apple-hairline-soft)] pt-5">
      <h2 className="text-[17px] wght-700 text-[var(--color-apple-ink)]">{title}</h2>
      <div className="mt-2">{children}</div>
    </article>
  );
}

function Table({ head, rows }: { head: readonly string[]; rows: readonly (readonly string[])[] }) {
  return (
    <div className="mt-3 text-[13px]">
      {/* Phones: stacked label/value blocks, so no legal text is cut off sideways. */}
      <ul className="sm:hidden">
        {rows.map((row) => (
          <li key={row[0]} className="border-b border-[var(--color-apple-hairline-soft)] py-3">
            <dl className="space-y-1.5">
              {row.map((cell, i) => (
                <div key={head[i]}>
                  <dt className="wght-620 text-[var(--color-apple-ink)]">{head[i]}</dt>
                  <dd className="break-words">{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <table className="hidden w-full border-collapse text-left sm:table">
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-b border-[var(--color-apple-hairline)] py-2 pr-3 wght-620 text-[var(--color-apple-ink)]"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, i) => (
                <td
                  key={`${row[0]}-${head[i]}`}
                  className="border-b border-[var(--color-apple-hairline-soft)] py-2 pr-3 align-top"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
