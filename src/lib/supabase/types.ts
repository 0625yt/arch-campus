export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Views: {
      /** 0009: 채점 결과를 펼친 오답 단건 view. RLS는 quiz_attempts에서 상속. */
      wrong_items_v: {
        Row: {
          attempt_id: string;
          owner_id: string;
          quiz_id: string;
          attempted_at: string;
          material_id: string | null;
          course_id: string | null;
          quiz_title: string;
          quiz_difficulty: "쉬움" | "보통" | "어려움";
          question_id: number;
          submitted: string | null;
          correct_answer: string;
          explanation: string;
          evidence: string | null;
          evidence_page: number | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** 0009: attempt + quiz 한 줄 join view — 다시보기 페이지 단일 select. */
      attempt_summary_v: {
        Row: {
          attempt_id: string;
          owner_id: string;
          quiz_id: string;
          score: number;
          total: number;
          duration_ms: number | null;
          attempted_at: string;
          results: Json;
          answers: Json;
          material_id: string | null;
          course_id: string | null;
          quiz_title: string;
          quiz_difficulty: "쉬움" | "보통" | "어려움";
          questions: Json;
          watermark: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Functions: {
      replace_calendar_submission: {
        Args: {
          p_university_id: string;
          p_academic_year: number;
          p_user_id: string;
          p_source_url: string | null;
          p_source_kind: "url" | "file";
          p_events: Json;
        };
        Returns: string;
      };
      review_calendar_submission: {
        Args: { p_id: string; p_reviewer: string; p_approve: boolean };
        Returns: "ok" | "not_found" | "no_source";
      };
      claim_plan_usage: {
        Args: {
          p_owner_id: string;
          p_claim_id: string;
          p_items: Json;
          p_enforced: boolean;
          p_period_start: string;
          p_day_start: string;
        };
        Returns: Json;
      };
      settle_plan_usage: {
        Args: {
          p_owner_id: string;
          p_claim_id: string;
          p_meter?: string | null;
          p_units?: number;
        };
        Returns: undefined;
      };
      plan_usage_totals: {
        Args: { p_owner_id: string; p_period_start: string; p_day_start: string };
        Returns: Array<{ meter: string; month_units: number; day_units: number }>;
      };
      delete_assignment_project: {
        Args: { p_owner: string; p_id: string };
        Returns: undefined;
      };
      save_assignment_workspace: {
        Args: {
          p_owner: string;
          p_scope: string;
          p_id: string;
          p_title: string;
          p_version: number;
          p_snapshot: Json;
        };
        Returns: boolean;
      };
      start_tool_conversation_turn: {
        Args: {
          p_owner: string;
          p_tool: string;
          p_thread: string;
          p_turn: string;
          p_mode: string;
          p_prompt: string;
        };
        Returns: string;
      };
      finish_tool_conversation_turn: {
        Args: {
          p_owner: string;
          p_thread: string;
          p_turn: string;
          p_reply: Json;
          p_plan: Json;
          p_files: Json;
        };
        Returns: boolean;
      };
      list_course_material_library: {
        Args: { p_owner: string; p_course: string };
        Returns: {
          id: string;
          title: string;
          type: Database["public"]["Tables"]["materials"]["Row"]["type"];
          page_count: number | null;
          uploaded_at: string;
          course_id: string;
          has_summary: boolean;
          study_period: "midterm" | "final" | null;
          job_status: string | null;
        }[];
      };
      clear_semester_courses: {
        Args: { p_owner: string; p_year: number; p_term: string; p_ids: string[] };
        Returns: number;
      };
      edit_course_material_selection: {
        Args: {
          p_owner: string;
          p_course: string;
          p_period: string;
          p_ids: string[];
          p_delete: boolean;
        };
        Returns: {
          id: string;
          storage_path: string | null;
          original_storage_path: string | null;
          upload_sources: Json;
        }[];
      };
      reschedule_calendar_repeat: {
        Args: {
          p_owner: string;
          p_event: string;
          p_version: string;
          p_frequency: string | null;
          p_until: string | null;
          p_dates: Json;
          p_patch: Json;
        };
        Returns: number;
      };
      change_calendar_repeat: {
        Args: {
          p_owner: string;
          p_event: string;
          p_scope: string;
          p_delete: boolean;
          p_patch: Json;
        };
        Returns: number;
      };
      find_saved_calendar_events: {
        Args: { p_owner: string; p_query: string };
        Returns: { id: string }[];
      };
      get_incident_recovery_states: {
        Args: { p_ids: string[] };
        Returns: {
          incident_id: string;
          recovery_state:
            | "available"
            | "queued"
            | "running"
            | "completed"
            | "failed"
            | "unavailable";
          checkpoint_stage: string | null;
        }[];
      };
      request_incident_recovery: {
        Args: { p_incident_id: string; p_admin_id: string };
        Returns: {
          outcome: "queued" | "already_requested" | "unavailable" | "missing";
          job_id: string | null;
          owner_id: string | null;
        }[];
      };
      get_admin_ai_usage: {
        Args: {
          p_start: string;
          p_end: string;
          p_query: string;
          p_offset: number;
          p_limit: number;
        };
        Returns: Json;
      };
      register_push_subscription: {
        Args: {
          p_owner_id: string;
          p_endpoint: string;
          p_endpoint_hash: string;
          p_p256dh: string;
          p_auth: string;
        };
        Returns: string;
      };
      update_course_and_classes: {
        Args: {
          p_owner_id: string;
          p_course_id: string;
          p_patch: Json;
          p_expected_schedule: Json | null;
          p_from: string;
          p_rows: Json | null;
        };
        Returns: string;
      };
      apply_review_rating: {
        Args: {
          p_owner_id: string;
          p_quiz_id: string;
          p_question_id: number;
          p_expected_updated_at: string | null;
          p_card: Json;
          p_log: Json;
        };
        Returns: string | null;
      };
      claim_push_reminders: {
        Args: { p_owner_id?: string | null };
        Returns: Database["public"]["Tables"]["push_reminder_deliveries"]["Row"][];
      };
      finish_push_reminder: {
        Args: { p_id: string; p_owner_id: string; p_lease_token: string; p_outcome: string };
        Returns: boolean;
      };
      claim_daily_digests: {
        Args: { p_owner_id?: string | null };
        Returns: Database["public"]["Tables"]["daily_digest_deliveries"]["Row"][];
      };
      finish_daily_digest: {
        Args: { p_id: string; p_owner_id: string; p_lease_token: string; p_outcome: string };
        Returns: boolean;
      };
      claim_stale_material_job_for_worker: {
        Args: { p_owner_id?: string | null };
        Returns: Database["public"]["Tables"]["jobs"]["Row"][];
      };
      commit_material_job_result: {
        Args: {
          p_job_id: string;
          p_owner_id: string;
          p_retry_count: number;
          p_material_id: string;
          p_model_id: string;
          p_usage: Json;
          p_cost_usd: number;
          p_result: Json;
          p_quiz?: Json;
          p_generation_id?: string | null;
        };
        Returns: Json;
      };
      consume_rate_limit: {
        Args: {
          p_kind: string;
          p_identifier_hash: string;
          p_tokens: number;
          p_window_ms: number;
        };
        Returns: Array<{ allowed: boolean; remaining: number; reset_ms: number }>;
      };
      get_monthly_ai_usage: {
        Args: {
          p_owner_id: string;
          p_start: string;
          p_end: string;
        };
        Returns: Array<{
          tool: string;
          call_count: number;
          input_tokens: number;
          output_tokens: number;
          cache_read_tokens: number;
          cache_creation_tokens: number;
          cost_usd: number;
        }>;
      };
      unused_material_files: {
        Args: { p_limit?: number };
        Returns: Array<{ name: string; size_bytes: number; uploaded_at: string }>;
      };
      owner_storage_bytes: {
        Args: { p_owner_id: string };
        Returns: number;
      };
      lecture_seconds_used: {
        Args: {
          p_owner_id: string;
          p_month_start: string;
          p_stale_before: string;
          p_exclude_recording?: string | null;
        };
        Returns: number;
      };
      delete_lecture_recording: {
        Args: { p_owner_id: string; p_recording_id: string; p_stale_before: string };
        Returns: Array<{
          result: "deleted" | "missing" | "busy";
          was_transcribing: boolean;
          duration_seconds: number | null;
          processing_started_at: string | null;
        }>;
      };
      claim_lecture_transcription: {
        Args: {
          p_owner_id: string;
          p_recording_id: string;
          p_month_start: string;
          p_limit_minutes: number;
          p_stale_before: string;
        };
        Returns: Array<{
          result: "claimed" | "busy" | "limit" | "stalled";
          claimed_at: string | null;
          used_minutes: number | null;
        }>;
      };
      reserve_monthly_ai_budget: {
        Args: {
          p_owner_id: string;
          p_start: string;
          p_end: string;
          p_budget_usd: number;
          p_reserve_usd: number;
          p_expires_at: string;
        };
        Returns: Array<{
          allowed: boolean;
          spent_usd: number;
          reserved_usd: number;
        }>;
      };
      record_job_checkpoint: {
        Args: {
          p_job_id: string;
          p_owner_id: string;
          p_stage: string;
          p_progress: number;
          p_message?: string | null;
        };
        Returns: boolean;
      };
      record_job_attempt_checkpoint: {
        Args: {
          p_job_id: string;
          p_owner_id: string;
          p_retry_count: number;
          p_stage: string;
          p_progress: number;
          p_message?: string | null;
        };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
    Tables: {
      account_plans: {
        Row: {
          owner_id: string;
          plan: "plus" | "max";
          own_ai: boolean;
          started_at: string;
          ends_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      user_consents: {
        Row: {
          owner_id: string;
          consent_version: string;
          terms_agreed: boolean;
          privacy_agreed: boolean;
          age_14_or_older: boolean;
          agreed_at: string;
        };
        Insert: Database["public"]["Tables"]["user_consents"]["Row"];
        Update: Partial<Database["public"]["Tables"]["user_consents"]["Row"]>;
        Relationships: [];
      };
      assignment_project_deletions: {
        Row: { owner_id: string; id: string };
        Insert: Database["public"]["Tables"]["assignment_project_deletions"]["Row"];
        Update: never;
        Relationships: [];
      };
      assignment_workspaces: {
        Row: {
          owner_id: string;
          scope: string;
          id: string;
          title: string;
          version: number;
          snapshot: Json;
        };
        Insert: Database["public"]["Tables"]["assignment_workspaces"]["Row"];
        Update: Partial<Database["public"]["Tables"]["assignment_workspaces"]["Row"]>;
        Relationships: [];
      };
      lecture_recordings: {
        Row: {
          id: string;
          owner_id: string;
          course_id: string | null;
          title: string;
          source: "record" | "upload";
          recorded_at: string;
          duration_seconds: number;
          mime_type: string;
          size_bytes: number;
          storage_path: string | null;
          audio_expires_at: string | null;
          audio_deleted_at: string | null;
          status: "uploading" | "processing" | "ready" | "error";
          stage: "transcribing" | "organizing" | null;
          error_message: string | null;
          bookmarks: Json;
          transcript_source: "gemini" | "live" | null;
          transcript: Json | null;
          notes: Json | null;
          linked_material_ids: string[];
          consent_at: string;
          cost_usd: number;
          processing_started_at: string | null;
          material_id: string | null;
          stalled_runs: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          course_id?: string | null;
          title: string;
          source: "record" | "upload";
          recorded_at?: string;
          duration_seconds: number;
          mime_type: string;
          size_bytes: number;
          storage_path?: string | null;
          audio_expires_at?: string | null;
          audio_deleted_at?: string | null;
          status?: "uploading" | "processing" | "ready" | "error";
          stage?: "transcribing" | "organizing" | null;
          error_message?: string | null;
          bookmarks?: Json;
          transcript_source?: "gemini" | "live" | null;
          transcript?: Json | null;
          notes?: Json | null;
          linked_material_ids?: string[];
          consent_at: string;
          cost_usd?: number;
          processing_started_at?: string | null;
          material_id?: string | null;
          stalled_runs?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["lecture_recordings"]["Insert"]>;
        Relationships: [];
      };
      tool_conversations: {
        Row: {
          id: string;
          owner_id: string;
          tool: string;
          title: string;
          job_id: string | null;
          files: Json;
          plan: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          owner_id: string;
          tool: string;
          title: string;
          job_id?: string | null;
          files?: Json;
          plan?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["tool_conversations"]["Insert"]>;
        Relationships: [];
      };
      tool_conversation_turns: {
        Row: {
          id: string;
          thread_id: string;
          owner_id: string;
          mode: "chat" | "finish";
          prompt: string;
          state: "answering" | "done" | "error";
          reply: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          thread_id: string;
          owner_id: string;
          mode: "chat" | "finish";
          prompt: string;
          state?: "answering" | "done" | "error";
          reply?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["tool_conversation_turns"]["Insert"]>;
        Relationships: [];
      };
      universities: {
        Row: {
          id: string;
          name: string;
          region: string;
          campus: string;
          school_type: string;
          homepage: string | null;
          source_date: string;
          search_key: string;
        };
        Insert: Omit<Database["public"]["Tables"]["universities"]["Row"], "search_key">;
        Update: Partial<Database["public"]["Tables"]["universities"]["Insert"]>;
        Relationships: [];
      };
      university_calendar_feeds: {
        Row: {
          university_id: string;
          academic_year: number;
          source_url: string;
          checked_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["university_calendar_feeds"]["Row"],
          "checked_at"
        > & { checked_at?: string };
        Update: Partial<Database["public"]["Tables"]["university_calendar_feeds"]["Insert"]>;
        Relationships: [];
      };
      university_academic_events: {
        Row: {
          id: string;
          university_id: string;
          academic_year: number;
          starts_on: string;
          ends_on: string;
          title: string;
        };
        Insert: Omit<Database["public"]["Tables"]["university_academic_events"]["Row"], "id"> & {
          id?: string;
        };
        Update: Partial<Database["public"]["Tables"]["university_academic_events"]["Insert"]>;
        Relationships: [];
      };
      university_calendar_submissions: {
        Row: {
          id: string;
          university_id: string;
          academic_year: number;
          submitted_by: string | null;
          source_url: string | null;
          source_kind: "url" | "file";
          events: Json;
          status: "pending" | "approved" | "rejected";
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          university_id: string;
          academic_year: number;
          submitted_by: string | null;
          source_url?: string | null;
          source_kind: "url" | "file";
          events: Json;
        };
        Update: Partial<Database["public"]["Tables"]["university_calendar_submissions"]["Row"]>;
        Relationships: [];
      };
      calendar_subscriptions: {
        Row: { owner_id: string; token_hash: string; issued_at: string };
        Insert: { owner_id: string; token_hash: string; issued_at?: string };
        Update: Partial<Database["public"]["Tables"]["calendar_subscriptions"]["Insert"]>;
        Relationships: [];
      };
      feedback: {
        Row: {
          id: string;
          owner_id: string;
          target_type: "summary" | "quiz_item";
          target_id: string;
          generation_id: string | null;
          rating: number;
          category: string;
          body: string | null;
          status: "new" | "triaged" | "accepted" | "wontfix";
          admin_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          target_type: "summary" | "quiz_item";
          target_id: string;
          generation_id?: string | null;
          rating: number;
          category: string;
          body?: string | null;
          status?: "new" | "triaged" | "accepted" | "wontfix";
          admin_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["feedback"]["Insert"]>;
        Relationships: [];
      };
      ai_budget_reservations: {
        Row: {
          id: string;
          owner_id: string;
          amount_usd: number;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          amount_usd: number;
          expires_at: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_budget_reservations"]["Insert"]>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string | null;
          university_id: string | null;
          display_name: string | null;
          university: string | null;
          department: string | null;
          year: number | null;
          semester_year: number | null;
          semester_term: "spring" | "fall" | null;
          weak_spots: string[] | null;
          preferred_style: "visual" | "text" | "practice" | null;
          weekly_hours: number | null;
          pal: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          display_name?: string | null;
          university?: string | null;
          university_id?: string | null;
          department?: string | null;
          year?: number | null;
          semester_year?: number | null;
          semester_term?: "spring" | "fall" | null;
          weak_spots?: string[] | null;
          preferred_style?: "visual" | "text" | "practice" | null;
          weekly_hours?: number | null;
          pal?: Json | null;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          professor: string | null;
          target_grade: "A+" | "A" | "B+" | "B" | null;
          color: string | null;
          archived: boolean;
          schedule: Json | null;
          location: string | null;
          term_start: string | null;
          term_end: string | null;
          semester_year: number | null;
          semester_term: "spring" | "summer" | "fall" | "winter" | null;
          credits: number | null;
          grade: "A+" | "A0" | "B+" | "B0" | "C+" | "C0" | "D+" | "D0" | "F" | "P" | "NP" | null;
          /** 0010: semester=정규 강의, personal=자격증·개인 공부 */
          category: "semester" | "personal";
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          professor?: string | null;
          target_grade?: "A+" | "A" | "B+" | "B" | null;
          color?: string | null;
          archived?: boolean;
          schedule?: Json | null;
          location?: string | null;
          term_start?: string | null;
          term_end?: string | null;
          semester_year?: number | null;
          semester_term?: "spring" | "summer" | "fall" | "winter" | null;
          credits?: number | null;
          grade?: "A+" | "A0" | "B+" | "B0" | "C+" | "C0" | "D+" | "D0" | "F" | "P" | "NP" | null;
          category?: "semester" | "personal";
        };
        Update: Partial<Database["public"]["Tables"]["courses"]["Insert"]>;
        Relationships: [];
      };
      semester_goals: {
        Row: {
          id: string;
          owner_id: string;
          semester_year: number;
          semester_term: "spring" | "summer" | "fall" | "winter";
          target_gpa: number | null;
          target_credits: number | null;
          reflection: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          semester_year: number;
          semester_term: "spring" | "summer" | "fall" | "winter";
          target_gpa?: number | null;
          target_credits?: number | null;
          reflection?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["semester_goals"]["Insert"]>;
        Relationships: [];
      };
      course_exam_profiles: {
        Row: {
          course_id: string;
          owner_id: string;
          profile: Json;
          revision: number;
          updated_at: string;
        };
        Insert: { course_id: string; owner_id: string; profile: Json; revision: number };
        Update: Partial<Database["public"]["Tables"]["course_exam_profiles"]["Insert"]>;
        Relationships: [];
      };
      course_exam_sets: {
        Row: {
          id: string;
          course_id: string;
          owner_id: string;
          name: string;
          profile: Json;
          revision: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          owner_id: string;
          name: string;
          profile: Json;
          revision: number;
        };
        Update: Partial<Database["public"]["Tables"]["course_exam_sets"]["Insert"]>;
        Relationships: [];
      };
      course_exam_drafts: {
        Row: {
          owner_id: string;
          course_id: string;
          cache_key: string;
          question: Json;
          model_id: string;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          owner_id: string;
          course_id: string;
          cache_key: string;
          question: Json;
          model_id: string;
          expires_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_exam_drafts"]["Insert"]>;
        Relationships: [];
      };
      study_workspaces: {
        Row: {
          owner_id: string;
          daily_minutes: number;
          plans: Json;
          revision: number;
          updated_at: string;
        };
        Insert: {
          owner_id: string;
          daily_minutes: number;
          plans: Json;
          revision: number;
        };
        Update: Partial<Database["public"]["Tables"]["study_workspaces"]["Insert"]>;
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          owner_id: string;
          endpoint: string;
          endpoint_hash: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          endpoint: string;
          endpoint_hash: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["push_subscriptions"]["Insert"]>;
        Relationships: [];
      };
      daily_digest_settings: {
        Row: {
          owner_id: string;
          enabled: boolean;
          send_hour: number;
          review_enabled: boolean;
          review_hour: number;
          updated_at: string;
        };
        Insert: {
          owner_id: string;
          enabled?: boolean;
          send_hour?: number;
          review_enabled?: boolean;
          review_hour?: number;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["daily_digest_settings"]["Insert"]>;
        Relationships: [];
      };
      daily_digest_deliveries: {
        Row: {
          id: string;
          owner_id: string;
          subscription_id: string;
          digest_date: string;
          kind: "morning" | "review";
          status: "pending" | "sending" | "sent" | "skipped" | "failed";
          attempts: number;
          available_at: string;
          leased_at: string | null;
          lease_token: string | null;
          sent_at: string | null;
          created_at: string;
        };
        Insert: {
          owner_id: string;
          subscription_id: string;
          digest_date: string;
          kind?: "morning" | "review";
        };
        Update: Partial<Database["public"]["Tables"]["daily_digest_deliveries"]["Row"]>;
        Relationships: [];
      };
      push_reminder_deliveries: {
        Row: {
          id: string;
          owner_id: string;
          event_id: string;
          subscription_id: string;
          starts_at: string;
          reminder_minutes: number;
          due_at: string;
          status: "pending" | "sending" | "sent" | "failed";
          attempts: number;
          available_at: string;
          leased_at: string | null;
          lease_token: string | null;
          sent_at: string | null;
        };
        Insert: {
          owner_id: string;
          event_id: string;
          subscription_id: string;
          starts_at: string;
          reminder_minutes: number;
          due_at: string;
        };
        Update: Partial<Database["public"]["Tables"]["push_reminder_deliveries"]["Row"]>;
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          owner_id: string;
          course_id: string | null;
          source_material_id: string | null;
          kind: "exam" | "assignment" | "presentation" | "class" | "etc";
          title: string;
          notes: string | null;
          starts_at: string;
          ends_at: string | null;
          all_day: boolean;
          weight_percent: number | null;
          confidence: number | null;
          confirmed: boolean;
          color: string | null;
          location: string | null;
          recurrence_rule: string | null;
          repeat_group_id: string | null;
          repeat_index: number | null;
          repeat_frequency: "daily" | "weekly" | "biweekly" | "monthly" | "yearly" | null;
          repeat_until: string | null;
          assignment_project_id: string | null;
          reminder_minutes: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          course_id?: string | null;
          source_material_id?: string | null;
          kind: Database["public"]["Tables"]["events"]["Row"]["kind"];
          title: string;
          notes?: string | null;
          starts_at: string;
          ends_at?: string | null;
          all_day?: boolean;
          weight_percent?: number | null;
          confidence?: number | null;
          confirmed?: boolean;
          color?: string | null;
          location?: string | null;
          recurrence_rule?: string | null;
          repeat_group_id?: string | null;
          repeat_index?: number | null;
          repeat_frequency?: "daily" | "weekly" | "biweekly" | "monthly" | "yearly" | null;
          repeat_until?: string | null;
          assignment_project_id?: string | null;
          reminder_minutes?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["events"]["Insert"]>;
        Relationships: [];
      };
      materials: {
        Row: {
          id: string;
          owner_id: string;
          course_id: string | null;
          title: string;
          type: "lecture" | "assignment" | "exam" | "team" | "syllabus" | "notice";
          original_filename: string | null;
          mime_type: string | null;
          storage_path: string | null;
          original_storage_path: string | null;
          upload_sources: Json;
          study_period: "midterm" | "final" | null;
          page_count: number | null;
          full_text: string | null;
          extracted_keywords: string[] | null;
          summary_payload: Json | null;
          summary_keywords: string[] | null;
          summary_model_id: string | null;
          last_summarized_at: string | null;
          uploaded_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          course_id?: string | null;
          title: string;
          uploaded_at?: string;
          type: Database["public"]["Tables"]["materials"]["Row"]["type"];
          original_filename?: string | null;
          mime_type?: string | null;
          storage_path?: string | null;
          original_storage_path?: string | null;
          upload_sources?: Json;
          study_period?: "midterm" | "final" | null;
          page_count?: number | null;
          full_text?: string | null;
          extracted_keywords?: string[] | null;
          summary_payload?: Json | null;
          summary_keywords?: string[] | null;
          summary_model_id?: string | null;
          last_summarized_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["materials"]["Insert"]>;
        Relationships: [];
      };
      generations: {
        Row: {
          id: string;
          owner_id: string;
          material_id: string | null;
          tool: string;
          model_id: string;
          // 2026-05-28 추가: AI Gateway 도입으로 vendor 라벨 분리 추적. 기존 row는 NULL.
          model_provider: "anthropic" | "google" | null;
          input_tokens: number;
          output_tokens: number;
          cache_read_tokens: number;
          cache_creation_tokens: number;
          cost_usd: number;
          status: "ok" | "rejected" | "error";
          error_message: string | null;
          payload: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          material_id?: string | null;
          tool: string;
          model_id: string;
          model_provider?: "anthropic" | "google" | null;
          input_tokens?: number;
          output_tokens?: number;
          cache_read_tokens?: number;
          cache_creation_tokens?: number;
          cost_usd?: number;
          status?: "ok" | "rejected" | "error";
          error_message?: string | null;
          payload?: Record<string, unknown>;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["generations"]["Insert"]>;
        Relationships: [];
      };
      operation_incidents: {
        Row: {
          id: string;
          owner_id: string;
          source: "job_failure" | "upload_failure" | "job_report" | "upload_report";
          request_id: string | null;
          job_id: string | null;
          material_id: string | null;
          material_title: string | null;
          filename: string | null;
          related_materials: string[];
          source_files: Json;
          tool: string;
          stage: string | null;
          attempt: number | null;
          error_message: string | null;
          user_note: string | null;
          status: "new" | "reviewing" | "resolved";
          occurred_at: string;
          reviewed_at: string | null;
          recovery_requested_at: string | null;
          recovery_requested_by: string | null;
          recovery_completed_at: string | null;
        };
        Insert: Pick<
          Database["public"]["Tables"]["operation_incidents"]["Row"],
          "owner_id" | "source" | "tool"
        > &
          Partial<Database["public"]["Tables"]["operation_incidents"]["Row"]>;
        Update: Partial<
          Pick<Database["public"]["Tables"]["operation_incidents"]["Row"], "status" | "reviewed_at">
        >;
        Relationships: [];
      };
      jobs: {
        Row: {
          id: string;
          owner_id: string;
          material_id: string | null;
          tool: string;
          status: "pending" | "running" | "done" | "error" | "cancelled";
          input_params: Record<string, unknown>;
          result: Record<string, unknown> | null;
          error_message: string | null;
          model_id: string | null;
          input_tokens: number;
          output_tokens: number;
          cache_read_tokens: number;
          cache_creation_tokens: number;
          cost_usd: number;
          generation_id: string | null;
          retry_count: number;
          checkpoint_stage: string;
          checkpoint_progress: number;
          checkpoint_message: string | null;
          checkpoint_updated_at: string;
          checkpoint_history: Json;
          created_at: string;
          started_at: string | null;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          material_id?: string | null;
          tool: string;
          status?: "pending" | "running" | "done" | "error" | "cancelled";
          input_params?: Record<string, unknown>;
          result?: Record<string, unknown> | null;
          error_message?: string | null;
          model_id?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          cache_read_tokens?: number;
          cache_creation_tokens?: number;
          cost_usd?: number;
          generation_id?: string | null;
          retry_count?: number;
          checkpoint_stage?: string;
          checkpoint_progress?: number;
          checkpoint_message?: string | null;
          checkpoint_updated_at?: string;
          checkpoint_history?: Json;
          started_at?: string | null;
          finished_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["jobs"]["Insert"]>;
        Relationships: [];
      };
      quizzes: {
        Row: {
          id: string;
          owner_id: string;
          material_id: string | null;
          course_id: string | null;
          title: string;
          difficulty: "쉬움" | "보통" | "어려움";
          question_count: number;
          questions: Json;
          watermark: string;
          model_id: string;
          generation_id: string | null;
          /** 0013: 'generated'=AI 새 생성 / 'extracted'=PDF 본문에서 그대로 추출 */
          mode: "generated" | "extracted" | "twin";
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          material_id?: string | null;
          course_id?: string | null;
          title: string;
          difficulty?: "쉬움" | "보통" | "어려움";
          question_count: number;
          questions: Json;
          watermark: string;
          model_id: string;
          generation_id?: string | null;
          mode?: "generated" | "extracted" | "twin";
        };
        Update: Partial<Database["public"]["Tables"]["quizzes"]["Insert"]>;
        Relationships: [];
      };
      quiz_attempts: {
        Row: {
          id: string;
          owner_id: string;
          quiz_id: string;
          answers: Json;
          /** 채점 결과 (0009 마이그레이션부터). 그 이전 attempt는 빈 배열. */
          results: Json;
          score: number;
          total: number;
          duration_ms: number | null;
          status: "completed" | "abandoned";
          created_at: string;
          /** Compare-and-set counter for results writes (0067). */
          revision: number;
        };
        Insert: {
          id?: string;
          owner_id: string;
          quiz_id: string;
          answers: Json;
          results?: Json;
          score: number;
          total: number;
          duration_ms?: number | null;
          status?: "completed" | "abandoned";
          revision?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["quiz_attempts"]["Insert"]>;
        Relationships: [];
      };
      attempt_reflections: {
        Row: {
          id: string;
          owner_id: string;
          attempt_id: string;
          readiness: number;
          satisfaction: number;
          causes: string[];
          next_action: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          attempt_id: string;
          readiness: number;
          satisfaction: number;
          causes?: string[];
          next_action?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["attempt_reflections"]["Insert"]>;
        Relationships: [];
      };
      review_cards: {
        Row: {
          id: string;
          owner_id: string;
          quiz_id: string;
          question_id: number;
          due_at: string;
          stability: number;
          difficulty: number;
          scheduled_days: number;
          learning_steps: number;
          reps: number;
          lapses: number;
          state: number;
          last_review_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          quiz_id: string;
          question_id: number;
          due_at?: string;
          stability?: number;
          difficulty?: number;
          scheduled_days?: number;
          learning_steps?: number;
          reps?: number;
          lapses?: number;
          state?: number;
          last_review_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["review_cards"]["Insert"]>;
        Relationships: [];
      };
      /** 0064: 오답 졸업 루프. retry → twin → graduated, 틀리면 retry로. */
      wrong_answer_progress: {
        Row: {
          id: string;
          owner_id: string;
          quiz_id: string;
          question_id: number;
          topic: string | null;
          stage: "retry" | "twin" | "graduated";
          due_at: string;
          misses: number;
          twin_quiz_id: string | null;
          twin_question_id: number | null;
          last_graded_at: string | null;
          graduated_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          quiz_id: string;
          question_id: number;
          topic?: string | null;
          stage?: "retry" | "twin" | "graduated";
          due_at?: string;
          misses?: number;
          twin_quiz_id?: string | null;
          twin_question_id?: number | null;
          last_graded_at?: string | null;
          graduated_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["wrong_answer_progress"]["Insert"]>;
        Relationships: [];
      };
      review_logs: {
        Row: {
          id: string;
          owner_id: string;
          card_id: string;
          rating: number;
          previous_state: number;
          previous_due_at: string;
          reviewed_at: string;
          scheduled_days: number;
          stability: number;
          difficulty: number;
        };
        Insert: {
          id?: string;
          owner_id: string;
          card_id: string;
          rating: number;
          previous_state: number;
          previous_due_at: string;
          reviewed_at?: string;
          scheduled_days: number;
          stability: number;
          difficulty: number;
        };
        Update: Partial<Database["public"]["Tables"]["review_logs"]["Insert"]>;
        Relationships: [];
      };
      /** 0018: 자료 기반 RAG 챗 스레드. material_full_text는 thread 생성 시 동결. */
      chat_threads: {
        Row: {
          id: string;
          owner_id: string;
          material_id: string;
          course_id: string | null;
          title: string;
          material_full_text: string;
          material_snapshot_chars: number;
          created_at: string;
          updated_at: string;
          last_message_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          material_id: string;
          course_id?: string | null;
          title?: string;
          material_full_text: string;
          material_snapshot_chars: number;
          created_at?: string;
          updated_at?: string;
          last_message_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["chat_threads"]["Insert"]>;
        Relationships: [];
      };
      /** 0018: 챗 turn별 row. role=user|assistant, citations는 assistant만. */
      chat_messages: {
        Row: {
          id: string;
          thread_id: string;
          owner_id: string;
          role: "user" | "assistant";
          content: string;
          citations: Json;
          input_tokens: number;
          output_tokens: number;
          cache_read_tokens: number;
          cache_creation_tokens: number;
          cost_usd: number;
          model_id: string | null;
          refusal_reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          thread_id: string;
          owner_id: string;
          role: "user" | "assistant";
          content: string;
          citations?: Json;
          input_tokens?: number;
          output_tokens?: number;
          cache_read_tokens?: number;
          cache_creation_tokens?: number;
          cost_usd?: number;
          model_id?: string | null;
          refusal_reason?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["chat_messages"]["Insert"]>;
        Relationships: [];
      };
    };
  };
}
