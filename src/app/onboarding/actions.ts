"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { academicTermKey } from "@/lib/academic";
import { getOwnerId } from "@/lib/auth";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { updateProfile } from "@/lib/data/profile";
import { getUniversity } from "@/lib/data/universities";

const Schema = z.object({
  displayName: z.string().max(40).optional().nullable(),
  university: z.string().trim().min(1, "학교를 입력해주세요").max(100),
  universityId: z
    .string()
    .regex(/^[a-f\d]{24}$/u)
    .nullable(),
  department: z.string().min(1, "전공을 입력해주세요").max(60),
  year: z.coerce.number().int().min(1).max(6),
  semesterYear: z.coerce.number().int().min(2020).max(2099).optional().nullable(),
  semesterTerm: z.enum(["spring", "fall"]).optional().nullable(),
});

export type OnboardingState = { error?: string } | undefined;

export async function saveOnboarding(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch {
    redirect("/login");
  }

  const parsed = Schema.safeParse({
    displayName: formData.get("displayName") || null,
    university: formData.get("university"),
    universityId: formData.get("universityId") || null,
    department: formData.get("department"),
    year: formData.get("year"),
    semesterYear: formData.get("semesterYear") || null,
    semesterTerm: formData.get("semesterTerm") || null,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "입력을 확인해주세요" };
  }

  let school = null;
  if (parsed.data.universityId) {
    school = await getUniversity(parsed.data.universityId).catch(() => null);
    if (!school) return { error: "선택한 학교를 확인하지 못했어요. 다시 선택해주세요." };
  }
  const ok = await updateProfile({
    ownerId,
    displayName: parsed.data.displayName ?? null,
    university: school?.name ?? parsed.data.university,
    universityId: school?.id ?? null,
    department: parsed.data.department,
    year: parsed.data.year,
    semesterYear: parsed.data.semesterYear ?? null,
    semesterTerm: parsed.data.semesterTerm ?? null,
  });

  if (!ok) {
    return { error: "저장에 실패했어요. 잠시 후 다시 시도해주세요." };
  }

  // Drops every screen the browser stored while the profile was empty: those all lead back here.
  revalidatePath("/", "layout");

  const next = safeAuthRedirect(String(formData.get("next") ?? ""));
  const { semesterYear, semesterTerm } = parsed.data;
  // Open home on the semester they just picked, so 시간표 넣기 goes to that semester too.
  if (next === "/dashboard" && semesterYear && semesterTerm) {
    redirect(`/dashboard?term=${academicTermKey(semesterYear, semesterTerm)}`);
  }
  redirect(next);
}
