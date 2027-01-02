"use client";
import { ChatText } from "@/components/chat-text";
import plain from "@/components/plain.module.css";
import { keyedItems } from "@/lib/keyed-items";

export interface ChatBubble {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Array<{ page: number; quote: string }>;
  created_at: string;
}

export function ChatMessageList({
  messages,
  pendingAssistant,
  onJumpPage,
  pageLabel = (page) => `${page}쪽`,
}: {
  messages: ChatBubble[];
  pendingAssistant: string;
  onJumpPage: (page: number) => void;
  pageLabel?: (page: number) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {messages.map((m) => (
        <Bubble key={m.id} message={m} onJumpPage={onJumpPage} pageLabel={pageLabel} />
      ))}
      {pendingAssistant && (
        <Bubble
          message={{
            id: "pending",
            role: "assistant",
            content: pendingAssistant,
            citations: [],
            created_at: new Date().toISOString(),
          }}
          onJumpPage={onJumpPage}
          pageLabel={pageLabel}
          pending
        />
      )}
    </div>
  );
}

function Bubble({
  message,
  onJumpPage,
  pageLabel,
  pending = false,
}: {
  message: ChatBubble;
  onJumpPage: (page: number) => void;
  pageLabel: (page: number) => string;
  pending?: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-[20px] rounded-tr-[6px] bg-action px-4 py-2.5 text-[16px] leading-[1.55] text-on-action">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] rounded-[20px] rounded-tl-[6px] bg-group px-4 py-3">
        <div className="whitespace-pre-wrap text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]">
          <ChatText text={message.content} />
          {pending && (
            <span className="ml-1 inline-block h-3 w-2 animate-pulse bg-[var(--color-apple-muted)] align-baseline" />
          )}
        </div>

        {message.citations.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {keyedItems(message.citations).map(({ item: c, key: contentKey0 }) => (
              <button
                key={contentKey0}
                type="button"
                onClick={() => onJumpPage(c.page)}
                title={c.quote}
                className={plain.button}
              >
                {pageLabel(c.page)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
