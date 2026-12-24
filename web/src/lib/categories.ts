import type { Category } from "@receipt-scanner/shared";

export const CATEGORY_LABELS: Record<Category, string> = {
  groceries: "Groceries",
  drinks: "Drinks",
  household: "Household",
  drugstore: "Drugstore",
  restaurant: "Restaurant",
  clothing: "Clothing",
  electronics: "Electronics",
  transport: "Transport",
  health: "Health",
  other: "Other",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
