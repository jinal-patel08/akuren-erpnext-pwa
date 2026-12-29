import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { saveDoc, searchLinkOptions } from '../api/doctype';
import { translateErpLabel } from '../utils/erpLabels';
import FrappeDatePicker from './FrappeDatePicker';

export default function CurrencyExchangeQuickModal({
  defaultCurrency = 'INR',
  initialValues = {},
  onClose,
  onSaved,
  onEditFullForm,
}) {
  const { t, i18n } = useTranslation();
  const baseCurr = defaultCurrency || 'INR';
  const [form, setForm] = useState({
    date: initialValues.date || '',
    from_currency: initialValues.from_currency || baseCurr,
    to_currency: initialValues.to_currency || baseCurr,
    exchange_rate: initialValues.exchange_rate ?? '0.000000000',
  });
  const [suggestions, setSuggestions] = useState({ field: '', items: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadCurrencySuggestions = (field, txt) => {
    searchLinkOptions('Currency', String(txt || '').trim(), undefined, 15)
      .then((items) => setSuggestions({ field, items: items || [] }))
      .catch(() => setSuggestions({ field: '', items: [] }));
  };

  const buildPayload = () => ({
    doctype: 'Currency Exchange',
    date: form.date,
    from_currency: form.from_currency.trim(),
    to_currency: form.to_currency.trim(),
    exchange_rate: Number(form.exchange_rate) || 0,
    for_buying: 1,
    for_selling: 1,
  });

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!form.date) {
      setError(`${translateErpLabel('Date', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if (!form.from_currency.trim()) {
      setError(`${translateErpLabel('From Currency', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if (!form.to_currency.trim()) {
      setError(`${translateErpLabel('To Currency', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if (!(Number(form.exchange_rate) > 0)) {
      setError(`${translateErpLabel('Exchange Rate', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const created = await saveDoc('Currency Exchange', buildPayload(), { isNew: true });
      onSaved?.(created);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !saving && onClose?.()}>
      <div className="qe-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="qe-header">
          <h3>{translateErpLabel('New Currency Exchange', i18n.language)}</h3>
          <button
            type="button"
            className="qe-close-btn"
            onClick={() => !saving && onClose?.()}
            aria-label={t('common.close')}
          >
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="qe-body">
            {error && <div className="banner banner-error" style={{ marginBottom: 10 }}>{error}</div>}

            <div className="qe-field">
              <label className="qe-label">
                {translateErpLabel('Date', i18n.language)} <span className="qe-req">*</span>
              </label>
              <FrappeDatePicker
                className="qe-input"
                value={form.date}
                onChange={(val) => {
                  setForm((p) => ({ ...p, date: val }));
                  if (error) setError('');
                }}
              />
            </div>

            <div className="qe-field" style={{ position: 'relative' }}>
              <label className="qe-label">
                {translateErpLabel('From Currency', i18n.language)} <span className="qe-req">*</span>
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="qe-input"
                  value={form.from_currency}
                  onFocus={() => loadCurrencySuggestions('from_currency', form.from_currency)}
                  onBlur={() => setTimeout(() => setSuggestions({ field: '', items: [] }), 160)}
                  onChange={(e) => {
                    const next = e.target.value;
                    setForm((p) => ({ ...p, from_currency: next }));
                    loadCurrencySuggestions('from_currency', next);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 38, padding: 0, flexShrink: 0 }}
                  onClick={() => loadCurrencySuggestions('from_currency', '')}
                  aria-label={translateErpLabel('From Currency', i18n.language)}
                >
                  <Search size={14} />
                </button>
              </div>
              {suggestions.field === 'from_currency' && suggestions.items.length > 0 && (
                <div className="qe-suggestions">
                  {suggestions.items.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className="qe-suggestion-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setForm((p) => ({ ...p, from_currency: opt.value }));
                        setSuggestions({ field: '', items: [] });
                      }}
                    >
                      <strong>{opt.value}</strong>
                      {opt.description && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="qe-field" style={{ position: 'relative' }}>
              <label className="qe-label">
                {translateErpLabel('To Currency', i18n.language)} <span className="qe-req">*</span>
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="qe-input"
                  value={form.to_currency}
                  onFocus={() => loadCurrencySuggestions('to_currency', form.to_currency)}
                  onBlur={() => setTimeout(() => setSuggestions({ field: '', items: [] }), 160)}
                  onChange={(e) => {
                    const next = e.target.value;
                    setForm((p) => ({ ...p, to_currency: next }));
                    loadCurrencySuggestions('to_currency', next);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 38, padding: 0, flexShrink: 0 }}
                  onClick={() => loadCurrencySuggestions('to_currency', '')}
                  aria-label={translateErpLabel('To Currency', i18n.language)}
                >
                  <Search size={14} />
                </button>
              </div>
              {suggestions.field === 'to_currency' && suggestions.items.length > 0 && (
                <div className="qe-suggestions">
                  {suggestions.items.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className="qe-suggestion-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setForm((p) => ({ ...p, to_currency: opt.value }));
                        setSuggestions({ field: '', items: [] });
                      }}
                    >
                      <strong>{opt.value}</strong>
                      {opt.description && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="qe-field" style={{ marginBottom: 4 }}>
              <label className="qe-label">
                {translateErpLabel('Exchange Rate', i18n.language)} <span className="qe-req">*</span>
              </label>
              <input
                type="number"
                step="any"
                className="qe-input"
                value={form.exchange_rate}
                onChange={(e) => setForm((p) => ({ ...p, exchange_rate: e.target.value }))}
              />
            </div>
          </div>

          <div className="qe-footer">
            <button
              type="button"
              className="qe-edit-full-btn"
              onClick={() => onEditFullForm?.(buildPayload())}
              disabled={saving}
            >
              {t('listTools.editFullForm')}
            </button>
            <button type="submit" className="btn btn-primary btn-sm qe-save-btn" disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
