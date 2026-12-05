import type { CSSProperties } from "react";
import styles from "./type-in-text.module.css";

export function TypeInText({ text, decorative = false }: { text: string; decorative?: boolean }) {
  const characters = Array.from(text, (character, position) => ({
    id: `${character}-${position}`,
    character,
    position,
  }));
  return (
    <span className={styles.example} aria-hidden={decorative || undefined}>
      {!decorative && <span className="sr-only">{text}</span>}
      <span aria-hidden>
        {characters.map(({ id, character, position }) => (
          <span
            key={id}
            className={styles.character}
            style={{ "--character": position } as CSSProperties}
          >
            {character}
          </span>
        ))}
      </span>
    </span>
  );
}
