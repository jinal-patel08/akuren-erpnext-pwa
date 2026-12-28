import { apiRequest } from './client';
import { getDoc, listDocs, saveDoc, deleteDoc } from './doctype';
import { runQueryReport } from './reports';
import { isSandboxMode } from './sandboxStore';

function formatYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDmy(ymd) {
  if (!ymd) return '';
  const parts = String(ymd).slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatShortHuman(ymd) {
  if (!ymd) return '';
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });
}

export const AVAILABLE_TIME_PERIODS = [
  'This Month',
  'Last Month',
  'This Week',
  'This Quarter',
  'This Year',
  'Last Week',
  'Last Quarter',
  'Last Year',
];

export function getDatesForTimePeriod(period, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = now.getDay();

  if (period === 'This Month' || period === 'Date Range') {
    return {
      fromDate: formatYmd(new Date(y, m, 1)),
      toDate: formatYmd(new Date(y, m + 1, 0)),
    };
  }
  if (period === 'Last Month') {
    return {
      fromDate: formatYmd(new Date(y, m - 1, 1)),
      toDate: formatYmd(new Date(y, m, 0)),
    };
  }
  if (period === 'This Week') {
    const start = new Date(now);
    start.setDate(now.getDate() - day);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { fromDate: formatYmd(start), toDate: formatYmd(end) };
  }
  if (period === 'Last Week') {
    const end = new Date(now);
    end.setDate(now.getDate() - day - 1);
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    return { fromDate: formatYmd(start), toDate: formatYmd(end) };
  }
  if (period === 'This Quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    return {
      fromDate: formatYmd(new Date(y, qStartMonth, 1)),
      toDate: formatYmd(new Date(y, qStartMonth + 3, 0)),
    };
  }
  if (period === 'Last Quarter') {
    const qStartMonth = Math.floor(m / 3) * 3 - 3;
    return {
      fromDate: formatYmd(new Date(y, qStartMonth, 1)),
      toDate: formatYmd(new Date(y, qStartMonth + 3, 0)),
    };
  }
  if (period === 'This Year') {
    return {
      fromDate: formatYmd(new Date(y, 0, 1)),
      toDate: formatYmd(new Date(y, 11, 31)),
    };
  }
  if (period === 'Last Year') {
    return {
      fromDate: formatYmd(new Date(y - 1, 0, 1)),
      toDate: formatYmd(new Date(y - 1, 11, 31)),
    };
  }
  return {
    fromDate: formatYmd(new Date(y, m, 1)),
    toDate: formatYmd(new Date(y, m + 1, 0)),
  };
}

export async function getCompanyBankAccounts(company) {
  if (!company) return [];
  if (!isSandboxMode()) {
    try {
      const res = await apiRequest(
        '/api/method/erpnext.accounts.doctype.bank_account.bank_account.get_list',
        { params: { company } }
      );
      if (Array.isArray(res?.message)) return res.message;
    } catch {
      // Fallback to getDocList below
    }
  }
  try {
    return await listDocs('Bank Account', {
      fields: [
        'name',
        'account_name',
        'bank',
        'account',
        'account_type',
        'account_subtype',
        'company',
        'is_default',
        'is_credit_card',
        'bank_account_no',
        'last_integration_date',
        'disabled',
      ],
      filters: [
        ['company', '=', company],
        ['is_company_account', '=', 1],
      ],
      orderBy: 'modified desc',
      limit: 100,
    });
  } catch {
    return [];
  }
}

export async function getAccountBalance(bankAccount, company, tillDate) {
  if (!bankAccount || !tillDate) return 0;
  try {
    const res = await apiRequest(
      '/api/method/erpnext.accounts.doctype.bank_reconciliation_tool.bank_reconciliation_tool.get_account_balance',
      {
        params: {
          bank_account: bankAccount,
          company,
          till_date: tillDate,
        },
      }
    );
    return Number(res?.message ?? 0) || 0;
  } catch {
    return 0;
  }
}

export async function getClosingBalanceAsPerStatement(bankAccount, date) {
  if (!bankAccount || !date) return { balance: 0, date: '' };
  try {
    const res = await apiRequest(
      '/api/method/erpnext.accounts.doctype.bank_account.bank_account.get_closing_balance_as_per_statement',
      {
        params: {
          bank_account: bankAccount,
          date,
        },
      }
    );
    return res?.message || { balance: 0, date: '' };
  } catch {
    return { balance: 0, date: '' };
  }
}

export async function setClosingBalanceAsPerStatement({ bankAccount, date, balance }) {
  const res = await apiRequest(
    '/api/method/erpnext.accounts.doctype.bank_account.bank_account.set_closing_balance_as_per_statement',
    {
      method: 'POST',
      body: {
        bank_account: bankAccount,
        date,
        balance,
      },
    }
  );
  return res?.message;
}

