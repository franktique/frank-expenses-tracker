'use client';

import type React from 'react';

import { createContext, useContext, useEffect, useState } from 'react';
import {
  Category,
  Period,
  Budget,
  Income,
  Expense,
  PaymentMethod,
} from '@/types/funds';
import { CreditCard, CreditCardOperationResult } from '@/types/credit-cards';
import { AppSettings } from '@/types/settings';
import { ActivePeriodStorage } from '@/lib/active-period-storage';
import { loadActivePeriod } from '@/lib/active-period-service';
import {
  applyLocalPeriodSelection,
  installPeriodHeaderFetch,
  setSelectedPeriodId,
} from '@/lib/local-period';

// Every /api/ fetch from this tab carries X-Period-Id (its local period).
// Installed at module load so it precedes the first provider fetch.
installPeriodHeaderFetch();

export type BudgetContextType = {
  categories: Category[];
  periods: Period[];
  budgets: Budget[];
  incomes: Income[];
  expenses: Expense[];
  creditCards: CreditCard[];
  settings: AppSettings | null;
  activePeriod: Period | null;
  isLoading: boolean;
  dataLoaded: boolean; // true when all initial data has been loaded
  error: string | null;
  isDbInitialized: boolean;
  dbConnectionError: boolean;
  connectionErrorDetails: string | null;
  setupDatabase: () => Promise<void>;
  addCategory: (name: string) => Promise<void>;
  updateCategory: (id: string, name: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  addPeriod: (name: string, month: number, year: number) => Promise<void>;
  updatePeriod: (
    id: string,
    name: string,
    month: number,
    year: number
  ) => Promise<void>;
  deletePeriod: (id: string) => Promise<void>;
  /** Select the period this tab works on (local; never touches is_open). */
  openPeriod: (id: string) => Promise<void>;
  /** Unset the period as the global default (is_open = false). */
  closePeriod: (id: string) => Promise<void>;
  /** Mark the period as the global default for instances with no selection. */
  setDefaultPeriod: (id: string) => Promise<void>;
  addBudget: (
    categoryId: string,
    periodId: string,
    expectedAmount: number,
    paymentMethod: PaymentMethod
  ) => Promise<void>;
  updateBudget: (
    id: string,
    expectedAmount: number,
    paymentMethod?: PaymentMethod
  ) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addIncome: (
    periodId: string,
    date: string,
    description: string,
    amount: number,
    event?: string
  ) => Promise<void>;
  updateIncome: (
    id: string,
    periodId: string,
    date: string,
    description: string,
    amount: number,
    event?: string
  ) => Promise<void>;
  deleteIncome: (id: string) => Promise<void>;
  addExpense: (
    categoryId: string,
    periodId: string,
    date: string,
    event: string | undefined,
    paymentMethod: PaymentMethod,
    description: string,
    amount: number,
    sourceFundId?: string,
    destinationFundId?: string,
    creditCardId?: string,
    pending?: boolean,
    eventId?: number,
    storeName?: string,
    isVerified?: boolean
  ) => Promise<Expense>;
  updateExpense: (
    id: string,
    categoryId: string,
    date: string,
    event: string | undefined,
    paymentMethod: PaymentMethod,
    description: string,
    amount: number,
    sourceFundId?: string,
    destinationFundId?: string,
    creditCardId?: string,
    pending?: boolean,
    eventId?: number,
    storeName?: string,
    isVerified?: boolean
  ) => Promise<void>;
  patchExpense: (id: string, patch: Partial<Expense>) => void;
  deleteExpense: (id: string) => Promise<void>;
  addCreditCard: (
    bankName: string,
    franchise: string,
    lastFourDigits: string
  ) => Promise<CreditCard>;
  updateCreditCard: (
    id: string,
    bankName?: string,
    franchise?: string,
    lastFourDigits?: string
  ) => Promise<CreditCard>;
  deleteCreditCard: (id: string) => Promise<void>;
  getCreditCardById: (id: string) => CreditCard | undefined;
  refreshCreditCards: () => Promise<void>;
  getCategoryById: (id: string) => Category | undefined;
  getPeriodById: (id: string) => Period | undefined;
  refreshData: () => Promise<void>;
  validateActivePeriodCache: () => Promise<boolean>;
};

const BudgetContext = createContext<BudgetContextType | undefined>(undefined);

export function BudgetProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activePeriod, setActivePeriod] = useState<Period | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDbInitialized, setIsDbInitialized] = useState(false);
  const [dbConnectionError, setDbConnectionError] = useState(false);
  const [connectionErrorDetails, setConnectionErrorDetails] = useState<
    string | null
  >(null);
  const [isActivePeriodFromCache, setIsActivePeriodFromCache] = useState(false);

  // Helper function to safely update session storage with active period
  const updateActivePeriodCache = (
    period: Period | null,
    operation: 'save' | 'clear'
  ) => {
    try {
      if (operation === 'save' && period) {
        ActivePeriodStorage.saveActivePeriod(period);
        console.log(`Saved active period to cache: ${period.name}`);
      } else if (operation === 'clear') {
        ActivePeriodStorage.clearActivePeriod();
        console.log('Cleared active period from cache');
      }
    } catch (storageError) {
      console.warn(`Failed to ${operation} active period cache:`, storageError);
      // Session storage failure is not critical - the server state is the source of truth
      // The cache will be synchronized on next page load or background sync
    }
  };

  // Check session storage for cached active period on startup
  useEffect(() => {
    const loadCachedActivePeriod = () => {
      try {
        const cachedPeriod = ActivePeriodStorage.loadActivePeriod();
        if (cachedPeriod) {
          setActivePeriod(cachedPeriod);
          setIsActivePeriodFromCache(true);
          console.log('Loaded active period from cache:', cachedPeriod.name);
        }
      } catch (error) {
        console.warn('Failed to load cached active period:', error);
        // Clear corrupted cache
        updateActivePeriodCache(null, 'clear');
      }
    };

    loadCachedActivePeriod();
  }, []);

  // Background synchronization effect: refreshes this tab's period data;
  // it never replaces the local selection with the server default.
  useEffect(() => {
    if (!isDbInitialized || dbConnectionError) {
      return;
    }

    // Set up periodic background sync every 5 minutes
    const syncInterval = setInterval(
      () => {
        syncActivePeriodWithServer();
      },
      5 * 60 * 1000
    ); // 5 minutes

    // Also sync when the component mounts (after initial data load)
    if (!isLoading && activePeriod) {
      const timeoutId = setTimeout(() => {
        syncActivePeriodWithServer();
      }, 2000); // Wait 2 seconds after initial load

      return () => {
        clearInterval(syncInterval);
        clearTimeout(timeoutId);
      };
    }

    return () => {
      clearInterval(syncInterval);
    };
  }, [isDbInitialized, dbConnectionError, isLoading, activePeriod]);

  // Check if database is initialized
  useEffect(() => {
    const checkDbStatus = async () => {
      try {
        const response = await fetch('/api/check-db-status');

        // Handle non-OK responses
        if (!response.ok) {
          let errorMessage = `HTTP error ${response.status}`;

          try {
            // Try to parse as JSON first
            const errorData = await response.json();
            errorMessage = errorData.error || errorMessage;
          } catch (parseError) {
            // If JSON parsing fails, try to get text
            try {
              const errorText = await response.text();
              errorMessage = errorText || errorMessage;
            } catch (textError) {
              // If all else fails, use the status code
              console.error('Failed to parse error response:', textError);
            }
          }

          console.error('Database status check failed:', errorMessage);
          setDbConnectionError(true);
          setConnectionErrorDetails(errorMessage);
          setIsLoading(false);
          return;
        }

        let data;
        try {
          data = await response.json();
        } catch (err) {
          console.error('Error parsing JSON response:', err);
          setDbConnectionError(true);
          setConnectionErrorDetails('Invalid JSON response from server');
          setIsLoading(false);
          return;
        }

        if (!data.connected) {
          setDbConnectionError(true);
          setConnectionErrorDetails(
            data.error || 'Could not connect to database'
          );
          setIsLoading(false);
          return;
        }

        setIsDbInitialized(data.initialized);
        setDbConnectionError(false);
        setConnectionErrorDetails(null);

        if (data.initialized) {
          refreshData(true);
        } else {
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error checking database status:', err);
        setDbConnectionError(true);
        setConnectionErrorDetails((err as Error).message);
        setIsLoading(false);
      }
    };

    checkDbStatus();
  }, []);

  // Setup database
  const setupDatabase = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch('/api/setup-db');

      // Handle non-OK responses
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || `HTTP error ${response.status}`);
      }

      const data = await response.json();
      if (data.success) {
        setIsDbInitialized(true);
        setDbConnectionError(false);
        setConnectionErrorDetails(null);
        await refreshData(true);
      } else {
        throw new Error(data.message || 'Unknown error setting up database');
      }
    } catch (err) {
      setError((err as Error).message);
      setIsLoading(false);
      throw err;
    }
  };

  const refreshData = async (forceInit?: boolean) => {
    // forceInit bypasses the isDbInitialized stale-closure check when called
    // from checkDbStatus/setupDatabase (where the setter has been called but
    // the React state hasn't re-rendered yet).
    if (!(forceInit || isDbInitialized)) {
      setIsLoading(false);
      setDataLoaded(false);
      return;
    }

    setIsLoading(true);
    setDataLoaded(false);
    setError(null);

    try {
      // Fetch categories
      const categoriesResponse = await fetch('/api/categories');
      if (!categoriesResponse.ok) {
        const errorText = await categoriesResponse.text();
        throw new Error(`Failed to fetch categories: ${errorText}`);
      }
      const categoriesData = await categoriesResponse.json();
      setCategories(categoriesData);

      // Fetch periods
      const periodsResponse = await fetch('/api/periods');
      if (!periodsResponse.ok) {
        const errorText = await periodsResponse.text();
        throw new Error(`Failed to fetch periods: ${errorText}`);
      }
      const periodsData = await periodsResponse.json();

      // is_open/isOpen = selected in this tab; server flag kept as is_default
      const { periods: normalizedPeriods, activePeriod: localActivePeriod } =
        applyLocalPeriodSelection(periodsData);

      setPeriods(normalizedPeriods);

      if (localActivePeriod) {
        updateActivePeriodCache(localActivePeriod, 'save');
        setActivePeriod(localActivePeriod);
        setIsActivePeriodFromCache(false);
      } else if (isActivePeriodFromCache || activePeriod) {
        // No selection and no default on the server
        console.log('No period selected nor default on server, clearing cache');
        updateActivePeriodCache(null, 'clear');
        setActivePeriod(null);
        setIsActivePeriodFromCache(false);
      }

      // Fetch budgets
      const budgetsResponse = await fetch('/api/budgets');
      if (!budgetsResponse.ok) {
        const errorText = await budgetsResponse.text();
        throw new Error(`Failed to fetch budgets: ${errorText}`);
      }
      const budgetsData = await budgetsResponse.json();
      setBudgets(budgetsData);

      // Fetch incomes
      const incomesResponse = await fetch('/api/incomes');
      if (!incomesResponse.ok) {
        const errorText = await incomesResponse.text();
        throw new Error(`Failed to fetch incomes: ${errorText}`);
      }
      const incomesData = await incomesResponse.json();
      setIncomes(incomesData);

      // Fetch expenses
      const expensesResponse = await fetch('/api/expenses');
      if (!expensesResponse.ok) {
        const errorText = await expensesResponse.text();
        throw new Error(`Failed to fetch expenses: ${errorText}`);
      }
      const expensesData = await expensesResponse.json();
      setExpenses(expensesData);

      // Fetch credit cards
      try {
        const creditCardsResponse = await fetch('/api/credit-cards');
        if (creditCardsResponse.ok) {
          const creditCardsData = await creditCardsResponse.json();
          setCreditCards(creditCardsData);
        } else {
          // Credit cards might not be migrated yet, try migration
          try {
            const migrationResponse = await fetch('/api/migrate-credit-cards', {
              method: 'POST',
            });

            if (migrationResponse.ok) {
              // Migration successful, try fetching credit cards again
              const retryResponse = await fetch('/api/credit-cards');
              if (retryResponse.ok) {
                const creditCardsData = await retryResponse.json();
                setCreditCards(creditCardsData);
              } else {
                // If still fails, set empty array (credit cards are optional)
                setCreditCards([]);
              }
            } else {
              // Migration failed, set empty array (credit cards are optional)
              setCreditCards([]);
            }
          } catch (migrationError) {
            // Migration error, set empty array (credit cards are optional)
            setCreditCards([]);
          }
        }
      } catch (creditCardError) {
        // Credit card fetch error, set empty array (credit cards are optional)
        console.warn('Failed to fetch credit cards:', creditCardError);
        setCreditCards([]);
      }

      // Fetch settings
      try {
        const settingsResponse = await fetch('/api/settings');
        if (settingsResponse.ok) {
          const settingsData = await settingsResponse.json();
          if (settingsData.success && settingsData.settings) {
            setSettings(settingsData.settings);
          }
        } else {
          // Settings might not be initialized yet, try to set up the table
          try {
            const setupResponse = await fetch('/api/setup-settings', {
              method: 'POST',
            });
            if (setupResponse.ok) {
              // Table setup successful, try fetching settings again
              const retryResponse = await fetch('/api/settings');
              if (retryResponse.ok) {
                const settingsData = await retryResponse.json();
                if (settingsData.success && settingsData.settings) {
                  setSettings(settingsData.settings);
                }
              }
            }
          } catch (setupError) {
            console.warn('Failed to set up settings table:', setupError);
          }
        }
      } catch (settingsError) {
        console.warn('Failed to fetch settings:', settingsError);
      }

      // Mark data as loaded only when ALL data has been successfully fetched
      setDataLoaded(true);
    } catch (err) {
      console.error('Error refreshing data:', err);
      setError((err as Error).message);
      setDataLoaded(false);
    } finally {
      setIsLoading(false);
    }
  };

  // Category functions
  const addCategory = async (name: string) => {
    try {
      const response = await fetch('/api/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add category: ${errorText}`);
      }

      const newCategory = await response.json();
      setCategories([...categories, newCategory]);
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updateCategory = async (id: string, name: string) => {
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update category: ${errorText}`);
      }

      const updatedCategory = await response.json();
      setCategories(
        categories.map((cat) => (cat.id === id ? updatedCategory : cat))
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete category: ${errorText}`);
      }

      setCategories((categories || []).filter((cat) => cat.id !== id));
      // Budgets and expenses will be deleted by cascade in the database
      setBudgets((budgets || []).filter((budget) => budget.category_id !== id));
      setExpenses(
        (expenses || []).filter((expense) => expense.category_id !== id)
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Period functions
  const addPeriod = async (name: string, month: number, year: number) => {
    try {
      const response = await fetch('/api/periods', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, month, year }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add period: ${errorText}`);
      }

      const newPeriod = await response.json();
      setPeriods([
        ...periods,
        {
          ...newPeriod,
          is_default: Boolean(newPeriod.is_open),
          is_open: false,
          isOpen: false,
        },
      ]);
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updatePeriod = async (
    id: string,
    name: string,
    month: number,
    year: number
  ) => {
    try {
      const response = await fetch(`/api/periods/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, month, year }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update period: ${errorText}`);
      }

      const serverPeriod = await response.json();
      // Keep this tab's flags: is_open means "selected here", not the DB flag
      const isActive = activePeriod?.id === id;
      const updatedPeriod = {
        ...serverPeriod,
        is_default: Boolean(serverPeriod.is_open),
        is_open: isActive,
        isOpen: isActive,
      };
      setPeriods(
        periods.map((period) => (period.id === id ? updatedPeriod : period))
      );

      // Update active period if needed
      if (activePeriod && activePeriod.id === id) {
        setActivePeriod(updatedPeriod);
        updateActivePeriodCache(updatedPeriod, 'save');
      }
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const deletePeriod = async (id: string) => {
    try {
      const response = await fetch(`/api/periods/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete period: ${errorText}`);
      }

      setPeriods((periods || []).filter((period) => period.id !== id));

      // Clear this tab's selection if it was deleted; the next refresh
      // falls back to the default period
      if (activePeriod && activePeriod.id === id) {
        setActivePeriod(null);
        setSelectedPeriodId(null);
        updateActivePeriodCache(null, 'clear');
      }

      // Budgets and expenses will be deleted by cascade in the database
      setBudgets((budgets || []).filter((budget) => budget.period_id !== id));
      setExpenses(
        (expenses || []).filter((expense) => expense.period_id !== id)
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Select the period for THIS tab only. It no longer calls
  // POST /api/periods/open/{id}: other tabs and the mobile app keep their own
  // period, and is_open stays as the default for new instances.
  const openPeriod = async (id: string) => {
    const periodToOpen = periods.find((p) => p.id === id);
    if (!periodToOpen) {
      const err = new Error('Period not found');
      setError(err.message);
      throw err;
    }

    const selected = { ...periodToOpen, is_open: true, isOpen: true };

    setSelectedPeriodId(id);
    setPeriods(
      periods.map((period) => ({
        ...period,
        is_open: period.id === id,
        isOpen: period.id === id,
      }))
    );
    setActivePeriod(selected);
    updateActivePeriodCache(selected, 'save');

    // Side effect that open/{id} used to run: catch debts up to the period.
    // Forward-only and idempotent, so repeating it per selection is safe; a
    // failure must not undo the selection.
    try {
      const response = await fetch('/api/debt-obligations/sync-to-period', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period_id: id }),
      });
      if (!response.ok) {
        console.warn('Debt sync after period selection failed');
      }
    } catch (syncError) {
      console.warn('Debt sync after period selection failed:', syncError);
    }
  };

  // Mark the period as the global default (is_open) for instances without a
  // local selection. Does not change the period of this or any other tab.
  const setDefaultPeriod = async (id: string) => {
    try {
      const response = await fetch(`/api/periods/open/${id}`, {
        method: 'POST',
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to set default period: ${errorText}`);
      }
      setPeriods((current) =>
        current.map((period) => ({ ...period, is_default: period.id === id }))
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Unset the period as the global default (is_open = false). The tab keeps
  // working on its selected period.
  const closePeriod = async (id: string) => {
    try {
      const response = await fetch(`/api/periods/close/${id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      let responseData;
      try {
        responseData = await response.json();
      } catch {
        throw new Error('Invalid response from server');
      }

      if (!response.ok) {
        const errorCode = responseData.code;
        let errorMessage = responseData.error || 'Failed to close period';

        switch (errorCode) {
          case 'PERIOD_NOT_FOUND':
            errorMessage = 'El periodo no existe o fue eliminado';
            break;
          case 'PERIOD_ALREADY_INACTIVE':
            errorMessage = 'El periodo ya no es el periodo por defecto';
            break;
          case 'DATABASE_CONNECTION_ERROR':
            errorMessage =
              'Error de conexión a la base de datos. Intenta nuevamente.';
            break;
          case 'DATABASE_TIMEOUT':
            errorMessage = 'La operación tardó demasiado. Intenta nuevamente.';
            break;
          default:
            errorMessage = responseData.details || errorMessage;
        }

        const error = new Error(errorMessage);
        (error as any).code = errorCode;
        (error as any).status = response.status;
        throw error;
      }

      setPeriods((current) =>
        current.map((period) =>
          period.id === id ? { ...period, is_default: false } : period
        )
      );
    } catch (err) {
      console.error('Error in closePeriod:', err);
      setError((err as Error).message);
      throw err;
    }
  };

  // Budget functions
  const addBudget = async (
    categoryId: string,
    periodId: string,
    expectedAmount: number,
    paymentMethod: PaymentMethod
  ) => {
    try {
      const response = await fetch('/api/budgets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          categoryId,
          periodId,
          expectedAmount,
          paymentMethod,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add budget: ${errorText}`);
      }

      const newBudget = await response.json();

      // Check if this is an update or a new budget
      const existingIndex = budgets.findIndex(
        (b) => b.category_id === categoryId && b.period_id === periodId
      );

      if (existingIndex >= 0) {
        // Update existing budget
        setBudgets(
          budgets.map((b, i) => (i === existingIndex ? newBudget : b))
        );
      } else {
        // Add new budget
        setBudgets([...budgets, newBudget]);
      }
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updateBudget = async (
    id: string,
    expectedAmount: number,
    paymentMethod?: PaymentMethod
  ) => {
    try {
      const response = await fetch(`/api/budgets/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          expectedAmount,
          ...(paymentMethod ? { paymentMethod } : {}),
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update budget: ${errorText}`);
      }

      const updatedBudget = await response.json();
      setBudgets(
        budgets.map((budget) => (budget.id === id ? updatedBudget : budget))
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const deleteBudget = async (id: string) => {
    try {
      const response = await fetch(`/api/budgets/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete budget: ${errorText}`);
      }

      setBudgets((budgets || []).filter((budget) => budget.id !== id));
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Income functions
  const addIncome = async (
    periodId: string,
    date: string,
    description: string,
    amount: number,
    event?: string
  ) => {
    try {
      const response = await fetch('/api/incomes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          period_id: periodId,
          date,
          description,
          amount,
          event,
          fund_id: undefined, // Fund functionality removed
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add income: ${errorText}`);
      }

      const newIncome = await response.json();
      setIncomes([...incomes, newIncome]);
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updateIncome = async (
    id: string,
    periodId: string,
    date: string,
    description: string,
    amount: number,
    event?: string
  ) => {
    try {
      const response = await fetch(`/api/incomes/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          period_id: periodId,
          date,
          description,
          amount,
          event,
          fund_id: undefined, // Fund functionality removed
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update income: ${errorText}`);
      }

      const updatedIncome = await response.json();
      setIncomes(
        incomes.map((income) => (income.id === id ? updatedIncome : income))
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const deleteIncome = async (id: string) => {
    try {
      const response = await fetch(`/api/incomes/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete income: ${errorText}`);
      }

      setIncomes((incomes || []).filter((income) => income.id !== id));
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Expense functions
  const addExpense = async (
    categoryId: string,
    periodId: string,
    date: string,
    event: string | undefined,
    paymentMethod: PaymentMethod,
    description: string,
    amount: number,
    sourceFundId?: string,
    destinationFundId?: string,
    creditCardId?: string,
    pending?: boolean,
    eventId?: number,
    storeName?: string,
    isVerified?: boolean
  ): Promise<Expense> => {
    try {
      const response = await fetch('/api/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category_id: categoryId,
          period_id: periodId,
          date,
          event,
          event_id: eventId ?? null,
          payment_method: paymentMethod,
          description,
          amount,
          source_fund_id: sourceFundId,
          destination_fund_id: destinationFundId,
          credit_card_id: creditCardId,
          pending,
          store_name: storeName || null,
          is_verified: isVerified,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add expense: ${errorText}`);
      }

      const newExpense = (await response.json()) as Expense;
      setExpenses((current) => [...(current ?? []), newExpense]);
      return newExpense;
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updateExpense = async (
    id: string,
    categoryId: string,
    date: string,
    event: string | undefined,
    paymentMethod: PaymentMethod,
    description: string,
    amount: number,
    sourceFundId?: string,
    destinationFundId?: string,
    creditCardId?: string,
    pending?: boolean,
    eventId?: number,
    storeName?: string,
    isVerified?: boolean
  ) => {
    try {
      const response = await fetch(`/api/expenses/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category_id: categoryId,
          date,
          event,
          event_id: eventId ?? null,
          payment_method: paymentMethod,
          description,
          amount,
          source_fund_id: sourceFundId,
          destination_fund_id: destinationFundId,
          credit_card_id: creditCardId,
          pending,
          store_name: storeName !== undefined ? storeName || null : undefined,
          is_verified: isVerified,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update expense: ${errorText}`);
      }

      const updatedExpense = await response.json();
      setExpenses(
        expenses.map((expense) =>
          expense.id === id ? updatedExpense : expense
        )
      );
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Local-only patch of one expense (e.g. has_details / store_name after a
  // detail save). Deliberately does not hit the API: updateExpense re-runs the
  // fund-balance logic and refreshData refetches everything.
  const patchExpense = (id: string, patch: Partial<Expense>) => {
    setExpenses((current) =>
      (current || []).map((expense) =>
        expense.id === id ? { ...expense, ...patch } : expense
      )
    );
  };

  const deleteExpense = async (id: string) => {
    try {
      const response = await fetch(`/api/expenses/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete expense: ${errorText}`);
      }

      setExpenses((expenses || []).filter((expense) => expense.id !== id));
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  // Validate cached active period against server
  const validateActivePeriodCache = async (): Promise<boolean> => {
    try {
      if (!ActivePeriodStorage.isActivePeriodCached()) {
        return false;
      }

      const result = await loadActivePeriod(1, 1000);

      if (result.success) {
        const serverPeriod = result.period;
        const cachedPeriod = ActivePeriodStorage.loadActivePeriod();

        if (!cachedPeriod || cachedPeriod.id !== serverPeriod.id) {
          // Cache is invalid, update it
          updateActivePeriodCache(serverPeriod, 'save');
          setActivePeriod(serverPeriod);
          return false;
        }

        // Cache is valid, but update with latest server data
        updateActivePeriodCache(serverPeriod, 'save');
        return true;
      } else {
        // No active period on server, clear cache
        updateActivePeriodCache(null, 'clear');
        setActivePeriod(null);
        return false;
      }
    } catch (error) {
      console.warn('Cache validation failed:', error);
      return false;
    }
  };

  // Helper functions
  const getCategoryById = (id: string) => {
    return categories.find((cat) => cat.id === id);
  };

  const getPeriodById = (id: string) => {
    return periods.find((period) => period.id === id);
  };

  // Credit Card functions
  const addCreditCard = async (
    bankName: string,
    franchise: string,
    lastFourDigits: string
  ): Promise<CreditCard> => {
    try {
      const response = await fetch('/api/credit-cards', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bank_name: bankName,
          franchise,
          last_four_digits: lastFourDigits,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to add credit card: ${errorText}`);
      }

      const newCreditCard = await response.json();
      setCreditCards([...creditCards, newCreditCard]);
      return newCreditCard;
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const updateCreditCard = async (
    id: string,
    bankName?: string,
    franchise?: string,
    lastFourDigits?: string
  ): Promise<CreditCard> => {
    try {
      const updateData: any = {};
      if (bankName !== undefined) updateData.bank_name = bankName;
      if (franchise !== undefined) updateData.franchise = franchise;
      if (lastFourDigits !== undefined)
        updateData.last_four_digits = lastFourDigits;

      const response = await fetch(`/api/credit-cards/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updateData),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update credit card: ${errorText}`);
      }

      const updatedCreditCard = await response.json();
      setCreditCards(
        creditCards.map((card) => (card.id === id ? updatedCreditCard : card))
      );
      return updatedCreditCard;
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const deleteCreditCard = async (id: string): Promise<void> => {
    try {
      const response = await fetch(`/api/credit-cards/${id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to delete credit card: ${errorText}`);
      }

      setCreditCards(creditCards.filter((card) => card.id !== id));
    } catch (err) {
      setError((err as Error).message);
      throw err;
    }
  };

  const getCreditCardById = (id: string): CreditCard | undefined => {
    return creditCards.find((card) => card.id === id);
  };

  const refreshCreditCards = async (): Promise<void> => {
    try {
      const response = await fetch('/api/credit-cards');
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to refresh credit cards: ${errorText}`);
      }

      const creditCardsData = await response.json();
      setCreditCards(creditCardsData);
    } catch (err) {
      console.error('Error refreshing credit cards:', err);
      setError((err as Error).message);
      throw err;
    }
  };

  // Background synchronization for active period
  const syncActivePeriodWithServer = async () => {
    try {
      const result = await loadActivePeriod(1, 500); // Single retry with short delay for background sync

      if (result.success) {
        const serverPeriod = result.period;

        // Check if current active period matches server
        if (!activePeriod || activePeriod.id !== serverPeriod.id) {
          console.log('Background sync: Active period changed on server');
          setActivePeriod(serverPeriod);
          updateActivePeriodCache(serverPeriod, 'save');
        } else {
          // Update cache with latest server data
          updateActivePeriodCache(serverPeriod, 'save');
        }
      } else if (result.error.type === 'no_active_period') {
        // No active period on server, clear local state
        if (activePeriod) {
          console.log(
            'Background sync: No active period on server, clearing local state'
          );
          setActivePeriod(null);
          updateActivePeriodCache(null, 'clear');
        }
      }
    } catch (error) {
      console.warn('Background sync failed:', error);
    }
  };

  return (
    <BudgetContext.Provider
      value={{
        categories,
        periods,
        budgets,
        incomes,
        expenses,
        creditCards,
        settings,
        activePeriod,
        isLoading,
        dataLoaded,
        error,
        isDbInitialized,
        dbConnectionError,
        connectionErrorDetails,
        setupDatabase,
        addCategory,
        updateCategory,
        deleteCategory,
        addPeriod,
        updatePeriod,
        deletePeriod,
        openPeriod,
        setDefaultPeriod,
        closePeriod,
        addBudget,
        updateBudget,
        deleteBudget,
        addIncome,
        updateIncome,
        deleteIncome,
        addExpense,
        updateExpense,
        patchExpense,
        deleteExpense,
        addCreditCard,
        updateCreditCard,
        deleteCreditCard,
        getCreditCardById,
        refreshCreditCards,
        getCategoryById,
        getPeriodById,
        refreshData,
        validateActivePeriodCache,
      }}
    >
      {children}
    </BudgetContext.Provider>
  );
}

export function useBudget() {
  const context = useContext(BudgetContext);
  if (context === undefined) {
    throw new Error('useBudget must be used within a BudgetProvider');
  }
  return context;
}

// Re-export types for convenience
export type { PaymentMethod, Income, Period, Budget } from '@/types/funds';
