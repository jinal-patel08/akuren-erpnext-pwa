import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Edit3,
  ExternalLink,
  Filter,
  History,
  Home,
  Info,
  Landmark,
  List,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  Shuffle,
  X,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import AkurenLoader from '../components/AkurenLoader';
import BankingSettingsModal from '../components/banking/BankingSettingsModal';
import BankingActionLogModal from '../components/banking/BankingActionLogModal';
import {
  AVAILABLE_TIME_PERIODS,
  clearClearingDate,
  formatDmy,
  formatShortHuman,
  getAccountBalance,
  getBankTransactions,
  getBankTransactionsCount,
  getClosingBalanceAsPerStatement,
  getCompanyBankAccounts,
  getDatesForTimePeriod,
  getDoctypesForBankReconciliation,
  getLinkedPayments,
  reconcileVouchers,
  runBankingReport,
  setClosingBalanceAsPerStatement,
} from '../api/banking';
import { listDocs } from '../api/doctype';
import { useAuth } from '../hooks/useAuth';
import { useUserPreferences } from '../hooks/useUserPreferences';
import { translateErpLabel } from '../utils/erpLabels';

function formatMoney(val) {
  const num = Number(val || 0);
  if (Number.isNaN(num)) return '0.00';
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function scrubDoctype(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export default function BankingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { company: authCompany } = useAuth();
  const { prefs } = useUserPreferences();

  const defaultCompany =
    prefs.sessionDefaults?.company || authCompany?.company_name || authCompany?.name || '';

  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(defaultCompany);
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [companySearch, setCompanySearch] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [actionLogOpen, setActionLogOpen] = useState(false);
  const [actionLog, setActionLog] = useState([]);

  const initialDates = useMemo(() => getDatesForTimePeriod('This Month'), []);
  const [fromDate, setFromDate] = useState(initialDates.fromDate);
  const [toDate, setToDate] = useState(initialDates.toDate);
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [periodSearch, setPeriodSearch] = useState('');
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [fiscalYear, setFiscalYear] = useState(null);

  const [bankAccounts, setBankAccounts] = useState([]);
  const [loadingBanks, setLoadingBanks] = useState(true);
  const [selectedBank, setSelectedBank] = useState(null);
  const [activeTab, setActiveTab] = useState('Match and Reconcile');

  // Balance state
  const [openingBalance, setOpeningBalance] = useState(0);
  const [closingSystem, setClosingSystem] = useState(0);
  const [statementBalanceInfo, setStatementBalanceInfo] = useState({ balance: 0, date: '' });
  const [totalTxCount, setTotalTxCount] = useState(0);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementInput, setStatementInput] = useState('');
  const [savingStatement, setSavingStatement] = useState(false);

  // Match & Reconcile state
  const [unreconciledTxs, setUnreconciledTxs] = useState([]);
  const [allTxs, setAllTxs] = useState([]);
  const [loadingTxs, setLoadingTxs] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('All');
  const [txExactAmount, setTxExactAmount] = useState('');

  // Vouchers state
  const [matchDoctypes, setMatchDoctypes] = useState([
    'Payment Entry',
    'Journal Entry',
    'Purchase Invoice',
    'Sales Invoice',
  ]);
  const [matchFilters, setMatchFilters] = useState(['payment_entry', 'journal_entry']);
  const [matchFilterMenuOpen, setMatchFilterMenuOpen] = useState(false);
  const [vouchers, setVouchers] = useState([]);
  const [loadingVouchers, setLoadingVouchers] = useState(false);
  const [reconcilingName, setReconcilingName] = useState('');

  // Report tabs state
  const [statementReport, setStatementReport] = useState(null);
  const [clearanceReport, setClearanceReport] = useState(null);
  const [incorrectReport, setIncorrectReport] = useState(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const companyRef = useRef(null);
  const periodRef = useRef(null);
  const rangeRef = useRef(null);
  const matchFilterRef = useRef(null);

  useEffect(() => {
    if (!selectedCompany && defaultCompany) {
      setSelectedCompany(defaultCompany);
    }
  }, [defaultCompany, selectedCompany]);

  useEffect(() => {
    listDocs('Company', { fields: ['name'], limit: 100 })
      .then((rows) => {
        const list = (rows || []).map((r) => r.name).filter(Boolean);
        setCompanies(list);
        if (!selectedCompany && list.length > 0) {
          setSelectedCompany(list[0]);
        }
      })
      .catch(() => {});

    listDocs('Fiscal Year', {
      fields: ['name', 'year_start_date', 'year_end_date'],
      filters: [['disabled', '=', 0]],
      orderBy: 'year_start_date desc',
      limit: 1,
    })
      .then((rows) => {
        if (rows?.[0]) setFiscalYear(rows[0]);
      })
      .catch(() => {});

    getDoctypesForBankReconciliation()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setMatchDoctypes(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handleKey(e) {
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setActionLogOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setSettingsOpen(true);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (companyRef.current && !companyRef.current.contains(e.target)) setCompanyMenuOpen(false);
      if (periodRef.current && !periodRef.current.contains(e.target)) setPeriodMenuOpen(false);
      if (rangeRef.current && !rangeRef.current.contains(e.target)) setRangeMenuOpen(false);
      if (matchFilterRef.current && !matchFilterRef.current.contains(e.target)) {
        setMatchFilterMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const loadBankAccounts = useCallback(async () => {
    if (!selectedCompany) {
      setBankAccounts([]);
      setSelectedBank(null);
      setLoadingBanks(false);
      return;
    }
    setLoadingBanks(true);
    try {
      const rows = await getCompanyBankAccounts(selectedCompany);
      const list = Array.isArray(rows) ? rows : [];
      setBankAccounts(list);
      setSelectedBank((prev) => {
        if (prev && list.some((b) => b.name === prev.name)) return prev;
        return list.find((b) => b.is_default) || list[0] || null;
      });
    } finally {
      setLoadingBanks(false);
    }
  }, [selectedCompany]);

  useEffect(() => {
    loadBankAccounts();
  }, [loadBankAccounts]);

  const loadBankWorkspaceData = useCallback(async () => {
    if (!selectedBank?.name || !selectedCompany) return;
    setLoadingTxs(true);
    try {
      const openTill = new Date(`${fromDate}T00:00:00`);
      openTill.setDate(openTill.getDate() - 1);
      const openYmd = `${openTill.getFullYear()}-${String(openTill.getMonth() + 1).padStart(2, '0')}-${String(openTill.getDate()).padStart(2, '0')}`;

      const [openBal, closeBal, stmtBal, totalCnt, unrec, all] = await Promise.all([
        getAccountBalance(selectedBank.name, selectedCompany, openYmd),
        getAccountBalance(selectedBank.name, selectedCompany, toDate),
        getClosingBalanceAsPerStatement(selectedBank.name, toDate),
        getBankTransactionsCount({ bankAccount: selectedBank.name, fromDate, toDate }),
        getBankTransactions({ bankAccount: selectedBank.name, fromDate, toDate, allTransactions: false }),
        getBankTransactions({ bankAccount: selectedBank.name, fromDate, toDate, allTransactions: true }),
      ]);
      setOpeningBalance(openBal);
      setClosingSystem(closeBal);
      setStatementBalanceInfo(stmtBal || { balance: 0, date: '' });
      setTotalTxCount(totalCnt);
      setUnreconciledTxs(unrec || []);
      setAllTxs(all || []);
      setSelectedTx((prev) => {
        if (prev && (unrec || []).some((u) => u.name === prev.name)) return prev;
        return (unrec || [])[0] || null;
      });
    } finally {
      setLoadingTxs(false);
    }
  }, [selectedBank?.name, selectedCompany, fromDate, toDate]);

  useEffect(() => {
    loadBankWorkspaceData();
  }, [loadBankWorkspaceData]);

  useEffect(() => {
    if (!selectedTx?.name || activeTab !== 'Match and Reconcile') {
      setVouchers([]);
      return;
    }
    setLoadingVouchers(true);
    getLinkedPayments({
      bankTransactionName: selectedTx.name,
      documentTypes: matchFilters,
      fromDate,
      toDate,
    })
      .then((rows) => setVouchers(rows || []))
      .catch(() => setVouchers([]))
      .finally(() => setLoadingVouchers(false));
  }, [selectedTx?.name, matchFilters, fromDate, toDate, activeTab]);

  const loadActiveReportTab = useCallback(async () => {
    if (!selectedBank?.account || !selectedCompany) return;
    if (activeTab === 'Bank Reconciliation Statement') {
      setLoadingReport(true);
      try {
        const res = await runBankingReport('Bank Reconciliation Statement', {
          account: selectedBank.account,
          report_date: toDate,
          company: selectedCompany,
        });
        setStatementReport(res);
      } catch {
        setStatementReport(null);
      } finally {
        setLoadingReport(false);
      }
    } else if (activeTab === 'Bank Clearance Summary') {
      setLoadingReport(true);
      try {
        const res = await runBankingReport('Bank Clearance Summary', {
          account: selectedBank.account,
          from_date: fromDate,
          to_date: toDate,
        });
        setClearanceReport(res);
      } catch {
        setClearanceReport(null);
      } finally {
        setLoadingReport(false);
      }
    } else if (activeTab === 'Incorrectly Cleared Entries') {
      setLoadingReport(true);
      try {
        const res = await runBankingReport('Cheques and Deposits Incorrectly cleared', {
          company: selectedCompany,
          account: selectedBank.account,
          report_date: toDate,
        });
        setIncorrectReport(res);
      } catch {
        setIncorrectReport(null);
      } finally {
        setLoadingReport(false);
      }
    }
  }, [activeTab, selectedBank?.account, selectedCompany, fromDate, toDate]);

  useEffect(() => {
    loadActiveReportTab();
  }, [loadActiveReportTab]);

  const PERIOD_LABEL_KEYS = useMemo(
    () => ({
      'This Month': 'bankingModule.periodThisMonth',
      'Last Month': 'bankingModule.periodLastMonth',
      'This Week': 'bankingModule.periodThisWeek',
      'This Quarter': 'bankingModule.periodThisQuarter',
      'This Year': 'bankingModule.periodThisYear',
      'Last Week': 'bankingModule.periodLastWeek',
      'Last Quarter': 'bankingModule.periodLastQuarter',
      'Last Year': 'bankingModule.periodLastYear',
    }),
    []
  );

  const periodOptions = useMemo(() => {
    const standard = AVAILABLE_TIME_PERIODS.map((p) => {
      const range = getDatesForTimePeriod(p);
      return {
        key: p,
        label: p,
        translatedLabel: t(PERIOD_LABEL_KEYS[p] || 'bankingModule.periodThisMonth'),
        fromDate: range.fromDate,
        toDate: range.toDate,
      };
    });
    if (!fiscalYear?.year_start_date || !fiscalYear?.year_end_date) return standard;

    const fyStart = new Date(`${fiscalYear.year_start_date}T00:00:00`);
    const fyEnd = new Date(`${fiscalYear.year_end_date}T00:00:00`);
    if (Number.isNaN(fyStart.getTime()) || Number.isNaN(fyEnd.getTime())) return standard;

    const quarters = [0, 1, 2, 3].map((q) => {
      const s = new Date(fyStart.getFullYear(), fyStart.getMonth() + q * 3, 1);
      const next = new Date(fyStart.getFullYear(), fyStart.getMonth() + (q + 1) * 3, 0);
      const end = next > fyEnd ? fyEnd : next;
      const fmt = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        key: `Q${q + 1}-${fiscalYear.name}`,
        label: `Q${q + 1}: ${fiscalYear.name}`,
        translatedLabel: `Q${q + 1}: ${fiscalYear.name}`,
        fromDate: fmt(s),
        toDate: fmt(end),
      };
    });

    const top = standard.filter((o) => o.label === 'This Month' || o.label === 'Last Month');
    const rest = standard.filter((o) => o.label !== 'This Month' && o.label !== 'Last Month');
    return [
      ...top,
      ...quarters,
      {
        key: `fy-${fiscalYear.name}`,
        label: 'This Fiscal Year',
        translatedLabel: t('bankingModule.periodThisFiscalYear'),
        fromDate: fiscalYear.year_start_date,
        toDate: fiscalYear.year_end_date,
      },
      ...rest,
    ];
  }, [fiscalYear, t, PERIOD_LABEL_KEYS]);

  const activePeriodLabel = useMemo(() => {
    const hit = periodOptions.find((o) => o.fromDate === fromDate && o.toDate === toDate);
    return hit ? hit.translatedLabel : t('bankingModule.periodDateRange');
  }, [periodOptions, fromDate, toDate, t]);

  const filteredPeriods = useMemo(() => {
    const q = periodSearch.trim().toLowerCase();
    if (!q) return periodOptions;
    return periodOptions.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.translatedLabel.toLowerCase().includes(q) ||
        o.fromDate.includes(q) ||
        o.toDate.includes(q)
    );
  }, [periodOptions, periodSearch]);

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    const list = companies.length > 0 ? companies : selectedCompany ? [selectedCompany] : [];
    if (!q) return list;
    return list.filter((c) => c.toLowerCase().includes(q));
  }, [companies, companySearch, selectedCompany]);

  const filteredUnreconciled = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const amt = Number(txExactAmount || 0);
    return unreconciledTxs.filter((tx) => {
      if (txTypeFilter === 'Debits' && !(Number(tx.withdrawal || 0) > 0)) return false;
      if (txTypeFilter === 'Credits' && !(Number(tx.deposit || 0) > 0)) return false;
      if (amt > 0) {
        const txAmt = Number(tx.withdrawal || 0) > 0 ? Number(tx.withdrawal) : Number(tx.deposit || 0);
        if (txAmt !== amt) return false;
      }
      if (q) {
        const hay = `${tx.description || ''} ${tx.reference_number || ''} ${tx.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unreconciledTxs, txSearch, txTypeFilter, txExactAmount]);

  const handleSaveStatementBalance = async (e) => {
    e.preventDefault();
    if (!selectedBank?.name || statementInput === '') return;
    setSavingStatement(true);
    try {
      const bal = Number(statementInput);
      await setClosingBalanceAsPerStatement({
        bankAccount: selectedBank.name,
        date: toDate,
        balance: bal,
      });
      setStatementBalanceInfo({ balance: bal, date: toDate });
      setStatementModalOpen(false);
    } finally {
      setSavingStatement(false);
    }
  };

  const handleReconcileVoucher = async (voucher) => {
    if (!selectedTx?.name) return;
    setReconcilingName(voucher.name);
    try {
      const updated = await reconcileVouchers({
        bankTransactionName: selectedTx.name,
        vouchers: [
          {
            payment_doctype: voucher.doctype,
            payment_name: voucher.name,
            amount: voucher.paid_amount,
          },
        ],
      });
      setActionLog((prev) => [
        {
          type: 'match',
          timestamp: Date.now(),
          isBulk: false,
          items: [
            {
              bankTransaction: updated || selectedTx,
              voucher: { reference_doctype: voucher.doctype, reference_name: voucher.name },
            },
          ],
        },
        ...prev.slice(0, 99),
      ]);
      await loadBankWorkspaceData();
    } finally {
      setReconcilingName('');
    }
  };

  const handleConfigureBankAccounts = () => {
    const qs = new URLSearchParams();
    if (selectedCompany) qs.set('company', selectedCompany);
    qs.set('is_company_account', '1');
    navigate(`/doctype/Bank%20Account?${qs.toString()}`);
  };

  const hasStatementBalance = Boolean(statementBalanceInfo?.date);
  const statementBal = Number(statementBalanceInfo?.balance || 0);
  const diffBalance = statementBal - closingSystem;
  const reconciledCount = Math.max(0, totalTxCount - unreconciledTxs.length);
  const progressPct = totalTxCount > 0 ? Math.min(100, (reconciledCount / totalTxCount) * 100) : 0;

  return (
    <AppShell
      title="Banking"
      subtitle="Accounts"
      activeModule="accounts"
    >
      <div className="banking-page-wrap">
        {/* Top Toolbar (mirrors ERPNext v16 /banking header bar) */}
        <div className="banking-top-bar">
          <div className="banking-top-left">
            <div className="banking-breadcrumb">
              <button
                type="button"
                className="banking-breadcrumb-home"
                onClick={() => navigate('/desk')}
                title={translateErpLabel('Home', i18n.language)}
              >
                <Home size={15} />
              </button>
              <span className="banking-breadcrumb-sep">/</span>
              <span className="banking-breadcrumb-cur">
                {translateErpLabel('Banking', i18n.language)}
              </span>
            </div>

            <div className="banking-popover-wrap" ref={companyRef}>
              <button
                type="button"
                className="banking-pill-btn"
                onClick={() => setCompanyMenuOpen((v) => !v)}
              >
                <Building2 size={14} />
                <span className="banking-pill-label">{selectedCompany || t('common.select')}</span>
                <ChevronDown size={13} />
              </button>

              {companyMenuOpen && (
                <div className="banking-popover-menu" style={{ minWidth: 230, left: 0 }}>
                  {(companies.length > 5 || companySearch) && (
                    <div style={{ padding: 6 }}>
                      <input
                        className="form-input"
                        style={{ height: 32, fontSize: 12.5 }}
                        placeholder={t('bankingModule.searchCompany')}
                        value={companySearch}
                        onChange={(e) => setCompanySearch(e.target.value)}
                      />
                    </div>
                  )}
                  <div style={{ maxHeight: 240, overflow: 'auto' }}>
                    {filteredCompanies.length === 0 ? (
                      <div style={{ padding: 10, fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {t('bankingModule.noCompanyFound')}
                      </div>
                    ) : (
                      filteredCompanies.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`banking-popover-item ${c === selectedCompany ? 'active' : ''}`}
                          onClick={() => {
                            if (c !== selectedCompany) {
                              setSelectedCompany(c);
                              setSelectedBank(null);
                            }
                            setCompanySearch('');
                            setCompanyMenuOpen(false);
                          }}
                        >
                          <span>{c}</span>
                          {c === selectedCompany && <Check size={14} />}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="banking-top-right">
            <button
              type="button"
              className="banking-icon-btn"
              title={t('bankingModule.settingsTitle')}
              aria-label={t('bankingModule.settingsTitle')}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={15} />
            </button>

            <button
              type="button"
              className="banking-icon-btn"
              title={t('bankingModule.reconciliationHistory')}
              aria-label={t('bankingModule.reconciliationHistory')}
              onClick={() => setActionLogOpen(true)}
            >
              <History size={15} />
            </button>

            <div className="banking-date-group">
              <div className="banking-popover-wrap" ref={periodRef}>
                <button
                  type="button"
                  className="banking-pill-btn banking-date-left"
                  onClick={() => setPeriodMenuOpen((v) => !v)}
                >
                  <span>{activePeriodLabel}</span>
                  <ChevronDown size={13} />
                </button>

                {periodMenuOpen && (
                  <div className="banking-popover-menu" style={{ minWidth: 290, right: 0 }}>
                    <div style={{ padding: 6 }}>
                      <input
                        className="form-input"
                        style={{ height: 32, fontSize: 12.5 }}
                        placeholder={t('bankingModule.periodPlaceholder')}
                        value={periodSearch}
                        onChange={(e) => setPeriodSearch(e.target.value)}
                      />
                    </div>
                    <div style={{ maxHeight: 280, overflow: 'auto' }}>
                      {filteredPeriods.length === 0 ? (
                        <div style={{ padding: 10, fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {t('common.noRecords')}
                        </div>
                      ) : (
                        filteredPeriods.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            className={`banking-popover-item ${
                              opt.fromDate === fromDate && opt.toDate === toDate ? 'active' : ''
                            }`}
                            onClick={() => {
                              setFromDate(opt.fromDate);
                              setToDate(opt.toDate);
                              setPeriodSearch('');
                              setPeriodMenuOpen(false);
                            }}
                          >
                            <span>{opt.translatedLabel}</span>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              {formatShortHuman(opt.fromDate)} <ArrowRight size={11} /> {formatShortHuman(opt.toDate)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="banking-popover-wrap" ref={rangeRef}>
                <button
                  type="button"
                  className="banking-pill-btn banking-date-right"
                  onClick={() => setRangeMenuOpen((v) => !v)}
                >
                  <span>
                    {formatDmy(fromDate)} - {formatDmy(toDate)}
                  </span>
                </button>

                {rangeMenuOpen && (
                  <div className="banking-popover-menu" style={{ minWidth: 260, right: 0, padding: 12 }}>
                    <div className="stack-sm">
                      <div className="form-group" style={{ marginBottom: 4 }}>
                        <label className="form-label" style={{ fontSize: 11.5 }}>
                          {t('bankingModule.fromDate')}
                        </label>
                        <input
                          type="date"
                          className="form-input"
                          value={fromDate}
                          onChange={(e) => {
                            if (e.target.value) setFromDate(e.target.value);
                          }}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 4 }}>
                        <label className="form-label" style={{ fontSize: 11.5 }}>
                          {t('bankingModule.toDate')}
                        </label>
                        <input
                          type="date"
                          className="form-input"
                          value={toDate}
                          onChange={(e) => {
                            if (e.target.value) setToDate(e.target.value);
                          }}
                        />
                      </div>
                      <div className="row-end">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setRangeMenuOpen(false)}
                        >
                          {t('bankingModule.applyBtn')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Main Workspace / Empty State */}
        {loadingBanks ? (
          <div style={{ padding: '48px 16px' }}>
            <AkurenLoader size="md" label={t('common.loading')} />
          </div>
        ) : bankAccounts.length === 0 ? (
          <div className="erp-card banking-zero-empty">
            <div className="banking-zero-icon">
              <Landmark size={36} strokeWidth={1.5} />
            </div>
            <h2 className="banking-zero-title">{t('bankingModule.noBankAccountsTitle')}</h2>
            <p className="banking-zero-desc">{t('bankingModule.noBankAccountsDesc')}</p>
            <button
              type="button"
              className="banking-configure-btn"
              onClick={handleConfigureBankAccounts}
            >
              {t('bankingModule.configureBankAccounts')}
            </button>
          </div>
        ) : (
          <div className="stack-md">
            {/* Bank Picker + Balance Panel + 5 Tabs */}
            <div className="banking-top-workspace erp-card">
              <div className="banking-picker-col">
                <div className="banking-bank-cards">
                  {bankAccounts.map((bank) => {
                    const isSel = selectedBank?.name === bank.name;
                    return (
                      <button
                        key={bank.name}
                        type="button"
                        className={`banking-bank-card ${isSel ? 'active' : ''}`}
                        onClick={() => setSelectedBank(bank)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          <Landmark size={16} color="var(--akuren-maroon)" />
                          <strong style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {bank.account_name || bank.name}
                          </strong>
                          {bank.account_type && (
                            <span className="badge badge-neutral" style={{ fontSize: 10.5 }}>
                              {bank.account_type}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {bank.account || bank.bank || ''}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedBank && (
                  <div className="erp-tabs-bar" style={{ marginTop: 10 }}>
                    {[
                      { id: 'Match and Reconcile', label: t('bankingModule.tabMatchAndReconcile'), icon: <Shuffle size={14} /> },
                      { id: 'Bank Reconciliation Statement', label: t('bankingModule.tabRecStatement'), icon: <ScrollText size={14} /> },
                      { id: 'Bank Transactions', label: t('bankingModule.tabTransactions'), icon: <List size={14} /> },
                      { id: 'Bank Clearance Summary', label: t('bankingModule.tabClearanceSummary'), icon: <CheckCircle2 size={14} /> },
                      { id: 'Incorrectly Cleared Entries', label: t('bankingModule.tabIncorrectlyCleared'), icon: <AlertTriangle size={14} /> },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`erp-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedBank && (
                <div className="banking-balance-panel">
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    {selectedBank.account_name || selectedBank.name}
                  </div>
                  <div className="banking-bal-row">
                    <span>{t('bankingModule.openingBalance')}</span>
                    <strong>{formatMoney(openingBalance)}</strong>
                  </div>
                  <div className="banking-bal-row">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {t('bankingModule.closingSystem')}
                      <span title={t('bankingModule.closingSystemTooltip')}>
                        <Info size={12} color="var(--text-muted)" />
                      </span>
                    </span>
                    <strong>{formatMoney(closingSystem)}</strong>
                  </div>
                  <div className="banking-bal-row">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {t('bankingModule.closingStatement')}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ padding: 2, minHeight: 0, width: 20, height: 20 }}
                        onClick={() => {
                          setStatementInput(hasStatementBalance ? String(statementBal) : '');
                          setStatementModalOpen(true);
                        }}
                      >
                        <Edit3 size={12} />
                      </button>
                    </span>
                    <button
                      type="button"
                      className="banking-link-btn"
                      onClick={() => {
                        setStatementInput(hasStatementBalance ? String(statementBal) : '');
                        setStatementModalOpen(true);
                      }}
                    >
                      {hasStatementBalance ? formatMoney(statementBal) : t('bankingModule.setBalance')}
                    </button>
                  </div>
                  <div className="banking-bal-row" style={{ borderTop: '1px solid var(--border-color)', paddingTop: 6 }}>
                    <span style={{ fontWeight: 600 }}>{t('bankingModule.difference')}</span>
                    <strong style={{ color: diffBalance !== 0 ? '#dc2626' : 'var(--text-primary)' }}>
                      {formatMoney(diffBalance)}
                    </strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <div className="banking-bal-row" style={{ marginBottom: 4 }}>
                      <span>{t('bankingModule.reconciled')}</span>
                      <span>
                        {reconciledCount} / {totalTxCount}
                      </span>
                    </div>
                    <div className="banking-progress-track">
                      <div className="banking-progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Tab Panels */}
            {selectedBank && activeTab === 'Match and Reconcile' && (
              <div className="banking-match-grid">
                <div className="erp-card stack-sm">
                  <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 14.5 }}>{t('bankingModule.unreconciledTransactions')}</h3>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <div style={{ position: 'relative' }}>
                        <Search size={13} style={{ position: 'absolute', left: 8, top: 9, color: 'var(--text-muted)' }} />
                        <input
                          className="form-input"
                          style={{ height: 30, paddingLeft: 26, width: 150, fontSize: 12 }}
                          placeholder={t('desk.searchPlaceholder')}
                          value={txSearch}
                          onChange={(e) => setTxSearch(e.target.value)}
                        />
                      </div>
                      <select
                        className="form-select"
                        style={{ height: 30, fontSize: 12, width: 96 }}
                        value={txTypeFilter}
                        onChange={(e) => setTxTypeFilter(e.target.value)}
                      >
                        <option value="All">{t('common.all')}</option>
                        <option value="Debits">{t('bankingModule.debits')}</option>
                        <option value="Credits">{t('bankingModule.credits')}</option>
                      </select>
                      <input
                        type="number"
                        className="form-input"
                        style={{ height: 30, fontSize: 12, width: 92 }}
                        placeholder={t('bankingModule.amountFilter')}
                        value={txExactAmount}
                        onChange={(e) => setTxExactAmount(e.target.value)}
                      />
                    </div>
                  </div>

                  {loadingTxs ? (
                    <AkurenLoader size="sm" label={t('common.loading')} />
                  ) : filteredUnreconciled.length === 0 ? (
                    <div className="banking-empty-box" style={{ minHeight: 190 }}>
                      <Landmark size={26} color="var(--text-muted)" />
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                        {t('bankingModule.noUnreconciledTitle')}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/doctype/Bank%20Transaction/new?bank_account=${encodeURIComponent(selectedBank.name)}`)}
                      >
                        <Plus size={13} /> {t('bankingModule.newBankTransaction')}
                      </button>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {filteredUnreconciled.map((tx) => {
                        const isSel = selectedTx?.name === tx.name;
                        const isWd = Number(tx.withdrawal || 0) > 0;
                        const amt = isWd ? tx.withdrawal : tx.deposit;
                        return (
                          <button
                            key={tx.name}
                            type="button"
                            className={`banking-tx-item ${isSel ? 'active' : ''}`}
                            onClick={() => setSelectedTx(tx)}
                          >
                            <div className="row-between" style={{ width: '100%' }}>
                              <strong style={{ fontSize: 13, textAlign: 'left' }}>
                                {tx.description || tx.reference_number || tx.name}
                              </strong>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600, color: isWd ? '#dc2626' : '#16a34a' }}>
                                {isWd ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                {formatMoney(amt)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: 10, fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                              <span>{formatDmy(tx.date)}</span>
                              {tx.reference_number && <span>Ref: {tx.reference_number}</span>}
                              {Number(tx.unallocated_amount || 0) > 0 && (
                                <span>{t('bankingModule.unallocated')}: {formatMoney(tx.unallocated_amount)}</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="erp-card stack-sm">
                  <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 14.5 }}>{t('bankingModule.matchOrCreate')}</h3>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <div className="banking-popover-wrap" ref={matchFilterRef}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setMatchFilterMenuOpen((v) => !v)}
                        >
                          <Filter size={13} />
                          <span>{t('desk.filter')}</span>
                        </button>
                        {matchFilterMenuOpen && (
                          <div className="banking-popover-menu" style={{ minWidth: 220, right: 0, padding: 10 }}>
                            <div className="stack-sm">
                              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={matchFilters.includes('exact_match')}
                                  onChange={(e) =>
                                    setMatchFilters((prev) =>
                                      e.target.checked
                                        ? [...prev, 'exact_match']
                                        : prev.filter((x) => x !== 'exact_match')
                                    )
                                  }
                                />
                                <span>{t('bankingModule.showExactAmount')}</span>
                              </label>
                              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 6 }} className="stack-sm">
                                {[...matchDoctypes, 'Bank Transaction'].map((dt) => {
                                  const key = scrubDoctype(dt);
                                  return (
                                    <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                                      <input
                                        type="checkbox"
                                        checked={matchFilters.includes(key)}
                                        onChange={(e) =>
                                          setMatchFilters((prev) =>
                                            e.target.checked ? [...prev, key] : prev.filter((x) => x !== key)
                                          )
                                        }
                                      />
                                      <span>{translateErpLabel(dt, i18n.language)}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/doctype/Payment%20Entry/new?company=${encodeURIComponent(selectedCompany)}`)}
                      >
                        <Plus size={13} /> {t('bankingModule.recordPayment')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/doctype/Journal%20Entry/new?company=${encodeURIComponent(selectedCompany)}&voucher_type=Bank%20Entry`)}
                      >
                        <Plus size={13} /> {translateErpLabel('Bank Entry', i18n.language)}
                      </button>
                    </div>
                  </div>

                  {!selectedTx ? (
                    <div className="banking-empty-box" style={{ minHeight: 190 }}>
                      <Shuffle size={24} color="var(--text-muted)" />
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                        {t('bankingModule.selectTxToMatch')}
                      </div>
                    </div>
                  ) : loadingVouchers ? (
                    <AkurenLoader size="sm" label={t('common.loading')} />
                  ) : vouchers.length === 0 ? (
                    <div className="banking-empty-box" style={{ minHeight: 190 }}>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                        {t('bankingModule.noMatchingVouchers')}
                      </div>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {vouchers.map((v) => (
                        <div key={`${v.doctype}-${v.name}`} className="banking-rule-row">
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong>{v.name}</strong>
                              <span className="badge badge-neutral" style={{ fontSize: 11 }}>
                                {translateErpLabel(v.doctype, i18n.language)}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                              {v.party || ''} • {formatDmy(v.posting_date)} • {formatMoney(v.paid_amount)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={reconcilingName === v.name}
                            onClick={() => handleReconcileVoucher(v)}
                          >
                            {reconcilingName === v.name ? t('common.saving') : t('bankingModule.matchBtn')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedBank && activeTab === 'Bank Transactions' && (
              <div className="erp-card stack-sm">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 14.5 }}>
                    {t('bankingModule.tabTransactions')} ({allTxs.length})
                  </h3>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/doctype/Bank%20Transaction?bank_account=${encodeURIComponent(selectedBank.name)}`)}
                    >
                      <ExternalLink size={13} /> {translateErpLabel('Bank Transaction', i18n.language)}
                    </button>
                  </div>
                </div>
                {allTxs.length === 0 ? (
                  <div className="banking-empty-box" style={{ minHeight: 160 }}>
                    <List size={24} color="var(--text-muted)" />
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('common.noRecords')}</div>
                  </div>
                ) : (
                  <div className="table-scroll-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t('bankingModule.dateCol')}</th>
                          <th>{t('bankingModule.descriptionCol')}</th>
                          <th>{t('bankingModule.referenceCol')}</th>
                          <th style={{ textAlign: 'right' }}>{t('bankingModule.withdrawal')}</th>
                          <th style={{ textAlign: 'right' }}>{t('bankingModule.deposit')}</th>
                          <th>{t('bankingModule.statusCol')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allTxs.map((tx) => (
                          <tr
                            key={tx.name}
                            style={{ cursor: 'pointer' }}
                            onClick={() => navigate(`/doctype/Bank%20Transaction/${encodeURIComponent(tx.name)}`)}
                          >
                            <td>{formatDmy(tx.date)}</td>
                            <td>{tx.description || tx.name}</td>
                            <td>{tx.reference_number || '-'}</td>
                            <td style={{ textAlign: 'right' }}>{formatMoney(tx.withdrawal)}</td>
                            <td style={{ textAlign: 'right' }}>{formatMoney(tx.deposit)}</td>
                            <td>
                              <span className={`badge ${tx.status === 'Reconciled' ? 'badge-success' : 'badge-neutral'}`}>
                                {tx.status || '-'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {selectedBank &&
              ['Bank Reconciliation Statement', 'Bank Clearance Summary', 'Incorrectly Cleared Entries'].includes(activeTab) && (
                <BankingReportTabPanel
                  tab={activeTab}
                  loading={loadingReport}
                  reportData={
                    activeTab === 'Bank Reconciliation Statement'
                      ? statementReport
                      : activeTab === 'Bank Clearance Summary'
                      ? clearanceReport
                      : incorrectReport
                  }
                  onClearDate={async (voucherType, voucherName) => {
                    await clearClearingDate({ voucherType, voucherName });
                    await loadActiveReportTab();
                  }}
                  onRefresh={loadActiveReportTab}
                />
              )}
          </div>
        )}
      </div>

      {/* Set Statement Closing Balance Modal */}
      {statementModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setStatementModalOpen(false)}>
          <div className="erp-card modal-card" style={{ maxWidth: 440, width: '92vw' }} onClick={(e) => e.stopPropagation()}>
            <div className="row-between" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15.5 }}>{t('bankingModule.setStatementBalanceTitle')}</h3>
              <button type="button" className="icon-btn" onClick={() => setStatementModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveStatementBalance} className="stack-sm">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {t('bankingModule.setStatementBalanceDesc', {
                  account: selectedBank?.account_name || selectedBank?.name || '',
                  date: formatDmy(toDate),
                })}
              </div>
              <div className="form-group">
                <label className="form-label">{t('bankingModule.closingBalance')}</label>
                <input
                  type="number"
                  step="0.01"
                  className="form-input"
                  value={statementInput}
                  onChange={(e) => setStatementInput(e.target.value)}
                  required
                />
              </div>
              <div className="row-end" style={{ gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatementModalOpen(false)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingStatement}>
                  {savingStatement ? t('common.saving') : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BankingSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        company={selectedCompany}
      />
      <BankingActionLogModal
        isOpen={actionLogOpen}
        onClose={() => setActionLogOpen(false)}
        actionLog={actionLog}
      />
    </AppShell>
  );
}

function BankingReportTabPanel({ tab, loading, reportData, onClearDate, onRefresh }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const columns = reportData?.columns || [];
  const rows = reportData?.result || [];

  return (
    <div className="erp-card stack-sm">
      <div className="row-between">
        <h3 style={{ margin: 0, fontSize: 14.5 }}>{tab}</h3>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
          <RefreshCw size={13} /> {t('common.refresh')}
        </button>
      </div>

      {loading ? (
        <AkurenLoader size="sm" label={t('common.loading')} />
      ) : rows.length === 0 ? (
        <div className="banking-empty-box" style={{ minHeight: 160 }}>
          <ScrollText size={24} color="var(--text-muted)" />
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('common.noRecords')}</div>
        </div>
      ) : (
        <div className="table-scroll-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((col, idx) => (
                  <th key={col.fieldname || idx}>{col.label || col.fieldname}</th>
                ))}
                {tab === 'Incorrectly Cleared Entries' && <th />}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {columns.map((col, cIdx) => {
                    const fn = col.fieldname;
                    const val = Array.isArray(row) ? row[cIdx] : row?.[fn];
                    if (fn === 'payment_entry' && (row?.payment_document || row?.payment_document_type)) {
                      const targetDt = row.payment_document || row.payment_document_type;
                      return (
                        <td key={cIdx}>
                          <button
                            type="button"
                            className="banking-link-btn"
                            onClick={() => navigate(`/doctype/${encodeURIComponent(targetDt)}/${encodeURIComponent(val)}`)}
                          >
                            {val}
                          </button>
                        </td>
                      );
                    }
                    return <td key={cIdx}>{val ?? '-'}</td>;
                  })}
                  {tab === 'Incorrectly Cleared Entries' && (
                    <td>
                      {row?.payment_document && row?.payment_entry && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onClearDate(row.payment_document, row.payment_entry)}
                        >
                          {t('bankingModule.clearBtn')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
