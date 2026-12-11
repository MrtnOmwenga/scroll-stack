import postgres from "postgres";

export const sql = postgres(process.env.DATABASE_URL ?? "postgres://cstok:cstok@127.0.0.1:5434/cstok", {
  onnotice: () => {},
  max: 10,
});

export type Sql = typeof sql;
