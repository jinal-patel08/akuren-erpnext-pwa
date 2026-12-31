import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { saveDoc, searchLinkOptions } from '../api/doctype';
import { translateErpLabel } from '../utils/erpLabels';

const DEFAULT_PARTY_TYPES = ['Company', 'Individual', 'Partnership'];

function PartyQuickEntryModal({
  doctype = 'Customer',
  nameField = 'customer_name',
  typeField = 'customer_type',
  nameLabel = 'Customer Name',
  typeLabel = 'Customer Type',
  titleKey = 'listTools.newCustomerTitle',
  meta,
  initialValues = {},
  onClose,
  onSaved,
  onEditFullForm,
}) {
  const { t, i18n } = useTranslation();

  const partyTypeFieldMeta = (meta?.fields || []).find((f) => f.fieldname === typeField);
  const typeOptions = partyTypeFieldMeta?.options
    ? partyTypeFieldMeta.options
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
    : DEFAULT_PARTY_TYPES;

  const [form, setForm] = useState({
    party_name: initialValues[nameField] || '',
    party_type: initialValues[typeField] || partyTypeFieldMeta?.default || 'Company',
    first_name: '',
    last_name: '',
    email_id: '',
    mobile_no: '',
    address_line1: '',
    address_line2: '',
    pincode: '',
    city: '',
    state: '',
    country: initialValues.country || '',
  });

  const [countryOptions, setCountryOptions] = useState([]);
  const [countryFocused, setCountryFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const query = form.country.trim();
    searchLinkOptions('Country', query, 12)
      .then((opts) => {
        if (active) setCountryOptions(opts || []);
      })
      .catch(() => {
        if (active) setCountryOptions([]);
      });
    return () => {
      active = false;
    };
  }, [form.country]);

  function updateField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
    if (error) setError('');
  }

  function buildPayload() {
    const payload = {
      doctype,
      [nameField]: form.party_name.trim(),
      [typeField]: form.party_type || 'Company',
    };
    const optionalKeys = [
      'first_name',
      'last_name',
      'email_id',
      'mobile_no',
      'address_line1',
      'address_line2',
      'pincode',
      'city',
      'state',
      'country',
    ];
    optionalKeys.forEach((key) => {
      const val = String(form[key] || '').trim();
      if (val) payload[key] = val;
    });
    return payload;
  }

  async function handleSave(e) {
    e?.preventDefault();
    if (!form.party_name.trim()) {
      setError(`${translateErpLabel(nameLabel, i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if (!form.party_type) {
      setError(`${translateErpLabel(typeLabel, i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if ((form.city.trim() || form.country.trim()) && !form.address_line1.trim()) {
      setError(`${translateErpLabel('Address Line 1', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }
    if ((form.address_line1.trim() || form.country.trim()) && !form.city.trim()) {
      setError(`${translateErpLabel('City', i18n.language)} ${t('listTools.isRequired')}`);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const created = await saveDoc(doctype, buildPayload(), { isNew: true });
      onSaved?.(created);
    } catch (err) {
      setError(err.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  }

  const showPersonName = form.party_type === 'Company' || form.party_type === 'Partnership';

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose?.()}>
      <div className="qe-modal" onClick={(e) => e.stopPropagation()}>
        <div className="qe-header">
          <h3>{t(titleKey)}</h3>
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
            <div className="qe-field">
              <label className="qe-label">
                {translateErpLabel(nameLabel, i18n.language)} <span className="qe-req">*</span>
              </label>
              <input
                type="text"
                className="qe-input qe-input-highlight"
                value={form.party_name}
                onChange={(e) => updateField('party_name', e.target.value)}
                autoFocus
              />
            </div>

            <div className="qe-field">
              <label className="qe-label">
                {translateErpLabel(typeLabel, i18n.language)} <span className="qe-req">*</span>
              </label>
              <select
                className="qe-input qe-select"
                value={form.party_type}
                onChange={(e) => updateField('party_type', e.target.value)}
              >
                {typeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {translateErpLabel(opt, i18n.language)}
                  </option>
                ))}
              </select>
            </div>

            <hr className="qe-divider" />

            <div className="qe-section-heading">{t('listTools.primaryContactDetails')}</div>
            <div className="qe-grid-2">
              {showPersonName && (
                <div>
                  <label className="qe-label">{translateErpLabel('First Name', i18n.language)}</label>
                  <input
                    type="text"
                    className="qe-input"
                    value={form.first_name}
                    onChange={(e) => updateField('first_name', e.target.value)}
                  />
                </div>
              )}
              <div>
                <label className="qe-label">{translateErpLabel('Email Id', i18n.language)}</label>
                <input
                  type="email"
                  className="qe-input"
                  value={form.email_id}
                  onChange={(e) => updateField('email_id', e.target.value)}
                />
              </div>
              {showPersonName && (
                <div>
                  <label className="qe-label">{translateErpLabel('Last Name', i18n.language)}</label>
                  <input
                    type="text"
                    className="qe-input"
                    value={form.last_name}
                    onChange={(e) => updateField('last_name', e.target.value)}
                  />
                </div>
              )}
              <div>
                <label className="qe-label">{translateErpLabel('Mobile Number', i18n.language)}</label>
                <input
                  type="tel"
                  className="qe-input"
                  value={form.mobile_no}
                  onChange={(e) => updateField('mobile_no', e.target.value)}
                />
              </div>
            </div>

            <hr className="qe-divider" />

            <div className="qe-section-heading">{t('listTools.primaryAddressDetails')}</div>
            <div className="qe-grid-2">
              <div>
                <label className="qe-label">{translateErpLabel('Address Line 1', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.address_line1}
                  onChange={(e) => updateField('address_line1', e.target.value)}
                />
              </div>
              <div>
                <label className="qe-label">{translateErpLabel('City', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                />
              </div>
              <div>
                <label className="qe-label">{translateErpLabel('Address Line 2', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.address_line2}
                  onChange={(e) => updateField('address_line2', e.target.value)}
                />
              </div>
              <div>
                <label className="qe-label">{translateErpLabel('State/Province', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                />
              </div>
              <div>
                <label className="qe-label">{translateErpLabel('ZIP Code', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.pincode}
                  onChange={(e) => updateField('pincode', e.target.value)}
                />
              </div>
              <div style={{ position: 'relative' }}>
                <label className="qe-label">{translateErpLabel('Country', i18n.language)}</label>
                <input
                  type="text"
                  className="qe-input"
                  value={form.country}
                  onFocus={() => setCountryFocused(true)}
                  onBlur={() => setTimeout(() => setCountryFocused(false), 160)}
                  onChange={(e) => updateField('country', e.target.value)}
                />
                {countryFocused && countryOptions.length > 0 && (
                  <div className="qe-suggestions">
                    {countryOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="qe-suggestion-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          updateField('country', opt.value);
                          setCountryFocused(false);
                        }}
                      >
                        {opt.value}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {error && (
              <div className="error-text" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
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

export default function CustomerQuickEntryModal(props) {
  return (
    <PartyQuickEntryModal
      {...props}
      doctype="Customer"
      nameField="customer_name"
      typeField="customer_type"
      nameLabel="Customer Name"
      typeLabel="Customer Type"
      titleKey="listTools.newCustomerTitle"
    />
  );
}

export function SupplierQuickEntryModal(props) {
  return (
    <PartyQuickEntryModal
      {...props}
      doctype="Supplier"
      nameField="supplier_name"
      typeField="supplier_type"
      nameLabel="Supplier Name"
      typeLabel="Supplier Type"
      titleKey="listTools.newSupplierTitle"
    />
  );
}
