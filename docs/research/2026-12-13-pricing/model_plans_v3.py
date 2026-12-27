"""arch pricing model v3, 2026-12-13 (owner decision): Free / Plus / Max, each paid plan
cheaper once the student's own AI is confirmed in the PC app (same features).
Plus 9,900 (36,900 per 4 months) / own AI 7,900 (29,900); Max 19,900 (72,900) / own AI 15,900 (59,900).
Revision 2 (owner, 15:44): subscribers get the same limits on every device; only work done with the
own AI on the PC is free of the limits. So a subscriber costs a blend of the two profiles, and the
worst case is a subscriber who only uses the phone (= the arch-AI top profile).
Reuses unit costs, free-user cost and fixed costs from model_option1.py. Run: python3 model_plans_v3.py
"""
import contextlib
import io
import runpy
from pathlib import Path

with contextlib.redirect_stdout(io.StringIO()):
    g = runpy.run_path(str(Path(__file__).with_name("model_option1.py")))
cost, net, fixed, free_avg = g["cost"], g["net"], g["fixed"], g["free_avg"]

# Own-AI profiles: summaries/questions/quizzes run on the PC (mat_pc); assignment helpers (wizard),
# exam prep (cram), transcription (rec_stt) and the phone/iPad allowance (mat_server, q) stay on our server.
PROFILES = {
    "plus_arch": [(.30, dict(mat_server=5, q=40, quiz=4, grade=8, wizard=1, rec_server=1, nl=8)),
                  (.45, dict(mat_server=12, q=80, quiz=10, grade=20, wizard=2, cram=1, rec_server=3, nl=10)),
                  (.20, dict(mat_server=18, q=150, quiz=16, grade=40, wizard=4, cram=2, rec_server=5, nl=15)),
                  (.05, dict(mat_server=20, q=200, quiz=20, grade=60, wizard=5, cram=2, rec_server=5, nl=20))],
    "plus_own": [(.30, dict(mat_pc=6, mat_server=1, q=8, wizard=1, rec_stt=1, nl=8)),
                 (.45, dict(mat_pc=14, mat_server=2, q=15, wizard=2, cram=1, rec_stt=3, nl=10)),
                 (.20, dict(mat_pc=28, mat_server=3, q=30, wizard=4, cram=2, rec_stt=5, nl=15)),
                 (.05, dict(mat_pc=50, mat_server=3, q=30, wizard=5, cram=2, rec_stt=5, nl=20))],
    "max_arch": [(.30, dict(mat_server=15, q=150, quiz=15, grade=30, wizard=3, cram=2, rec_server=5, nl=10)),
                 (.45, dict(mat_server=30, q=300, quiz=30, grade=60, wizard=6, cram=4, rec_server=10, nl=15)),
                 (.20, dict(mat_server=45, q=450, quiz=45, grade=90, wizard=10, cram=7, rec_server=15, nl=20)),
                 (.05, dict(mat_server=60, q=600, quiz=60, grade=120, wizard=15, cram=10, rec_server=20, nl=25))],
    "max_own": [(.30, dict(mat_pc=20, mat_server=3, q=20, wizard=3, cram=2, rec_stt=5, nl=10)),
                (.45, dict(mat_pc=50, mat_server=6, q=40, wizard=6, cram=4, rec_stt=10, nl=15)),
                (.20, dict(mat_pc=100, mat_server=10, q=60, wizard=10, cram=7, rec_stt=15, nl=20)),
                (.05, dict(mat_pc=150, mat_server=10, q=80, wizard=15, cram=10, rec_stt=20, nl=25))],
}
PRICE = {"plus_arch": (9900, 36900), "plus_own": (7900, 29900), "max_arch": (19900, 72900), "max_own": (15900, 59900)}
PC_SHARE = .5  # share of a subscriber's AI work done on the PC with their own AI (assumption)
# Share of paying users. Own AI needs a PC + CLI or key + a paid AI plan, so it is the minority.
MIX = {"plus_arch": .50, "plus_own": .20, "max_arch": .20, "max_own": .10}
SEMESTER_SHARE = .4  # of each plan's buyers pay per 4 months

avg = {k: sum(s * cost(p) for s, p in v) for k, v in PROFILES.items()}
top = {k: cost(v[-1][1]) for k, v in PROFILES.items()}
for plan in ("plus", "max"):
    avg[f"{plan}_own"] = PC_SHARE * avg[f"{plan}_own"] + (1 - PC_SHARE) * avg[f"{plan}_arch"]
    top[f"{plan}_own"] = top[f"{plan}_arch"]  # phone-only subscriber at the limit

print("== 1명 한 달 ==")
for k in PROFILES:
    m, s = PRICE[k]
    print(f"  {k:9} 월 {m:>6,} 순매출 {net(m):>6,.0f} 평균 원가 {avg[k]:>6,.0f} 평균 이익 {net(m)-avg[k]:>+6,.0f}"
          f" ({(net(m)-avg[k])/net(m):.0%}) 한도까지 {net(m)-top[k]:>+6,.0f} 학기권 한도까지 {net(s,4)-top[k]:>+6,.0f}")

def month_profit(mau, rate, usage=1.0, free_usage=None, mix=MIX):
    free_usage = usage if free_usage is None else free_usage
    paid = mau * rate
    total = 0.0
    for k, share in mix.items():
        m, s = PRICE[k]
        rev = (1 - SEMESTER_SHARE) * net(m) + SEMESTER_SHARE * net(s, 4)
        total += paid * share * (rev - avg[k] * usage)
    return total - (mau - paid) * free_avg * free_usage - fixed(mau)

def year_avg(mau, **kw):
    return (4 * month_profit(mau, .08, usage=1.6, free_usage=1.3, **kw) + 4 * month_profit(mau, .06, **kw)
            + 4 * month_profit(mau, .04, usage=0.4, **kw)) / 12

print("\n== 1년 월평균 손익(만 원, 유료 시험 8%·보통 6%·방학 4%) ==")
for m in (5000, 10000, 30000, 50000):
    print(f"  {m:>6,}명 {year_avg(m)/1e4:>+6,.0f}")
print("\n== 민감도 1만 명 1년 월평균 ==")
for label, mix in [("내 AI 비중 50%", {"plus_arch": .35, "plus_own": .35, "max_arch": .15, "max_own": .15}),
                   ("맥스가 10%뿐", {"plus_arch": .63, "plus_own": .27, "max_arch": .07, "max_own": .03})]:
    print(f"  {label}: {year_avg(10000, mix=mix)/1e4:+,.0f}만")

def breakeven(rate):
    lo, hi = 100, 1_000_000
    while hi - lo > 50:
        mid = (lo + hi) // 2
        if month_profit(mid, rate) >= 0: hi = mid
        else: lo = mid
    return hi
print("\n== 손익분기 월 사용자 수(보통 달) ==")
for r in (.04, .06, .08):
    b = breakeven(r)
    print(f"  유료 {r:.0%}: {b:,}명 (유료 {b*r:,.0f}명)")
