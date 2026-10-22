import pool from '../db.js';
import {
    generateMonthlyInsight,
    generateBudgetAlert,
    generateSavingsTips,
} from '../utils/gemini.js';

export const getUserCurrency = async (userID) => {
    try {
        const result = await pool.query(
            `SELECT currency FROM users WHERE id = $1`,
            [userID]
        );
        return result.rows[0]?.currency || 'USD';
    } catch {
        return 'USD';
    }
};

export const getInsights = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT *
             FROM ai_insights
             WHERE user_id = $1
             ORDER BY created_at DESC LIMIT 50`,
            [req.userID]
        );

        res.json(result.rows);
    } catch (error) {
        console.error("GetInsights error:", error);
        res.status(500).json({ message: "Server error" });
    }
};

const buildMonthlyInsight = async (userID) => {
    const summaryResult = await pool.query(
        `
        WITH current_month AS (
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
            FROM transactions
            WHERE user_id = $1
              AND transaction_date >= date_trunc('month', CURRENT_DATE)
        ),
        breakdown AS (
            SELECT c.name AS category, SUM(t.amount) AS amount
            FROM transactions t
            JOIN categories c ON c.id = t.category_id
            WHERE t.user_id = $1
              AND t.type = 'expense'
              AND t.transaction_date >= date_trunc('month', CURRENT_DATE)
            GROUP BY c.name
            ORDER BY amount DESC
        ),
        trend AS (
            SELECT
                to_char(date_trunc('month', transaction_date), 'YYYY-MM') AS month,
                SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income,
                SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expenses
            FROM transactions
            WHERE user_id = $1
              AND transaction_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '3 months'
              AND transaction_date < date_trunc('month', CURRENT_DATE)
            GROUP BY date_trunc('month', transaction_date)
            ORDER BY month ASC
        )
        SELECT
            (SELECT income FROM current_month) AS income,
            (SELECT expense FROM current_month) AS expense,
            (SELECT COALESCE(json_agg(breakdown), '[]'::json) FROM breakdown) AS breakdown,
            (SELECT COALESCE(json_agg(trend), '[]'::json) FROM trend) AS trend
        `,
        [userID]
    );

    const row = summaryResult.rows[0] || {};
    const totalIncome = parseFloat(row.income || 0);
    const totalExpense = parseFloat(row.expense || 0);
    const balance = totalIncome - totalExpense;
    const savingsRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;
    const currency = await getUserCurrency(userID);

    const content = await generateMonthlyInsight({
        totalIncome,
        totalExpense,
        savingsRate,
        expenseBreakdown: (row.breakdown || []).map((b) => ({
            category: b.category,
            amount: parseFloat(b.amount || 0),
        })),
        previousMonths: (row.trend || []).map((t) => ({
            month: t.month,
            income: parseFloat(t.income || 0),
            expenses: parseFloat(t.expenses || 0),
        })),
        currency,
    });

    const now = new Date();
    const periodStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

    const inserted = await pool.query(
        `INSERT INTO ai_insights (user_id, insight_type, period_start, period_end, current_json)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [userID, 'monthly_summary', periodStart, periodEnd, JSON.stringify(content)]
    );

    return inserted.rows[0];
};

const buildSavingsTips = async (userID) => {
    const categoriesResult = await pool.query(
        `SELECT c.name AS category, SUM(t.amount) AS amount, COUNT(t.id) AS transaction_count
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = $1
           AND t.type = 'expense'
           AND t.transaction_date >= CURRENT_DATE - INTERVAL '30 days'
         GROUP BY c.name
         ORDER BY amount DESC
         LIMIT 5`,
        [userID]
    );

    const incomeResult = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS total_income
         FROM transactions
         WHERE user_id = $1
           AND type = 'income'
           AND transaction_date >= CURRENT_DATE - INTERVAL '30 days'`,
        [userID]
    );

    const monthlyIncome = parseFloat(incomeResult.rows[0]?.total_income || 0);
    const topCategories = categoriesResult.rows.map((c) => ({
        category: c.category,
        amount: parseFloat(c.amount),
        transactionCount: parseInt(c.transaction_count, 10),
    }));

    const currency = await getUserCurrency(userID);

    const content = await generateSavingsTips({
        topCategories,
        monthlyIncome,
        currency,
    });

    const inserted = await pool.query(
        `INSERT INTO ai_insights (user_id, insight_type, current_json)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [userID, 'savings_tips', JSON.stringify(content)]
    );

    return inserted.rows[0];
};

const buildBudgetAlert = async (userID, categoryID) => {
    const budgetResult = await pool.query(
        `SELECT b.*, c.name AS category_name
         FROM budgets b
         JOIN categories c ON c.id = b.category_id
         WHERE b.user_id = $1 AND b.category_id = $2`,
        [userID, categoryID]
    );

    if (budgetResult.rows.length === 0) {
        throw new Error('Budget not found for this category.');
    }

    const budget = budgetResult.rows[0];
    const spendResult = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) as spent
         FROM transactions
         WHERE user_id = $1
           AND category_id = $2
           AND type = 'expense'
           AND transaction_date >= date_trunc('month', CURRENT_DATE)`,
        [userID, categoryID]
    );

    const spendAmount = parseFloat(spendResult.rows[0]?.spent || 0);
    const budgetAmount = parseFloat(budget.amount || 0);

    const now = new Date();
    const daysIntoPeriod = now.getDate();
    const totalPeriodDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const currency = await getUserCurrency(userID);

    const content = await generateBudgetAlert({
        categoryName: budget.category_name,
        budgetAmount,
        spendAmount,
        daysIntoPeriod,
        totalPeriodDays,
        currency,
    });

    const inserted = await pool.query(
        `INSERT INTO ai_insights (user_id, insight_type, current_json)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [userID, 'budget_alert', JSON.stringify(content)]
    );

    return inserted.rows[0];
};

export const generateInsight = async (req, res) => {
    const { type, categoryId } = req.body;
    try {
        let result;
        if (type === 'monthly_summary') {
            result = await buildMonthlyInsight(req.userID);
        } else if (type === 'savings_tips') {
            result = await buildSavingsTips(req.userID);
        } else if (type === 'budget_alert') {
            if (!categoryId) {
                return res.status(400).json({ message: "categoryId is required for budget_alert" });
            }
            result = await buildBudgetAlert(req.userID, categoryId);
        } else {
            return res.status(400).json({ message: "Invalid insight type" });
        }

        res.status(201).json(result);
    } catch (error) {
        console.error("GenerateInsight error:", error);
        res.status(500).json({ message: error.message || "Failed to generate insight" });
    }
};