"use client";

import { useCallback, useEffect, useState } from "react";

export function useJapaneseAudio() {
  const [message, setMessage] = useState("");
  const stop = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setMessage("");
  }, []);
  useEffect(
    () => () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );

  const speak = useCallback((lines: readonly string[], slow = false) => {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setMessage("이 브라우저에서는 음성 듣기를 사용할 수 없어요.");
      return;
    }
    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const japanese = voices.filter((voice) => /^ja(?:[-_]|$)/i.test(voice.lang));
    if (voices.length && !japanese.length) {
      setMessage("기기 설정에서 일본어 음성을 추가한 뒤 다시 들어 보세요.");
      return;
    }
    const voice = japanese.find((voice) => voice.localService) ?? japanese[0];
    synth.cancel();
    setMessage("");
    for (const line of lines) {
      const utterance = new SpeechSynthesisUtterance(line);
      utterance.lang = "ja-JP";
      utterance.rate = slow ? 0.72 : 0.95;
      if (voice) utterance.voice = voice;
      utterance.onerror = (event) => {
        if (event.error !== "canceled" && event.error !== "interrupted") {
          setMessage("일본어 음성을 재생하지 못했어요. 기기의 음성 설정을 확인해 주세요.");
        }
      };
      synth.speak(utterance);
    }
  }, []);

  return { speak, stop, message };
}

export type Speak = ReturnType<typeof useJapaneseAudio>["speak"];
