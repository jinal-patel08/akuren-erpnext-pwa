import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { deleteDoc, listDocs, saveDoc } from '../api/doctype';
import { fetchDashboardContext } from '../api/workspace';
import { translateErpLabel } from '../utils/erpLabels';
import { AccountLinkInput } from './AccountTreeView';

export function CostCenterViewDropdown({ company = '' }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const qs = company ? `?company=${encodeURIComponent(company)}` : '';
  return (
    <div ref={wrapRef} className="dlv-dropdown-wrap">
      <button
        type="button"
        className="btn btn-secondary btn-sm dlv-view-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>{t('accountModule.viewBtn')}</span>
        <ChevronsUpDown size={13} className="dlv-muted-icon" />
      </button>
      {open && (
        <div className="dlv-popover" style={{ right: 0, left: 'auto', minWidth: 180 }}>
          <button
            type="button"
            className="dlv-menu-row"
            onClick={() => {
              setOpen(false);
              navigate(`/doctype/Account${qs}`);
            }}
          >
            <span>{translateErpLabel('Chart of Accounts', i18n.language)}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function CostCenterBudgetDropdown() {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const items = [
    { label: 'Budget List', route: '/doctype/Budget' },
    { label: 'Monthly Distribution', route: '/doctype/Monthly%20Distribution' },
    { label: 'Budget Variance Report', route: '/desk/query-report/Budget%20Variance%20Report' },
  ];

  return (
    <div ref={wrapRef} className="dlv-dropdown-wrap">
      <button
        type="button"
        className="btn btn-secondary btn-sm dlv-view-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>{translateErpLabel('Budget', i18n.language)}</span>
        <ChevronsUpDown size={13} className="dlv-muted-icon" />
      </button>
      {open && (
        <div className="dlv-popover" style={{ right: 0, left: 'auto', minWidth: 205 }}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className="dlv-menu-row"
              onClick={() => {
                setOpen(false);
                navigate(item.route);
              }}
            >
              <span>{translateErpLabel(item.label, i18n.language)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CostCenterQuickModal({
  company = '',
  parentCostCenter = '',
  onClose,
  onCreated,
}) {
  const { t, i18n } = useTranslation();
  const [costCenterName, setCostCenterName] = useState('');
  const [isGroup, setIsGroup] = useState(0);
  const [costCenterNumber, setCostCenterNumber] = useState('');
  const [companyVal, setCompanyVal] = useState(company || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!companyVal) {
      fetchDashboardContext()
        .then((ctx) => {
          if (active && ctx?.company) setCompanyVal(ctx.company);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [companyVal]);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!costCenterName.trim()) {
      setError(`${t('costCenterModule.newCostCenterName')} ${t('listTools.isRequired')}`);
      return;
    }
    if (!companyVal.trim()) {
      setError(`${translateErpLabel('Company', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        doctype: 'Cost Center',
        cost_center_name: costCenterName.trim(),
        is_group: Number(isGroup) ? 1 : 0,
        company: companyVal.trim(),
      };
      if (costCenterNumber.trim()) {
        payload.cost_center_number = costCenterNumber.trim();
      }
      if (parentCostCenter && parentCostCenter !== companyVal.trim()) {
        payload.parent_cost_center = parentCostCenter;
      }

      const created = await saveDoc('Cost Center', payload, { isNew: true });
      onCreated?.(created);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose?.()}>
      <div className="qe-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="qe-header">
          <h3>{t('costCenterModule.newCostCenterTitle')}</h3>
          <button
            type="button"
            className="qe-close-btn"
            onClick={() => !saving && onClose?.()}
            aria-label={t('common.close')}
          >
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="qe-body coa-modal-body">
            <div className="qe-field">
              <label className="qe-label">
                {t('costCenterModule.newCostCenterName')} <span className="qe-req">*</span>
              </label>
              <input
                type="text"
                className="qe-input"
                value={costCenterName}
                onChange={(e) => {
                  setCostCenterName(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
              />
            </div>

            <div className="qe-field">
              <label className="qe-check-row">
                <input
                  type="checkbox"
                  checked={Boolean(isGroup)}
                  onChange={(e) => setIsGroup(e.target.checked ? 1 : 0)}
                />
                <span>{translateErpLabel('Is Group', i18n.language)}</span>
              </label>
              <p className="qe-help-text">{t('costCenterModule.isGroupHelp')}</p>
            </div>

            <div className="qe-field">
              <label className="qe-label">{translateErpLabel('Cost Center Number', i18n.language)}</label>
              <input
                type="text"
                className="qe-input"
                value={costCenterNumber}
                onChange={(e) => setCostCenterNumber(e.target.value)}
              />
              <p className="qe-help-text">{t('costCenterModule.numberHelp')}</p>
            </div>

            <div className="qe-field" style={{ marginBottom: 4 }}>
              <label className="qe-label">
                {translateErpLabel('Company', i18n.language)} <span className="qe-req">*</span>
              </label>
              <AccountLinkInput
                doctype="Company"
                value={companyVal}
                onChange={setCompanyVal}
                lang={i18n.language}
              />
            </div>

            {error && (
              <div className="error-text" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
          </div>

          <div className="qe-footer" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-sm qe-save-btn" disabled={saving}>
              {saving ? t('common.saving') : t('setupModule.createNewBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CostCenterTreeView({
  refreshSignal = 0,
  onAddChildRequested,
  onCompanyChange,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [childrenMap, setChildrenMap] = useState({});
  const [allCostCenters, setAllCostCenters] = useState([]);
  const [expanded, setExpanded] = useState({});
  const [selectedNode, setSelectedNode] = useState('');
  const [menuNode, setMenuNode] = useState('');
  const [expandDropdown, setExpandDropdown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameNewName, setRenameNewName] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const topMenuRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchDashboardContext().catch(() => ({})),
      listDocs('Company', {
        fields: ['name'],
        orderBy: 'name asc',
        limit: 100,
      }).catch(() => []),
    ]).then(([ctx, compList]) => {
      if (!active) return;
      const normalized = Array.isArray(compList) ? compList : [];
      setCompanies(normalized);
      const initial =
        ctx?.company && normalized.some((c) => c.name === ctx.company)
          ? ctx.company
          : normalized[0]?.name || ctx?.company || '';
      setSelectedCompany(initial);
      onCompanyChange?.(initial);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!expandDropdown && !menuNode) return undefined;
    const onOutside = (e) => {
      if (expandDropdown && topMenuRef.current && !topMenuRef.current.contains(e.target)) {
        setExpandDropdown(false);
      }
      if (menuNode && !e.target.closest('.cgt-node-actions')) {
        setMenuNode('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [expandDropdown, menuNode]);

  const fetchNodeChildren = useCallback(async (parentName, companyName, includeDisabled) => {
    const isRoot = parentName === companyName;
    const res = await apiRequest('/api/method/erpnext.accounts.utils.get_children', {
      method: 'GET',
      params: {
        doctype: 'Cost Center',
        parent: parentName,
        company: companyName,
        is_root: isRoot ? 1 : 0,
        include_disabled: includeDisabled ? 1 : 0,
      },
    });
    return Array.isArray(res?.message) ? res.message : [];
  }, []);

  const loadRootTree = useCallback(async () => {
    if (!selectedCompany) return;
    setLoading(true);
    setError('');
    try {
      const filters = [['Cost Center', 'company', '=', selectedCompany]];
      if (!showAll) filters.push(['Cost Center', 'disabled', '=', 0]);

      const flatList = await listDocs('Cost Center', {
        fields: [
          'name',
          'cost_center_name',
          'cost_center_number',
          'parent_cost_center',
          'is_group',
          'disabled',
        ],
        filters,
        orderBy: 'name asc',
        limit: 1500,
      }).catch(() => []);

      setAllCostCenters(flatList);

      let rootKids = [];
      try {
        rootKids = await fetchNodeChildren(selectedCompany, selectedCompany, showAll);
      } catch {
        const byName = new Map(flatList.map((cc) => [cc.name, cc]));
        rootKids = flatList
          .filter((cc) => !cc.parent_cost_center || !byName.has(cc.parent_cost_center))
          .map((cc) => ({
            value: cc.name,
            title: cc.cost_center_name || cc.name,
            expandable: Boolean(Number(cc.is_group)),
            disabled: cc.disabled,
          }));
      }

      const nextChildren = { [selectedCompany]: rootKids };
      const nextExpanded = { [selectedCompany]: true };
      await Promise.all(
        rootKids
          .filter((rk) => rk?.expandable)
          .slice(0, 3)
          .map(async (rk) => {
            try {
              const subKids = await fetchNodeChildren(rk.value, selectedCompany, showAll);
              nextChildren[rk.value] = subKids;
              nextExpanded[rk.value] = true;
            } catch {
              const fallbackSub = flatList
                .filter((cc) => cc.parent_cost_center === rk.value)
                .map((cc) => ({
                  value: cc.name,
                  title: cc.cost_center_name || cc.name,
                  expandable: Boolean(Number(cc.is_group)),
                  disabled: cc.disabled,
                }));
              nextChildren[rk.value] = fallbackSub;
              if (fallbackSub.length > 0) nextExpanded[rk.value] = true;
            }
          })
      );

      setChildrenMap(nextChildren);
      setExpanded(nextExpanded);
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, showAll, fetchNodeChildren, t]);

  useEffect(() => {
    loadRootTree();
  }, [loadRootTree, refreshSignal]);

  const handleToggleNode = async (nodeName, hasKids) => {
    if (!hasKids) return;
    const nextOpen = !expanded[nodeName];
    setExpanded((prev) => ({ ...prev, [nodeName]: nextOpen }));

    if (nextOpen && !childrenMap[nodeName] && selectedCompany) {
      try {
        const kids = await fetchNodeChildren(nodeName, selectedCompany, showAll);
        setChildrenMap((prev) => ({ ...prev, [nodeName]: kids }));
      } catch {
        const fallbackKids = allCostCenters
          .filter((cc) => cc.parent_cost_center === nodeName)
          .map((cc) => ({
            value: cc.name,
            title: cc.cost_center_name || cc.name,
            expandable: Boolean(Number(cc.is_group)),
            disabled: cc.disabled,
          }));
        setChildrenMap((prev) => ({ ...prev, [nodeName]: fallbackKids }));
      }
    }
  };

  const handleExpandAll = async () => {
    setExpandDropdown(false);
    if (!selectedCompany) return;
    setLoading(true);
    try {
      const groupNames = [
        selectedCompany,
        ...allCostCenters.filter((cc) => Number(cc.is_group)).map((cc) => cc.name),
      ];
      const updates = { ...childrenMap };
      const missing = groupNames.filter((g) => !updates[g]);
      await Promise.all(
        missing.map(async (g) => {
          try {
            updates[g] = await fetchNodeChildren(g, selectedCompany, showAll);
          } catch {
            // ignore partial failures
          }
        })
      );
      const allOpen = {};
      groupNames.forEach((g) => {
        allOpen[g] = true;
      });
      setChildrenMap(updates);
      setExpanded(allOpen);
    } finally {
      setLoading(false);
    }
  };

  const handleCollapseAll = () => {
    setExpandDropdown(false);
    setExpanded({ [selectedCompany]: true });
  };

  const handleCompanySelect = (e) => {
    const nextComp = e.target.value;
    setSelectedCompany(nextComp);
    onCompanyChange?.(nextComp);
  };

  const handleDeleteNode = async (node) => {
    setMenuNode('');
    if (!window.confirm(`${t('common.delete')} ${node.value}?`)) return;
    setError('');
    try {
      await deleteDoc('Cost Center', node.value);
      await loadRootTree();
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    }
  };

  const handleRenameSubmit = async (e) => {
    e?.preventDefault();
    if (!renameTarget || !renameNewName.trim() || renameNewName.trim() === renameTarget.value) {
      setRenameTarget(null);
      return;
    }
    setBusyAction(true);
    setError('');
    try {
      await apiRequest('/api/method/frappe.client.rename_doc', {
        method: 'POST',
        body: {
          doctype: 'Cost Center',
          old_name: renameTarget.value,
          new_name: renameNewName.trim(),
        },
      });
      setRenameTarget(null);
      await loadRootTree();
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setBusyAction(false);
    }
  };

  const filteredMatches = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return null;
    return allCostCenters
      .filter(
        (cc) =>
          String(cc.name || '').toLowerCase().includes(q) ||
          String(cc.cost_center_name || '').toLowerCase().includes(q) ||
          String(cc.cost_center_number || '').toLowerCase().includes(q)
      )
      .map((cc) => ({
        value: cc.name,
        title: cc.cost_center_name || cc.name,
        expandable: Boolean(Number(cc.is_group)),
        disabled: cc.disabled,
      }));
  }, [filterText, allCostCenters]);

  const renderNodeRow = (node, depth = 0, isRootCompany = false) => {
    const nodeName = isRootCompany ? selectedCompany : node.value;
    const kids = childrenMap[nodeName] || [];
    const hasKids = isRootCompany ? true : Boolean(node.expandable) || kids.length > 0;
    const isExpanded = Boolean(expanded[nodeName]);
    const isActive = selectedNode === nodeName;
    const isMenuOpen = menuNode === nodeName;
    const displayLabel = isRootCompany
      ? selectedCompany
      : node.title || node.cost_center_name || node.value;

    return (
      <div key={nodeName} className="cgt-node-branch">
        <div
          className={`cgt-node-row coa-node-row ${isActive ? 'active' : ''} ${
            node?.disabled ? 'is-disabled' : ''
          }`}
          onClick={() => {
            setSelectedNode(nodeName);
            setMenuNode('');
          }}
        >
          <button
            type="button"
            className="cgt-chevron-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleNode(nodeName, hasKids);
            }}
            aria-label="Toggle"
          >
            {hasKids ? (
              isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
            ) : (
              <span className="cgt-leaf-dot" />
            )}
          </button>

          <span className={`cgt-node-label ${isRootCompany ? 'root' : ''}`}>
            {displayLabel}
          </span>

          {!isRootCompany && (
            <div className="cgt-node-actions coa-inline-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="cgt-icon-btn coa-bare-action"
                title={t('common.edit')}
                onClick={() => navigate(`/doctype/Cost%20Center/${encodeURIComponent(nodeName)}`)}
              >
                <Pencil size={13} />
              </button>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="cgt-icon-btn coa-bare-action"
                  title={t('common.moreOptions')}
                  onClick={() => setMenuNode((cur) => (cur === nodeName ? '' : nodeName))}
                >
                  <MoreHorizontal size={14} />
                </button>

                {isMenuOpen && (
                  <div className="dlv-popover cgt-node-popover">
                    {hasKids && (
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setMenuNode('');
                          onAddChildRequested?.(nodeName, selectedCompany);
                        }}
                      >
                        <Plus size={14} />
                        <span>{t('setupModule.addChild')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="dlv-menu-row"
                      onClick={() => {
                        setMenuNode('');
                        navigate(`/doctype/Cost%20Center/${encodeURIComponent(nodeName)}`);
                      }}
                    >
                      <Pencil size={14} />
                      <span>{t('common.edit')}</span>
                    </button>

                    <button
                      type="button"
                      className="dlv-menu-row"
                      onClick={() => {
                        setMenuNode('');
                        setRenameTarget({ value: nodeName });
                        setRenameNewName(nodeName);
                      }}
                    >
                      <FolderInput size={14} />
                      <span>{t('setupModule.rename')}</span>
                    </button>

                    <button
                      type="button"
                      className="dlv-menu-row danger"
                      onClick={() => handleDeleteNode({ value: nodeName })}
                    >
                      <Trash2 size={14} />
                      <span>{t('common.delete')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {isExpanded && kids.length > 0 && (
          <div className="coa-children-list">
            {kids.map((child) => renderNodeRow(child, depth + 1, false))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="erp-card cgt-card coa-card">
      <div className="cgt-topbar coa-topbar">
        <div className="coa-filter-group">
          <input
            type="text"
            className="cgt-id-filter coa-id-input"
            placeholder={translateErpLabel('ID', i18n.language)}
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />

          <div className="coa-company-select-wrap" title={translateErpLabel('Company', i18n.language)}>
            <select
              className="cgt-id-filter coa-company-select"
              aria-label={translateErpLabel('Company', i18n.language)}
              value={selectedCompany}
              onChange={handleCompanySelect}
            >
              {companies.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
              {!companies.some((c) => c.name === selectedCompany) && selectedCompany && (
                <option value={selectedCompany}>{selectedCompany}</option>
              )}
            </select>
            <ChevronsUpDown size={13} className="coa-select-caret" />
          </div>

          <label className="coa-show-all-check">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
            />
            <span>{t('accountModule.showAllDisabled')}</span>
          </label>
        </div>

        <div ref={topMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm cgt-expand-btn"
            onClick={() => setExpandDropdown((v) => !v)}
          >
            <span>{t('setupModule.expandCollapse')}</span>
            <ChevronDown size={14} />
          </button>
          {expandDropdown && (
            <div className="dlv-popover" style={{ right: 0, left: 'auto', minWidth: 155 }}>
              <button type="button" className="dlv-menu-row" onClick={handleExpandAll}>
                <span>{t('setupModule.expandAll')}</span>
              </button>
              <button type="button" className="dlv-menu-row" onClick={handleCollapseAll}>
                <span>{t('setupModule.collapseAll')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="banner banner-danger" style={{ marginBottom: 10 }}>
          {error}
        </div>
      )}

      <div className="cgt-tree-body coa-tree-body">
        {loading ? (
          <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>
            {t('common.loading')}
          </div>
        ) : filteredMatches ? (
          filteredMatches.length === 0 ? (
            <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>
              {t('common.noRecords')}
            </div>
          ) : (
            filteredMatches.map((node) => renderNodeRow(node, 0, false))
          )
        ) : !selectedCompany ? (
          <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>
            {t('common.noRecords')}
          </div>
        ) : (
          renderNodeRow({ value: selectedCompany }, 0, true)
        )}
      </div>

      {renameTarget && (
        <div className="modal-backdrop" onClick={() => !busyAction && setRenameTarget(null)}>
          <div className="qe-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{t('setupModule.rename')}</h3>
              <button type="button" className="qe-close-btn" onClick={() => setRenameTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleRenameSubmit}>
              <div className="qe-body">
                <label className="qe-label">
                  {t('costCenterModule.newCostCenterName')} <span className="qe-req">*</span>
                </label>
                <input
                  type="text"
                  className="qe-input qe-input-highlight"
                  value={renameNewName}
                  onChange={(e) => setRenameNewName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="qe-footer" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={busyAction}>
                  {busyAction ? t('common.saving') : t('setupModule.rename')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
