import { GoogleGenAI, FunctionDeclaration, Type, GenerateContentResponse } from "@google/genai";
import { Account, Employee } from "../types";

// Initialize the client with the API key from environment variables
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export interface FinancialContext {
  totalAssets: number;
  totalLiabilities: number;
  totalRevenue: number;
  totalExpenses: number;
  recentTransactions: string[];
  accounts: Account[]; // We need accounts to map names to IDs
}

// --- Tool Definitions ---

const createTransactionTool: FunctionDeclaration = {
  name: 'createTransaction',
  description: 'Record a new financial transaction (expense, revenue, transfer, etc).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      description: {
        type: Type.STRING,
        description: 'Description of the transaction (e.g., "Taxi to airport", "Sale of goods").'
      },
      amount: {
        type: Type.NUMBER,
        description: 'Amount in TMT. Must be positive.'
      },
      debitAccountId: {
        type: Type.STRING,
        description: 'The ID of the account to DEBIT (Asset increases, Expense increases).'
      },
      creditAccountId: {
        type: Type.STRING,
        description: 'The ID of the account to CREDIT (Asset decreases, Income increases).'
      },
      date: {
        type: Type.STRING,
        description: 'ISO Date string (YYYY-MM-DD). Default to today if not specified.'
      }
    },
    required: ['description', 'amount', 'debitAccountId', 'creditAccountId']
  }
};

/**
 * Sends a query to Gemini with financial context and tools
 */
export const askFinancialAssistant = async (query: string, context: FinancialContext): Promise<GenerateContentResponse> => {
  try {
    // Updated to latest flash preview model for better performance and tool calling
    const model = 'gemini-3-flash-preview'; 

    // Create a compact map of accounts for the AI to reference
    const accountsMap = context.accounts.map(a => 
      `ID: "${a.id}", Name: "${a.name}", Type: ${a.type}, Code: ${a.code}`
    ).join('\n');

    const systemInstruction = `
      You are an expert financial assistant for "Global Accounting System" (GAS).
      
      Current Date: ${new Date().toISOString().split('T')[0]}

      YOUR GOAL: Help the user analyze data OR perform actions (add transactions).

      ACCOUNTS DATABASE:
      ${accountsMap}

      RULES FOR CREATING TRANSACTIONS:
      1. Analyze the user's intent to find the correct Debit and Credit accounts from the list above.
      2. If user says "Spent 100 on Food", find an Expense account for Food (Debit) and a Cash/Bank asset account (Credit).
      3. If user says "Received 1000 from Sales", find a Cash/Bank asset account (Debit) and a Revenue account (Credit).
      4. If the exact account name isn't found, pick the most logical match based on the Type.
      5. Always use the exact "ID" from the database list for debitAccountId and creditAccountId.
      
      RULES FOR ANALYSIS:
      - Assets: ${context.totalAssets}
      - Liabilities: ${context.totalLiabilities}
      - Revenue: ${context.totalRevenue}
      - Expenses: ${context.totalExpenses}
      
      IMPORTANT: Always respond in RUSSIAN language, regardless of the input language, unless explicitly asked otherwise.
      Be concise, professional, and helpful.
    `;

    const response = await ai.models.generateContent({
      model: model,
      contents: query,
      config: {
        systemInstruction: systemInstruction,
        tools: [{ functionDeclarations: [createTransactionTool] }],
        temperature: 0.2 // Low temperature for precise tool calling
      }
    });

    return response;

  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
};