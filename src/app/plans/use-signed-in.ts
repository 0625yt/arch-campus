"use client";

import { useEffect, useState } from "react";

/**
 * /plans is a static page, so it cannot ask the server who is signed in.
 * The Supabase session cookie is readable in the browser; its presence is
 * enough to choose a label. The proxy still decides what the link opens.
 */
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    setSignedIn(document.cookie.split(";").some((c) => /^\s*sb-.+-auth-token(\.\d+)?=/.test(c)));
  }, []);
  return signedIn;
}
