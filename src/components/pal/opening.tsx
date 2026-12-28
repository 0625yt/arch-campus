"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { PAL_TONES, type PalFace, type PalTone, palStill } from "@/lib/pal";
import styles from "./opening.module.css";

/** Long enough to meet the pal, short enough not to wait for it. Counted from the first paint. */
const SHOW_MS = 1300;
/** The small picture is drawn from closer up: its body is this much wider in the same square. */
const SMALL_IS_CLOSER = 1.21;

/**
 * Leaves the pal on the device for public/opening.html. Only where the app has storage of its own
 * (iPhone and iPad home screen, PC app): Chrome shares it with ordinary tabs, which must not get an
 * opening screen, and shows its own picture while an installed app starts.
 */
async function keepForNextTime(tone: PalTone, face: PalFace) {
  const own =
    "archDesktop" in window || (navigator as { standalone?: boolean }).standalone === true;
  if (!own) return;
  try {
    const file = await (await fetch(palStill(face, tone))).blob();
    // The picture itself, not its address: a file would come one frame late, and the pal blink.
    const picture = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    localStorage.setItem(
      "arch-opening",
      JSON.stringify({ picture, colors: PAL_TONES[tone].colors }),
    );
    // Read by public/sw.js.
    await (await caches.open("arch-opening-v1")).put("/opening", new Response());
  } catch {
    // Without storage the app opens as before.
  }
}

/**
 * The first thing seen when the app is opened: the student's pal on its own colour. It then hops
 * into its place at the top left while the home screen appears. The server always sends it, hidden;
 * the script in the root layout turns it on before the first paint (html[data-opening]).
 *
 * From the second time on, public/opening.html shows the same picture from the device while the
 * server is still working, and this one carries on from where that one is.
 */
export function OpeningScreen({ tone, face }: { tone: PalTone; face: PalFace }) {
  const screen = useRef<HTMLDivElement>(null);
  const pal = useRef<HTMLSpanElement>(null);
  const floor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    keepForNextTime(tone, face);
  }, [tone, face]);

  useEffect(() => {
    const root = document.documentElement;
    const box = screen.current;
    const body = pal.current;
    if (!box || !body || root.dataset.opening === undefined) return;
    let left = false;
    const done = () => {
      delete root.dataset.opening;
      root.style.removeProperty("--met");
      root.style.removeProperty("--opening-picture");
    };

    const leave = () => {
      if (left) return;
      left = true;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const home = [...document.querySelectorAll<HTMLElement>("[data-home-pal]")]
        .map((el) => el.getBoundingClientRect())
        .find((rect) => rect.width > 0);
      let jump: Animation | undefined;
      if (home && !calm) {
        const now = body.getBoundingClientRect();
        const x = home.x + home.width / 2 - (now.x + now.width / 2);
        const y = home.y + home.height / 2 - (now.y + now.height / 2);
        const scale = (home.width / now.width) * SMALL_IS_CLOSER;
        jump = body.animate(
          [
            { transform: "none" },
            { transform: "scale(1.08, 0.9)", offset: 0.22, easing: "cubic-bezier(.5,0,.2,1)" },
            { transform: `translate(${x}px, ${y}px) scale(${scale})` },
          ],
          { duration: 620, fill: "forwards" },
        );
      }
      const flies = Boolean(home) && !calm;
      const ground = (flies ? floor.current : box)?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: flies ? 380 : 280,
        delay: flies ? 170 : 0,
        fill: "both",
        easing: "ease-out",
      });
      Promise.all([jump?.finished, ground?.finished]).then(done, done);
    };

    const seen = performance.now() - Number(root.dataset.opening);
    const timer = setTimeout(leave, Math.max(0, SHOW_MS - seen));
    box.addEventListener("pointerdown", leave);
    return () => {
      clearTimeout(timer);
      box.removeEventListener("pointerdown", leave);
    };
  }, []);

  const [top, mid, low] = PAL_TONES[tone].colors;
  return (
    <div
      ref={screen}
      aria-hidden
      className={styles.screen}
      style={{ "--top": top, "--mid": mid, "--low": low } as CSSProperties}
    >
      <span ref={floor} className={styles.ground} />
      <span ref={pal} className={styles.pal}>
        <span
          className={styles.picture}
          style={{ backgroundImage: `var(--opening-picture, url(${palStill(face, tone)}))` }}
        />
      </span>
    </div>
  );
}
