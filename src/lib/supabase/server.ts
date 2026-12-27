import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { MfaRequiredError, requiresMfa } from "../mfa";
import type { Database } from "./types";

export async function getServerSupabase() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookieOptions: { secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // RSC에서는 set이 막혀있어요. middleware가 세션 갱신을 맡으니 무시 OK.
          }
        },
      },
    },
  );
}

/**
 * The signed-in user, checked with the auth server once per server render: a layout, its page
 * and every data helper that calls getOwnerId() share one network round trip. Outside a render
 * pass (Server Actions, Route Handlers) React's cache does nothing and each call checks again.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  if (data.user && (await requiresMfa(supabase, data.user))) throw new MfaRequiredError();
  return data.user;
});
