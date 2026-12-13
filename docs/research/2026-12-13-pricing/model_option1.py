"""arch pricing model, 2026-12-13, option 1 (count limits: Plus 20 summaries/20 quiz sets/300 questions/5h; Standard 3h).
Unit costs come from business/2026-12-11-plan-cost.md (after the server savings in its section 3,
Gemini 3.x Flash at the 2027-01-01 doubled price). All money in KRW. Run: python3 model.py
"""
FX = 1450  # KRW per USD (assumption)

# --- unit costs per action (KRW) ---
U = dict(
    mat_server=56,    # 20-page PDF, server OCR only for scanned pages, cheap review, batch summary
    mat_pc=21,        # same PDF read on the PC by the student's own AI (classify/store on server)
    question=4.5,     # material Q&A after the cache fix (12/13 Mac measurement: 1st question 6-10 won, later 2.5-3.6 won)
    quiz10=26,        # 10 questions incl. validation
    grade=5,
    wizard=87,        # assignment/presentation wizard (3.8 Flash)
    cram=76,          # exam cram (3.6 Flash)
    nl_event=2.5,     # sentence -> calendar event
    syllabus_month=180,  # 6 syllabi (Gemini Pro, 109 each) + timetable photo (64), per semester / 4 months
    timetable_month=16,  # timetable photo only, per semester / 4 months
    rec_hour_server=140,  # server transcription 105 + notes 36 (rounded down per doc)
    rec_hour_stt_only=105,  # transcription only, notes made by the student's own AI
    infra_base=15,    # auth, db rows, functions per active user per month
    infra_per_mat=4,  # storage + download traffic per material kept (20 materials ~ 80, per plan-cost 6-4)
)

def cost(p):
    """p: dict of monthly usage counts -> KRW cost."""
    c = 0.0
    c += p.get("mat_server", 0) * U["mat_server"] + p.get("mat_pc", 0) * U["mat_pc"]
    c += p.get("q", 0) * U["question"] + p.get("quiz", 0) * U["quiz10"] + p.get("grade", 0) * U["grade"]
    c += p.get("wizard", 0) * U["wizard"] + p.get("cram", 0) * U["cram"] + p.get("nl", 0) * U["nl_event"]
    setup = p.get("setup", "full")  # full: syllabi+timetable, half: 3 syllabi, timetable: photo only
    c += {"full": U["syllabus_month"], "half": U["syllabus_month"] / 2, "timetable": U["timetable_month"]}[setup]
    c += p.get("rec_server", 0) * U["rec_hour_server"] + p.get("rec_stt", 0) * U["rec_hour_stt_only"]
    c += U["infra_base"] + U["infra_per_mat"] * (p.get("mat_server", 0) + p.get("mat_pc", 0))
    return c

def net(price, months=1):
    """Gross price incl. VAT -> monthly net after VAT, PG 3.3%, refunds/chargebacks 1%."""
    return (price / 1.1 - price * 0.033 - price * 0.01) / months

# --- usage profiles (monthly) with share of users in that plan ---
PROFILES = {
    "free": [
        ("일정만", .50, dict(nl=4, setup="timetable")),
        ("가볍게", .35, dict(mat_server=1, q=8, nl=6, setup="half")),
        ("한도 끝까지", .15, dict(mat_server=2, q=15, quiz=1, grade=2, nl=10)),
    ],
    "standard": [  # own AI on the PC; phone has no our-AI generation
        ("가볍게", .30, dict(mat_pc=6, mat_server=2, rec_stt=1, nl=8)),
        ("보통", .45, dict(mat_pc=14, mat_server=6, rec_stt=2, nl=10)),
        ("많이", .20, dict(mat_pc=28, mat_server=12, rec_stt=3, nl=15)),
        ("최대", .05, dict(mat_pc=35, mat_server=15, rec_stt=3, nl=20)),
    ],
    "plus": [
        ("가볍게", .30, dict(mat_server=5, q=40, quiz=4, grade=8, wizard=1, rec_server=1, nl=8)),
        ("보통", .45, dict(mat_server=12, q=80, quiz=10, grade=20, wizard=2, rec_server=3, nl=10)),
        ("많이", .20, dict(mat_server=18, q=150, quiz=16, grade=40, wizard=4, rec_server=5, nl=15)),
        ("최대", .05, dict(mat_server=20, q=200, quiz=20, grade=60, wizard=5, rec_server=5, nl=20)),
    ],
}
EXAM = dict(mat_server=20, q=200, quiz=25, grade=40, cram=6, nl=5)  # one 21-day pass

