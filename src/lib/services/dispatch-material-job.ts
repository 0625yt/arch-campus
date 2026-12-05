import "server-only";

/** A fresh function invocation gives generation its own time budget after slow OCR. */
export async function dispatchMaterialJob(input: {
  ownerId: string;
  jobId: string;
}): Promise<boolean> {
  const secret = process.env.JOB_WORKER_SECRET;
  const host = process.env.VERCEL_URL;
  if (process.env.VERCEL !== "1" || !host?.endsWith(".vercel.app") || !secret || secret.length < 32)
    return false;
  try {
    const response = await fetch(`https://${host}/api/internal/material-jobs/recover`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${secret}`,
        "content-type": "application/json",
        ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
          ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
          : {}),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return false;
    const body = await response.json();
    return body.ok === true && body.resumed === 1;
  } catch {
    return false;
  }
}
