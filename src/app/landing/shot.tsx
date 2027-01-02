import Image from "next/image";
import styles from "./landing.module.css";

/**
 * A capture of the real app in the visitor's theme. Only the shown one is downloaded: the other
 * is `display: none` and lazy.
 */
export function Shot({
  name,
  alt,
  wide = false,
  sizes,
}: {
  name: string;
  alt: string;
  wide?: boolean;
  sizes: string;
}) {
  const size = wide ? { width: 2560, height: 1260 } : { width: 780, height: 1688 };
  const src = (theme: "light" | "dark") =>
    `/landing/blocks/${name}-${wide ? "wide" : "phone"}-${theme}.webp`;
  return (
    <>
      <Image src={src("light")} alt={alt} {...size} sizes={sizes} className={styles.onLight} />
      <Image src={src("dark")} alt={alt} {...size} sizes={sizes} className={styles.onDark} />
    </>
  );
}
