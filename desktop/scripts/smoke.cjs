// Calls the real Claude Code on this computer once with a tiny sample, the same
// way the desktop app does. Uses a little of your own Claude plan.
//   node scripts/smoke.cjs
const { getStatus, runStudyTask } = require("../src/claude-runner.cjs");

const SAMPLE = `광합성은 식물이 빛 에너지를 이용해 이산화탄소와 물로 포도당과 산소를 만드는 과정이다.
명반응은 틸라코이드 막에서 일어나며 ATP와 NADPH를 만든다.
캘빈 회로는 스트로마에서 일어나며 ATP와 NADPH를 써서 이산화탄소를 고정한다.`;

(async () => {
  const status = await getStatus();
  console.log("status:", status);
  if (!status.installed || !status.loggedIn) process.exit(1);
  const started = Date.now();
  const result = await runStudyTask({
    task: "ask",
    material: SAMPLE,
    question: "캘빈 회로는 어디서 일어나?",
  });
  console.log(`answer (${Date.now() - started}ms):\n${result.text}`);
})().catch((error) => {
  console.error("failed:", error.code ?? "", error.message);
  process.exit(1);
});
