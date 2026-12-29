import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { listDocs, searchLinkOptions } from '../api/doctype';
import { translateErpLabel } from '../utils/erpLabels';
import AkurenLoader from './AkurenLoader';

function buildAccountTree(accounts) {
  const byName = new Map();
  const childrenMap = new Map();
  (accounts || []).forEach((acc) => {
    byName.set(acc.name, acc);
    const parent = acc.parent_account || '__ROOT__';
    if (!childrenMap.has(parent)) childrenMap.set(parent, []);
    childrenMap.get(parent).push(acc);
  });

  const roots = (accounts || []).filter(
    (acc) => !acc.parent_account || !byName.has(acc.parent_account)
  );
  return { roots, childrenMap };
}

export default function AccountCoverageModal({
  isOpen,
  templateName,
  reportType,
  defaultCompany = '',
  templateRows = [],
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [company, setCompany] = useState(defaultCompany || '');
  const [viewMode, setViewMode] = useState('Missing Accounts');
  const [companySuggestions, setCompanySuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [expandedMap, setExpandedMap] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    setCompany(defaultCompany || '');
    setViewMode('Missing Accounts');
    setCompanySuggestions([]);
  }, [isOpen, defaultCompany]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmedCompany = String(company || '').trim();
    if (!trimmedCompany) {
      setAccounts([]);
      return;
    }

    let active = true;
    setLoading(true);

    async function loadCoverage() {
      let allAccounts = [];
      try {
        allAccounts = await listDocs('Account', {
          fields: [
            'name',
            'account_name',
            'parent_account',
            'is_group',
            'root_type',
            'account_type',
            'account_category',
            'lft',
          ],
          filters: [
            ['company', '=', trimmedCompany],
            ['disabled', '=', 0],
          ],
          orderBy: 'lft asc',
          limit: 500,
        });
      } catch {
        allAccounts = [];
      }

      if (!active) return;

      let missingSet = null;
      if (templateName && viewMode === 'Missing Accounts') {
        try {
          const res = await apiRequest(
            '/api/method/erpnext.accounts.doctype.financial_report_template.financial_report_template.get_account_coverage',
            {
              method: 'POST',
              body: {
                template: templateName,
                company: trimmedCompany,
                view: viewMode,
              },
            }
          );
          const msg = res?.message;
          if (Array.isArray(msg?.missing_accounts)) {
            missingSet = new Set(msg.missing_accounts.map((a) => (typeof a === 'string' ? a : a?.name)));
          } else if (Array.isArray(msg)) {
            missingSet = new Set(msg.map((a) => (typeof a === 'string' ? a : a?.name)));
          }
        } catch {
          missingSet = null;
        }
      }

      if (!active) return;

      let filtered = allAccounts;
      if (missingSet && missingSet.size > 0) {
        const keep = new Set(missingSet);
        const byName = new Map(allAccounts.map((a) => [a.name, a]));
        missingSet.forEach((name) => {
          let curr = byName.get(name);
          while (curr?.parent_account && byName.has(curr.parent_account)) {
            keep.add(curr.parent_account);
            curr = byName.get(curr.parent_account);
          }
        });
        filtered = allAccounts.filter((a) => keep.has(a.name));
      } else if (viewMode === 'Missing Accounts' && reportType) {
        const expectedRoots =
          reportType === 'Balance Sheet'
            ? new Set(['Asset', 'Liability', 'Equity'])
            : reportType === 'Profit and Loss Statement'
            ? new Set(['Income', 'Expense'])
            : null;
        if (expectedRoots && filtered.length > 0) {
          const rowCategoryText = (templateRows || [])
            .map((r) => `${r.display_name || ''} ${r.calculation_formula || ''} ${r.advanced_filtering || ''}`.toLowerCase())
            .join(' ');
          const subset = filtered.filter(
            (a) =>
              !a.root_type ||
              expectedRoots.has(a.root_type) ||
              (rowCategoryText && a.account_name && rowCategoryText.includes(a.account_name.toLowerCase()))
          );
          if (subset.length > 0) filtered = subset;
        }
      }

      const defaultExpanded = { __COMPANY_ROOT__: true };
      filtered.forEach((acc) => {
        if (Number(acc.is_group)) {
          defaultExpanded[acc.name] = true;
        }
      });
      setExpandedMap(defaultExpanded);
      setAccounts(filtered);
      setLoading(false);
    }

    loadCoverage();
    return () => {
      active = false;
    };
  }, [isOpen, company, viewMode, templateName, reportType, templateRows]);

  const { roots, childrenMap } = useMemo(() => buildAccountTree(accounts), [accounts]);

  if (!isOpen) return null;

  const trimmedCompany = String(company || '').trim();
  const modalTitle =
    viewMode === 'Missing Accounts'
      ? translateErpLabel('Accounts Missing from Report', i18n.language)
      : translateErpLabel('View Account Coverage', i18n.language);

  const toggleNode = (key) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderNode = (acc, depth = 1) => {
    const kids = childrenMap.get(acc.name) || [];
    const hasKids = kids.length > 0 || Boolean(Number(acc.is_group));
    const isExpanded = Boolean(expandedMap[acc.name]);
    return (
      <div key={acc.name}>
        <button
          type="button"
          className="frt-cov-node"
          style={{ paddingLeft: depth * 20 }}
          onClick={() => hasKids && toggleNode(acc.name)}
        >
          <span className="frt-cov-caret">
            {hasKids ? (isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}
          </span>
          <span className={Number(acc.is_group) ? 'frt-cov-group-label' : 'frt-cov-leaf-label'}>
            {acc.name}
          </span>
        </button>
        {hasKids && isExpanded && kids.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="qe-modal frt-coverage-modal" onClick={(e) => e.stopPropagation()}>
        <div className="qe-header">
          <h3>{modalTitle}</h3>
          <button type="button" className="qe-close-btn" onClick={onClose} aria-label={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="qe-body frt-coverage-body">
          {!trimmedCompany && (
            <div className="frt-cov-alert">
              <div className="frt-cov-alert-title">
                <span className="frt-cov-dot" />
                <strong>{t('financialReportTemplateModule.missingCompanyTitle')}</strong>
              </div>
              <div className="frt-cov-alert-msg">{t('financialReportTemplateModule.missingCompanyMsg')}</div>
            </div>
          )}

          <div className="qe-field" style={{ position: 'relative' }}>
            <label className="qe-label">
              {translateErpLabel('Company', i18n.language)} <span className="grid-req-star">*</span>
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="qe-input"
                value={company}
                onFocus={() => {
                  searchLinkOptions('Company', company.trim(), undefined, 15)
                    .then(setCompanySuggestions)
                    .catch(() => setCompanySuggestions([]));
                }}
                onBlur={() => setTimeout(() => setCompanySuggestions([]), 160)}
                onChange={(e) => {
                  const next = e.target.value;
                  setCompany(next);
                  searchLinkOptions('Company', next.trim(), undefined, 15)
                    .then(setCompanySuggestions)
                    .catch(() => setCompanySuggestions([]));
                }}
                placeholder={translateErpLabel('Company', i18n.language)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ width: 38, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  searchLinkOptions('Company', '', undefined, 25)
                    .then(setCompanySuggestions)
                    .catch(() => setCompanySuggestions([]));
                }}
                aria-label={t('desk.searchItemTitle', { name: translateErpLabel('Company', i18n.language) })}
              >
                <Search size={14} />
              </button>
            </div>
            {companySuggestions.length > 0 && (
              <div className="qe-suggestions">
                {companySuggestions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="qe-suggestion-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCompany(opt.value);
                      setCompanySuggestions([]);
                    }}
                  >
                    <strong>{opt.value}</strong>
                    {opt.description && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="qe-field">
            <label className="qe-label">
              {translateErpLabel('View', i18n.language)} <span className="grid-req-star">*</span>
            </label>
            <select
              className="qe-input"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
            >
              <option value="Missing Accounts">{translateErpLabel('Missing Accounts', i18n.language)}</option>
              <option value="All Accounts">{translateErpLabel('All Accounts', i18n.language)}</option>
            </select>
          </div>

          <div className="frt-cov-tip">
            {t('financialReportTemplateModule.coverageTip')}
          </div>

          {trimmedCompany && (
            <div className="frt-cov-tree-wrap">
              {loading ? (
                <AkurenLoader size="sm" />
              ) : (
                <>
                  <button
                    type="button"
                    className="frt-cov-node"
                    style={{ paddingLeft: 4 }}
                    onClick={() => toggleNode('__COMPANY_ROOT__')}
                  >
                    <span className="frt-cov-caret">
                      {expandedMap.__COMPANY_ROOT__ ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                    <span className="frt-cov-group-label">{trimmedCompany}</span>
                  </button>
                  {expandedMap.__COMPANY_ROOT__ &&
                    (roots.length === 0 ? (
                      <div style={{ padding: '10px 24px', fontSize: 13, color: 'var(--text-muted)' }}>
                        {t('common.noRecords')}
                      </div>
                    ) : (
                      roots.map((rootAcc) => renderNode(rootAcc, 1))
                    ))}
                </>
              )}
            </div>
          )}
        </div>

        <div className="qe-footer" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            {translateErpLabel('Done', i18n.language)}
          </button>
        </div>
      </div>
    </div>
  );
}