def plan_stats(name):
    rows = []
    avg = 0.0
    for label, share, p in PROFILES[name]:
        c = cost(p)
        rows.append((label, share, round(c)))
        avg += share * c
    return rows, avg

def show_plan(name, price, sem_price=None):
    rows, avg = plan_stats(name)
    n = net(price)
    print(f"\n[{name}] 월 {price:,}원 -> 순매출 {n:,.0f}원")
    for label, share, c in rows:
        print(f"  {label:6} {share:>4.0%}  원가 {c:>6,}  이익 {n - c:>+7,.0f}")
    print(f"  가중평균 원가 {avg:,.0f}  평균 이익 {n - avg:+,.0f}  (마진 {(n-avg)/n:.0%})")
    if sem_price:
        ns = net(sem_price, 4)
        print(f"  4개월 {sem_price:,}원 -> 월 순매출 {ns:,.0f}, 평균 이익 {ns - avg:+,.0f}")
    return avg

print("== 단위 원가(원) ==")
for k, v in U.items():
    print(f"  {k:18} {v}")

free_rows, free_avg = plan_stats("free")
print("\n[free]")
for label, share, c in free_rows:
    print(f"  {label:10} {share:>4.0%}  원가 {c:,}")
print(f"  가중평균 {free_avg:,.0f}원")

std_avg = show_plan("standard", 4900, 17900)
plus_avg = show_plan("plus", 9900, 36900)
exam_cost = cost(EXAM)
print(f"\n[시험 패스 21일 6,900원] 원가 {exam_cost:,.0f}, 순매출 {net(6900):,.0f}, 이익 {net(6900)-exam_cost:+,.0f}")
for hours, price in [(30, 5000), (20, 5000), (30, 6900)]:
    c = hours * U["rec_hour_server"]
    print(f"[녹음 추가 +{hours}h {price:,}원] 다 쓰면 원가 {c:,}, 순매출 {net(price):,.0f}, 이익 {net(price)-c:+,.0f}; 절반 쓰면 {net(price)-c/2:+,.0f}")

print("\n== 가격 후보별 평균 이익(1명/월) ==")
for p in (3900, 4900, 5900):
    print(f"  스탠다드 {p:,}: {net(p)-std_avg:+,.0f}  (최대 사용 {net(p)-plan_stats('standard')[0][-1][2]:+,.0f})")
for p in (8900, 9900, 11900, 12900):
    print(f"  플러스 {p:,}: {net(p)-plus_avg:+,.0f}  (최대 사용 {net(p)-plan_stats('plus')[0][-1][2]:+,.0f})")

# --- fixed costs (monthly, KRW) by scale ---
def fixed(mau):
    vercel = 20 * FX + (0 if mau < 5000 else 15 * FX * mau / 10000)
    supabase = 25 * FX + (0 if mau < 3000 else (60 if mau < 20000 else 210) * FX * max(1, mau / 20000))
    misc = 30000 + mau * 2          # upstash, email, monitoring, domain
    signing = 129000 / 12 + 10 * FX  # Apple Developer yearly + Windows cloud signing
    tax_agent = 100000 if mau >= 1000 else 50000
    dev_ai = 300000                  # Claude/ChatGPT subscriptions used for development
    return vercel + supabase + misc + signing + tax_agent + dev_ai

print("\n== 고정비(월) ==")
for m in (1000, 5000, 10000, 30000, 50000, 100000):
    print(f"  {m:>7,}명  {fixed(m):>10,.0f}원")

