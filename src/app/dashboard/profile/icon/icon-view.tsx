import Image from "next/image";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { type Pal, palIcon, palKey } from "@/lib/pal";
import { PalWash } from "../pal-wash";
import styles from "./icon.module.css";
import { type IconDevice, IconGuide } from "./icon-guide";

/** Shows the app icon with the student's own pal, and how to get it onto this device. */
export function IconView({ pal, device }: { pal: Pal; device: IconDevice }) {
  return (
    <>
      <PalWash tone={pal.tone} />
      <AppleShell width="narrow">
        <BackLink href="/dashboard/profile" label="내 프로필" />
        <div className={styles.show}>
          <Image
            src={palIcon(palKey(pal), 512)}
            alt="내 몽글이가 그려진 arch 앱 아이콘"
            width={132}
            height={132}
            unoptimized
            priority
            className={styles.icon}
          />
          <span className={styles.label}>arch</span>
          <h1 className={styles.title}>앱 아이콘도 내 몽글이로</h1>
        </div>
        <IconGuide device={device} />
      </AppleShell>
    </>
  );
}
