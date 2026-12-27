import Link from "next/link";
import { redirect } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import styles from "./admin.module.css";
import { AdminNav } from "./admin-nav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId || !isAdminUserId(ownerId)) {
    redirect("/");
  }
  return (
    <div className={styles.shell}>
      <div className={styles.bar}>
        <AdminNav />
        <Link href="/dashboard">서비스로 돌아가기</Link>
      </div>
      {children}
    </div>
  );
}
