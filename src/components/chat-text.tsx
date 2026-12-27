import { Fragment } from "react";
import { keyedItems } from "@/lib/keyed-items";

/** An AI answer as plain text, with **bold** shown bold instead of as asterisks. */
export function ChatText({ text }: { text: string }) {
  const parts = text.split(/\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*/);
  if (parts.length === 1) return text;
  return keyedItems(parts.map((part, index) => ({ part, bold: index % 2 === 1 }))).map(
    ({ key, item }) =>
      item.bold ? (
        <strong key={key} className="wght-650">
          {item.part}
        </strong>
      ) : (
        <Fragment key={key}>{item.part}</Fragment>
      ),
  );
}
