const rows = [
  ["あいうえお", "アイウエオ", "a i u e o"],
  ["かきくけこ", "カキクケコ", "ka ki ku ke ko"],
  ["さしすせそ", "サシスセソ", "sa shi su se so"],
  ["たちつてと", "タチツテト", "ta chi tsu te to"],
  ["なにぬねの", "ナニヌネノ", "na ni nu ne no"],
  ["はひふへほ", "ハヒフヘホ", "ha hi fu he ho"],
  ["まみむめも", "マミムメモ", "ma mi mu me mo"],
  ["やゆよ", "ヤユヨ", "ya yu yo"],
  ["らりるれろ", "ラリルレロ", "ra ri ru re ro"],
  ["わをん", "ワヲン", "wa o n"],
] as const;

export const kanaRows = rows.map(([hiragana, katakana, sounds]) =>
  sounds.split(" ").map((sound, index) => ({
    hiragana: hiragana[index],
    katakana: katakana[index],
    sound,
  })),
);

export const soundNotes = [
  [
    "탁음·반탁음",
    "か→が, さ→ざ, た→だ, は→ば・ぱ처럼 점이나 동그라미가 붙으면 소리가 달라져요.",
    "がくせい、パン",
  ],
  [
    "작은 ゃ・ゅ・ょ",
    "앞 글자와 묶어 한 박으로 읽어요. きゃ는 kya, きや는 ki-ya예요.",
    "きゃ、きゅ、きょ",
  ],
  [
    "작은 っ・ッ",
    "다음 자음이 시작되기 전에 한 박을 차지해요. きて와 きって는 다른 말이에요.",
    "きて、きって",
  ],
  [
    "긴 모음",
    "가타카나의 ー는 앞 모음을 늘려요. 히라가나는 단어에 따라 모음을 덧붙여 적어요.",
    "コーヒー、おばあさん",
  ],
  [
    "조사 は・へ・を",
    "조사로 쓰이면 각각 wa·e·o로 읽어요. 단어 속 글자와 구분해요.",
    "わたしは、がっこうへ、ほんを",
  ],
] as const;
