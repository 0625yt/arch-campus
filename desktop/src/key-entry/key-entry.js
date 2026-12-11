// Local key-entry window. The key goes straight to the desktop app's main
// process; the arch-campus web page never sees it.
const form = document.getElementById("form");
const input = document.getElementById("key");
const error = document.getElementById("error");
const save = document.getElementById("save");
input.focus();

document.getElementById("cancel").addEventListener("click", () => window.archKeyEntry.cancel());

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  save.disabled = true;
  save.textContent = "확인하는 중…";
  error.hidden = true;
  const result = await window.archKeyEntry.save(input.value).catch(() => null);
  if (result?.ok) return; // the app closes this window
  input.value = "";
  error.textContent = result?.message ?? "키를 저장하지 못했어요. 다시 시도해 주세요.";
  error.hidden = false;
  save.disabled = false;
  save.textContent = "키 저장";
  input.focus();
});
