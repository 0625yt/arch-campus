import { notFound } from "next/navigation";

/** Internal tools only: some of these pages run paid AI calls. */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
