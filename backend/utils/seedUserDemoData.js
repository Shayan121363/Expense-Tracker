import { defaultCategories } from "./defaultCategories.js";

const formatDateISO = (date) => date.toISOString().split("T")[0];

const getRelativeDate = (monthsAgo, dayOfMonth) => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const safeDay = Math.min(dayOfMonth, maxDay);
  // Ensure dates in the current month don't go past today
  const cappedDay = monthsAgo === 0 ? Math.min(safeDay, now.getDate()) : safeDay;
  target.setDate(cappedDay);
  return formatDateISO(target);
};

export const seedUserDemoData = async (client, userId) => {
  for (const cat of defaultCategories) {
    await client.query(
      `INSERT INTO categories (user_id, name, type, icon, color, is_default)
       VALUES ($1, $2, $3, $4, $5, true)
       ON CONFLICT (user_id, name, type) DO NOTHING`,
      [userId, cat.name, cat.type, cat.icon, cat.color]
    );
  }

  const existingTxns = await client.query(
    "SELECT COUNT(*)::int AS count FROM transactions WHERE user_id = $1",
    [userId]
  );

  if (existingTxns.rows[0].count > 0) {
    return { seeded: false, transactionsAdded: 0 };
  }

  const catRes = await client.query(
    "SELECT id, name, type FROM categories WHERE user_id = $1",
    [userId]
  );
  const findCat = (name, type) =>
    catRes.rows.find((c) => c.name === name && c.type === type)?.id || null;

  const sampleTransactions = [
    // Current month
    { category: "Salary", amount: 4800.0, type: "income", description: "Monthly Tech Salary", date: getRelativeDate(0, 1) },
    { category: "Freelance", amount: 950.0, type: "income", description: "UI Consulting Project", date: getRelativeDate(0, 5) },
    { category: "Rent", amount: 1400.0, type: "expense", description: "Monthly Apartment Rent", date: getRelativeDate(0, 1) },
    { category: "Groceries", amount: 185.4, type: "expense", description: "Weekly Grocery Run", date: getRelativeDate(0, 3) },
    { category: "Utilities", amount: 142.0, type: "expense", description: "Electricity & Fiber Internet", date: getRelativeDate(0, 4) },
    { category: "Food & Dining", amount: 64.5, type: "expense", description: "Dinner with Friends", date: getRelativeDate(0, 6) },
    { category: "Transportation", amount: 52.0, type: "expense", description: "Fuel & Transit Pass", date: getRelativeDate(0, 7) },
    { category: "Entertainment", amount: 39.99, type: "expense", description: "Streaming & Movie Tickets", date: getRelativeDate(0, 9) },
    { category: "Shopping", amount: 129.0, type: "expense", description: "Desk Accessories", date: getRelativeDate(0, 10) },

    // 1 month ago
    { category: "Salary", amount: 4800.0, type: "income", description: "Monthly Tech Salary", date: getRelativeDate(1, 1) },
    { category: "Investments", amount: 320.0, type: "income", description: "Dividend Payout", date: getRelativeDate(1, 15) },
    { category: "Rent", amount: 1400.0, type: "expense", description: "Monthly Apartment Rent", date: getRelativeDate(1, 1) },
    { category: "Groceries", amount: 410.25, type: "expense", description: "Monthly Groceries", date: getRelativeDate(1, 12) },
    { category: "Food & Dining", amount: 240.0, type: "expense", description: "Cafes & Takeout", date: getRelativeDate(1, 18) },
    { category: "Healthcare", amount: 95.0, type: "expense", description: "Dental Checkup", date: getRelativeDate(1, 20) },

    // 2 months ago
    { category: "Salary", amount: 4600.0, type: "income", description: "Monthly Tech Salary", date: getRelativeDate(2, 1) },
    { category: "Rent", amount: 1400.0, type: "expense", description: "Monthly Apartment Rent", date: getRelativeDate(2, 1) },
    { category: "Utilities", amount: 138.0, type: "expense", description: "Electricity & Internet", date: getRelativeDate(2, 5) },
    { category: "Travel", amount: 380.0, type: "expense", description: "Weekend Train & Hotel", date: getRelativeDate(2, 14) },
    { category: "Shopping", amount: 215.0, type: "expense", description: "Autumn Wardrobe", date: getRelativeDate(2, 22) },
  ];

  for (const txn of sampleTransactions) {
    await client.query(
      `INSERT INTO transactions (user_id, category_id, amount, type, description, transaction_date)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        userId,
        findCat(txn.category, txn.type),
        txn.amount,
        txn.type,
        txn.description,
        txn.date,
      ]
    );
  }

  const monthStart = getRelativeDate(0, 1);
  const sampleBudgets = [
    { category: "Rent", amount: 1500 },
    { category: "Groceries", amount: 500 },
    { category: "Food & Dining", amount: 300 },
    { category: "Transportation", amount: 200 },
    { category: "Entertainment", amount: 150 },
    { category: "Shopping", amount: 250 },
  ];

  for (const b of sampleBudgets) {
    const categoryId = findCat(b.category, "expense");
    if (!categoryId) continue;
    await client.query(
      `INSERT INTO budgets (user_id, category_id, amount, period, start_date)
       VALUES ($1, $2, $3, 'monthly', $4)
       ON CONFLICT (user_id, category_id, period) DO NOTHING`,
      [userId, categoryId, b.amount, monthStart]
    );
  }

  return { seeded: true, transactionsAdded: sampleTransactions.length };
};
