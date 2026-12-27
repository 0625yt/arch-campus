import type { SubjectArea } from "@/lib/subject-detector";

/**
 * Synthetic lecture notes for the exam-paper quality harness, one per subject family.
 * Written for this harness; no student data. Each is dense enough for 10 blanks.
 */
export interface ExamPaperSource {
  key: string;
  title: string;
  subject: SubjectArea;
  text: string;
}

export const EXAM_PAPER_SOURCES: ExamPaperSource[] = [
  {
    key: "discrete",
    title: "이산수학 9~10장 그래프·점화식",
    subject: "math",
    text: `9장 그래프 알고리즘

9.1 최단 경로(Dijkstra)
가중치가 음이 아닌 그래프에서 출발 정점 s로부터 모든 정점까지의 최단 거리를 구한다.
1) 거리 d(s)=0, 나머지는 ∞로 둔다. 2) 방문하지 않은 정점 중 d가 가장 작은 정점 u를 고른다.
3) u의 이웃 v에 대해 d(v) > d(u) + w(u,v)이면 d(v) = d(u) + w(u,v)로 갱신한다(완화).
4) 모든 정점을 방문할 때까지 반복한다. 거리가 같은 정점이 여럿이면 알파벳 순으로 먼저 고른다고 약속한다.
예제: 정점 a,b,c,d,e와 간선 a-b(4), a-c(2), b-c(1), b-d(5), c-d(8), c-e(10), d-e(2).
a에서 시작하면 방문 순서는 a, c, b, d, e이고 d(e)=10이다(a→c→b→d→e = 2+1+5+2).

9.2 최소 신장 트리
Kruskal: 간선을 가중치 오름차순으로 정렬하고, 사이클을 만들지 않는 간선만 차례로 고른다.
Prim: 한 정점에서 시작해, 트리와 트리 밖을 잇는 간선 중 가장 가벼운 것을 하나씩 추가한다.
위 예제 그래프에서 MST의 총 가중치는 1+2+2+5 = 10이다.

9.3 오일러 회로와 해밀턴 경로
연결 그래프에 오일러 회로가 있을 필요충분조건은 모든 정점의 차수가 짝수인 것이다.
오일러 경로(회로 아님)는 차수가 홀수인 정점이 정확히 2개일 때 존재한다.
해밀턴 회로의 존재를 판정하는 간단한 필요충분조건은 알려져 있지 않다.

10장 점화식

10.1 선형 동차 점화식
a_n = c1·a_{n-1} + c2·a_{n-2}의 특성방정식은 r^2 - c1·r - c2 = 0이다.
서로 다른 근 r1, r2이면 a_n = α·r1^n + β·r2^n, 중근 r이면 a_n = (α + βn)·r^n.
예: a_n = 5a_{n-1} - 6a_{n-2}, a_0 = 1, a_1 = 4 → 특성근 2, 3 → a_n = -2^n + 2·3^n.
예: a_n = 4a_{n-1} - 4a_{n-2}, a_0 = 1, a_1 = 6 → 중근 2 → a_n = (1 + 2n)·2^n.

10.2 이진 트리 순회
전위(preorder)는 루트-왼쪽-오른쪽, 중위(inorder)는 왼쪽-루트-오른쪽, 후위(postorder)는 왼쪽-오른쪽-루트.
이진 탐색 트리를 중위 순회하면 키가 오름차순으로 나온다.
`,
  },
  {
    key: "chemistry",
    title: "일반화학 4장 화학량론과 5장 화학 평형",
    subject: "chemistry",
    text: `4장 화학량론

4.1 몰과 몰질량
1 mol은 6.022×10^23개의 입자이다. 몰질량(g/mol)은 원자량의 합이다. H=1.008, C=12.01, O=16.00, N=14.01.
물 H2O의 몰질량은 18.02 g/mol, 이산화탄소 CO2는 44.01 g/mol이다.

4.2 반응식과 계수
메테인의 완전 연소: CH4 + 2 O2 → CO2 + 2 H2O. 계수 비는 몰 비이다.
CH4 16.0 g(1.00 mol)을 완전 연소하면 CO2 1.00 mol(44.0 g), H2O 2.00 mol(36.0 g)이 생긴다.
한계 반응물: 반응물 중 계수 비로 따져 먼저 바닥나는 물질. 2 H2 + O2 → 2 H2O에서 H2 3.0 mol과 O2 2.0 mol이면
H2가 한계 반응물이고 생성되는 H2O는 3.0 mol, 남는 O2는 0.50 mol이다.
수득률(%) = 실제 수득량 / 이론적 수득량 × 100.

4.3 용액의 농도
몰농도 M = 용질의 몰수 / 용액의 부피(L). NaCl 0.50 mol을 녹여 250 mL 용액을 만들면 2.0 M이다.
묽힘: M1·V1 = M2·V2. 6.0 M HCl 50 mL를 물로 300 mL로 묽히면 1.0 M이 된다.

5장 화학 평형

5.1 평형 상수
aA + bB ⇌ cC + dD에서 Kc = [C]^c[D]^d / ([A]^a[B]^b). 순수한 고체·액체는 식에 넣지 않는다.
N2(g) + 3 H2(g) ⇌ 2 NH3(g)의 Kc = [NH3]^2 / ([N2][H2]^3).
반응 지수 Q가 K보다 작으면 정반응 쪽으로, 크면 역반응 쪽으로 진행한다. Q = K이면 평형.

5.2 르샤틀리에 원리
평형에 있는 계에 변화를 주면 그 변화를 줄이는 방향으로 평형이 이동한다.
N2 + 3 H2 ⇌ 2 NH3 (ΔH = -92 kJ): 압력을 높이면 기체 몰수가 적은 오른쪽(4 mol → 2 mol)으로 이동한다.
온도를 높이면 흡열 방향인 왼쪽으로 이동하고, 이 반응의 K는 작아진다. 촉매는 평형 위치를 바꾸지 않는다.

5.3 산·염기
pH = -log[H3O+]. 25 ℃에서 Kw = [H3O+][OH-] = 1.0×10^-14, pH + pOH = 14.
0.010 M HCl(강산)의 pH는 2.00, 0.0010 M NaOH의 pOH는 3.00이므로 pH는 11.00이다.
`,
  },
  {
    key: "semiconductor",
    title: "반도체공학 3장 캐리어와 pn 접합",
    subject: "physics",
    text: `3장 반도체의 캐리어

3.1 진성 반도체
실리콘(Si)의 300 K 진성 캐리어 농도 n_i ≈ 1.5×10^10 cm^-3, 밴드갭 E_g ≈ 1.12 eV.
진성 반도체에서는 n = p = n_i이다.

3.2 도핑과 질량 작용 법칙
열평형에서 n·p = n_i^2 이 항상 성립한다(질량 작용 법칙).
n형: 도너(인 P, 비소 As) 농도 N_D가 n_i보다 훨씬 크면 n ≈ N_D, p = n_i^2 / N_D.
예: N_D = 1×10^16 cm^-3이면 n ≈ 1×10^16, p = (1.5×10^10)^2 / 10^16 = 2.25×10^4 cm^-3.
p형: 억셉터(붕소 B) 농도 N_A ≫ n_i이면 p ≈ N_A, n = n_i^2 / N_A.
다수 캐리어: n형은 전자, p형은 정공. 소수 캐리어는 그 반대.

3.3 전도도
σ = q(n·μ_n + p·μ_p), 비저항 ρ = 1/σ. q = 1.6×10^-19 C.
Si에서 μ_n ≈ 1350, μ_p ≈ 480 cm^2/V·s. 전자 이동도가 정공보다 크다.
N_D = 1×10^16 n형 Si의 σ ≈ 1.6×10^-19 × 10^16 × 1350 ≈ 2.16 S/cm.

3.4 pn 접합
접합 부근에서 확산으로 공핍 영역이 생기고 내부 전계가 확산을 막는다.
내장 전위 V_bi = (kT/q)·ln(N_A·N_D / n_i^2), 300 K에서 kT/q ≈ 0.0259 V.
순방향 바이어스(p에 +)는 장벽을 낮춰 전류가 지수적으로 증가한다: I = I_S(e^{V/V_T} - 1).
역방향 바이어스는 공핍 영역을 넓히고 작은 포화 전류 -I_S만 흐른다.

3.5 MOSFET 기초
n채널 MOSFET은 V_GS > V_th일 때 채널이 생긴다. 포화 영역(V_DS ≥ V_GS - V_th)에서
I_D = (1/2)·μ_n·C_ox·(W/L)·(V_GS - V_th)^2. CMOS 인버터는 nMOS와 pMOS를 직렬로 연결한다.
`,
  },
  {
    key: "python",
    title: "파이썬 프로그래밍 7장 함수와 자료구조",
    subject: "cs",
    text: `7장 함수와 자료구조

7.1 함수와 기본값 인자
def 키워드로 함수를 정의한다. 기본값 인자는 함수가 정의될 때 한 번만 평가된다.
그래서 리스트 같은 가변 객체를 기본값으로 쓰면 호출 사이에 값이 공유된다.

def append_item(x, bucket=[]):
    bucket.append(x)
    return bucket

append_item(1)  # [1]
append_item(2)  # [1, 2]  ← 같은 리스트가 재사용됨
안전한 패턴: bucket=None으로 두고 함수 안에서 if bucket is None: bucket = [] 로 만든다.

7.2 리스트·튜플·딕셔너리
리스트는 가변(mutable), 튜플은 불변(immutable)이다. 딕셔너리 키는 해시 가능해야 하므로 리스트는 키가 될 수 없다.
슬라이싱 a[start:stop:step]에서 stop은 포함하지 않는다. a = [0,1,2,3,4,5]이면 a[1:5:2]는 [1, 3]이다.
리스트 컴프리헨션: [x*x for x in range(5) if x % 2 == 0] → [0, 4, 16].

7.3 얕은 복사와 깊은 복사
b = a는 같은 객체를 가리킨다. b = a[:] 또는 list(a)는 얕은 복사로, 안쪽 리스트는 공유된다.
copy.deepcopy(a)는 안쪽까지 새로 만든다.
a = [[1, 2], [3]]; b = a[:]; b[0].append(9) 이후 a는 [[1, 2, 9], [3]]이다.

7.4 재귀와 시간 복잡도
def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)
단순 재귀 fib는 O(2^n)에 가깝고, 메모이제이션(@functools.lru_cache)을 쓰면 O(n)이다.
이진 탐색은 정렬된 리스트에서 O(log n), 선형 탐색은 O(n)이다.

7.5 예외 처리
try / except / else / finally. else는 예외가 없을 때만, finally는 항상 실행된다.
int("abc")는 ValueError, {}["k"]는 KeyError, [1][3]은 IndexError를 일으킨다.
`,
  },
  {
    key: "english",
    title: "Smart English Unit 7~9 문법과 독해",
    subject: "english",
    text: `Unit 7 Present Perfect vs. Simple Past
We use the present perfect (have/has + past participle) for experiences and for actions that started in the past and continue now.
- I have lived in Seoul for five years. (I still live there.)
- She has visited Japan twice.
We use the simple past for finished actions at a specific past time: I visited Busan last summer.
Do not use the present perfect with finished-time words such as yesterday, last year, in 2020, ago.
for + a period (for three hours), since + a starting point (since 2019, since I was ten).

Unit 8 Relative Clauses
who (people), which (things), that (people or things), whose (possession), where (places).
- The woman who lives next door is a doctor.
- This is the book which I bought yesterday. (which can be omitted because it is an object)
- I met a boy whose father is a pilot.
- This is the town where I grew up.
In a non-defining relative clause (with commas), we cannot use that: My brother, who lives in Busan, is a chef.

Unit 9 Reading: The Science of Sleep
Most teenagers need about eight to ten hours of sleep, but many get fewer than seven.
During deep sleep, the brain stores new memories, so students who sleep well often remember more of what they studied.
Light from phone screens can delay the release of melatonin, the hormone that makes us feel sleepy.
Experts suggest turning off screens an hour before bed and keeping a regular schedule, even on weekends.
A short nap of 20 minutes can improve focus, while a nap longer than an hour may leave you feeling groggy.

Vocabulary: delay (미루다, 지연시키다), release (방출), groggy (몽롱한), regular (규칙적인), improve (향상시키다)
`,
  },
  {
    key: "korean",
    title: "국어 문법 3강 음운 변동",
    subject: "humanities",
    text: `3강 음운의 변동

1. 음절의 끝소리 규칙
음절 끝에서는 ㄱ, ㄴ, ㄷ, ㄹ, ㅁ, ㅂ, ㅇ의 일곱 소리만 발음된다.
예: 부엌[부억], 옷[옫], 잎[입], 낮[낟].

2. 비음화
받침 ㄱ, ㄷ, ㅂ이 비음 ㄴ, ㅁ 앞에서 각각 ㅇ, ㄴ, ㅁ으로 바뀐다. (교체)
예: 국물[궁물], 걷는[건는], 밥물[밤물].
ㄹ의 비음화: ㅁ, ㅇ 뒤의 ㄹ은 ㄴ으로 발음된다. 예: 침략[침냑], 대통령[대통녕].

3. 유음화
ㄴ이 ㄹ의 앞이나 뒤에서 ㄹ로 바뀐다. (교체) 예: 신라[실라], 칼날[칼랄].

4. 구개음화
받침 ㄷ, ㅌ이 모음 ㅣ로 시작하는 형식 형태소 앞에서 ㅈ, ㅊ으로 바뀐다. (교체)
예: 굳이[구지], 같이[가치]. 단, '밭이랑(밭의 이랑)'처럼 실질 형태소 앞에서는 일어나지 않는다.

5. 된소리되기
받침 ㄱ, ㄷ, ㅂ 뒤에 오는 ㄱ, ㄷ, ㅂ, ㅅ, ㅈ은 된소리로 발음된다. 예: 국밥[국빱], 옷고름[옫꼬름].

6. 자음 축약과 탈락
거센소리되기(축약): ㅎ과 ㄱ, ㄷ, ㅂ, ㅈ이 만나면 ㅋ, ㅌ, ㅍ, ㅊ이 된다. 예: 좋고[조코], 입학[이팍].
ㅎ 탈락: 좋은[조은]. 자음군 단순화(탈락): 닭[닥], 값[갑], 삶[삼].

7. 첨가
ㄴ 첨가: 합성어에서 앞말이 자음으로 끝나고 뒷말이 '이, 야, 여, 요, 유'로 시작하면 ㄴ이 덧난다.
예: 솜이불[솜니불], 맨입[맨닙]. ㄴ 첨가 후 비음화가 이어지기도 한다: 꽃잎[꼰닙].

정리: 교체(끝소리 규칙, 비음화, 유음화, 구개음화, 된소리되기), 탈락(자음군 단순화, ㅎ 탈락),
첨가(ㄴ 첨가), 축약(거센소리되기). 한 단어에서 여러 변동이 차례로 일어날 수 있다.
예: 값만[감만] = 자음군 단순화(탈락) → 비음화(교체).
`,
  },
  {
    key: "astronomy",
    title: "천문학 개론 2장 케플러 법칙과 중력",
    subject: "physics",
    text: `2장 행성의 운동

2.1 케플러의 세 법칙
제1법칙(타원 궤도): 행성은 태양을 한 초점으로 하는 타원 궤도를 돈다.
제2법칙(면적 속도 일정): 태양과 행성을 잇는 선분이 같은 시간 동안 쓸고 지나가는 면적은 같다.
따라서 행성은 근일점에서 가장 빠르고 원일점에서 가장 느리다.
제3법칙(조화 법칙): 공전 주기 T의 제곱은 궤도 긴반지름 a의 세제곱에 비례한다. T^2 ∝ a^3.
태양계에서 T를 년, a를 AU로 쓰면 T^2 = a^3이다. 예: a = 4 AU인 소행성의 주기는 8년.

2.2 만유인력
F = G·M·m / r^2, G = 6.67×10^-11 N·m^2/kg^2. 거리가 2배가 되면 힘은 1/4이 된다.
원운동 근사에서 G·M·m / r^2 = m·v^2 / r 이므로 공전 속도 v = √(G·M / r).
뉴턴은 케플러 제3법칙을 T^2 = (4π^2 / G·M)·a^3으로 일반화했다.

2.3 이심률
타원의 이심률 e = c / a (c는 중심에서 초점까지 거리). 0 ≤ e < 1이며 e = 0이면 원이다.
근일점 거리 = a(1 - e), 원일점 거리 = a(1 + e).
지구 궤도의 이심률은 약 0.017로 원에 가깝고, 핼리 혜성은 약 0.97로 매우 길쭉하다.

2.4 탈출 속도
천체 표면에서 중력을 벗어나는 최소 속도 v_esc = √(2GM / R). 지구는 약 11.2 km/s.
같은 거리에서 원궤도 속도의 √2배이다.
`,
  },
];
