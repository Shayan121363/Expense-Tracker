import bcrypt from 'bcryptjs';
import pool from '../db.js';
import { defaultCategories } from '../utils/defaultCategories.js';

async function seed() {
    const client = await pool.connect();
    try {
        console.log("Seeding database...");
        await client.query("BEGIN");

        // Create Demo User
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash("demo123", salt);

        const existingUser = await client.query(
            "SELECT id FROM users WHERE email = $1",
            ["demo@example.com"]
        );

        let userId;
        if (existingUser.rows.length === 0) {
            const userRes = await client.query(
                `INSERT INTO users (name, email, password_hash, currency)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id`,
                ["Demo User", "demo@example.com", passwordHash, "USD"]
            );
            userId = userRes.rows[0].id;
            console.log(`Created demo user ID: ${userId}`);
        } else {
            userId = existingUser.rows[0].id;
            console.log(`Demo user exists ID: ${userId}`);
        }

        // Insert Default Categories
        for (const cat of defaultCategories) {
            await client.query(
                `INSERT INTO categories (user_id, name, type, icon, color, is_default)
                 VALUES ($1, $2, $3, $4, $5, true)
                 ON CONFLICT (user_id, name, type) DO NOTHING`,
                [userId, cat.name, cat.type, cat.icon, cat.color]
            );
        }

        // Fetch category IDs
        const catRes = await client.query(
            "SELECT id, name, type FROM categories WHERE user_id = $1",
            [userId]
        );
        const categories = catRes.rows;
        const findCat = (name) => categories.find((c) => c.name === name)?.id;

        // Sample Transactions
        const sampleTxns = [
            { category: "Salary", amount: 4500.00, type: "income", description: "Monthly Tech Salary", date: "2026-08-01" },
            { category: "Freelance", amount: 850.00, type: "income", description: "UI Design Consulting", date: "2026-07-28" },
            { category: "Housing", amount: 1400.00, type: "expense", description: "Apartment Rent", date: "2026-08-01" },
            { category: "Food & Dining", amount: 120.50, type: "expense", description: "Grocery Store Purchase", date: "2026-08-02" },
            { category: "Utilities", amount: 145.00, type: "expense", description: "Electricity & Fiber Internet", date: "2026-08-02" },
            { category: "Entertainment", amount: 65.00, type: "expense", description: "Concert Ticket", date: "2026-07-30" },
            { category: "Transportation", amount: 50.00, type: "expense", description: "EV Charging", date: "2026-08-03" },
        ];

        for (const t of sampleTxns) {
            const categoryId = findCat(t.category);
            await client.query(
                `INSERT INTO transactions (user_id, category_id, amount, type, description, transaction_date)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [userId, categoryId || null, t.amount, t.type, t.description, t.date]
            );
        }

        // Sample Budgets
        const sampleBudgets = [
            { category: "Food & Dining", amount: 500.00, period: "monthly" },
            { category: "Housing", amount: 1500.00, period: "monthly" },
            { category: "Utilities", amount: 200.00, period: "monthly" },
            { category: "Entertainment", amount: 150.00, period: "monthly" },
        ];

        const today = new Date();
        const startOfMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;

        for (const b of sampleBudgets) {
            const categoryId = findCat(b.category);
            if (categoryId) {
                await client.query(
                    `INSERT INTO budgets (user_id, category_id, amount, period, start_date)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (user_id, category_id, period) DO UPDATE SET amount = EXCLUDED.amount`,
                    [userId, categoryId, b.amount, b.period, startOfMonth]
                );
            }
        }

        await client.query("COMMIT");
        console.log("Database seeded successfully!");
    } catch (err) {
        await client.query("ROLLBACK");
        console.error("Seeding error:", err);
    } finally {
        client.release();
        process.exit();
    }
}

seed();
