import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

let ai = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
  });
} else {
  console.warn(
    "WARNING: GEMINI_API_KEY is not set. Using fallback AI generators."
  );
}

const stripMarkdown = (text) => {
  let cleaned = text.trim();

  if (cleaned.startsWith("```json")) {
    cleaned = cleaned
      .replace(/```json\n?/g, "")
      .replace(/```\n?$/g, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/```\n?$/g, "");
  }

  return cleaned.trim();
};

/* =========================================================
   FALLBACK GENERATORS (Used when API Key is missing or fails)
========================================================= */

const getFallbackMonthlyInsight = ({ totalIncome, totalExpense, savingsRate, currency }) => {
  const healthScore = Math.min(100, Math.max(20, Math.round(savingsRate > 0 ? 50 + savingsRate * 0.5 : 35)));
  const estimatedMonthlySavings = totalIncome > totalExpense ? Math.round((totalIncome - totalExpense) * 0.5) : 0;

  return {
    summary: `Your total income this month is ${currency} ${totalIncome.toFixed(2)} with expenses of ${currency} ${totalExpense.toFixed(2)}. Your current savings rate is ${savingsRate.toFixed(1)}%.`,
    highlights: [
      totalIncome > 0 ? "Active income stream recorded for the period." : "Tracking set up successfully.",
      savingsRate > 20 ? "Solid savings rate achieved above 20% target." : "Clear visibility into top monthly expense channels."
    ],
    concerns: [
      totalExpense > totalIncome ? "Monthly expenses exceed recorded total income." : "Fixed recurring costs represent a substantial portion of budget.",
      "Variable discretionary spending can be further optimized."
    ],
    recommendations: [
      {
        title: "Build Emergency Savings Reserve",
        detail: `Aim to set aside at least 15% of monthly income (${currency} ${(totalIncome * 0.15).toFixed(2)}) into a high-yield reserve.`
      },
      {
        title: "Audit Discretionary Expenses",
        detail: "Review recurring subscriptions and dining expenses to uncover immediate monthly cost reductions."
      },
      {
        title: "Set Category Budget Caps",
        detail: "Define explicit spending limits for your top 3 categories to stay on target every week."
      }
    ],
    topSpendingCategory: "General Expenses",
    estimatedMonthlySavings,
    healthScore
  };
};

const getFallbackBudgetAlert = ({ categoryName, budgetAmount, spendAmount, currency }) => {
  const percent = budgetAmount > 0 ? (spendAmount / budgetAmount) * 100 : 0;
  const severity = percent >= 100 ? "critical" : percent >= 70 ? "warning" : "info";

  return {
    severity,
    title: `${categoryName} Budget Status: ${percent.toFixed(0)}% Used`,
    message: `You have spent ${currency} ${spendAmount.toFixed(2)} out of your ${currency} ${budgetAmount.toFixed(2)} budget for ${categoryName}.`,
    suggestions: [
      "Pace remaining daily purchases in this category.",
      "Reallocate unspent budget from lower-priority categories if needed.",
      "Review itemized transaction receipts for potential savings."
    ]
  };
};

const getFallbackSavingsTips = ({ topCategories, currency }) => {
  const tips = topCategories.length > 0
    ? topCategories.slice(0, 4).map((c) => ({
        category: c.category,
        title: `Optimize spending in ${c.category}`,
        detail: `You spent ${currency} ${c.amount.toFixed(2)} across ${c.transactionCount} transactions in ${c.category}. Setting a weekly threshold can lower this by 15%.`,
        estimatedSavings: Math.round(c.amount * 0.15)
      }))
    : [
        {
          category: "Groceries",
          title: "Meal Plan & Bulk Buying",
          detail: "Plan meals weekly to eliminate impulse purchases and reduce food waste.",
          estimatedSavings: 120
        },
        {
          category: "Subscriptions",
          title: "Audit Recurring Services",
          detail: "Cancel unused streaming services and gym memberships.",
          estimatedSavings: 45
        }
      ];

  return {
    overallTip: "Consistent tracking and weekly category caps are the fastest way to increase your monthly savings rate.",
    tips
  };
};

/* =========================================================
   MONTHLY INSIGHT
========================================================= */

export const generateMonthlyInsight = async ({
  totalIncome,
  totalExpense,
  savingsRate,
  expenseBreakdown,
  previousMonths,
  currency = "USD",
}) => {
  if (!ai) {
    return getFallbackMonthlyInsight({ totalIncome, totalExpense, savingsRate, currency });
  }

  const breakdownText =
    expenseBreakdown.length > 0
      ? expenseBreakdown
          .map(
            (c) =>
              `- ${c.category}: ${currency} ${Number(c.amount).toFixed(2)}`
          )
          .join("\n")
      : "- No expenses recorded yet.";

  const trendText =
    previousMonths.length > 0
      ? previousMonths
          .map(
            (m) =>
              `- ${m.month}: ${currency} ${Number(m.expenses || m.amount || 0).toFixed(2)}`
          )
          .join("\n")
      : "- No previous data available.";

  const prompt = `
Analyze this user's monthly financial data and generate actionable insights.

Currency: ${currency}

Total Income (this month): ${currency} ${Number(totalIncome).toFixed(2)}
Total Expenses (this month): ${currency} ${Number(totalExpense).toFixed(2)}
Savings Rate: ${Number(savingsRate).toFixed(1)}%

Expense breakdown by category:
${breakdownText}

Previous months trend:
${trendText}

Return ONLY valid JSON (no markdown) in this exact structure:

{
  "summary":"2-3 sentence summary",
  "highlights":[
    "Positive observation 1",
    "Positive observation 2"
  ],
  "concerns":[
    "Concern 1",
    "Concern 2"
  ],
  "recommendations":[
    {
      "title":"Short title",
      "detail":"Actionable suggestion"
    }
  ],
  "topSpendingCategory":"Category name or null",
  "estimatedMonthlySavings":0,
  "healthScore":0
}

Rules:
- healthScore must be an integer between 0 and 100.
- Give exactly 3 recommendations.
- Reference actual values from the supplied data.
- Friendly but honest tone.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const cleaned = stripMarkdown(response.text);
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Gemini API error (monthly insight), using fallback:", error.message);
    return getFallbackMonthlyInsight({ totalIncome, totalExpense, savingsRate, currency });
  }
};

/* =========================================================
   BUDGET ALERT
========================================================= */

export const generateBudgetAlert = async ({
  categoryName,
  budgetAmount,
  spendAmount,
  daysIntoPeriod,
  totalPeriodDays,
  currency = "USD",
}) => {
  if (!ai) {
    return getFallbackBudgetAlert({ categoryName, budgetAmount, spendAmount, currency });
  }

  const percentUsed = budgetAmount > 0
    ? ((Number(spendAmount) / Number(budgetAmount)) * 100).toFixed(1)
    : 0;

  const daysRemaining = totalPeriodDays - daysIntoPeriod;

  const prompt = `
A user is tracking a budget.

Generate a helpful budget alert.

Category: ${categoryName}

Budget: ${currency} ${Number(budgetAmount).toFixed(2)}

Spent so far: ${currency} ${Number(spendAmount).toFixed(2)}

Budget Used: ${percentUsed}%

Days into period: ${daysIntoPeriod} of ${totalPeriodDays}

Days remaining: ${daysRemaining}

Return ONLY valid JSON.

{
  "severity":"info",
  "title":"Short alert title",
  "message":"1-2 sentence message referencing the numbers",
  "suggestions":[
    "Suggestion 1",
    "Suggestion 2",
    "Suggestion 3"
  ]
}

Rules:

- info = under 70%
- warning = 70%-100%
- critical = above 100%
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const cleaned = stripMarkdown(response.text);
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Gemini API error (budget alert), using fallback:", error.message);
    return getFallbackBudgetAlert({ categoryName, budgetAmount, spendAmount, currency });
  }
};

/* =========================================================
   SAVINGS TIPS
========================================================= */

export const generateSavingsTips = async ({
  topCategories,
  monthlyIncome,
  currency = "USD",
}) => {
  if (!ai) {
    return getFallbackSavingsTips({ topCategories, currency });
  }

  const categoryText =
    topCategories.length > 0
      ? topCategories
          .map(
            (c) =>
              `- ${c.category}: ${currency} ${Number(c.amount).toFixed(
                2
              )} across ${c.transactionCount} transactions`
          )
          .join("\n")
      : "- No spending data available.";

  const prompt = `
Generate personalized savings tips.

Monthly Income (last 30 days):

${currency} ${Number(monthlyIncome).toFixed(2)}

Top spending categories:

${categoryText}

Return ONLY valid JSON.

{
  "overallTip":"One sentence advice",
  "tips":[
    {
      "category":"Category",
      "title":"Short title",
      "detail":"2-3 sentence suggestion",
      "estimatedSavings":0
    }
  ]
}

Rules:

- Provide exactly 4 tips.
- Each tip must reference one of the supplied categories.
- estimatedSavings should be a realistic monthly amount.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const cleaned = stripMarkdown(response.text);
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Gemini API error (savings tips), using fallback:", error.message);
    return getFallbackSavingsTips({ topCategories, currency });
  }
};