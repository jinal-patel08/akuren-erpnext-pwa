import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownRight,
  ArrowDownUp,
  ArrowRightLeft,
  ArrowUpRight,
  History,
  Keyboard,
  Landmark,
  Loader2,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Settings,
  SlidersVertical,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  deleteBankTransactionRule,
  getAccountsSettings,
  getBankTransactionRules,
  runBankRuleEvaluation,
  saveBankTransactionRule,
  updateAccountsSettings,
} from '../../api/banking';
import { listDocs } from '../../api/doctype';
import { useUserPreferences } from '../../hooks/useUserPreferences';
import { translateErpLabel } from '../../utils/erpLabels';

const THEME_OPTIONS = [
  { value: 'light', labelKey: 'mySettings.themeLight', fallback: 'Light' },
  { value: 'dark', labelKey: 'mySettings.themeDark', fallback: 'Dark' },
  { value: 'automatic', labelKey: 'bankingModule.themeSystem', fallback: 'System' },
];

const TRANSFER_DAYS_OPTIONS = [
  { value: '0', labelKey: 'bankingModule.sameDay', fallback: 'Same day' },
  { value: '1', labelKey: 'bankingModule.within1Day', fallback: 'Within 1 day' },
  { value: '2', labelKey: 'bankingModule.within2Days', fallback: 'Within 2 days' },
  { value: '3', labelKey: 'bankingModule.within3Days', fallback: 'Within 3 days' },
  { value: '4', labelKey: 'bankingModule.within4Days', fallback: 'Within 4 days' },
  { value: '5', labelKey: 'bankingModule.within5Days', fallback: 'Within 5 days' },
];

