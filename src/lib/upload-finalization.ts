/** Retry the same registration ID after transport failures; never upload another copy. */
export async function finalizeUploadedMaterial(
  path: "/api/materials/finalize" | "/api/materials/finalize-merged",
  body: Record<string, unknown>,
  onWait: (message: string | null) => void,
): Promise<Response> {
  const serialized = JSON.stringify(body);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      let response: Response;
      try {
        response = await fetch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: serialized,
        });
      } catch {
        if (attempt === 2)
          throw new Error(
            "등록 응답을 확인하지 못했어요. 자료 목록을 확인한 뒤 다시 시도해주세요.",
          );
        onWait("연결을 다시 확인하고 있어요. 같은 파일을 다시 올리지 않아도 됩니다.");
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      if (response.status === 429 && attempt < 2) {
        const payload = await response
          .clone()
          .json()
          .catch(() => null);
        const seconds = Number(payload?.retryAfterSec ?? response.headers.get("retry-after"));
        if (Number.isFinite(seconds) && seconds > 0 && seconds <= 65) {
          onWait(`요청이 잠시 몰렸어요. ${Math.ceil(seconds)}초 후 이 파일의 등록을 이어갑니다.`);
          await new Promise((resolve) => setTimeout(resolve, (Math.ceil(seconds) + 1) * 1000));
          continue;
        }
      }
      return response;
    }
    throw new Error("등록 상태를 확인하지 못했어요. 자료 목록을 확인해주세요.");
  } finally {
    onWait(null);
  }
}
