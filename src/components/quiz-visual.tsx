import type { QuizVisualData } from "@/lib/quiz-visual";

type Point = { x: number; y: number };
type Chart = Exclude<QuizVisualData, { type: "network" }>;
type Network = Extract<QuizVisualData, { type: "network" }>;

function Edge({ from, to, directed = false }: { from: Point; to: Point; directed?: boolean }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return (
    <span
      className="absolute h-0.5 origin-left bg-[var(--color-apple-action)]"
      style={{
        left: from.x,
        top: from.y,
        width: Math.hypot(dx, dy),
        transform: `rotate(${Math.atan2(dy, dx)}rad)`,
      }}
    >
      {directed && (
        <span className="absolute right-0 top-1/2 -translate-y-1/2 border-y-[5px] border-l-[8px] border-y-transparent border-l-[var(--color-apple-action)]" />
      )}
    </span>
  );
}

function plainLabel(value: string): string {
  return value.replace(/^\$([^$]+)\$$/u, "$1");
}

function ChartPlot({ chart }: { chart: Chart }) {
  const [xLabel, yLabel] = chart.table.headers.map(plainLabel);
  const yValues = chart.points.map((point) => point.y);
  const alt = `${yLabel} · ${chart.points.map((p) => `${plainLabel(p.label)} ${plainLabel(p.printedValue)}`).join(", ")}`;
  if (chart.type === "bar-chart") {
    const min = Math.min(0, ...yValues);
    const max = Math.max(0, ...yValues);
    const pos = (value: number) => ((value - min) / (max - min || 1)) * 100;
    const zero = pos(0);
    return (
      <div role="img" aria-label={`막대 그래프. ${xLabel}, ${alt}`} className="space-y-3">
        <p className="text-xs font-semibold">
          {xLabel} · {yLabel}
        </p>
        {chart.points.map((point) => (
          <div
            key={point.label}
            className="grid grid-cols-[minmax(3rem,6rem)_minmax(5rem,1fr)_auto] items-center gap-2 text-xs"
          >
            <span className="wrap-anywhere">{plainLabel(point.label)}</span>
            <span className="relative h-5 rounded bg-[var(--color-apple-pearl)]">
              <span
                className="absolute inset-y-0 border-l border-[var(--color-apple-muted)]"
                style={{ left: `${zero}%` }}
              />
              <span
                className="absolute inset-y-1 rounded-sm bg-[var(--color-apple-action)]"
                style={{
                  left: `${Math.min(zero, pos(point.y))}%`,
                  width: `${Math.abs(pos(point.y) - zero)}%`,
                }}
              />
            </span>
            <span className="tabular-nums">{plainLabel(point.printedValue)}</span>
          </div>
        ))}
      </div>
    );
  }

  const first = chart.points[0];
  const last = chart.points[chart.points.length - 1];
  const min = Math.min(...yValues);
  const max = Math.max(...yValues);
  const plotLeft = 59;
  const plotBottom = 161;
  const points = chart.points.map(({ x, y }) => ({
    x: plotLeft + ((x - first.x) / (last.x - first.x)) * 253,
    y: max === min ? 91 : plotBottom - ((y - min) / (max - min)) * 140,
  }));
  return (
    <div
      role="img"
      aria-label={`선 그래프. ${xLabel}, ${alt}`}
      className="relative mx-auto h-[210px] w-[332px] text-[11px] tabular-nums"
    >
      <span className="absolute left-0 top-0 font-semibold">{yLabel}</span>
      <span className="absolute left-0" style={{ top: max === min ? 84 : 16 }}>
        {max}
      </span>
      {max !== min && <span className="absolute left-0 top-[154px]">{min}</span>}
      <span className="absolute left-[59px] top-[21px] h-[141px] w-[254px] border-b border-l border-[var(--color-apple-muted)]" />
      <span className="absolute left-[59px] top-[167px] -translate-x-1/2">
        {plainLabel(first.label)}
      </span>
      <span className="absolute left-[312px] top-[167px] -translate-x-1/2">
        {plainLabel(last.label)}
      </span>
      <span className="absolute right-4 top-[187px] font-semibold">{xLabel}</span>
      {points.map((point, index) => (
        <span key={chart.points[index].label}>
          {index > 0 && <Edge from={points[index - 1]} to={point} />}
          <span
            className="absolute z-10 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-apple-action)]"
            style={{ left: point.x, top: point.y }}
          />
        </span>
      ))}
    </div>
  );
}

function NetworkPlot({ network }: { network: Network }) {
  const positions = new Map(
    network.nodes.map((node, index) => {
      const angle = (index / network.nodes.length) * Math.PI * 2 - Math.PI / 2;
      return [node, { x: 166 + Math.cos(angle) * 126, y: 127 + Math.sin(angle) * 94 }];
    }),
  );
  const direction = network.directed ? "→" : "—";
  return (
    <div
      role="img"
      aria-label={`${network.directed ? "방향" : "무방향"} 그래프. ${network.edges.map((e) => `${e.from} ${direction} ${e.to}, 가중치 ${e.weight}`).join(". ")}`}
      className="relative mx-auto h-[254px] w-[332px]"
    >
      {network.edges.map((edge) => {
        const from = positions.get(edge.from)!;
        const to = positions.get(edge.to)!;
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const dx = (to.x - from.x) / length;
        const dy = (to.y - from.y) / length;
        return (
          <span key={`${edge.from}-${edge.to}`}>
            <Edge
              from={{ x: from.x + dx * 16, y: from.y + dy * 16 }}
              to={{ x: to.x - dx * 17, y: to.y - dy * 17 }}
              directed={network.directed}
            />
            <span
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded bg-[var(--color-apple-pearl)] px-1 text-xs font-semibold"
              style={{ left: (from.x + to.x) / 2 - dy * 8, top: (from.y + to.y) / 2 + dx * 8 }}
            >
              {edge.weight}
            </span>
          </span>
        );
      })}
      {[...positions].map(([node, point]) => (
        <span
          key={node}
          className="absolute z-10 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[var(--color-apple-action)] bg-[var(--color-apple-pearl)] font-semibold"
          style={{ left: point.x, top: point.y }}
        >
          {node}
        </span>
      ))}
    </div>
  );
}

export function QuizVisualView({ data }: { data: QuizVisualData }) {
  const network = data.type === "network";
  return (
    <>
      {!network && data.table.before && (
        <p className="mb-2 whitespace-pre-wrap wrap-anywhere">{data.table.before}</p>
      )}
      <section
        aria-label="그래프 영역"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keep scrollable diagrams reachable by keyboard.
        tabIndex={0}
        className="overflow-x-auto rounded-md border border-[var(--color-apple-hairline)] bg-white px-3 py-3"
      >
        {network ? <NetworkPlot network={data} /> : <ChartPlot chart={data} />}
      </section>
      {!network && data.table.after && (
        <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{data.table.after}</p>
      )}
      {data.type !== "bar-chart" && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer py-1 font-semibold">
            {network ? "연결과 가중치 보기" : "그래프 값 보기"}
          </summary>
          <ul className="list-[''] space-y-1">
            {network
              ? data.edges.map(({ from, to, weight }) => (
                  <li key={from + to}>
                    {from} {data.directed ? "→" : "—"} {to} ({weight})
                  </li>
                ))
              : data.points.map((point) => (
                  <li key={point.label}>
                    {plainLabel(data.table.headers[0])} {plainLabel(point.label)},{" "}
                    {plainLabel(data.table.headers[1])} {plainLabel(point.printedValue)}
                  </li>
                ))}
          </ul>
        </details>
      )}
    </>
  );
}
