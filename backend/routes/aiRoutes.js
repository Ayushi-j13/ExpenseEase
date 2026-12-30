
const express = require("express");
const router = express.Router();

const Expense = require("../models/expense");
const authMiddleware = require("../middleware/authMiddleware");

router.use(authMiddleware);

router.get("/insights", async (req, res) => {
  const startTime = Date.now();

  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        message: "Gemini API key is not configured."
      });
    }

    // Fetch only the logged-in user's expenses
    const expenses = await Expense.find({
      user: req.userId
    }).sort({ date: -1 }).limit(500);

    console.log(
      "Database time:",
      Date.now() - startTime,
      "ms"
    );

    if (expenses.length === 0) {
      return res.status(200).json({
        insights: "Add some expenses first to receive AI spending insights."
      });
    }

    // Prepare spending summary
    const total = expenses.reduce(
      (sum, expense) => sum + expense.amount, 0
    );

    const categoryTotals = {};

    expenses.forEach((expense) => {
      categoryTotals[expense.category] =
        (categoryTotals[expense.category] || 0) + expense.amount;
    });

    const monthlyTotals = {};

    expenses.forEach((expense) => {
      const month = new Date(expense.date)
        .toISOString()
        .slice(0, 7);

      monthlyTotals[month] =
        (monthlyTotals[month] || 0) + expense.amount;
    });

    const summary = {
      totalExpenses: total,
      numberOfTransactions: expenses.length,
      categoryWiseSpending: categoryTotals,
      monthlySpending: monthlyTotals
    };

    // Connect to Gemini
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    });

    const geminiStartTime = Date.now();

    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: `
        You are an expense analysis assistant for ExpenseEase.

        Analyze the following expense summary in Indian Rupees.

        Provide:
        1. Overall spending analysis.
        2. Highest spending category.
        3. Monthly spending observations.
        4. Three practical money-saving suggestions.

        Use simple language, clear headings and bullet points.
        Base every observation only on the supplied data.
        Do not invent income or financial information.

        Expense data:
        ${JSON.stringify(summary)}
      `
    });

    console.log(
      "Gemini response time:",
      Date.now() - geminiStartTime,
      "ms"
    );

    res.json({
      insights: response.text
    });

  } catch (error) {
    console.error("Gemini AI Error:", error.message);

    res.status(500).json({
      message: "Unable to generate AI insights. Please try again."
    });
  }
});

module.exports = router;