# --- totals ---
MIX = dict(plus_m=.30, plus_s=.20, std_m=.15, std_s=.10, exam=.15, rec=.10)  # share of paying users
def month_profit(mau, rate, std_price=4900, plus_price=9900, usage=1.0, rec_on=False, exam_on=False, free_usage=None):
    """First launch sells only Standard and Plus (rec_on/exam_on False).
    When an add-on is off, its buyers are counted as the plan they would pick instead
    (recording add-on buyers -> Plus monthly, exam pass buyers -> Standard monthly),
    so paying users always sum to 100%."""
    free_usage = usage if free_usage is None else free_usage
    paid = mau * rate
    mix = dict(MIX)
    if not rec_on:
        mix["plus_m"] += mix.pop("rec")
    if not exam_on:
        mix["std_m"] += mix.pop("exam")
    rev = cost_ = 0.0
    sa = std_avg * usage; pa = plus_avg * usage
    rev += paid * mix["plus_m"] * net(plus_price); cost_ += paid * mix["plus_m"] * pa
    rev += paid * mix["plus_s"] * net(plus_price * 36900 / 39600 * 4, 4); cost_ += paid * mix["plus_s"] * pa
    rev += paid * mix["std_m"] * net(std_price); cost_ += paid * mix["std_m"] * sa
    rev += paid * mix["std_s"] * net(std_price * 17900 / 19600 * 4, 4); cost_ += paid * mix["std_s"] * sa
    if exam_on:  # one pass per 4 months, spread monthly; free-tier usage the rest of the time
        rev += paid * mix["exam"] * net(6900) / 4; cost_ += paid * mix["exam"] * (exam_cost * usage / 4 + free_avg * .75)
    if rec_on:  # recording add-on on top of Plus
        rev += paid * mix["rec"] * net(plus_price + 5000); cost_ += paid * mix["rec"] * (pa + 20 * U["rec_hour_server"] * .6 * usage)
    free_cost = (mau - paid) * free_avg * free_usage
    return rev - cost_ - free_cost - fixed(mau)

print("\n== 한 달 손익(만 원), 유료 비율별 ==")
print("  사용자      3%      5%      6%      8%     10%")
for m in (1000, 5000, 10000, 30000, 50000, 100000):
    print(f"  {m:>7,}" + "".join(f"{month_profit(m, r)/1e4:>8,.0f}" for r in (.03, .05, .06, .08, .10)))

print("\n== 민감도: 1만 명, 유료 6% ==")
base = month_profit(10000, .06)
print(f"  기준 {base/1e4:,.0f}만")
print(f"  시험 기간(유료 사용 x1.6, 무료는 한도라 x1.3, 유료 8%) {month_profit(10000, .08, usage=1.6, free_usage=1.3)/1e4:,.0f}만")
print(f"  시험 기간인데 유료가 6%에 머물면 {month_profit(10000, .06, usage=1.6, free_usage=1.3)/1e4:,.0f}만")
print(f"  방학(사용량 x0.4, 유료 4%) {month_profit(10000, .04, usage=0.4)/1e4:,.0f}만")
year = 4 * month_profit(10000, .08, usage=1.6, free_usage=1.3) + 4 * month_profit(10000, .06) + 4 * month_profit(10000, .04, usage=0.4)
print(f"  1년(시험 4달·보통 4달·방학 4달) 합계 {year/1e4:,.0f}만, 월평균 {year/12/1e4:,.0f}만")
print(f"  (참고) 녹음 추가·시험 패스까지 팔면 {month_profit(10000, .06, rec_on=True, exam_on=True)/1e4:,.0f}만")
for sp, pp in [(3900, 9900), (5900, 9900), (4900, 8900), (4900, 11900)]:
    print(f"  스탠다드 {sp:,} / 플러스 {pp:,}: {month_profit(10000, .06, sp, pp)/1e4:,.0f}만")
FX = 1600
print(f"  환율 1,600원(고정비만 반영) {month_profit(10000, .06)/1e4:,.0f}만")
FX = 1450

def breakeven(rate):
    lo, hi = 100, 1_000_000
    if month_profit(hi, rate) < 0:
        return None
    while hi - lo > 50:
        mid = (lo + hi) // 2
        if month_profit(mid, rate) >= 0: hi = mid
        else: lo = mid
    return hi
print("\n== 손익분기 월 사용자 수 ==")
for r in (.04, .05, .06, .08, .10):
    b = breakeven(r)
    print(f"  유료 {r:.0%}: {'적자 지속' if b is None else f'{b:,}명 (유료 {b*r:,.0f}명)'}")
