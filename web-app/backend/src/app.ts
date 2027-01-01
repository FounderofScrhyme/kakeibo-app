import { Hono } from "hono";
import { cors } from "hono/cors";
import { env } from "./env.js";
import { Client } from "pg";

const client = new Client({
  host: "localhost",
  port: 5432,
  database: "kakeibo_db",
  user: "postgres",
  password: "password",
});

await client.connect();

const app = new Hono();

const toYMD = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

app.use(
  "/*",
  cors({
    origin: [env.FRONTEND_URL],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

app.get("/transactions", async (c) => {
  const type = c.req.query("type");
  if (!type || !["income", "expense", "all"].includes(type)) {
    return c.json(
      { message: "typeはincome, expense, allのいずれかである必要があります" },
      400,
    );
  }

  let historyQuery = `select id, item, amount, date from transactions`;
  let countQuery = `select count(*) as total from transactions`;
  const params: string[] = [];

  if (type === "income" || type === "expense") {
    const addTypeQuery =
      type === "income" ? `where amount > 0` : `where amount < 0`;
    historyQuery += addTypeQuery;
    countQuery += addTypeQuery;
  }

  historyQuery += `order by date desc`;

  const historyResult = await client.query(historyQuery, params);
  const countResult = await client.query(countQuery, params);

  const transactions = historyResult.rows.map((row) => ({
    id: parseInt(row.id),
    item: row.item,
    amount: parseInt(row.amount),
    date: toYMD(new Date(row.date)),
  }));

  const totalAmount = transactions.reduce(
    (sum, transaction) => sum + transaction.amount,
    0,
  );

  const result = {
    transactions,
    totalCount: parseInt(countResult.rows[0].total),
    totalAmount,
  };

  return c.json(result, 200);
});

app.post("/transactions", async (c) => {
  const body = await c.req.json();
  const { item, amount, date } = body;

  if (!item || amount === undefined || !date) {
    return c.json({ message: "必須項目が不足しています" }, 400);
  }

  if (typeof amount !== "number" || amount === 0) {
    return c.json({ message: "金額は0以外の数値である必要があります" }, 400);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return c.json({ message: "日付はYYYY-MM-DD形式で入力してください" }, 400);
  }

  const result = await client.query(
    `insert into transactions (item, amount, date) values ($1, $2, $3) returning id, item, amount, date`,
    [item, amount, date],
  );

  const newTransaction = {
    id: parseInt(result.rows[0].id),
    item: result.rows[0].item,
    amount: parseFloat(result.rows[0].amount),
    date: toYMD(new Date(result.rows[0].date)),
  };

  return c.json(newTransaction, 201);
});

export default app;
