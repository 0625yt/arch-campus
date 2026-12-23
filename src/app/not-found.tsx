import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="glass-card w-full max-w-[480px] rounded-[18px] px-7 py-9 text-center sm:px-10 sm:py-12">
        <h1
          className="text-[20px] wght-700 text-[var(--color-apple-ink)] sm:text-[22px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          페이지를 찾을 수 없어요
        </h1>
        <p
          className="mt-2.5 text-[13.5px] wght-450 leading-[1.6] text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          주소가 바뀌었거나 삭제된 화면이에요.
        </p>
        <div className="mt-7 flex justify-center">
          <Link
            href="/"
            className="rounded-full bg-accent px-3.5 py-2 text-[13px] wght-620 text-on-accent transition-opacity hover:opacity-90"
          >
            처음으로
          </Link>
        </div>
      </div>
    </div>
  );
}
