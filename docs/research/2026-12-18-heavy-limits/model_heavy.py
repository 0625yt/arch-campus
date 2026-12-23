"""arch plan limits for heavy users, 2026-12-18.
Question: students who summarize 50+ materials and solve 500+ generated questions a month must fit,
and every plan must stay profitable even at its limit.
Unit costs: model_option1.py updated with docs/audit/2026-12-18-model-refresh.md (question 1.6,
syllabus 167), the 2026-12-23 recheck (recording hour 337: Gemini Transcribe 1's first production
run cost about 228 KRW for 45 minutes plus about 25 for the notes) and the exam-paper quiz estimate
(10-question set about 38 incl. solve-first + independent re-solve on Haiku 5.5 / 3.5 Flash-Lite).
Re-practising saved questions and wrong-answer loops use no AI. Summaries keep the conservative 56.
Run: python3 model_heavy.py
"""
import contextlib, io, runpy
from pathlib import Path

with contextlib.redirect_stdout(io.StringIO()):
    g = runpy.run_path(str(Path(__file__).resolve().parents[1] / "2026-12-13-pricing" / "model_option1.py"))
U, net, fixed = g["U"], g["net"], g["fixed"]
U.update(question=1.6, rec_hour_server=337, syllabus_month=167, quiz10=38)
cost = g["cost"]  # reads the updated U

# name: (month, semester, own-AI month, own-AI semester, limits)
# limits = what arch's AI does at most per month (own-AI price gets half of these off the PC).
PLANS = {
    "free_now":  (0, 0, 0, 0, dict(mat_server=2, q=15, quiz=1, grade=2, nl=10)),
    "plus_now":  (9900, 36900, 6900, 25900, dict(mat_server=24, q=200, quiz=20, grade=40, wizard=5, cram=6, rec_server=5, nl=20)),
    "plus_new":  (9900, 36900, 6900, 25900, dict(mat_server=50, q=300, quiz=30, grade=60, wizard=5, cram=6, rec_server=4, nl=30)),
    "max_now":   (19900, 0, 13900, 0, dict(mat_server=36, q=350, quiz=36, grade=72, wizard=10, cram=10, rec_server=15, nl=25)),
    "max_new":   (19900, 0, 13900, 0, dict(mat_server=100, q=600, quiz=80, grade=160, wizard=10, cram=10, rec_server=10, nl=40)),
}

def half(p):
    return {k: (v / 2 if k not in ("nl", "rec_server") else v) for k, v in p.items()}

print("== 한도 끝까지 쓴 1명의 한 달 (원) ==")
for name, (m, s, bm, bs, lim) in PLANS.items():
    c = cost(lim)
    line = f"  {name:9} 원가 {c:>6,.0f}"
    if m:
        line += f" | 매달 순매출 {net(m):>6,.0f} 이익 {net(m)-c:>+6,.0f}"
        if s: line += f" | 4개월권 이익 {net(s,4)-c:>+6,.0f}"
        hc = cost(half(lim))
        line += f" | 구독(절반) 원가 {hc:>5,.0f} 이익 {net(bm)-hc:>+6,.0f}"
        if bs: line += f" 4개월권 {net(bs,4)-hc:>+6,.0f}"
    print(line)

# Heavy student from the owner's message: 50 materials summarized, 500 questions (50 sets) in a month.
heavy = dict(mat_server=50, q=300, quiz=50, grade=100, wizard=3, cram=4, rec_server=5, nl=30)
print(f"\n== 헤비 학생(자료 50개 요약, 문제 500개, 질문 300회) 원가: {cost(heavy):,.0f}원 ==")

# Average user per plan: usage shares grow with the limits, but most students stay far below.
AVG = {
    "plus_new": [(.30, dict(mat_server=6, q=40, quiz=5, grade=10, wizard=1, rec_server=1, nl=8)),
                 (.45, dict(mat_server=15, q=90, quiz=14, grade=28, wizard=2, cram=1, rec_server=3, nl=12)),
                 (.20, dict(mat_server=30, q=180, quiz=22, grade=44, wizard=4, cram=3, rec_server=4, nl=20)),
                 (.05, PLANS["plus_new"][4])],
    "max_new": [(.30, dict(mat_server=20, q=150, quiz=20, grade=40, wizard=3, cram=2, rec_server=5, nl=12)),
                (.45, dict(mat_server=45, q=350, quiz=45, grade=90, wizard=6, cram=4, rec_server=8, nl=20)),
                (.20, dict(mat_server=70, q=500, quiz=60, grade=120, wizard=9, cram=7, rec_server=10, nl=30)),
                (.05, PLANS["max_new"][4])],
}
print("\n== 평균 1명 (원) ==")
for k, rows in AVG.items():
    m = PLANS[k][0]
    a = sum(s * cost(p) for s, p in rows)
    print(f"  {k:9} 평균 원가 {a:>6,.0f} 이익 {net(m)-a:>+6,.0f} ({(net(m)-a)/net(m):.0%})")
