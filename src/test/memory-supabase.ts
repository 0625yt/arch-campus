import { randomUUID } from "node:crypto";

/**
 * In-memory stand-in for the parts of the Supabase query builder that the data layer uses,
 * so a flow can run through real route handlers without a database. Filters apply to reads,
 * updates and head counts; column lists are ignored (whole rows come back).
 */
type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

/** Column defaults the database fills in that the code later reads back. */
const DEFAULTS: Record<string, Row> = { quiz_attempts: { revision: 0 } };

export function createMemorySupabase(seed: Record<string, Row[]> = {}) {
  const tables = new Map<string, Row[]>(
    Object.entries(seed).map(([name, rows]) => [
      name,
      rows.map((row) => ({ ...DEFAULTS[name], ...row })),
    ]),
  );
  const table = (name: string) => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name) as Row[];
  };

  function from(name: string) {
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: Row | Row[] | undefined;
    let upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};
    let head = false;
    let single: "one" | "maybe" | null = null;
    let returnRows = false;
    let limit: number | null = null;
    let order: { column: string; ascending: boolean } | null = null;
    const filters: Filter[] = [];

    const run = () => {
      const rows = table(name);
      const now = new Date().toISOString();
      let affected: Row[] = [];
      if (op === "insert" || op === "upsert") {
        const incoming = (Array.isArray(payload) ? payload : [payload]) as Row[];
        const keys = upsertOptions.onConflict?.split(",").map((key) => key.trim());
        for (const value of incoming) {
          const existing = keys
            ? rows.find((row) => keys.every((key) => row[key] === value[key]))
            : undefined;
          if (existing) {
            if (op === "upsert" && !upsertOptions.ignoreDuplicates) Object.assign(existing, value);
            if (op === "insert") return { data: null, error: { message: "duplicate key" } };
            affected.push(existing);
            continue;
          }
          const row = { id: randomUUID(), created_at: now, ...DEFAULTS[name], ...value };
          rows.push(row);
          affected.push(row);
        }
      } else {
        affected = rows.filter((row) => filters.every((filter) => filter(row)));
        if (op === "update") for (const row of affected) Object.assign(row, payload);
        if (op === "delete")
          tables.set(
            name,
            rows.filter((row) => !affected.includes(row)),
          );
      }
      if (op === "select" && order) {
        const { column, ascending } = order;
        affected = [...affected].sort(
          (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
        );
      }
      if (limit !== null) affected = affected.slice(0, limit);
      if (head) return { data: null, error: null, count: affected.length };
      const data = affected.map((row) => ({ ...row }));
      if (single) {
        if (data.length === 0)
          return single === "maybe"
            ? { data: null, error: null }
            : { data: null, error: { message: "no rows" } };
        return { data: data[0], error: null };
      }
      if (op !== "select" && !returnRows) return { data: null, error: null };
      return { data, error: null, count: data.length };
    };

    const chain = {
      select(_columns?: string, options?: { count?: string; head?: boolean }) {
        if (op !== "select") returnRows = true;
        head = Boolean(options?.head);
        return chain;
      },
      insert(value: Row | Row[]) {
        op = "insert";
        payload = value;
        return chain;
      },
      update(value: Row) {
        op = "update";
        payload = value;
        return chain;
      },
      upsert(value: Row | Row[], options: typeof upsertOptions = {}) {
        op = "upsert";
        payload = value;
        upsertOptions = options;
        return chain;
      },
      delete() {
        op = "delete";
        return chain;
      },
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return chain;
      },
      neq(column: string, value: unknown) {
        filters.push((row) => row[column] !== value);
        return chain;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return chain;
      },
      is(column: string, value: unknown) {
        filters.push((row) => (row[column] ?? null) === value);
        return chain;
      },
      lt(column: string, value: string) {
        filters.push((row) => String(row[column]) < value);
        return chain;
      },
      lte(column: string, value: string) {
        filters.push((row) => String(row[column]) <= value);
        return chain;
      },
      gte(column: string, value: string) {
        filters.push((row) => String(row[column]) >= value);
        return chain;
      },
      order(column: string, options: { ascending?: boolean } = {}) {
        order = { column, ascending: options.ascending ?? true };
        return chain;
      },
      limit(value: number) {
        limit = value;
        return chain;
      },
      range() {
        return chain;
      },
      maybeSingle() {
        single = "maybe";
        return Promise.resolve(run());
      },
      single() {
        single = "one";
        return Promise.resolve(run());
      },
      // biome-ignore lint/suspicious/noThenProperty: mirrors the awaitable Supabase builder.
      then(
        resolve: (value: ReturnType<typeof run>) => unknown,
        reject?: (error: unknown) => unknown,
      ) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return chain;
  }

  /** The database functions the data layer calls, with the same all-or-nothing outcome. */
  async function rpc(fn: string, args: Record<string, unknown>) {
    if (fn !== "apply_review_rating") {
      return { data: null, error: { message: `unknown function ${fn}` } };
    }
    const cards = table("review_cards");
    const key = (row: Row) =>
      row.owner_id === args.p_owner_id &&
      row.quiz_id === args.p_quiz_id &&
      row.question_id === args.p_question_id;
    let card = cards.find(key);
    const values = args.p_card as Row;
    if (args.p_expected_updated_at === null) {
      if (card) return { data: null, error: null };
      card = {
        id: randomUUID(),
        owner_id: args.p_owner_id,
        quiz_id: args.p_quiz_id,
        question_id: args.p_question_id,
        created_at: new Date().toISOString(),
        ...values,
      };
      cards.push(card);
    } else {
      if (!card || card.updated_at !== args.p_expected_updated_at)
        return { data: null, error: null };
      Object.assign(card, values);
    }
    table("review_logs").push({
      id: randomUUID(),
      owner_id: args.p_owner_id,
      card_id: card.id,
      ...(args.p_log as Row),
    });
    return { data: card.id, error: null };
  }

  return { client: { from, rpc }, rows: (name: string) => table(name) };
}
