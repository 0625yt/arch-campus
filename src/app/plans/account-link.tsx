"use client";

import Link from "next/link";
import { useSignedIn } from "./use-signed-in";

/** Top bar link: 로그인 for visitors, 내 학기 for signed-in students. */
export function AccountLink({ className }: { className: string }) {
  const signedIn = useSignedIn();
  return (
    <Link href={signedIn ? "/dashboard" : "/login"} className={className}>
      {signedIn ? "내 학기" : "로그인"}
    </Link>
  );
}