export async function getBankTransactions({ bankAccount, fromDate, toDate, allTransactions = false }) {
  if (!bankAccount || !fromDate || !toDate) return [];
  if (!isSandboxMode()) {
    try {
      const res = await apiRequest(
        '/api/method/erpnext.accounts.doctype.bank_reconciliation_tool.bank_reconciliation_tool.get_bank_transactions',
        {
          params: {
            bank_account: bankAccount,
            from_date: fromDate,
            to_date: toDate,
            ...(allTransactions ? { all_transactions: true } : {}),
          },
        }
      );
      if (Array.isArray(res?.message)) return res.message;
    } catch {
      // Fallback below
    }
  }
  const filters = [
    ['bank_account', '=', bankAccount],
    ['docstatus', '=', 1],
    ['date', '>=', fromDate],
    ['date', '<=', toDate],
  ];
  if (!allTransactions) filters.push(['status', '=', 'Unreconciled']);
  return await listDocs('Bank Transaction', {
    fields: [
      'name',
      'date',
      'description',
      'reference_number',
      'withdrawal',
      'deposit',
      'unallocated_amount',
      'currency',
      'transaction_type',
      'status',
      'party_type',
      'party',
      'bank_account',
      'company',
    ],
    filters,
    orderBy: 'date desc',
    limit: 200,
  });
}

export async function getBankTransactionsCount({ bankAccount, fromDate, toDate }) {
  if (!bankAccount || !fromDate || !toDate) return 0;
  try {
    const res = await apiRequest('/api/method/frappe.client.get_count', {
      params: {
        doctype: 'Bank Transaction',
        filters: JSON.stringify([
          ['bank_account', '=', bankAccount],
          ['docstatus', '=', 1],
          ['date', '>=', fromDate],
          ['date', '<=', toDate],
        ]),
      },
    });
    return Number(res?.message ?? 0) || 0;
  } catch {
    return 0;
  }
}

export async function getDoctypesForBankReconciliation() {
  try {
    const res = await apiRequest(
      '/api/method/erpnext.accounts.doctype.bank_transaction.bank_transaction.get_doctypes_for_bank_reconciliation'
    );
    if (Array.isArray(res?.message) && res.message.length > 0) return res.message;
  } catch {
    // Fallback
  }
  return ['Payment Entry', 'Journal Entry', 'Purchase Invoice', 'Sales Invoice'];
}

export async function getLinkedPayments({ bankTransactionName, documentTypes, fromDate, toDate }) {
  if (!bankTransactionName) return [];
  const res = await apiRequest(
    '/api/method/erpnext.accounts.doctype.bank_reconciliation_tool.bank_reconciliation_tool.get_linked_payments',
    {
      params: {
        bank_transaction_name: bankTransactionName,
        document_types: JSON.stringify(documentTypes || ['payment_entry', 'journal_entry']),
        from_date: fromDate,
        to_date: toDate,
        filter_by_reference_date: 0,
      },
    }
  );
  return Array.isArray(res?.message) ? res.message : [];
}

export async function reconcileVouchers({ bankTransactionName, vouchers }) {
  const res = await apiRequest(
    '/api/method/erpnext.accounts.doctype.bank_reconciliation_tool.bank_reconciliation_tool.reconcile_vouchers',
    {
      method: 'POST',
      body: {
        bank_transaction_name: bankTransactionName,
        vouchers: JSON.stringify(vouchers),
      },
    }
  );
  return res?.message;
}

export async function clearClearingDate({ voucherType, voucherName }) {
  const res = await apiRequest(
    '/api/method/erpnext.accounts.doctype.bank_reconciliation_tool.bank_reconciliation_tool.clear_clearing_date',
    {
      method: 'POST',
      body: {
        voucher_type: voucherType,
        voucher_name: voucherName,
      },
    }
  );
  return res?.message;
}

export async function getAccountsSettings() {
  try {
    return await getDoc('Accounts Settings', 'Accounts Settings');
  } catch {
    return {
      name: 'Accounts Settings',
      doctype: 'Accounts Settings',
      transfer_match_days: 4,
      automatically_run_rules_on_unreconciled_transactions: 0,
      enable_party_matching: 0,
      enable_fuzzy_matching: 0,
    };
  }
}

export async function updateAccountsSettings(patch) {
  return await saveDoc('Accounts Settings', patch, { isSingle: true });
}

export async function getBankTransactionRules() {
  try {
    return await listDocs('Bank Transaction Rule', {
      fields: ['name', 'rule_name', 'rule_description', 'transaction_type', 'priority', 'company', 'account', 'party_type', 'party', 'min_amount', 'max_amount'],
      orderBy: 'priority asc',
      limit: 100,
    });
  } catch {
    return [];
  }
}

export async function saveBankTransactionRule(name, payload) {
  const isNew = !name || name === 'new';
  return await saveDoc('Bank Transaction Rule', isNew ? payload : { name, ...payload }, { isNew });
}

export async function deleteBankTransactionRule(name) {
  return await deleteDoc('Bank Transaction Rule', name);
}

export async function runBankRuleEvaluation(forceEvaluate = false) {
  const res = await apiRequest(
    '/api/method/erpnext.accounts.doctype.bank_transaction_rule.bank_transaction_rule.run_rule_evaluation',
    {
      method: 'POST',
      body: { force_evaluate: forceEvaluate ? 1 : 0 },
    }
  );
  return res?.message;
}

export async function runBankingReport(reportName, filters) {
  return await runQueryReport(reportName, filters);
}
