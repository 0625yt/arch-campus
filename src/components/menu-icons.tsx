import type { ReactNode } from "react";

/**
 * The five menu icons as soft solid shapes: a rounded outline and one drawn detail. The outline
 * fills in when the menu is selected (see `.soft-icon` in globals.css).
 */
function SoftIcon({ body, children }: { body: ReactNode; children: ReactNode }) {
  return (
    <svg className="soft-icon" width={25} height={25} viewBox="0 0 24 24" fill="none" aria-hidden>
      <g data-part="body" strokeLinejoin="round">
        {body}
      </g>
      <g data-part="detail" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </g>
    </svg>
  );
}

export function HomeIcon() {
  return (
    <SoftIcon
      body={
        <path d="M10 3.5a3.2 3.2 0 0 1 4 0l5.4 4.3a3.7 3.7 0 0 1 1.4 2.9v5.8a4.5 4.5 0 0 1-4.5 4.5H7.7a4.5 4.5 0 0 1-4.5-4.5v-5.8c0-1.1.5-2.2 1.4-2.9z" />
      }
    >
      <path d="M8.8 15.4c1.9 1.5 4.5 1.5 6.4 0" />
    </SoftIcon>
  );
}

export function StudyIcon() {
  return (
    <SoftIcon
      body={
        <path d="M12 6.2C10.2 4.7 7.8 4 5.2 4a2.8 2.8 0 0 0-2.8 2.8v8.9a2.8 2.8 0 0 0 2.7 2.8c2.3.1 4.3.7 5.8 1.9.6.5 1.6.5 2.2 0 1.5-1.2 3.5-1.8 5.8-1.9a2.8 2.8 0 0 0 2.7-2.8V6.8A2.8 2.8 0 0 0 18.8 4c-2.6 0-5 .7-6.8 2.200z" />
      }
    >
      <path d="M12 9v7.6" />
    </SoftIcon>
  );
}

export function ReviewIcon() {
  return (
    <SoftIcon body={<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="6.4" />}>
      <path d="M16.3 13.400a4.6 4.6 0 1 1-.8-4.3" />
      <path d="M16.2 6.700v2.900h-2.9" />
    </SoftIcon>
  );
}

export function CalendarIcon() {
  return (
    <SoftIcon
      body={
        <path d="M8.2 4.6h7.6a5 5 0 0 1 5 5v6.6a5 5 0 0 1-5 5H8.2a5 5 0 0 1-5-5V9.6a5 5 0 0 1 5-5z" />
      }
    >
      <path d="M7.6 9.800h8.8" />
      <path d="M9.2 15l2 1.8 3.7-3.5" />
    </SoftIcon>
  );
}

export function ToolsIcon() {
  return (
    <SoftIcon
      body={
        <>
          <path d="M8 7V6a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v1" style={{ fill: "none" }} />
          <path d="M7.6 7h8.8a4.6 4.6 0 0 1 4.6 4.6v4.6a4.6 4.6 0 0 1-4.6 4.6H7.6A4.6 4.6 0 0 1 3 16.2v-4.6A4.6 4.6 0 0 1 7.6 7z" />
        </>
      }
    >
      <path d="M7.2 12.900h9.6" />
      <path d="M12 11.600v3" />
    </SoftIcon>
  );
}
