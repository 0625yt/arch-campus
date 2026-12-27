/** Shown while a dashboard page loads: a title and two groups in the shape most pages take. */
export default function DashboardLoading() {
  return (
    <div
      data-page-loading=""
      className="mx-auto grid w-full max-w-[1200px] gap-7 px-5 pt-3 sm:px-10 sm:pt-6"
      aria-hidden
    >
      <Block className="h-9 w-40 rounded-[12px]" />
      <Block className="h-[138px] rounded-[24px]" />
      <Block className="h-[196px] rounded-[24px]" />
      <Block className="h-[196px] rounded-[24px]" />
    </div>
  );
}

function Block({ className }: { className: string }) {
  return <div className={`soft-skeleton bg-surface-strong ${className}`} />;
}
