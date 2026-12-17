'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import {
  CalendarIcon,
  Camera,
  Check,
  ChevronsUpDown,
  FileUp,
  PlusCircle,
  Download,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ExpenseFormDialog } from '@/components/expense-form-dialog';
import { ExpenseScanDialog } from '@/components/scan-receipt-dialog';
import { ExpenseDetailAction } from '@/components/expense-detail-action';
import { ExpenseDetailScanDialog } from '@/components/expense-detail-scan-dialog';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CSVImportDialog } from '@/components/csv-import-dialog';
import { CSVImportDialogEnhanced } from '@/components/csv-import-dialog-enhanced';
import { ExportExpensesButton } from '@/components/export-expenses-button';
import { ExportExpensesExcelButton } from '@/components/export-expenses-excel-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { Badge } from '@/components/ui/badge';
import { useBudget, type PaymentMethod } from '@/context/budget-context';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { CreditCardSelector } from '@/components/credit-card-selector';
import { EventSelector } from '@/components/event-selector';
import { CreditCard, CREDIT_CARD_FRANCHISE_LABELS } from '@/types/credit-cards';
import { Event, Expense } from '@/types/funds';
import { ExpenseDetailDialog } from '@/components/expense-detail-dialog';
import { useRouter, useSearchParams } from 'next/navigation';

