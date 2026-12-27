import { notFound } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { FEEDBACK_STATUSES, TARGET_TYPES } from "@/lib/schemas/feedback";
import { getAdminSupabase } from "@/lib/supabase/admin";
import styles from "../admin.module.css";
import { FeedbackListClient } from "./feedback-list-client";

export const dynamic = "force-dynamic";

interface SearchParams {
  status?: string;
  targetType?: string;
  category?: string;
}

export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!isAdminUserId(ownerId)) notFound();
  const sp = await searchParams;
  const status = FEEDBACK_STATUSES.find((value) => value === sp.status) ?? "new";
  const targetType = TARGET_TYPES.find((value) => value === sp.targetType);

  const admin = getAdminSupabase();

  let query = admin
    .from("feedback")
    .select(
      "id, owner_id, target_type, target_id, generation_id, rating, category, body, status, admin_note, created_at, updated_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (status) query = query.eq("status", status);
  if (targetType) query = query.eq("target_type", targetType);
  if (sp.category) query = query.eq("category", sp.category);

  const { data, error } = await query;

  if (error) {
    return (
      <p role="alert" className={styles.alert}>
        피드백을 불러오지 못했어요: {error.message}
      </p>
    );
  }

  return (
    <main className={styles.stack}>
      <header className={styles.head}>
        <div>
          <h1>피드백</h1>
          <p>학생이 요약과 문제에 남긴 평가를 보고 반영할지 정해요</p>
        </div>
      </header>
      <FeedbackListClient key={status} items={data ?? []} currentStatus={status} />
    </main>
  );
}