export default function BankingSettingsModal({ isOpen, onClose, company }) {
  const { t, i18n } = useTranslation();
  const { prefs, updateSection } = useUserPreferences();

  const [activeTab, setActiveTab] = useState('preferences');
  const [settings, setSettings] = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState('');

  const [rules, setRules] = useState([]);
  const [loadingRules, setLoadingRules] = useState(false);
  const [runningRules, setRunningRules] = useState(false);
  const [editingRule, setEditingRule] = useState(null); // null | { mode: 'new' | 'edit', doc }
  const [companies, setCompanies] = useState([]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('preferences');
    setEditingRule(null);
    setSettingsNotice('');
    setLoadingSettings(true);
    getAccountsSettings()
      .then((res) => setSettings(res || {}))
      .finally(() => setLoadingSettings(false));

    setLoadingRules(true);
    getBankTransactionRules()
      .then((rows) => setRules(rows || []))
      .finally(() => setLoadingRules(false));

    listDocs('Company', { fields: ['name'], limit: 100 })
      .then((rows) => setCompanies((rows || []).map((c) => c.name)))
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpdateSetting = async (field, value) => {
    const prev = settings || {};
    setSettings({ ...prev, [field]: value });
    try {
      await updateAccountsSettings({ [field]: value });
      setSettingsNotice(t('bankingModule.preferencesUpdated'));
      setTimeout(() => setSettingsNotice(''), 2000);
    } catch {
      setSettings(prev);
      setSettingsNotice(t('common.saveError'));
    }
  };

  const handleRunRules = async (forceEvaluate) => {
    setRunningRules(true);
    try {
      await runBankRuleEvaluation(forceEvaluate);
      setSettingsNotice(
        forceEvaluate
          ? t('bankingModule.rulesEvalStarted')
          : t('bankingModule.rulesEvalCompleted')
      );
      setTimeout(() => setSettingsNotice(''), 2500);
    } catch {
      setSettingsNotice(t('bankingModule.rulesEvalFailed'));
    } finally {
      setRunningRules(false);
    }
  };

  const handleDeleteRule = async (ruleName) => {
    try {
      await deleteBankTransactionRule(ruleName);
      setRules((prev) => prev.filter((r) => r.name !== ruleName));
    } catch {
      setSettingsNotice(t('bankingModule.ruleDeleteFailed'));
    }
  };

  const shortcuts = [
    {
      keys: ['⌘', 'B'],
      icon: <Landmark size={13} />,
      label: translateErpLabel('Bank Entry', i18n.language),
      desc: t('bankingModule.shortcutBankEntryDesc'),
    },
    {
      keys: ['⌘', 'P'],
      icon: <Receipt size={13} />,
      label: t('bankingModule.recordPayment'),
      desc: t('bankingModule.shortcutPaymentDesc'),
    },
    {
      keys: ['⌘', 'I'],
      icon: <ArrowRightLeft size={13} />,
      label: t('bankingModule.transfer'),
      desc: t('bankingModule.shortcutTransferDesc'),
    },
    {
      keys: ['⌥', 'R'],
      icon: <Zap size={13} />,
      label: t('bankingModule.acceptMatchingRule'),
      desc: t('bankingModule.shortcutRuleDesc'),
    },
    {
      keys: ['⌘', 'S'],
      icon: <Save size={13} />,
      label: t('common.save'),
      desc: t('bankingModule.shortcutSaveDesc'),
    },
    {
      keys: ['⌘', 'Z'],
      icon: <History size={13} />,
      label: t('bankingModule.reconciliationHistory'),
      desc: t('bankingModule.shortcutHistoryDesc'),
    },
    {
      keys: ['⌘', '⇧', 'G'],
      icon: <Settings size={13} />,
      label: t('bankingModule.settingsTitle'),
      desc: t('bankingModule.shortcutSettingsDesc'),
    },
  ];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="my-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="my-settings-sidebar">
          <div style={{ fontWeight: 700, fontSize: 13.5, padding: '6px 10px 10px', color: 'var(--text-primary)' }}>
            {t('bankingModule.settingsTitle')}
          </div>
          <button
            type="button"
            className={`my-settings-tab ${activeTab === 'preferences' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('preferences');
              setEditingRule(null);
            }}
          >
            <SlidersVertical size={15} />
            <span>{translateErpLabel('Preferences', i18n.language)}</span>
          </button>
          <button
            type="button"
            className={`my-settings-tab ${activeTab === 'rules' ? 'active' : ''}`}
            onClick={() => setActiveTab('rules')}
          >
            <Zap size={15} />
            <span>{t('bankingModule.matchingRules')}</span>
          </button>
          <button
            type="button"
            className={`my-settings-tab ${activeTab === 'shortcuts' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('shortcuts');
              setEditingRule(null);
            }}
          >
            <Keyboard size={15} />
            <span>{t('bankingModule.keyboardShortcuts')}</span>
          </button>
        </div>

        <div className="my-settings-content">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: 'var(--accent-green)', minHeight: 16 }}>
              {settingsNotice}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
              <X size={16} />
            </button>
          </div>

          {activeTab === 'preferences' && (
            <div className="stack-md">
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>{translateErpLabel('Preferences', i18n.language)}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {t('bankingModule.preferencesSubtitle')}
                </div>
              </div>

              <div className="stack-sm">
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t('bankingModule.themeTitle')}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('bankingModule.themeDesc')}</div>
                </div>
                <div className="grid-3" style={{ gap: 10 }}>
                  {THEME_OPTIONS.map((opt) => {
                    const selected = prefs.appearance.theme === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`appearance-theme-card ${selected ? 'active' : ''}`}
                        onClick={() => updateSection('appearance', { theme: opt.value })}
                      >
                        <div className="appearance-theme-footer">
                          <span>{t(opt.labelKey, opt.fallback)}</span>
                          <span className="appearance-radio" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="banking-setting-row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {t('bankingModule.transferMatchDays')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t('bankingModule.transferMatchDaysDesc')}
                  </div>
                </div>
                <select
                  className="form-select"
                  style={{ width: 165, flexShrink: 0 }}
                  disabled={loadingSettings}
                  value={String(settings?.transfer_match_days ?? 4)}
                  onChange={(e) => handleUpdateSetting('transfer_match_days', Number(e.target.value))}
                >
                  {TRANSFER_DAYS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {t(o.labelKey, o.fallback)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="banking-setting-row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {t('bankingModule.autoRunRules')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t('bankingModule.autoRunRulesDesc')}
                  </div>
                </div>
                <label className="frappe-switch">
                  <input
                    type="checkbox"
                    disabled={loadingSettings}
                    checked={Number(settings?.automatically_run_rules_on_unreconciled_transactions) === 1}
                    onChange={(e) =>
                      handleUpdateSetting(
                        'automatically_run_rules_on_unreconciled_transactions',
                        e.target.checked ? 1 : 0
                      )
                    }
                  />
                  <span className="frappe-switch-slider" />
                </label>
              </div>

              <div className="banking-setting-row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {t('bankingModule.enablePartyMatching')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t('bankingModule.enablePartyMatchingDesc')}
                  </div>
                </div>
                <label className="frappe-switch">
                  <input
                    type="checkbox"
                    disabled={loadingSettings}
                    checked={Number(settings?.enable_party_matching) === 1}
                    onChange={(e) =>
                      handleUpdateSetting('enable_party_matching', e.target.checked ? 1 : 0)
                    }
                  />
                  <span className="frappe-switch-slider" />
                </label>
              </div>

              <div className="banking-setting-row" style={{ borderBottom: 'none' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {t('bankingModule.enableFuzzyMatching')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t('bankingModule.enableFuzzyMatchingDesc')}
                  </div>
                </div>
                <label className="frappe-switch">
                  <input
                    type="checkbox"
                    disabled={loadingSettings || Number(settings?.enable_party_matching) !== 1}
                    checked={Number(settings?.enable_fuzzy_matching) === 1}
                    onChange={(e) =>
                      handleUpdateSetting('enable_fuzzy_matching', e.target.checked ? 1 : 0)
                    }
                  />
                  <span className="frappe-switch-slider" />
                </label>
              </div>
            </div>
          )}

          {activeTab === 'rules' && (
            <div className="stack-md">
              {editingRule ? (
                <RuleEditorForm
                  mode={editingRule.mode}
                  initialRule={editingRule.doc}
                  defaultCompany={company}
                  companies={companies}
                  onCancel={() => setEditingRule(null)}
                  onSaved={async () => {
                    setEditingRule(null);
                    setLoadingRules(true);
                    const fresh = await getBankTransactionRules();
                    setRules(fresh || []);
                    setLoadingRules(false);
                  }}
                />
              ) : (
                <>
                  <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>
                        {t('bankingModule.transactionMatchingRules')}
                      </h2>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {t('bankingModule.matchingRulesDesc')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {rules.length > 0 && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={runningRules}
                            onClick={() => handleRunRules(false)}
                          >
                            {runningRules ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
                            <span>{runningRules ? t('bankingModule.running') : t('bankingModule.runRules')}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={runningRules}
                            onClick={() => handleRunRules(true)}
                          >
                            <RefreshCw size={14} />
                            <span>{t('bankingModule.forceEvaluateAll')}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          setEditingRule({
                            mode: 'new',
                            doc: {
                              rule_name: '',
                              company: company || companies[0] || '',
                              rule_description: '',
                              transaction_type: 'Any',
                              min_amount: '',
                              max_amount: '',
                              document_type: 'Journal Entry',
                              account: '',
                              party_type: '',
                              party: '',
                            },
                          })
                        }
                      >
                        <Plus size={14} />
                        <span>{t('bankingModule.addRule')}</span>
                      </button>
                    </div>
                  </div>

                  {loadingRules ? (
                    <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </div>
                  ) : rules.length === 0 ? (
                    <div className="banking-empty-box">
                      <Zap size={28} color="var(--text-muted)" />
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                        {t('bankingModule.noRulesTitle')}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {t('bankingModule.noRulesDesc')}
                      </div>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {rules.map((rule) => (
                        <div key={rule.name} className="banking-rule-row">
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 13.5 }}>{rule.rule_name || rule.name}</strong>
                              <span className="badge badge-neutral" style={{ fontSize: 11 }}>
                                {rule.transaction_type === 'Any' ? t('common.all') : rule.transaction_type}
                              </span>
                            </div>
                            {rule.rule_description && (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                                {rule.rule_description}
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingRule({ mode: 'edit', doc: rule })}
                            >
                              {t('common.edit')}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={t('common.delete')}
                              onClick={() => handleDeleteRule(rule.name)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="stack-md">
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>
                  {t('bankingModule.keyboardShortcuts')}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {t('bankingModule.keyboardShortcutsDesc')}
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {t('bankingModule.shortcutHelpNote')}
              </div>
              <div className="table-scroll-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('bankingModule.shortcutCol')}</th>
                      <th>{t('bankingModule.actionCol')}</th>
                      <th>{t('bankingModule.descriptionCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortcuts.map((s) => (
                      <tr key={s.label}>
                        <td>
                          <span style={{ display: 'inline-flex', gap: 4 }}>
                            {s.keys.map((k) => (
                              <kbd key={k} className="banking-kbd">
                                {k}
                              </kbd>
                            ))}
                          </span>
                        </td>
                        <td>
                          <span className="banking-shortcut-badge">
                            {s.icon}
                            <span>{s.label}</span>
                          </span>
                        </td>
                        <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>{s.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RuleEditorForm({ mode, initialRule, defaultCompany, companies, onCancel, onSaved }) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState({ ...initialRule, company: initialRule.company || defaultCompany || '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.rule_name?.trim()) {
      setError(t('bankingModule.ruleNameRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveBankTransactionRule(mode === 'edit' ? initialRule.name : 'new', form);
      onSaved();
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack-md">
      <div className="row-between">
        <h2 style={{ margin: 0, fontSize: 17 }}>
          {mode === 'edit' ? t('bankingModule.editRule') : t('bankingModule.addRule')}
        </h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      <div className="form-group">
        <label className="form-label">
          {t('bankingModule.ruleName')} <span style={{ color: 'var(--akuren-maroon)' }}>*</span>
        </label>
        <input
          className="form-input"
          disabled={mode === 'edit'}
          placeholder={t('bankingModule.ruleNamePlaceholder')}
          value={form.rule_name || ''}
          onChange={(e) => setForm((f) => ({ ...f, rule_name: e.target.value }))}
          required
        />
      </div>

      <div className="form-group">
        <label className="form-label">
          {translateErpLabel('Company', i18n.language)} <span style={{ color: 'var(--akuren-maroon)' }}>*</span>
        </label>
        {companies.length > 0 ? (
          <select
            className="form-select"
            value={form.company || ''}
            onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
            required
          >
            <option value="">{t('common.select')}</option>
            {companies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="form-input"
            value={form.company || ''}
            onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
            required
          />
        )}
      </div>

      <div className="form-group">
        <label className="form-label">{t('bankingModule.ruleDescription')}</label>
        <textarea
          className="form-input"
          rows={2}
          placeholder={t('bankingModule.ruleDescriptionPlaceholder')}
          value={form.rule_description || ''}
          onChange={(e) => setForm((f) => ({ ...f, rule_description: e.target.value }))}
        />
      </div>

      <div className="form-group">
        <label className="form-label">
          {t('bankingModule.transactionType')} <span style={{ color: 'var(--akuren-maroon)' }}>*</span>
        </label>
        <div className="grid-3" style={{ gap: 8 }}>
          {[
            { value: 'Any', label: t('common.all'), icon: <ArrowDownUp size={15} /> },
            { value: 'Withdrawal', label: t('bankingModule.withdrawal'), icon: <ArrowUpRight size={15} /> },
            { value: 'Deposit', label: t('bankingModule.deposit'), icon: <ArrowDownRight size={15} /> },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn btn-sm ${form.transaction_type === opt.value ? 'btn-primary' : 'btn-secondary'}`}
              style={{ justifyContent: 'center', gap: 6 }}
              onClick={() => setForm((f) => ({ ...f, transaction_type: opt.value }))}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2" style={{ gap: 10 }}>
        <div className="form-group">
          <label className="form-label">{t('bankingModule.minimumAmount')}</label>
          <input
            type="number"
            step="0.01"
            className="form-input"
            value={form.min_amount ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, min_amount: e.target.value }))}
          />
        </div>
        <div className="form-group">
          <label className="form-label">{t('bankingModule.maximumAmount')}</label>
          <input
            type="number"
            step="0.01"
            className="form-input"
            value={form.max_amount ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, max_amount: e.target.value }))}
          />
        </div>
      </div>

      <div className="row-end" style={{ gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </div>
    </form>
  );
}