export function ExpensesView() {
  const {
    categories,
    periods,
    expenses,
    activePeriod,
    addExpense,
    updateExpense,
    patchExpense,
    deleteExpense,
    getCategoryById,
    getPeriodById,
    isLoading,
    dataLoaded,
    refreshData,
  } = useBudget();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>(
    searchParams.get('category') || ''
  );
  const [filterCatSearchValue, setFilterCatSearchValue] = useState('');
  const [filterCatDebouncedSearch, setFilterCatDebouncedSearch] = useState('');
  const [filterCatPopoverOpen, setFilterCatPopoverOpen] = useState(false);
  const filterCatDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>(
    searchParams.get('paymentMethod') || ''
  );
  const [creditCardFilter, setCreditCardFilter] = useState<string>(
    searchParams.get('creditCard') || ''
  );
  const [verificationFilter, setVerificationFilter] = useState<string>(
    searchParams.get('verification') || ''
  );

  const [editCatSearchValue, setEditCatSearchValue] = useState('');
  const [editCatDebouncedSearch, setEditCatDebouncedSearch] = useState('');
  const [editCatPopoverOpen, setEditCatPopoverOpen] = useState(false);
  const editCatDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailExpense, setDetailExpense] = useState<Expense | null>(null);
  const [isDetailScanOpen, setIsDetailScanOpen] = useState(false);
  const [detailScanExpense, setDetailScanExpense] = useState<Expense | null>(
    null
  );

  const [editExpense, setEditExpense] = useState<{
    id: string;
    categoryId: string;
    date: Date | undefined;
    event: string;
    paymentMethod: PaymentMethod;
    description: string;
    amount: string;
    creditCardId?: string;
    pending: boolean;
    isVerified: boolean;
    storeName: string;
  } | null>(null);
  const [editExpenseCreditCard, setEditExpenseCreditCard] =
    useState<CreditCard | null>(null);
  const [editExpenseEvent, setEditExpenseEvent] = useState<Event | null>(null);

  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Credit cards state for filtering
  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  const [creditCardsLoading, setCreditCardsLoading] = useState(false);

  // Function to update URL parameters when filters change
  const updateUrlParams = (updates: Record<string, string>) => {
    const current = new URLSearchParams(Array.from(searchParams.entries()));

    Object.entries(updates).forEach(([key, value]) => {
      if (value && value !== '' && value !== 'all') {
        current.set(key, value);
      } else {
        current.delete(key);
      }
    });

    const search = current.toString();
    const query = search ? `?${search}` : '';
    router.push(`${window.location.pathname}${query}`);
  };

  // Refresh data when component mounts to ensure all data is loaded
  useEffect(() => {
    refreshData();
  }, []); // Empty dependency array - only run on mount

  // Fetch credit cards for filtering
  useEffect(() => {
    const fetchCreditCards = async () => {
      setCreditCardsLoading(true);
      try {
        const response = await fetch('/api/credit-cards');
        if (response.ok) {
          const data = await response.json();
          setCreditCards(data.credit_cards || []);
        }
      } catch (error) {
        console.error('Error fetching credit cards for filter:', error);
        setCreditCards([]);
      } finally {
        setCreditCardsLoading(false);
      }
    };

    fetchCreditCards();
  }, []);

  // All categories are available (no fund filter)
  const availableCategories = categories || [];

  const editFilteredCategories = useMemo(() => {
    const sorted = availableCategories
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    const query = editCatDebouncedSearch.trim().toLowerCase();
    if (!query) return sorted;
    return sorted.filter((c) => c.name.toLowerCase().includes(query));
  }, [availableCategories, editCatDebouncedSearch]);

  const handleEditCatSearchChange = (value: string) => {
    setEditCatSearchValue(value);
    if (editCatDebounceRef.current) clearTimeout(editCatDebounceRef.current);
    editCatDebounceRef.current = setTimeout(
      () => setEditCatDebouncedSearch(value),
      300
    );
  };

  const filterFilteredCategories = useMemo(() => {
    const sorted = availableCategories
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    const query = filterCatDebouncedSearch.trim().toLowerCase();
    if (!query) return sorted;
    return sorted.filter((c) => c.name.toLowerCase().includes(query));
  }, [availableCategories, filterCatDebouncedSearch]);

  const handleFilterCatSearchChange = (value: string) => {
    setFilterCatSearchValue(value);
    if (filterCatDebounceRef.current)
      clearTimeout(filterCatDebounceRef.current);
    filterCatDebounceRef.current = setTimeout(
      () => setFilterCatDebouncedSearch(value),
      300
    );
  };

  const handleExpenseAdded = () => {
    // Refresh data after expense is added
    refreshData();
  };

  const handleEditExpense = () => {
    if (
      !editExpense ||
      !editExpense.categoryId ||
      !editExpense.date ||
      !editExpense.description.trim() ||
      !editExpense.amount
    ) {
      toast({
        title: 'Error',
        description: 'Los campos obligatorios no pueden estar vacíos.',
        variant: 'destructive',
      });
      return;
    }

    const amount = Number.parseFloat(editExpense.amount);
    if (isNaN(amount) || amount <= 0) {
      toast({
        title: 'Error',
        description: 'El monto debe ser un número positivo',
        variant: 'destructive',
      });
      return;
    }

    const expense = expenses && expenses.find((e) => e.id === editExpense.id);
    if (!expense) return;

    updateExpense(
      editExpense.id,
      editExpense.categoryId,
      editExpense.date.toISOString(),
      editExpenseEvent?.name || undefined,
      editExpense.paymentMethod,
      editExpense.description,
      amount,
      undefined, // source fund
      undefined, // destination fund
      editExpenseCreditCard?.id,
      editExpense.pending,
      editExpenseEvent?.id,
      editExpense.storeName || undefined,
      editExpense.isVerified
    );

    setEditExpense(null);
    setEditExpenseCreditCard(null);
    setEditExpenseEvent(null);
    setIsEditOpen(false);

    toast({
      title: 'Gasto actualizado',
      description: 'El gasto ha sido actualizado exitosamente',
    });
  };

  const handleDeleteExpense = () => {
    if (deleteId) {
      deleteExpense(deleteId);
      setDeleteId(null);
      setIsDeleteOpen(false);

      toast({
        title: 'Gasto eliminado',
        description: 'El gasto ha sido eliminado exitosamente',
      });
    }
  };

  const markVerified = async (expense: Expense) => {
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_verified: true }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? 'No se pudo verificar el gasto');
      }
      toast({
        title: 'Gasto verificado',
        description: `"${expense.description}" quedó auditado.`,
      });
      await refreshData();
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Error desconocido',
        variant: 'destructive',
      });
    }
  };

  // Local, per-expense update after a detail save (scan or manual): flips the
  // detail button to green without a full refreshData().
  const handleDetailScanSaved = (info: {
    hasDetails: boolean;
    storeName?: string | null;
  }) => {
    if (!detailScanExpense) return;
    const patch: Partial<Expense> = { has_details: info.hasDetails };
    if (info.storeName) patch.store_name = info.storeName;
    patchExpense(detailScanExpense.id, patch);
  };

  const handleManualDetailSaved = (info: { hasDetails: boolean }) => {
    if (!detailExpense) return;
    patchExpense(detailExpense.id, { has_details: info.hasDetails });
  };

  // Sort expenses by date (oldest first)
  const sortedExpenses = (expenses || [])
    .slice()
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Filter expenses by active period, selected category, payment method, and credit card
  const filteredExpenses = sortedExpenses.filter((expense) => {
    // Filter by period
    const periodMatch = activePeriod
      ? expense.period_id === activePeriod.id
      : true;
    // Filter by category
    const categoryMatch =
      categoryFilter === 'all' || !categoryFilter
        ? true
        : expense.category_id === categoryFilter;
    // Filter by payment method
    const paymentMethodMatch =
      paymentMethodFilter === 'all' || !paymentMethodFilter
        ? true
        : expense.payment_method === paymentMethodFilter;
    // Filter by credit card
    const creditCardMatch =
      creditCardFilter === 'all' || !creditCardFilter
        ? true
        : creditCardFilter === 'none'
          ? !expense.credit_card_id
          : expense.credit_card_id === creditCardFilter;
    // Filter by verification status (gastos creados desde el móvil)
    const verificationMatch =
      verificationFilter === 'unverified'
        ? expense.is_verified === false
        : true;

    return (
      periodMatch &&
      categoryMatch &&
      paymentMethodMatch &&
      creditCardMatch &&
      verificationMatch
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Gastos</h1>
          <p className="mt-1 text-muted-foreground">
            {filteredExpenses ? filteredExpenses.length : 0}{' '}
            {filteredExpenses && filteredExpenses.length === 1
              ? 'registro'
              : 'registros'}
            {(categoryFilter !== 'all' && categoryFilter) ||
            (paymentMethodFilter !== 'all' && paymentMethodFilter) ||
            (creditCardFilter !== 'all' && creditCardFilter) ||
            verificationFilter === 'unverified'
              ? ' con los filtros aplicados'
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <ExportExpensesButton />
          <ExportExpensesExcelButton />
          <Button
            componentId="expenses-import-btn"
            variant="outline"
            onClick={() => setIsImportOpen(true)}
          >
            <FileUp className="mr-2 h-4 w-4" />
            Importar CSV
          </Button>
          <Button
            componentId="expenses-scan-btn"
            variant="outline"
            disabled={!dataLoaded}
            onClick={() => setIsScanOpen(true)}
          >
            <Camera className="mr-2 h-4 w-4" />
            Escanear recibo
          </Button>
          <Button
            componentId="expenses-add-btn"
            disabled={!dataLoaded}
            onClick={() => setIsAddOpen(true)}
          >
            <PlusCircle className="mr-2 h-4 w-4" />
            Nuevo Gasto
          </Button>

          <ExpenseScanDialog
            open={isScanOpen}
            onOpenChange={setIsScanOpen}
            onSuccess={handleExpenseAdded}
          />
          <ExpenseFormDialog
            open={isAddOpen}
            onOpenChange={setIsAddOpen}
            onSuccess={handleExpenseAdded}
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registro de Gastos</CardTitle>
          <CardDescription>
            {activePeriod
              ? `Gastos del periodo: ${activePeriod.name}`
              : 'Historial de todos los gastos registrados'}
          </CardDescription>
          <div className="mt-4 space-y-4">
            <div>
              <Label>Filtrar por categoría</Label>
              <Popover
                open={filterCatPopoverOpen}
                onOpenChange={(nextOpen) => {
                  setFilterCatPopoverOpen(nextOpen);
                  if (!nextOpen) {
                    setFilterCatSearchValue('');
                    setFilterCatDebouncedSearch('');
                  }
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={filterCatPopoverOpen}
                    className="mt-1 w-full justify-between"
                  >
                    <span className="truncate">
                      {!categoryFilter || categoryFilter === 'all'
                        ? 'Todas las categorías'
                        : availableCategories.find(
                            (c) => c.id === categoryFilter
                          )?.name || 'Todas las categorías'}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[--radix-popover-trigger-width] p-0"
                  align="start"
                >
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="Buscar categoría..."
                      value={filterCatSearchValue}
                      onValueChange={handleFilterCatSearchChange}
                    />
                    <CommandList>
                      <CommandEmpty>No se encontraron categorías.</CommandEmpty>
                      <CommandGroup>
                        <CommandItem
                          value="all"
                          onSelect={() => {
                            setCategoryFilter('all');
                            updateUrlParams({ category: 'all' });
                            setFilterCatPopoverOpen(false);
                            setFilterCatSearchValue('');
                            setFilterCatDebouncedSearch('');
                          }}
                        >
                          <Check
                            className={cn(
                              'mr-2 h-4 w-4',
                              !categoryFilter || categoryFilter === 'all'
                                ? 'opacity-100'
                                : 'opacity-0'
                            )}
                          />
                          Todas las categorías
                        </CommandItem>
                        {filterFilteredCategories.map((category) => (
                          <CommandItem
                            key={category.id}
                            value={category.id}
                            onSelect={() => {
                              setCategoryFilter(category.id);
                              updateUrlParams({ category: category.id });
                              setFilterCatPopoverOpen(false);
                              setFilterCatSearchValue('');
                              setFilterCatDebouncedSearch('');
                            }}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                categoryFilter === category.id
                                  ? 'opacity-100'
                                  : 'opacity-0'
                              )}
                            />
                            {category.name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div>
              <Label htmlFor="payment-method-filter">
                Filtrar por medio de pago
              </Label>
              <Select
                value={paymentMethodFilter}
                onValueChange={(value) => {
                  setPaymentMethodFilter(value);
                  updateUrlParams({ paymentMethod: value });
                }}
              >
                <SelectTrigger id="payment-method-filter" className="mt-1">
                  <SelectValue placeholder="Todos los medios de pago" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los medios de pago</SelectItem>
                  <SelectItem value="credit">Tarjeta de crédito</SelectItem>
                  <SelectItem value="debit">Tarjeta de débito</SelectItem>
                  <SelectItem value="cash">Efectivo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="credit-card-filter">
                Filtrar por tarjeta de crédito
              </Label>
              <Select
                value={creditCardFilter}
                onValueChange={(value) => {
                  setCreditCardFilter(value);
                  updateUrlParams({ creditCard: value });
                }}
                disabled={creditCardsLoading}
              >
                <SelectTrigger id="credit-card-filter" className="mt-1">
                  <SelectValue placeholder="Todas las tarjetas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las tarjetas</SelectItem>
                  <SelectItem value="none">Sin tarjeta de crédito</SelectItem>
                  {creditCards
                    .slice()
                    .sort((a, b) => a.bank_name.localeCompare(b.bank_name))
                    .map((creditCard) => (
                      <SelectItem key={creditCard.id} value={creditCard.id}>
                        {creditCard.bank_name} -{' '}
                        {CREDIT_CARD_FRANCHISE_LABELS[creditCard.franchise]}{' '}
                        ****{creditCard.last_four_digits}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="verification-filter">Auditoría</Label>
              <Button
                id="verification-filter"
                type="button"
                variant={
                  verificationFilter === 'unverified' ? 'default' : 'outline'
                }
                className={`mt-1 w-full justify-start ${
                  verificationFilter === 'unverified'
                    ? 'bg-amber-500 text-white hover:bg-amber-600'
                    : ''
                }`}
                onClick={() => {
                  const next =
                    verificationFilter === 'unverified' ? '' : 'unverified';
                  setVerificationFilter(next);
                  updateUrlParams({
                    verification: next === 'unverified' ? 'unverified' : '',
                  });
                }}
              >
                <ShieldAlert className="mr-2 h-4 w-4" />
                {verificationFilter === 'unverified'
                  ? 'Mostrando solo sin verificar'
                  : 'Filtrar gastos sin verificar'}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Descripción</TableHead>
                <TableHead>Tienda</TableHead>
                <TableHead>Medio</TableHead>
                <TableHead>Tarjeta</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredExpenses.map((expense) => {
                const category = getCategoryById(expense.category_id);
                return (
                  <TableRow key={expense.id}>
                    <TableCell>
                      {/* Forzar visualización correcta de fechas sin desplazamiento de zona horaria */}
                      {expense.date && typeof expense.date === 'string'
                        ? // Si es string, usar método manual para evitar conversiones automáticas de zona horaria
                          formatDate(
                            new Date(expense.date.split('T')[0] + 'T12:00:00Z')
                          )
                        : formatDate(new Date(expense.date))}
                    </TableCell>
                    <TableCell>{category?.name || 'Desconocida'}</TableCell>
                    <TableCell>
                      {expense.description}
                      {expense.event && (
                        <span className="block text-xs text-muted-foreground">
                          Evento: {expense.event}
                        </span>
                      )}
                      {expense.is_verified === false && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-700/10">
                          <ShieldAlert className="h-3 w-3" />
                          Sin verificar
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {expense.store_name ? (
                        <span className="text-sm">{expense.store_name}</span>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {expense.payment_method === 'credit' && 'Crédito'}
                      {expense.payment_method === 'debit' && 'Débito'}
                      {expense.payment_method === 'cash' && 'Efectivo'}
                    </TableCell>
                    <TableCell>
                      {expense.credit_card_info ? (
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${
                              expense.credit_card_info.is_active
                                ? 'bg-purple-50 text-purple-700 ring-purple-700/10'
                                : 'bg-gray-50 text-gray-600 ring-gray-600/10'
                            }`}
                          >
                            {expense.credit_card_info.bank_name} ****
                            {expense.credit_card_info.last_four_digits}
                          </span>
                          {!expense.credit_card_info.is_active && (
                            <Badge variant="secondary" className="text-xs">
                              Inactiva
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(expense.amount)}
                    </TableCell>
                    <TableCell className="text-right">
                      {expense.is_verified === false && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mr-1 border-amber-300 text-amber-700 hover:bg-amber-50"
                          title="Marcar como verificado (auditoría)"
                          onClick={() => markVerified(expense as Expense)}
                        >
                          <ShieldCheck className="mr-1 h-4 w-4" />
                          Verificar
                        </Button>
                      )}
                      <ExpenseDetailAction
                        expense={expense as Expense}
                        onOpenDetail={() => {
                          setDetailExpense(expense as Expense);
                          setIsDetailOpen(true);
                        }}
                        onScanFromImage={() => {
                          setDetailScanExpense(expense as Expense);
                          setIsDetailScanOpen(true);
                        }}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditExpense({
                            id: expense.id,
                            categoryId: expense.category_id,
                            date: new Date(expense.date),
                            event: expense.event || '',
                            paymentMethod: expense.payment_method,
                            description: expense.description,
                            amount: expense.amount.toString(),
                            creditCardId: expense.credit_card_id,
                            pending: expense.pending || false,
                            isVerified: expense.is_verified !== false,
                            storeName: expense.store_name || '',
                          });
                          // Set the credit card for editing
                          // We'll need to fetch the credit card if it exists
                          if (expense.credit_card_info) {
                            // Create a CreditCard object from the expense credit_card_info
                            const creditCard: CreditCard = {
                              id: expense.credit_card_id!,
                              bank_name: expense.credit_card_info.bank_name,
                              franchise: expense.credit_card_info
                                .franchise as any,
                              last_four_digits:
                                expense.credit_card_info.last_four_digits,
                              is_active:
                                expense.credit_card_info.is_active ?? true,
                              cutoff_day: null,
                              credit_limit: null,
                              created_at: '',
                              updated_at: '',
                            };
                            setEditExpenseCreditCard(creditCard);
                          } else {
                            setEditExpenseCreditCard(null);
                          }
                          // Set the event for editing
                          if (expense.event_id && expense.event_name) {
                            setEditExpenseEvent({
                              id: expense.event_id,
                              name: expense.event_name,
                              created_at: '',
                              updated_at: '',
                            });
                          } else {
                            setEditExpenseEvent(null);
                          }
                          setIsEditOpen(true);
                        }}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => {
                          setDeleteId(expense.id);
                          setIsDeleteOpen(true);
                        }}
                      >
                        Eliminar
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {(!filteredExpenses || filteredExpenses.length === 0) && (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-4 text-center text-muted-foreground"
                  >
                    {!dataLoaded
                      ? 'Cargando gastos...'
                      : 'No hay gastos registrados. Agrega un nuevo gasto para comenzar.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <Dialog
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) {
            setEditExpense(null);
            setEditExpenseCreditCard(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editar Gasto</DialogTitle>
            <DialogDescription>
              Actualiza los detalles del gasto
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Categoría</Label>
              <Popover
                open={editCatPopoverOpen}
                onOpenChange={(nextOpen) => {
                  setEditCatPopoverOpen(nextOpen);
                  if (!nextOpen) {
                    setEditCatSearchValue('');
                    setEditCatDebouncedSearch('');
                  }
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={editCatPopoverOpen}
                    className="w-full justify-between"
                  >
                    <span className="truncate">
                      {editExpense?.categoryId
                        ? availableCategories.find(
                            (c) => c.id === editExpense.categoryId
                          )?.name || 'Selecciona una categoría'
                        : 'Selecciona una categoría'}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[--radix-popover-trigger-width] p-0"
                  align="start"
                >
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="Buscar categoría..."
                      value={editCatSearchValue}
                      onValueChange={handleEditCatSearchChange}
                    />
                    <CommandList>
                      <CommandEmpty>No se encontraron categorías.</CommandEmpty>
                      <CommandGroup>
                        {editFilteredCategories.map((category) => (
                          <CommandItem
                            key={category.id}
                            value={category.id}
                            onSelect={() => {
                              setEditExpense((prev) =>
                                prev
                                  ? { ...prev, categoryId: category.id }
                                  : null
                              );
                              setEditCatPopoverOpen(false);
                              setEditCatSearchValue('');
                              setEditCatDebouncedSearch('');
                            }}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                editExpense?.categoryId === category.id
                                  ? 'opacity-100'
                                  : 'opacity-0'
                              )}
                            />
                            {category.name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-date">Fecha</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="edit-date"
                    variant={'outline'}
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !editExpense?.date && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {editExpense?.date ? (
                      formatDate(editExpense.date)
                    ) : (
                      <span>Selecciona una fecha</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={editExpense?.date}
                    onSelect={(date) =>
                      setEditExpense((prev) =>
                        prev ? { ...prev, date } : null
                      )
                    }
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div className="grid gap-2">
              <Label>Evento (opcional)</Label>
              <EventSelector
                selectedEvent={editExpenseEvent}
                onEventChange={setEditExpenseEvent}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-payment-method">Medio de Pago</Label>
              <RadioGroup
                value={editExpense?.paymentMethod || 'credit'}
                onValueChange={(value) =>
                  setEditExpense((prev) =>
                    prev
                      ? { ...prev, paymentMethod: value as PaymentMethod }
                      : null
                  )
                }
                className="flex space-x-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="credit" id="edit-credit" />
                  <Label htmlFor="edit-credit">Tarjeta de Crédito</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="debit" id="edit-debit" />
                  <Label htmlFor="edit-debit">Tarjeta de Débito</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="cash" id="edit-cash" />
                  <Label htmlFor="edit-cash">Efectivo</Label>
                </div>
              </RadioGroup>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-description">Descripción</Label>
              <Input
                id="edit-description"
                value={editExpense?.description || ''}
                onChange={(e) =>
                  setEditExpense((prev) =>
                    prev ? { ...prev, description: e.target.value } : null
                  )
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-amount">Monto</Label>
              <Input
                id="edit-amount"
                type="number"
                min="0"
                step="0.01"
                value={editExpense?.amount || ''}
                onChange={(e) =>
                  setEditExpense((prev) =>
                    prev ? { ...prev, amount: e.target.value } : null
                  )
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="edit-pending">Pendiente</Label>
                <p className="text-sm text-muted-foreground">
                  Marcar como gasto pendiente de confirmación
                </p>
              </div>
              <Switch
                id="edit-pending"
                checked={editExpense?.pending || false}
                onCheckedChange={(checked) =>
                  setEditExpense((prev) =>
                    prev ? { ...prev, pending: checked } : null
                  )
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/50 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="edit-verified">Verificado</Label>
                <p className="text-sm text-muted-foreground">
                  Gasto auditado (creado desde el móvil con escaneo de recibo)
                </p>
              </div>
              <Switch
                id="edit-verified"
                checked={editExpense?.isVerified ?? true}
                onCheckedChange={(checked) =>
                  setEditExpense((prev) =>
                    prev ? { ...prev, isVerified: checked } : null
                  )
                }
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="edit-credit-card">
                Tarjeta de Crédito (opcional)
              </Label>
              <CreditCardSelector
                selectedCreditCard={editExpenseCreditCard}
                onCreditCardChange={setEditExpenseCreditCard}
                placeholder="Seleccionar tarjeta de crédito..."
                showNoCardOption={true}
                required={false}
                showOnlyActive={true}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-store-name">
                Tienda / Comercio (opcional)
              </Label>
              <Input
                id="edit-store-name"
                placeholder="Ej: Éxito, Carulla..."
                value={editExpense?.storeName || ''}
                onChange={(e) =>
                  setEditExpense((prev) =>
                    prev ? { ...prev, storeName: e.target.value } : null
                  )
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsEditOpen(false);
                setEditExpense(null);
                setEditExpenseCreditCard(null);
              }}
            >
              Cancelar
            </Button>
            <Button onClick={handleEditExpense}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar Gasto</DialogTitle>
            <DialogDescription>
              ¿Estás seguro de que deseas eliminar este gasto? Esta acción no se
              puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDeleteExpense}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <CSVImportDialogEnhanced
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
      />

      {detailExpense && (
        <ExpenseDetailDialog
          open={isDetailOpen}
          onOpenChange={(open) => {
            setIsDetailOpen(open);
            if (!open) setDetailExpense(null);
          }}
          expense={detailExpense}
          onSuccess={handleManualDetailSaved}
        />
      )}

      {detailScanExpense && (
        <ExpenseDetailScanDialog
          open={isDetailScanOpen}
          onOpenChange={(open) => {
            setIsDetailScanOpen(open);
            if (!open) setDetailScanExpense(null);
          }}
          expense={detailScanExpense}
          onSaved={handleDetailScanSaved}
        />
      )}
    </div>
  );
}
