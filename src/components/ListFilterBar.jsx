import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  ListFilter,
  Plus,
  Search,
  X,
} from 'lucide-react';
import LinkPickerModal from './LinkPickerModal';
import FrappeDatePicker from './FrappeDatePicker';
import { searchLinkOptions } from '../api/doctype';
import { canCreateDocType } from '../api/permissions';
import { useAuth } from '../hooks/useAuth';
import { translateErpLabel } from '../utils/erpLabels';

const SKIP_FILTER_FIELDTYPES = new Set([
  'Section Break',
  'Column Break',
  'Tab Break',
  'HTML',
  'Table',
  'Table MultiSelect',
  'Button',
  'Attach',
  'Attach Image',
  'Image',
  'Text Editor',
  'Code',
  'HTML Editor',
  'Markdown Editor',
  'Fold',
  'Heading',
]);

const TEXT_LIKE_FIELDTYPES = new Set([
  'Data',
  'Small Text',
  'Text',
  'Long Text',
  'Read Only',
  'Dynamic Link',
  'Int',
  'Float',
  'Currency',
  'Percent',
  'Phone',
]);

const SORTABLE_FIELDTYPES = new Set([
  'Data',
  'Link',
  'Select',
  'Date',
  'Datetime',
  'Currency',
  'Float',
  'Int',
  'Check',
  'Percent',
]);

function coerceAdvValue(val, field) {
  if (field?.fieldtype === 'Check' || field?.fieldname === 'docstatus') {
    const n = Number(val);
    return Number.isNaN(n) ? val : n;
  }
  if (['Int', 'Float', 'Currency', 'Percent'].includes(field?.fieldtype)) {
    const n = Number(val);
    return val !== '' && !Number.isNaN(n) ? n : val;
  }
  return val;
}

export function buildApiFiltersFromBar({ meta, stdValues = {}, advFilters = [] }) {
  const fieldsByName = new Map();
  (meta?.fields || []).forEach((f) => {
    if (f?.fieldname) fieldsByName.set(f.fieldname, f);
  });

  const filters = [];

  const stdMap = new Map();
  Object.entries(stdValues || {}).forEach(([fieldname, entry]) => {
    const rawVal = typeof entry === 'object' ? entry?.value : entry;
    const op = (typeof entry === 'object' ? entry?.op : '=') || '=';
    const strVal = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
    if (!strVal) return;

    const field = fieldsByName.get(fieldname);
    if (field?.fieldtype === 'Check') {
      const tuple = [fieldname, '=', Number(strVal) ? 1 : 0];
      stdMap.set(`${fieldname}|=`, true);
      filters.push(tuple);
      return;
    }
    if (op === 'like') {
      const tuple = [fieldname, 'like', strVal.includes('%') ? strVal : `%${strVal}%`];
      stdMap.set(`${fieldname}|like`, true);
      filters.push(tuple);
      return;
    }
    const tuple = [fieldname, '=', coerceAdvValue(strVal, field)];
    stdMap.set(`${fieldname}|=`, true);
    filters.push(tuple);
  });

  (advFilters || []).forEach((row) => {
    const fn = String(row?.fieldname || '').trim();
    const op = row?.op || '=';
    const rawVal = row?.value === undefined || row?.value === null ? '' : String(row.value).trim();
    const rawValTo = row?.valueTo === undefined || row?.valueTo === null ? '' : String(row.valueTo).trim();
    if (!fn) return;
    if (op === '=' && stdMap.has(`${fn}|=`)) return;

    const field = fieldsByName.get(fn);
    if (op === 'is') {
      filters.push([fn, 'is', rawVal === 'not set' ? 'not set' : 'set']);
      return;
    }
    if (!rawVal) return;

    if (op === 'Between') {
      filters.push([fn, 'Between', [rawVal, rawValTo || rawVal]]);
      return;
    }
    if (op === 'in' || op === 'not in') {
      const arr = rawVal
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (arr.length > 0) filters.push([fn, op, arr]);
      return;
    }
    if (op === 'like' || op === 'not like') {
      filters.push([fn, op, rawVal.includes('%') ? rawVal : `%${rawVal}%`]);
      return;
    }
    filters.push([fn, op, coerceAdvValue(rawVal, field)]);
  });

  return filters;
}

export function applyFiltersAndSortLocally(rows = [], filters = [], orderBy = 'modified desc') {
  let out = [...rows];
  (filters || []).forEach((tuple) => {
    if (!Array.isArray(tuple) || tuple.length < 3) return;
    const [fn, op, target] = tuple;
    out = out.filter((r) => {
      const val = r?.[fn];
      const strVal = val === undefined || val === null ? '' : String(val);
      const lowVal = strVal.toLowerCase();
      if (op === '=') return String(target) === strVal || Number(target) === Number(val);
      if (op === '!=') return String(target) !== strVal;
      if (op === 'like') {
        const needle = String(target || '').replace(/%/g, '').toLowerCase();
        return lowVal.includes(needle);
      }
      if (op === 'not like') {
        const needle = String(target || '').replace(/%/g, '').toLowerCase();
        return !lowVal.includes(needle);
      }
      if (op === 'in' && Array.isArray(target)) return target.map(String).includes(strVal);
      if (op === 'not in' && Array.isArray(target)) return !target.map(String).includes(strVal);
      if (op === 'is') return target === 'not set' ? !strVal : Boolean(strVal);
      if (op === '>') return Number(val) > Number(target) || strVal > String(target);
      if (op === '<') return Number(val) < Number(target) || strVal < String(target);
      if (op === '>=') return Number(val) >= Number(target) || strVal >= String(target);
      if (op === '<=') return Number(val) <= Number(target) || strVal <= String(target);
      if (op === 'Between' && Array.isArray(target)) {
        return strVal >= String(target[0]) && strVal <= String(target[1]);
      }
      return true;
    });
  });

  if (orderBy) {
    const [sf, dir = 'desc'] = String(orderBy).trim().split(/\s+/);
    const mult = dir.toLowerCase() === 'asc' ? 1 : -1;
    out.sort((a, b) => {
      const av = a?.[sf] ?? '';
      const bv = b?.[sf] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mult;
      return String(av).localeCompare(String(bv)) * mult;
    });
  }
  return out;
}

function createEmptyAdvRow() {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fieldname: '',
    op: '=',
    value: '',
    valueTo: '',
  };
}

export default function ListFilterBar({
  doctype,
  meta,
  customQuickFields = null,
  stdValues = {},
  onStdChange,
  advFilters = [],
  onAdvChange,
  sortField = 'modified',
  sortOrder = 'desc',
  onSortChange,
  onClearAll,
}) {
  const { t, i18n } = useTranslation();
  const { permissions } = useAuth();
  const navigate = useNavigate();

  const [openOpField, setOpenOpField] = useState('');
  const [openLinkField, setOpenLinkField] = useState('');
  const [linkOptions, setLinkOptions] = useState([]);
  const [linkLoading, setLinkLoading] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [openAdvFieldRow, setOpenAdvFieldRow] = useState('');
  const [advFieldQuery, setAdvFieldQuery] = useState('');
  const [advLinkModal, setAdvLinkModal] = useState({
    open: false,
    doctype: '',
    label: '',
    onPick: null,
  });

  const barRef = useRef(null);

  useEffect(() => {
    setOpenOpField('');
    setOpenLinkField('');
    setFilterOpen(false);
    setSortMenuOpen(false);
    setOpenAdvFieldRow('');
    setAdvFieldQuery('');
  }, [doctype]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setOpenOpField('');
        setOpenLinkField('');
        setFilterOpen(false);
        setSortMenuOpen(false);
        setOpenAdvFieldRow('');
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setOpenOpField('');
        setOpenLinkField('');
        setFilterOpen(false);
        setSortMenuOpen(false);
        setOpenAdvFieldRow('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const normalizeField = useCallback(
    (f) => {
      if (!f) return f;
      if (doctype === 'Customer' && f.fieldname === 'default_currency') {
        return { ...f, label: 'Billing Currency' };
      }
      if (doctype === 'Supplier') {
        if (f.fieldname === 'default_currency') return { ...f, label: 'Billing Currency' };
        if (f.fieldname === 'default_bank_account') return { ...f, label: 'Company Bank Account' };
        if (f.fieldname === 'on_hold') return { ...f, label: 'Block Supplier' };
        if (f.fieldname === 'email_id') return { ...f, label: 'Email ID' };
      }
      if (doctype === 'Material Request') {
        if (f.fieldname === 'material_request_type') return { ...f, label: 'Purpose' };
        if (f.fieldname === 'schedule_date') return { ...f, label: 'Required By' };
        if (f.fieldname === 'set_warehouse') return { ...f, label: 'Set Warehouse' };
        if (f.fieldname === 'tc_name') return { ...f, label: 'Terms' };
        if (f.fieldname === 'terms') return { ...f, label: 'Terms and Conditions Content' };
      }
      if (doctype === 'Request for Quotation') {
        if (f.fieldname === 'transaction_date') return { ...f, label: 'Date' };
        if (f.fieldname === 'schedule_date') return { ...f, label: 'Required Date' };
        if (f.fieldname === 'billing_address') return { ...f, label: 'Company Billing Address' };
        if (f.fieldname === 'shipping_address') return { ...f, label: 'Company Shipping Address' };
        if (f.fieldname === 'billing_address_display') return { ...f, label: 'Billing Address Details' };
        if (f.fieldname === 'tc_name') return { ...f, label: 'Terms' };
        if (f.fieldname === 'terms') return { ...f, label: 'Terms and Conditions' };
      }
      return f;
    },
    [doctype]
  );

  // Standard Filter fields derived dynamically from DocType metadata (or user-customized Quick Filters)
  const standardFields = useMemo(() => {
    const fields = (meta?.fields || []).map(normalizeField);

    if (Array.isArray(customQuickFields) && customQuickFields.length > 0) {
      const list = [];
      const added = new Set();
      customQuickFields.forEach((fn) => {
        if (added.has(fn)) return;
        if (fn === 'name') {
          added.add('name');
          list.push({ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true });
          return;
        }
        const matched = fields.find(
          (f) => f?.fieldname === fn && !SKIP_FILTER_FIELDTYPES.has(f.fieldtype)
        );
        if (matched) {
          added.add(fn);
          list.push(matched);
        }
      });
      if (list.length > 0) return list;
    }

    const list = [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    const added = new Set(['name']);

    if (meta?.title_field && meta.title_field !== 'name') {
      const tf = fields.find(
        (f) =>
          f?.fieldname === meta.title_field &&
          !SKIP_FILTER_FIELDTYPES.has(f.fieldtype) &&
          !f.hidden
      );
      if (tf) {
        added.add(tf.fieldname);
        list.push(tf);
      }
    }

    const metaFields = fields.filter(
      (f) =>
        f?.fieldname &&
        !added.has(f.fieldname) &&
        Boolean(Number(f.in_standard_filter)) &&
        !SKIP_FILTER_FIELDTYPES.has(f.fieldtype) &&
        !f.hidden
    );
    metaFields.slice(0, 6).forEach((f) => {
      added.add(f.fieldname);
      list.push(f);
    });
    if (doctype === 'Quotation' && !added.has('customer_name')) {
      const custField = fields.find((f) => f?.fieldname === 'customer_name') || {
        fieldname: 'customer_name',
        label: 'Customer Name',
        fieldtype: 'Data',
      };
      const dateIdx = list.findIndex((f) => f.fieldname === 'transaction_date');
      if (dateIdx !== -1) {
        list.splice(dateIdx, 0, custField);
      } else {
        list.push(custField);
      }
    }
    if (doctype === 'Sales Order') {
      const requiredSoFilters = [
        {
          fieldname: 'delivery_status',
          label: 'Delivery Status',
          fieldtype: 'Select',
          options: '\nNot Delivered\nFully Delivered\nPartly Delivered\nClosed\nNot Applicable',
        },
        {
          fieldname: 'billing_status',
          label: 'Billing Status',
          fieldtype: 'Select',
          options: '\nNot Billed\nFully Billed\nPartly Billed\nClosed',
        },
        {
          fieldname: 'advance_payment_status',
          label: 'Advance Payment Status',
          fieldtype: 'Select',
          options: '\nNot Requested\nRequested\nPartially Paid\nFully Paid',
        },
      ];
      requiredSoFilters.forEach((fallback) => {
        if (added.has(fallback.fieldname)) return;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        added.add(fallback.fieldname);
        list.push(fromMeta ? { ...fallback, ...fromMeta } : fallback);
      });
    }
    if (doctype === 'Delivery Note') {
      const dnOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'customer_name', label: 'Customer Name', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        {
          fieldname: 'set_target_warehouse',
          label: 'Set Target Warehouse',
          fieldtype: 'Link',
          options: 'Warehouse',
        },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options: '\nDraft\nTo Bill\nCompleted\nReturn Issued\nCancelled\nClosed',
        },
      ];
      return dnOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Sales Invoice') {
      const siOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'customer_name', label: 'Customer Name', fieldtype: 'Data' },
        { fieldname: 'posting_date', label: 'Posting Date', fieldtype: 'Date', isFrappeDatePicker: true },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options:
            '\nDraft\nReturn\nCredit Note Issued\nSubmitted\nPaid\nPartly Paid\nUnpaid\nUnpaid and Discounted\nPartly Paid and Discounted\nOverdue and Discounted\nOverdue\nCancelled\nInternal Transfer',
        },
      ];
      return siOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Purchase Invoice') {
      const piOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'supplier', label: 'Supplier', fieldtype: 'Link', options: 'Supplier' },
        { fieldname: 'supplier_name', label: 'Supplier Name', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'posting_date', label: 'Posting Date', fieldtype: 'Date', isFrappeDatePicker: true },
        { fieldname: 'bill_no', label: 'Supplier Invoice No', fieldtype: 'Data' },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options:
            '\nDraft\nReturn\nDebit Note Issued\nSubmitted\nPaid\nPartly Paid\nUnpaid\nOverdue\nCancelled\nInternal Transfer',
        },
      ];
      return piOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Payment Entry') {
      const peOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        {
          fieldname: 'payment_type',
          label: 'Payment Type',
          fieldtype: 'Select',
          options: '\nReceive\nPay\nInternal Transfer',
        },
        { fieldname: 'posting_date', label: 'Posting Date', fieldtype: 'Date', isFrappeDatePicker: true },
        { fieldname: 'party_type', label: 'Party Type', fieldtype: 'Link', options: 'Party Type' },
        { fieldname: 'party', label: 'Party', fieldtype: 'Dynamic Link', options: 'party_type' },
        { fieldname: 'reference_no', label: 'Cheque/Reference No', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
      ];
      return peOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Bank Account') {
      const baOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'account_name', label: 'Account Name', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
      ];
      return baOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Journal Entry') {
      const jeOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        {
          fieldname: 'voucher_type',
          label: 'Entry Type',
          fieldtype: 'Select',
          options:
            '\nJournal Entry\nInter Company Journal Entry\nBank Entry\nCash Entry\nCredit Card Entry\nDebit Note\nCredit Note\nContra Entry\nExcise Entry\nWrite Off Entry\nOpening Entry\nDepreciation Entry\nAsset Disposal\nPeriodic Accounting Entry\nExchange Rate Revaluation\nExchange Gain Or Loss\nDeferred Revenue\nDeferred Expense',
        },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
      ];
      return jeOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Item') {
      const itemOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'item_name', label: 'Item Name', fieldtype: 'Data' },
        { fieldname: 'item_group', label: 'Item Group', fieldtype: 'Link', options: 'Item Group' },
        { fieldname: 'variant_of', label: 'Variant Of', fieldtype: 'Link', options: 'Item' },
        { fieldname: 'has_variants', label: 'Has Variants', fieldtype: 'Check', isCheckboxPill: true },
      ];
      return itemOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback, label: fallback.label } : fallback;
      });
    }
    if (doctype === 'Price List') {
      const plOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'currency', label: 'Currency', fieldtype: 'Link', options: 'Currency' },
      ];
      return plOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Pricing Rule') {
      const prOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        {
          fieldname: 'apply_on',
          label: 'Apply On',
          fieldtype: 'Select',
          options: '\nItem Code\nItem Group\nBrand\nTransaction',
        },
      ];
      return prOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'POS Profile') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'POS Invoice') {
      const posInvOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'customer_name', label: 'Customer Name', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options:
            '\nDraft\nReturn\nCredit Note Issued\nConsolidated\nPaid\nPartly Paid\nUnpaid\nUnpaid and Discounted\nPartly Paid and Discounted\nOverdue and Discounted\nOverdue\nCancelled',
        },
      ];
      return posInvOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (['Territory', 'Sales Person', 'Customer Group', 'Company', 'Branch', 'Designation', 'Role', 'Letter Head'].includes(doctype)) {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Print Format') {
      const pfOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'doc_type', label: 'DocType', fieldtype: 'Link', options: 'DocType' },
        { fieldname: 'report', label: 'Report', fieldtype: 'Link', options: 'Report' },
      ];
      return pfOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Email Account') {
      const eaOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'domain', label: 'Domain', fieldtype: 'Link', options: 'Email Domain' },
        { fieldname: 'append_to', label: 'Append To', fieldtype: 'Link', options: 'DocType' },
      ];
      return eaOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Email Template') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Email Digest') {
      const edOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'company', label: 'For Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'frequency', label: 'How frequently?', fieldtype: 'Select', options: '\nDaily\nWeekly\nMonthly' },
      ];
      return edOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Data Import') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Bulk Transaction Log') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'date', label: 'Date', fieldtype: 'Date', isFrappeDatePicker: true },
      ];
    }
    if (doctype === 'Transaction Deletion Record') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Incoming Call Settings') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Voice Call Settings') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Call Log') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'from', label: 'From', fieldtype: 'Data' },
      ];
    }
    if (doctype === 'Telephony Call Type') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Communication Medium') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Code List') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'publisher', label: 'Publisher', fieldtype: 'Data' },
        { fieldname: 'publisher_id', label: 'Publisher ID', fieldtype: 'Data' },
      ];
    }
    if (doctype === 'Common Code') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'code_list', label: 'Code List', fieldtype: 'Link', options: 'Code List' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'common_code', label: 'Common Code', fieldtype: 'Data' },
      ];
    }
    if (doctype === 'Department') {
      const deptOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
      ];
      return deptOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Request for Quotation') {
      const rfqOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'supplier', label: 'Supplier', fieldtype: 'Link', options: 'Supplier' },
        { fieldname: 'transaction_date', label: 'Date', fieldtype: 'Date', isFrappeDatePicker: true },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options: '\nDraft\nSubmitted\nCancelled',
        },
      ];
      return rfqOrder.map((fallback) => {
        if (fallback.fieldname === 'name' || fallback.isFrappeDatePicker) return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Material Request') {
      const mrOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        {
          fieldname: 'material_request_type',
          label: 'Purpose',
          fieldtype: 'Select',
          options: '\nPurchase\nMaterial Transfer\nMaterial Issue\nManufacture\nSubcontracting\nCustomer Provided',
        },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        {
          fieldname: 'status',
          label: 'Status',
          fieldtype: 'Select',
          options:
            '\nDraft\nSubmitted\nStopped\nCancelled\nPending\nPartially Ordered\nPartially Received\nOrdered\nIssued\nTransferred\nReceived',
        },
      ];
      return mrOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'Currency Exchange') {
      const ceOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'from_currency', label: 'From Currency', fieldtype: 'Link', options: 'Currency' },
        { fieldname: 'to_currency', label: 'To Currency', fieldtype: 'Link', options: 'Currency' },
      ];
      return ceOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Supplier') {
      const supOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'supplier_name', label: 'Supplier Name', fieldtype: 'Data' },
        {
          fieldname: 'supplier_group',
          label: 'Supplier Group',
          fieldtype: 'Link',
          options: 'Supplier Group',
          linkFilters: [['is_group', '=', 0]],
          filterHintKey: 'supplierModule.groupNotGroupHint',
        },
      ];
      return supOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta
          ? {
              ...fromMeta,
              ...fallback,
              fieldtype: fallback.fieldtype,
              options: fallback.options || fromMeta.options,
            }
          : fallback;
      });
    }
    if (doctype === 'Payment Terms Template') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Mode of Payment') {
      const mopOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'type', label: 'Type', fieldtype: 'Select', options: '\nCash\nBank\nGeneral\nPhone' },
      ];
      return mopOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Financial Report Template') {
      const frtOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'template_name', label: 'Template Name', fieldtype: 'Data' },
        {
          fieldname: 'report_type',
          label: 'Report Type',
          fieldtype: 'Select',
          options: '\nProfit and Loss Statement\nBalance Sheet\nCash Flow\nCustom Financial Statement',
        },
      ];
      return frtOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Account Category') {
      const acOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'account_category_name', label: 'Account Category Name', fieldtype: 'Data' },
        { fieldname: 'root_type', label: 'Root Type', fieldtype: 'Select', options: '\nAsset\nLiability\nIncome\nExpense\nEquity' },
      ];
      return acOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Accounting Dimension') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Fiscal Year') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Monthly Distribution') {
      const mdOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'fiscal_year', label: 'Fiscal Year', fieldtype: 'Link', options: 'Fiscal Year' },
      ];
      return mdOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Cost Center Allocation') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Budget') {
      const bdOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'budget_against', label: 'Budget Against', fieldtype: 'Select', options: '\nCost Center\nProject' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'cost_center', label: 'Cost Center', fieldtype: 'Link', options: 'Cost Center' },
        { fieldname: 'project', label: 'Project', fieldtype: 'Link', options: 'Project' },
      ];
      return bdOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Tax Withholding Category') {
      return [{ fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true }];
    }
    if (doctype === 'Tax Rule') {
      const trOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'tax_type', label: 'Tax Type', fieldtype: 'Select', options: '\nSales\nPurchase' },
      ];
      return trOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Item Tax Template') {
      const itOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
      ];
      return itOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (
      doctype === 'Sales Taxes and Charges Template' ||
      doctype === 'Purchase Taxes and Charges Template'
    ) {
      const stOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
      ];
      return stOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Holiday List') {
      const hlOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        {
          fieldname: 'weekly_off',
          label: 'Weekly Off',
          fieldtype: 'Select',
          options: '\nSunday\nMonday\nTuesday\nWednesday\nThursday\nFriday\nSaturday',
        },
      ];
      return hlOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'User Permission') {
      const upOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'user', label: 'User', fieldtype: 'Link', options: 'User' },
        { fieldname: 'allow', label: 'Allow', fieldtype: 'Link', options: 'DocType' },
        { fieldname: 'for_value', label: 'For Value', fieldtype: 'Data' },
      ];
      return upOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    if (doctype === 'Authorization Rule') {
      const arOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        {
          fieldname: 'transaction',
          label: 'Transaction',
          fieldtype: 'Select',
          options:
            '\nSales Order\nPurchase Order\nQuotation\nDelivery Note\nSales Invoice\nPurchase Invoice\nPurchase Receipt',
        },
        {
          fieldname: 'based_on',
          label: 'Based On',
          fieldtype: 'Select',
          options:
            '\nGrand Total\nAverage Discount\nCustomerwise Discount\nItemwise Discount\nItem Group wise Discount\nNot Applicable',
        },
        {
          fieldname: 'system_role',
          label: 'Applicable To (Role)',
          fieldtype: 'Link',
          options: 'Role',
        },
      ];
      return arOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fromMeta, ...fallback } : fallback;
      });
    }
    if (doctype === 'User') {
      const userOrder = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', isId: true },
        { fieldname: 'full_name', label: 'Full Name', fieldtype: 'Data' },
        { fieldname: 'username', label: 'Username', fieldtype: 'Data' },
        { fieldname: 'user_type', label: 'User Type', fieldtype: 'Select', options: '\nSystem User\nWebsite User' },
      ];
      return userOrder.map((fallback) => {
        if (fallback.fieldname === 'name') return fallback;
        const fromMeta = fields.find((f) => f?.fieldname === fallback.fieldname);
        return fromMeta ? { ...fallback, ...fromMeta } : fallback;
      });
    }
    return list;
  }, [meta, customQuickFields, normalizeField, doctype]);

  // All filterable fields for Advanced Filter Popover ("Where [Select field] ...")
  const filterableFields = useMemo(() => {
    const seen = new Set([
      'name',
      'creation',
      'modified',
      'owner',
      'modified_by',
      '_assign',
      'idx',
      '_liked_by',
      '_user_tags',
    ]);
    const list = [
      { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
      { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
      { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
      { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
      { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
      { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
      { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
      { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
      { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
    ];
    if (meta?.is_submittable) {
      seen.add('docstatus');
      list.push({
        fieldname: 'docstatus',
        label: t('listFilter.documentStatus'),
        fieldtype: 'Select',
        options: '0\n1\n2',
        noTranslate: true,
      });
    }
    if (doctype === 'Email Template') {
      const etExtras = [
        { fieldname: 'reference_doctype', label: 'Reference DocType', fieldtype: 'Link', options: 'DocType' },
        { fieldname: 'response', label: 'Response', fieldtype: 'Data' },
        { fieldname: 'response_html', label: 'Response', fieldtype: 'Data' },
        { fieldname: 'subject', label: 'Subject', fieldtype: 'Data' },
        { fieldname: 'use_html', label: 'Use HTML', fieldtype: 'Check' },
      ];
      etExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback, fieldtype: raw.fieldtype === 'Link' || raw.fieldtype === 'Check' ? raw.fieldtype : 'Data' } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Bulk Transaction Log') {
      const btlExtras = [
        { fieldname: 'date', label: 'Date', fieldtype: 'Date' },
        { fieldname: 'failed', label: 'Failed', fieldtype: 'Int' },
        { fieldname: 'log_entries', label: 'Log Entries', fieldtype: 'Int' },
        { fieldname: 'succeeded', label: 'Succeeded', fieldtype: 'Int' },
      ];
      btlExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Transaction Deletion Record') {
      const tdrExtras = [
        { fieldname: 'amended_from', label: 'Amended From', fieldtype: 'Link', options: 'Transaction Deletion Record' },
        { fieldname: 'clear_notifications', label: 'Clear Notifications', fieldtype: 'Check' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'delete_leads_and_addresses', label: 'Delete Leads, Addresses and Contacts', fieldtype: 'Check' },
        { fieldname: 'delete_transactions', label: 'Delete Transactions', fieldtype: 'Check' },
        { fieldname: 'error_log', label: 'Error Log', fieldtype: 'Data' },
        { fieldname: 'status', label: 'Status', fieldtype: 'Select', options: '\nQueued\nRunning\nFailed\nCompleted\nCancelled' },
      ];
      tdrExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Incoming Call Settings') {
      const icsExtras = [
        { fieldname: 'agent_busy_message', label: 'Agent Busy Message', fieldtype: 'Data' },
        { fieldname: 'agent_unavailable_message', label: 'Agent Unavailable Message', fieldtype: 'Data' },
        { fieldname: 'call_routing', label: 'Call Routing', fieldtype: 'Select', options: '\nSequential\nSimultaneous' },
        { fieldname: 'greeting_message', label: 'Greeting Message', fieldtype: 'Data' },
      ];
      icsExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      const [idField, ...restFields] = list;
      restFields.sort((a, b) =>
        String(a.label || a.fieldname).localeCompare(String(b.label || b.fieldname))
      );
      return [idField, ...restFields];
    }
    if (doctype === 'Call Log') {
      const clExtras = [
        { fieldname: 'call_received_by', label: 'Call Received By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'duration', label: 'Duration', fieldtype: 'Int' },
        { fieldname: 'employee_user_id', label: 'Employee User Id', fieldtype: 'Link', options: 'User' },
        { fieldname: 'end_time', label: 'End Time', fieldtype: 'Datetime' },
        { fieldname: 'from', label: 'From', fieldtype: 'Data' },
        { fieldname: 'id', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'medium', label: 'Medium', fieldtype: 'Link', options: 'Communication Medium' },
        { fieldname: 'recording_url', label: 'Recording URL', fieldtype: 'Data' },
        { fieldname: 'start_time', label: 'Start Time', fieldtype: 'Datetime' },
        { fieldname: 'status', label: 'Status', fieldtype: 'Select', options: '\nRinging\nIn Progress\nCompleted\nFailed\nBusy\nNo Answer\nQueued\nCanceled' },
        { fieldname: 'summary', label: 'Summary', fieldtype: 'Data' },
        { fieldname: 'to', label: 'To', fieldtype: 'Data' },
        { fieldname: 'type', label: 'Type', fieldtype: 'Select', options: '\nIncoming\nOutgoing' },
        { fieldname: 'type_of_call', label: 'Type Of Call', fieldtype: 'Link', options: 'Telephony Call Type' },
      ];
      clExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Telephony Call Type') {
      const tctExtras = [
        { fieldname: 'amended_from', label: 'Amended From', fieldtype: 'Link', options: 'Telephony Call Type' },
        { fieldname: 'call_type', label: 'Call Type', fieldtype: 'Data' },
        { fieldname: 'docstatus', label: t('listFilter.documentStatus'), fieldtype: 'Select', options: '0\n1\n2', noTranslate: true },
      ];
      tctExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Communication Medium') {
      const cmExtras = [
        { fieldname: 'catch_all', label: 'Catch All', fieldtype: 'Link', options: 'Employee Group' },
        { fieldname: 'communication_channel', label: 'Communication Channel', fieldtype: 'Select', options: '' },
        { fieldname: 'communication_medium_type', label: 'Communication Medium Type', fieldtype: 'Select', options: '\nVoice\nEmail\nChat' },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'provider', label: 'Provider', fieldtype: 'Link', options: 'Supplier' },
      ];
      cmExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Code List') {
      const codeListExtras = [
        { fieldname: 'canonical_uri', label: 'Canonical URI', fieldtype: 'Data' },
        { fieldname: 'default_common_code', label: 'Default Common Code', fieldtype: 'Link', options: 'Common Code' },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data' },
        { fieldname: 'publisher', label: 'Publisher', fieldtype: 'Data' },
        { fieldname: 'publisher_id', label: 'Publisher ID', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'url', label: 'URL', fieldtype: 'Data' },
        { fieldname: 'version', label: 'Version', fieldtype: 'Data' },
      ];
      codeListExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Common Code') {
      const commonCodeExtras = [
        { fieldname: 'additional_data', label: 'Additional Data', fieldtype: 'Data' },
        { fieldname: 'canonical_uri', label: 'Canonical URI', fieldtype: 'Data' },
        { fieldname: 'code_list', label: 'Code List', fieldtype: 'Link', options: 'Code List' },
        { fieldname: 'common_code', label: 'Common Code', fieldtype: 'Data' },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
      ];
      commonCodeExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Voice Call Settings') {
      const vcsExtras = [
        { fieldname: 'agent_busy_message', label: 'Agent Busy Message', fieldtype: 'Data' },
        { fieldname: 'agent_unavailable_message', label: 'Agent Unavailable Message', fieldtype: 'Data' },
        { fieldname: 'call_receiving_device', label: 'Call Receiving Device', fieldtype: 'Select', options: '\nComputer\nPhone' },
        { fieldname: 'greeting_message', label: 'Greeting Message', fieldtype: 'Data' },
        { fieldname: 'user', label: 'User', fieldtype: 'Link', options: 'User' },
      ];
      vcsExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      const [idField, ...restFields] = list;
      restFields.sort((a, b) =>
        String(a.label || a.fieldname).localeCompare(String(b.label || b.fieldname))
      );
      return [idField, ...restFields];
    }
    if (doctype === 'Call Log') {
      const clExtras = [
        { fieldname: 'call_received_by', label: 'Call Received By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'duration', label: 'Duration', fieldtype: 'Int' },
        { fieldname: 'employee_user_id', label: 'Employee User Id', fieldtype: 'Link', options: 'User' },
        { fieldname: 'end_time', label: 'End Time', fieldtype: 'Datetime' },
        { fieldname: 'from', label: 'From', fieldtype: 'Data' },
        { fieldname: 'id', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'medium', label: 'Medium', fieldtype: 'Link', options: 'Communication Medium' },
        { fieldname: 'recording_url', label: 'Recording URL', fieldtype: 'Data' },
        { fieldname: 'start_time', label: 'Start Time', fieldtype: 'Datetime' },
        { fieldname: 'status', label: 'Status', fieldtype: 'Select', options: '\nRinging\nIn Progress\nCompleted\nFailed\nBusy\nNo Answer\nQueued\nCanceled' },
        { fieldname: 'summary', label: 'Summary', fieldtype: 'Data' },
        { fieldname: 'to', label: 'To', fieldtype: 'Data' },
        { fieldname: 'type', label: 'Type', fieldtype: 'Select', options: '\nIncoming\nOutgoing' },
        { fieldname: 'type_of_call', label: 'Type Of Call', fieldtype: 'Link', options: 'Telephony Call Type' },
      ];
      clExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Telephony Call Type') {
      const tctExtras = [
        { fieldname: 'amended_from', label: 'Amended From', fieldtype: 'Link', options: 'Telephony Call Type' },
        { fieldname: 'call_type', label: 'Call Type', fieldtype: 'Data' },
        { fieldname: 'docstatus', label: t('listFilter.documentStatus'), fieldtype: 'Select', options: '0\n1\n2', noTranslate: true },
      ];
      tctExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Communication Medium') {
      const cmExtras = [
        { fieldname: 'catch_all', label: 'Catch All', fieldtype: 'Link', options: 'Employee Group' },
        { fieldname: 'communication_channel', label: 'Communication Channel', fieldtype: 'Select', options: '' },
        { fieldname: 'communication_medium_type', label: 'Communication Medium Type', fieldtype: 'Select', options: '\nVoice\nEmail\nChat' },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'provider', label: 'Provider', fieldtype: 'Link', options: 'Supplier' },
      ];
      cmExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Code List') {
      const codeListExtras = [
        { fieldname: 'canonical_uri', label: 'Canonical URI', fieldtype: 'Data' },
        { fieldname: 'default_common_code', label: 'Default Common Code', fieldtype: 'Link', options: 'Common Code' },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data' },
        { fieldname: 'publisher', label: 'Publisher', fieldtype: 'Data' },
        { fieldname: 'publisher_id', label: 'Publisher ID', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'url', label: 'URL', fieldtype: 'Data' },
        { fieldname: 'version', label: 'Version', fieldtype: 'Data' },
      ];
      codeListExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Common Code') {
      const commonCodeExtras = [
        { fieldname: 'additional_data', label: 'Additional Data', fieldtype: 'Data' },
        { fieldname: 'canonical_uri', label: 'Canonical URI', fieldtype: 'Data' },
        { fieldname: 'code_list', label: 'Code List', fieldtype: 'Link', options: 'Code List' },
        { fieldname: 'common_code', label: 'Common Code', fieldtype: 'Data' },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
      ];
      commonCodeExtras.forEach((fallback) => {
        if (!seen.has(fallback.fieldname)) {
          seen.add(fallback.fieldname);
          const raw = (meta?.fields || []).find((f) => f?.fieldname === fallback.fieldname);
          list.push(raw ? { ...normalizeField(raw), ...fallback } : fallback);
        }
      });
      return list;
    }
    if (doctype === 'Currency Exchange') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'date', label: 'Date', fieldtype: 'Date' },
        { fieldname: 'exchange_rate', label: 'Exchange Rate', fieldtype: 'Float' },
        { fieldname: 'for_buying', label: 'For Buying', fieldtype: 'Check' },
        { fieldname: 'for_selling', label: 'For Selling', fieldtype: 'Check' },
        { fieldname: 'from_currency', label: 'From Currency', fieldtype: 'Link', options: 'Currency' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'to_currency', label: 'To Currency', fieldtype: 'Link', options: 'Currency' },
      ];
    }
    if (doctype === 'Payment Terms Template') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'allocate_payment_based_on_payment_terms', label: 'Allocate Payment Based On Payment Terms', fieldtype: 'Check' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'template_name', label: 'Template Name', fieldtype: 'Data' },
        { fieldname: 'payment_term', label: 'Payment Term', fieldtype: 'Link', options: 'Payment Term', groupName: 'Payment Terms Template Detail' },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data', groupName: 'Payment Terms Template Detail' },
        { fieldname: 'invoice_portion', label: 'Invoice Portion (%)', fieldtype: 'Float', groupName: 'Payment Terms Template Detail' },
        {
          fieldname: 'due_date_based_on',
          label: 'Due Date Based On',
          fieldtype: 'Select',
          options: '\nDay(s) after invoice date\nDay(s) after the end of the invoice month\nMonth(s) after the end of the invoice month',
          groupName: 'Payment Terms Template Detail',
        },
        { fieldname: 'credit_days', label: 'Credit Days', fieldtype: 'Int', groupName: 'Payment Terms Template Detail' },
        { fieldname: 'credit_months', label: 'Credit Months', fieldtype: 'Int', groupName: 'Payment Terms Template Detail' },
        { fieldname: 'mode_of_payment', label: 'Mode of Payment', fieldtype: 'Link', options: 'Mode of Payment', groupName: 'Payment Terms Template Detail' },
      ];
    }
    if (doctype === 'Mode of Payment') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'enabled', label: 'Enabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'mode_of_payment', label: 'Mode of Payment', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'type', label: 'Type', fieldtype: 'Select', options: '\nCash\nBank\nGeneral\nPhone' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company', groupName: 'Mode of Payment Account' },
        { fieldname: 'default_account', label: 'Default Account', fieldtype: 'Link', options: 'Account', groupName: 'Mode of Payment Account' },
      ];
    }
    if (doctype === 'Financial Report Template') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        {
          fieldname: 'report_type',
          label: 'Report Type',
          fieldtype: 'Select',
          options: '\nProfit and Loss Statement\nBalance Sheet\nCash Flow\nCustom Financial Statement',
        },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'template_name', label: 'Template Name', fieldtype: 'Data' },
        { fieldname: 'reference_code', label: 'Line Reference Code', fieldtype: 'Data', groupName: 'Financial Report Row' },
        { fieldname: 'display_name', label: 'Display Name', fieldtype: 'Data', groupName: 'Financial Report Row' },
        { fieldname: 'indentation_level', label: 'Indent Level', fieldtype: 'Int', groupName: 'Financial Report Row' },
        {
          fieldname: 'data_source',
          label: 'Data Source',
          fieldtype: 'Select',
          options: '\nAccount Data\nCalculated Amount\nSection Break\nColumn Break\nBlank Line',
          groupName: 'Financial Report Row',
        },
        {
          fieldname: 'balance_type',
          label: 'Balance Type',
          fieldtype: 'Select',
          options: '\nClosing Balance\nOpening Balance\nPeriod Movement\nPeriod Movement (Debit)\nPeriod Movement (Credit)',
          groupName: 'Financial Report Row',
        },
        { fieldname: 'reverse_sign', label: 'Reverse Sign', fieldtype: 'Check', groupName: 'Financial Report Row' },
      ];
    }
    if (doctype === 'Account Category') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'account_category_name', label: 'Account Category Name', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'description', label: 'Description', fieldtype: 'Small Text' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'root_type', label: 'Root Type', fieldtype: 'Select', options: '\nAsset\nLiability\nIncome\nExpense\nEquity' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
      ];
    }
    if (doctype === 'Accounting Dimension') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'label', label: 'Dimension Name', fieldtype: 'Data' },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'document_type', label: 'Reference Document Type', fieldtype: 'Link', options: 'DocType' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company', groupName: 'Accounting Dimension Detail' },
        { fieldname: 'default_dimension', label: 'Default Dimension', fieldtype: 'Data', groupName: 'Accounting Dimension Detail' },
        { fieldname: 'mandatory_for_bs', label: 'Mandatory For Balance Sheet', fieldtype: 'Check', groupName: 'Accounting Dimension Detail' },
        { fieldname: 'mandatory_for_pl', label: 'Mandatory For Profit and Loss Statement', fieldtype: 'Check', groupName: 'Accounting Dimension Detail' },
        { fieldname: 'offsetting_account', label: 'Offsetting Account', fieldtype: 'Link', options: 'Account', groupName: 'Accounting Dimension Detail' },
      ];
    }
    if (doctype === 'Fiscal Year') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'auto_created', label: 'Auto Created', fieldtype: 'Check' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'is_short_year', label: 'Is Short/Long Year', fieldtype: 'Check' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'year_end_date', label: 'Year End Date', fieldtype: 'Date' },
        { fieldname: 'year', label: 'Year Name', fieldtype: 'Data' },
        { fieldname: 'year_start_date', label: 'Year Start Date', fieldtype: 'Date' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company', groupName: 'Companies' },
      ];
    }
    if (doctype === 'Monthly Distribution') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'distribution_id', label: 'Distribution Name', fieldtype: 'Data' },
        { fieldname: 'fiscal_year', label: 'Fiscal Year', fieldtype: 'Link', options: 'Fiscal Year' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'month', label: 'Month', fieldtype: 'Data', groupName: 'Monthly Distribution Percentages' },
        { fieldname: 'percentage_allocation', label: 'Percentage Allocation', fieldtype: 'Float', groupName: 'Monthly Distribution Percentages' },
      ];
    }
    if (doctype === 'Cost Center Allocation') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'amended_from', label: 'Amended From', fieldtype: 'Link', options: 'Cost Center Allocation' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'docstatus', label: 'Document Status', fieldtype: 'Select', options: '\nDraft\nSubmitted\nCancelled' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'main_cost_center', label: 'Main Cost Center', fieldtype: 'Link', options: 'Cost Center' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'valid_from', label: 'Valid From', fieldtype: 'Date' },
        { fieldname: 'cost_center', label: 'Cost Center', fieldtype: 'Link', options: 'Cost Center', groupName: 'Cost Center Allocation Percentages' },
        { fieldname: 'percentage', label: 'Percentage (%)', fieldtype: 'Percent', groupName: 'Cost Center Allocation Percentages' },
      ];
    }
    if (doctype === 'Budget') {
      const actionOpts = '\nStop\nWarn\nIgnore';
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'account', label: 'Account', fieldtype: 'Link', options: 'Account' },
        { fieldname: 'action_if_accumulated_monthly_budget_exceeded_on_mr', label: 'Action if Accumulated Monthly Budget Exceeded on MR', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_accumulated_monthly_budget_exceeded_on_po', label: 'Action if Accumulated Monthly Budget Exceeded on PO', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_accumulated_monthly_budget_exceeded', label: 'Action if Accumulated Monthly Budget Exceeded', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_accumulative_monthly_budget_exceeded', label: 'Action if Accumulative Monthly Budget Exceeded', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_annual_budget_exceeded_on_mr', label: 'Action if Annual Budget Exceeded on MR', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_annual_budget_exceeded_on_po', label: 'Action if Annual Budget Exceeded on PO', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_annual_budget_exceeded', label: 'Action if Annual Budget Exceeded', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'action_if_anual_budget_exceeded', label: 'Action if Anual Budget Exceeded', fieldtype: 'Select', options: actionOpts },
        { fieldname: 'amended_from', label: 'Amended From', fieldtype: 'Link', options: 'Budget' },
        { fieldname: 'applicable_on_booking_actual_expenses', label: 'Applicable on booking actual expenses', fieldtype: 'Check' },
        { fieldname: 'applicable_on_cumulative_expense', label: 'Applicable on Cumulative Expense', fieldtype: 'Check' },
        { fieldname: 'applicable_on_material_request', label: 'Applicable on Material Request', fieldtype: 'Check' },
        { fieldname: 'applicable_on_purchase_order', label: 'Applicable on Purchase Order', fieldtype: 'Check' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'budget_against', label: 'Budget Against', fieldtype: 'Select', options: '\nCost Center\nProject' },
        { fieldname: 'budget_amount', label: 'Budget Amount', fieldtype: 'Currency' },
        { fieldname: 'budget_distribution_total', label: 'Budget Distribution Total', fieldtype: 'Currency' },
        { fieldname: 'budget_end_date', label: 'Budget End Date', fieldtype: 'Date' },
        { fieldname: 'budget_start_date', label: 'Budget Start Date', fieldtype: 'Date' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'cost_center', label: 'Cost Center', fieldtype: 'Link', options: 'Cost Center' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'distribute_equally', label: 'Distribute Equally', fieldtype: 'Check' },
        { fieldname: 'distribution_frequency', label: 'Distribution Frequency', fieldtype: 'Select', options: '\nMonthly\nQuarterly\nHalf-Yearly\nYearly\nCustom' },
        { fieldname: 'docstatus', label: 'Document Status', fieldtype: 'Select', options: '\nDraft\nSubmitted\nCancelled' },
        { fieldname: 'from_fiscal_year', label: 'From Fiscal Year', fieldtype: 'Link', options: 'Fiscal Year' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'project', label: 'Project', fieldtype: 'Link', options: 'Project' },
        { fieldname: 'revision_of', label: 'Revision Of', fieldtype: 'Link', options: 'Budget' },
        { fieldname: 'naming_series', label: 'Series', fieldtype: 'Select', options: '\nBUDGET-.########' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'to_fiscal_year', label: 'To Fiscal Year', fieldtype: 'Link', options: 'Fiscal Year' },
        { fieldname: 'amount', label: 'Amount', fieldtype: 'Currency', groupName: 'Budget Distribution' },
        { fieldname: 'end_date', label: 'End Date', fieldtype: 'Date', groupName: 'Budget Distribution' },
        { fieldname: 'percent', label: 'Percent', fieldtype: 'Percent', groupName: 'Budget Distribution' },
        { fieldname: 'start_date', label: 'Start Date', fieldtype: 'Date', groupName: 'Budget Distribution' },
      ];
    }
    if (doctype === 'Tax Withholding Category') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'category_name', label: 'Category Name', fieldtype: 'Data' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'deduct_tax_on_basis', label: 'Deduct Tax On Basis', fieldtype: 'Select', options: '\nNet Total\nGross Total' },
        { fieldname: 'disable_cumulative_threshold', label: 'Disable Cumulative Threshold', fieldtype: 'Check' },
        { fieldname: 'disable_transaction_threshold', label: 'Disable Transaction Threshold', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'only_deduct_tax_on_excess_amount', label: 'Only Deduct Tax On Excess Amount', fieldtype: 'Check' },
        { fieldname: 'round_off_tax_amount', label: 'Round Off Tax Amount', fieldtype: 'Check' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'account', label: 'Account', fieldtype: 'Link', options: 'Account', groupName: 'Tax Withholding Account' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company', groupName: 'Tax Withholding Account' },
        { fieldname: 'cumulative_threshold', label: 'Cumulative Threshold', fieldtype: 'Float', groupName: 'Tax Withholding Rate' },
        { fieldname: 'from_date', label: 'From Date', fieldtype: 'Date', groupName: 'Tax Withholding Rate' },
        { fieldname: 'tax_withholding_group', label: 'Tax Withholding Group', fieldtype: 'Link', options: 'Tax Withholding Group', groupName: 'Tax Withholding Rate' },
        { fieldname: 'tax_withholding_rate', label: 'Tax Withholding Rate', fieldtype: 'Float', groupName: 'Tax Withholding Rate' },
        { fieldname: 'to_date', label: 'To Date', fieldtype: 'Date', groupName: 'Tax Withholding Rate' },
        { fieldname: 'single_threshold', label: 'Transaction Threshold', fieldtype: 'Float', groupName: 'Tax Withholding Rate' },
      ];
    }
    if (doctype === 'Tax Rule') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'billing_city', label: 'Billing City', fieldtype: 'Data' },
        { fieldname: 'billing_country', label: 'Billing Country', fieldtype: 'Link', options: 'Country' },
        { fieldname: 'billing_county', label: 'Billing County', fieldtype: 'Data' },
        { fieldname: 'billing_state', label: 'Billing State', fieldtype: 'Data' },
        { fieldname: 'billing_zipcode', label: 'Billing Zipcode', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer' },
        { fieldname: 'customer_group', label: 'Customer Group', fieldtype: 'Link', options: 'Customer Group' },
        { fieldname: 'from_date', label: 'From Date', fieldtype: 'Date' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'item', label: 'Item', fieldtype: 'Link', options: 'Item' },
        { fieldname: 'item_group', label: 'Item Group', fieldtype: 'Link', options: 'Item Group' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'priority', label: 'Priority', fieldtype: 'Int' },
        { fieldname: 'purchase_tax_template', label: 'Purchase Tax Template', fieldtype: 'Link', options: 'Purchase Taxes and Charges Template' },
        { fieldname: 'sales_tax_template', label: 'Sales Tax Template', fieldtype: 'Link', options: 'Sales Taxes and Charges Template' },
        { fieldname: 'shipping_city', label: 'Shipping City', fieldtype: 'Data' },
        { fieldname: 'shipping_country', label: 'Shipping Country', fieldtype: 'Link', options: 'Country' },
        { fieldname: 'shipping_county', label: 'Shipping County', fieldtype: 'Data' },
        { fieldname: 'shipping_state', label: 'Shipping State', fieldtype: 'Data' },
        { fieldname: 'shipping_zipcode', label: 'Shipping Zipcode', fieldtype: 'Data' },
        { fieldname: 'supplier', label: 'Supplier', fieldtype: 'Link', options: 'Supplier' },
        { fieldname: 'supplier_group', label: 'Supplier Group', fieldtype: 'Link', options: 'Supplier Group' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'tax_category', label: 'Tax Category', fieldtype: 'Link', options: 'Tax Category' },
        { fieldname: 'tax_type', label: 'Tax Type', fieldtype: 'Select', options: '\nSales\nPurchase' },
        { fieldname: 'to_date', label: 'To Date', fieldtype: 'Date' },
        { fieldname: 'use_for_shopping_cart', label: 'Use for Shopping Cart', fieldtype: 'Check' },
      ];
    }
    if (doctype === 'Item Tax Template') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'not_applicable', label: 'Not Applicable', fieldtype: 'Check', groupName: 'Item Tax Template Detail' },
        { fieldname: 'tax_type', label: 'Tax', fieldtype: 'Link', options: 'Account', groupName: 'Item Tax Template Detail' },
        { fieldname: 'tax_rate', label: 'Tax Rate', fieldtype: 'Float', groupName: 'Item Tax Template Detail' },
      ];
    }
    if (
      doctype === 'Sales Taxes and Charges Template' ||
      doctype === 'Purchase Taxes and Charges Template'
    ) {
      const childGroupName =
        doctype === 'Purchase Taxes and Charges Template'
          ? 'Purchase Taxes and Charges'
          : 'Sales Taxes and Charges';
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'is_default', label: 'Default', fieldtype: 'Check' },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'idx', label: 'Index', fieldtype: 'Int' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
        { fieldname: 'tax_category', label: 'Tax Category', fieldtype: 'Link', options: 'Tax Category' },
        { fieldname: 'title', label: 'Title', fieldtype: 'Data' },
        { fieldname: 'account_currency', label: 'Account Currency', fieldtype: 'Link', options: 'Currency', groupName: childGroupName },
        { fieldname: 'account_head', label: 'Account Head', fieldtype: 'Link', options: 'Account', groupName: childGroupName },
        { fieldname: 'tax_amount', label: 'Amount', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'base_tax_amount', label: 'Amount (Company Currency)', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'included_in_paid_amount', label: 'Considered In Paid Amount', fieldtype: 'Check', groupName: childGroupName },
        { fieldname: 'cost_center', label: 'Cost Center', fieldtype: 'Link', options: 'Cost Center', groupName: childGroupName },
        { fieldname: 'description', label: 'Description', fieldtype: 'Data', groupName: childGroupName },
        { fieldname: 'dont_recompute_tax', label: "Don't Recompute Tax", fieldtype: 'Check', groupName: childGroupName },
        { fieldname: 'is_tax_withholding_account', label: 'Is Tax Withholding Account', fieldtype: 'Check', groupName: childGroupName },
        { fieldname: 'included_in_print_rate', label: 'Is this Tax included in Basic Rate?', fieldtype: 'Check', groupName: childGroupName },
        { fieldname: 'net_amount', label: 'Net Amount', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'base_net_amount', label: 'Net Amount (Company Currency)', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'project', label: 'Project', fieldtype: 'Link', options: 'Project', groupName: childGroupName },
        { fieldname: 'row_id', label: 'Reference Row #', fieldtype: 'Data', groupName: childGroupName },
        { fieldname: 'set_by_item_tax_template', label: 'Set by Item Tax Template', fieldtype: 'Check', groupName: childGroupName },
        { fieldname: 'tax_amount_after_discount_amount', label: 'Tax Amount After Discount Amount', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'base_tax_amount_after_discount_amount', label: 'Tax Amount After Discount Amount (Company Currency)', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'rate', label: 'Tax Rate', fieldtype: 'Float', groupName: childGroupName },
        { fieldname: 'total', label: 'Total', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'base_total', label: 'Total (Company Currency)', fieldtype: 'Currency', groupName: childGroupName },
        { fieldname: 'charge_type', label: 'Type', fieldtype: 'Select', options: '\nActual\nOn Net Total\nOn Previous Row Amount\nOn Previous Row Total\nOn Item Quantity', groupName: childGroupName },
      ];
    }
    if (doctype === 'Bank Account') {
      return [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data' },
        { fieldname: 'account_name', label: 'Account Name', fieldtype: 'Data' },
        { fieldname: 'account_subtype', label: 'Account Subtype', fieldtype: 'Link', options: 'Bank Account Subtype' },
        { fieldname: 'account_type', label: 'Account Type', fieldtype: 'Link', options: 'Bank Account Type' },
        { fieldname: '_assign', label: 'Assigned To', fieldtype: 'Data' },
        { fieldname: 'bank', label: 'Bank', fieldtype: 'Link', options: 'Bank' },
        { fieldname: 'bank_account_no', label: 'Bank Account No', fieldtype: 'Data' },
        { fieldname: 'branch_code', label: 'Branch Code', fieldtype: 'Data' },
        { fieldname: 'company', label: 'Company', fieldtype: 'Link', options: 'Company' },
        { fieldname: 'account', label: 'Company Account', fieldtype: 'Link', options: 'Account' },
        { fieldname: 'owner', label: 'Created By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: t('listFilter.createdOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: 'disabled', label: 'Disabled', fieldtype: 'Check' },
        { fieldname: 'iban', label: 'IBAN', fieldtype: 'Data' },
        { fieldname: 'is_company_account', label: 'Is Company Account', fieldtype: 'Check' },
        { fieldname: 'is_credit_card', label: 'Is Credit Card', fieldtype: 'Check' },
        { fieldname: 'is_default', label: 'Is Default Account', fieldtype: 'Check' },
        { fieldname: 'last_integration_date', label: 'Last Integration Date', fieldtype: 'Date' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), fieldtype: 'Datetime', noTranslate: true },
        { fieldname: '_liked_by', label: 'Liked By', fieldtype: 'Data' },
        { fieldname: 'mask', label: 'Mask', fieldtype: 'Data' },
        { fieldname: 'party', label: 'Party', fieldtype: 'Dynamic Link', options: 'party_type' },
        { fieldname: 'party_type', label: 'Party Type', fieldtype: 'Link', options: 'DocType' },
        { fieldname: 'statement_password', label: 'Statement PDF Password', fieldtype: 'Data' },
        { fieldname: '_user_tags', label: 'Tags', fieldtype: 'Data' },
      ];
    }
    (meta?.fields || []).forEach((rawF) => {
      const f = normalizeField(rawF);
      if (!f?.fieldname || seen.has(f.fieldname) || SKIP_FILTER_FIELDTYPES.has(f.fieldtype)) return;
      seen.add(f.fieldname);
      list.push(f);
    });
    return list;
  }, [meta, t, normalizeField, doctype]);

  // Sortable fields for Sort dropdown (Image 3)
  const sortOptions = useMemo(() => {
    if (doctype === 'Request for Quotation') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'naming_series', label: translateErpLabel('Series', i18n.language), translated: true },
        { fieldname: 'supplier', label: translateErpLabel('Supplier', i18n.language), translated: true },
        { fieldname: 'transaction_date', label: translateErpLabel('Date', i18n.language), translated: true },
        { fieldname: 'schedule_date', label: translateErpLabel('Required Date', i18n.language), translated: true },
        { fieldname: 'status', label: translateErpLabel('Status', i18n.language), translated: true },
        { fieldname: 'subject', label: translateErpLabel('Subject', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Material Request') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'naming_series', label: translateErpLabel('Series', i18n.language), translated: true },
        { fieldname: 'material_request_type', label: translateErpLabel('Purpose', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'transaction_date', label: translateErpLabel('Transaction Date', i18n.language), translated: true },
        { fieldname: 'schedule_date', label: translateErpLabel('Required By', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Supplier') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'supplier_name', label: translateErpLabel('Supplier Name', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'supplier_type', label: translateErpLabel('Supplier Type', i18n.language), translated: true },
        { fieldname: 'supplier_group', label: translateErpLabel('Supplier Group', i18n.language), translated: true },
        { fieldname: 'default_currency', label: translateErpLabel('Billing Currency', i18n.language), translated: true },
        { fieldname: 'disabled', label: translateErpLabel('Disabled', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Currency Exchange') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'date', label: translateErpLabel('Date', i18n.language), translated: true },
        { fieldname: 'from_currency', label: translateErpLabel('From Currency', i18n.language), translated: true },
        { fieldname: 'to_currency', label: translateErpLabel('To Currency', i18n.language), translated: true },
        { fieldname: 'exchange_rate', label: translateErpLabel('Exchange Rate', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Payment Terms Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
      ];
    }
    if (doctype === 'Mode of Payment') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'mode_of_payment', label: translateErpLabel('Mode of Payment', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Financial Report Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'template_name', label: translateErpLabel('Template Name', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'report_type', label: translateErpLabel('Report Type', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Account Category') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'account_category_name', label: translateErpLabel('Account Category Name', i18n.language), translated: true },
        { fieldname: 'root_type', label: translateErpLabel('Root Type', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Accounting Dimension') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'document_type', label: translateErpLabel('Reference Document Type', i18n.language), translated: true },
        { fieldname: 'label', label: translateErpLabel('Dimension Name', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Fiscal Year') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'year', label: translateErpLabel('Year Name', i18n.language), translated: true },
        { fieldname: 'year_start_date', label: translateErpLabel('Year Start Date', i18n.language), translated: true },
        { fieldname: 'year_end_date', label: translateErpLabel('Year End Date', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Monthly Distribution') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'distribution_id', label: translateErpLabel('Distribution Name', i18n.language), translated: true },
        { fieldname: 'fiscal_year', label: translateErpLabel('Fiscal Year', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Cost Center Allocation') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'main_cost_center', label: translateErpLabel('Main Cost Center', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'valid_from', label: translateErpLabel('Valid From', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Budget') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'naming_series', label: translateErpLabel('Series', i18n.language), translated: true },
        { fieldname: 'budget_against', label: translateErpLabel('Budget Against', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'account', label: translateErpLabel('Account', i18n.language), translated: true },
        { fieldname: 'from_fiscal_year', label: translateErpLabel('From Fiscal Year', i18n.language), translated: true },
        { fieldname: 'to_fiscal_year', label: translateErpLabel('To Fiscal Year', i18n.language), translated: true },
        { fieldname: 'distribution_frequency', label: translateErpLabel('Distribution Frequency', i18n.language), translated: true },
        { fieldname: 'budget_amount', label: translateErpLabel('Budget Amount', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Tax Withholding Category') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'category_name', label: translateErpLabel('Category Name', i18n.language), translated: true },
        { fieldname: 'deduct_tax_on_basis', label: translateErpLabel('Deduct Tax On Basis', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Tax Rule') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'tax_type', label: translateErpLabel('Tax Type', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Item Tax Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Purchase Taxes and Charges Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'is_default', label: translateErpLabel('Default', i18n.language), translated: true },
        { fieldname: 'disabled', label: translateErpLabel('Disabled', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Sales Taxes and Charges Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'is_default', label: translateErpLabel('Default', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Bank Account') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'account_name', label: translateErpLabel('Account Name', i18n.language), translated: true },
        { fieldname: 'account', label: translateErpLabel('Company Account', i18n.language), translated: true },
        { fieldname: 'bank', label: translateErpLabel('Bank', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'iban', label: translateErpLabel('IBAN', i18n.language), translated: true },
        { fieldname: 'bank_account_no', label: translateErpLabel('Bank Account No', i18n.language), translated: true },
      ];
    }
    if (doctype === 'Company') {
      const companySorts = [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'company_name', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'abbr', label: translateErpLabel('Abbr', i18n.language), translated: true },
        { fieldname: 'default_currency', label: translateErpLabel('Default Currency', i18n.language), translated: true },
        { fieldname: 'country', label: translateErpLabel('Country', i18n.language), translated: true },
        { fieldname: 'is_group', label: translateErpLabel('Is Group', i18n.language), translated: true },
        { fieldname: 'enable_perpetual_inventory', label: translateErpLabel('Enable Perpetual Inventory', i18n.language), translated: true },
        { fieldname: 'default_valuation_method', label: translateErpLabel('Default Stock Valuation Method', i18n.language), translated: true },
      ];
      return companySorts;
    }

    if (doctype === 'User') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'full_name', label: translateErpLabel('Full Name', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'email', label: translateErpLabel('Email', i18n.language), translated: true },
        { fieldname: 'first_name', label: translateErpLabel('First Name', i18n.language), translated: true },
        { fieldname: 'last_name', label: translateErpLabel('Last Name', i18n.language), translated: true },
        { fieldname: 'send_welcome_email', label: translateErpLabel('Send Welcome Email', i18n.language), translated: true },
        { fieldname: 'user_type', label: translateErpLabel('User Type', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Branch') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'branch', label: translateErpLabel('Branch', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Department') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'department_name', label: translateErpLabel('Department', i18n.language), translated: true },
        { fieldname: 'parent_department', label: translateErpLabel('Parent Department', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        { fieldname: 'is_group', label: translateErpLabel('Is Group', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Designation') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'designation_name', label: translateErpLabel('Designation', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Holiday List') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'holiday_list_name', label: translateErpLabel('Holiday List Name', i18n.language), translated: true },
        { fieldname: 'from_date', label: translateErpLabel('From Date', i18n.language), translated: true },
        { fieldname: 'to_date', label: translateErpLabel('To Date', i18n.language), translated: true },
        { fieldname: 'total_holidays', label: translateErpLabel('Total Holidays', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Role') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'role_name', label: translateErpLabel('Role Name', i18n.language), translated: true },
        { fieldname: 'is_custom', label: translateErpLabel('Is Custom', i18n.language), translated: true },
        { fieldname: 'desk_access', label: translateErpLabel('Desk Access', i18n.language), translated: true },
      ];
    }

    if (doctype === 'User Permission') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'user', label: translateErpLabel('User', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'allow', label: translateErpLabel('Allow', i18n.language), translated: true },
        { fieldname: 'for_value', label: translateErpLabel('For Value', i18n.language), translated: true },
        { fieldname: 'applicable_for', label: translateErpLabel('Applicable For', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Authorization Rule') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'transaction', label: translateErpLabel('Transaction', i18n.language), translated: true },
        { fieldname: 'based_on', label: translateErpLabel('Based On', i18n.language), translated: true },
        {
          fieldname: 'master_name',
          label: translateErpLabel('Customer / Item / Item Group', i18n.language),
          translated: true,
        },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
        {
          fieldname: 'system_role',
          label: translateErpLabel('Applicable To (Role)', i18n.language),
          translated: true,
        },
      ];
    }

    if (doctype === 'Letter Head') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        {
          fieldname: 'letter_head_name',
          label: translateErpLabel('Letter Head Name', i18n.language),
          translated: true,
        },
        { fieldname: 'disabled', label: translateErpLabel('Disabled', i18n.language), translated: true },
        {
          fieldname: 'is_default',
          label: translateErpLabel('Default Letter Head', i18n.language),
          translated: true,
        },
      ];
    }

    if (doctype === 'Print Format') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'doc_type', label: translateErpLabel('DocType', i18n.language), translated: true },
        { fieldname: 'report', label: translateErpLabel('Report', i18n.language), translated: true },
        { fieldname: 'standard', label: translateErpLabel('Standard', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Email Account') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'email_id', label: translateErpLabel('Email Address', i18n.language), translated: true },
        { fieldname: 'domain', label: translateErpLabel('Domain', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Email Template') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'subject', label: translateErpLabel('Subject', i18n.language), translated: true },
        { fieldname: 'response', label: translateErpLabel('Response', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Email Digest') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'enabled', label: translateErpLabel('Enabled', i18n.language), translated: true },
        { fieldname: 'company', label: translateErpLabel('For Company', i18n.language), translated: true },
        { fieldname: 'frequency', label: translateErpLabel('How frequently?', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Data Import') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'reference_doctype', label: translateErpLabel('Document Type', i18n.language), translated: true },
        { fieldname: 'import_type', label: translateErpLabel('Import Type', i18n.language), translated: true },
        { fieldname: 'import_file', label: translateErpLabel('Import File', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Bulk Transaction Log') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'date', label: translateErpLabel('Date', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'log_entries', label: translateErpLabel('Log Entries', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Transaction Deletion Record') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'company', label: translateErpLabel('Company', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Incoming Call Settings') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'call_routing', label: translateErpLabel('Call Routing', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Voice Call Settings') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'user', label: translateErpLabel('User', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Call Log') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'from', label: translateErpLabel('From', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'to', label: translateErpLabel('To', i18n.language), translated: true },
        { fieldname: 'status', label: translateErpLabel('Status', i18n.language), translated: true },
        { fieldname: 'duration', label: translateErpLabel('Duration', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Telephony Call Type') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'call_type', label: translateErpLabel('Call Type', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Communication Medium') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'communication_medium_type', label: translateErpLabel('Communication Medium Type', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Code List') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'canonical_uri', label: translateErpLabel('Canonical URI', i18n.language), translated: true },
        { fieldname: 'version', label: translateErpLabel('Version', i18n.language), translated: true },
      ];
    }

    if (doctype === 'Common Code') {
      return [
        { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
        { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
        { fieldname: 'title', label: translateErpLabel('Title', i18n.language), translated: true },
        { fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true },
        { fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true },
        { fieldname: 'code_list', label: translateErpLabel('Code List', i18n.language), translated: true },
        { fieldname: 'common_code', label: translateErpLabel('Common Code', i18n.language), translated: true },
        { fieldname: 'description', label: translateErpLabel('Description', i18n.language), translated: true },
      ];
    }

    const base = [
      { fieldname: 'modified', label: t('listFilter.lastUpdatedOn'), translated: true },
      { fieldname: 'creation', label: t('listFilter.createdOn'), translated: true },
    ];
    const seen = new Set(['modified', 'creation']);

    if (meta?.title_field) {
      const tf = normalizeField((meta.fields || []).find((f) => f.fieldname === meta.title_field));
      seen.add(meta.title_field);
      base.push({
        fieldname: meta.title_field,
        label: translateErpLabel(tf?.label || meta.title_field, i18n.language),
        translated: true,
      });
    }

    base.push({ fieldname: 'name', label: translateErpLabel('ID', i18n.language), translated: true });
    seen.add('name');
    base.push({ fieldname: 'idx', label: t('listFilter.mostUsed'), translated: true });
    seen.add('idx');

    const soExcludedSortFields = new Set([
      'delivery_status',
      'billing_status',
      'advance_payment_status',
    ]);
    const soExcludedSortLabels = new Set([
      'delivery status',
      'billing status',
      'advance payment status',
    ]);

    (meta?.fields || []).forEach((rawF) => {
      const f = normalizeField(rawF);
      if (!f?.fieldname || seen.has(f.fieldname)) return;
      if (!SORTABLE_FIELDTYPES.has(f.fieldtype)) return;
      if (!f.in_standard_filter && !f.in_list_view) return;
      if (
        doctype === 'Sales Order' &&
        (soExcludedSortFields.has(f.fieldname) ||
          soExcludedSortLabels.has(String(f.label || '').trim().toLowerCase()))
      ) {
        return;
      }
      seen.add(f.fieldname);
      base.push({
        fieldname: f.fieldname,
        label: translateErpLabel(f.label || f.fieldname, i18n.language),
        translated: true,
      });
    });

    if (doctype === 'Quotation') {
      const extraQuotationSorts = [
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'party_name', label: 'Party' },
        { fieldname: 'currency', label: 'Currency' },
        { fieldname: 'conversion_rate', label: 'Exchange Rate' },
        { fieldname: 'selling_price_list', label: 'Price List' },
        { fieldname: 'price_list_currency', label: 'Price List Currency' },
        { fieldname: 'plc_conversion_rate', label: 'Price List Exchange Rate' },
        { fieldname: 'rounded_total', label: 'Rounded Total' },
      ];
      extraQuotationSorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    if (doctype === 'Sales Order') {
      const extraSoSorts = [
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'order_type', label: 'Order Type' },
        { fieldname: 'currency', label: 'Currency' },
        { fieldname: 'conversion_rate', label: 'Exchange Rate' },
        { fieldname: 'selling_price_list', label: 'Price List' },
        { fieldname: 'price_list_currency', label: 'Price List Currency' },
        { fieldname: 'plc_conversion_rate', label: 'Price List Exchange Rate' },
        { fieldname: 'rounded_total', label: 'Rounded Total' },
      ];
      extraSoSorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    if (doctype === 'Sales Invoice') {
      const extraSalesInvoiceSorts = [
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'customer', label: 'Customer' },
        { fieldname: 'posting_date', label: 'Posting Date' },
        { fieldname: 'due_date', label: 'Payment Due Date' },
        { fieldname: 'currency', label: 'Currency' },
        { fieldname: 'conversion_rate', label: 'Exchange Rate' },
        { fieldname: 'selling_price_list', label: 'Price List' },
        { fieldname: 'price_list_currency', label: 'Price List Currency' },
        { fieldname: 'plc_conversion_rate', label: 'Price List Exchange Rate' },
        { fieldname: 'base_net_total', label: 'Net Total (Company Currency)' },
        { fieldname: 'grand_total', label: 'Grand Total' },
        { fieldname: 'rounded_total', label: 'Rounded Total' },
        { fieldname: 'debit_to', label: 'Debit To' },
        { fieldname: 'status', label: 'Status' },
      ];
      extraSalesInvoiceSorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    if (doctype === 'Purchase Invoice') {
      const extraPurchaseInvoiceSorts = [
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'supplier', label: 'Supplier' },
        { fieldname: 'posting_date', label: 'Posting Date' },
        { fieldname: 'due_date', label: 'Due Date' },
        { fieldname: 'bill_no', label: 'Supplier Invoice No' },
        { fieldname: 'grand_total', label: 'Grand Total' },
        { fieldname: 'credit_to', label: 'Credit To' },
      ];
      extraPurchaseInvoiceSorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    if (doctype === 'Payment Entry') {
      const extraPaymentEntrySorts = [
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'payment_type', label: 'Payment Type' },
        { fieldname: 'posting_date', label: 'Posting Date' },
        { fieldname: 'company', label: 'Company' },
        { fieldname: 'party', label: 'Party' },
        { fieldname: 'paid_from', label: 'Account Paid From' },
        { fieldname: 'paid_from_account_currency', label: 'Account Currency (From)' },
        { fieldname: 'reference_no', label: 'Cheque/Reference No' },
        { fieldname: 'paid_to', label: 'Account Paid To' },
        { fieldname: 'paid_to_account_currency', label: 'Account Currency (To)' },
        { fieldname: 'reference_date', label: 'Cheque/Reference Date' },
        { fieldname: 'paid_amount', label: 'Paid Amount' },
        { fieldname: 'source_exchange_rate', label: 'Source Exchange Rate' },
        { fieldname: 'base_paid_amount', label: 'Paid Amount (Company Currency)' },
        { fieldname: 'received_amount', label: 'Received Amount' },
      ];
      extraPaymentEntrySorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    if (doctype === 'Journal Entry') {
      const extraJournalEntrySorts = [
        { fieldname: 'company', label: 'Company' },
        { fieldname: 'voucher_type', label: 'Entry Type' },
        { fieldname: 'naming_series', label: 'Series' },
        { fieldname: 'posting_date', label: 'Posting Date' },
        { fieldname: 'total_debit', label: 'Total Debit' },
        { fieldname: 'total_amount', label: 'Total Amount' },
      ];
      extraJournalEntrySorts.forEach(({ fieldname, label }) => {
        if (seen.has(fieldname)) return;
        seen.add(fieldname);
        base.push({
          fieldname,
          label: translateErpLabel(label, i18n.language),
          translated: true,
        });
      });
    }

    return base;
  }, [meta, t, i18n.language, normalizeField, doctype]);

  const activeSortLabel = useMemo(() => {
    const hit = sortOptions.find((o) => o.fieldname === sortField);
    return hit?.label || translateErpLabel(sortField || 'modified', i18n.language);
  }, [sortOptions, sortField, i18n.language]);

  const loadLinkSuggestions = (targetDoctype, txt = '', linkFilters = undefined) => {
    if (!targetDoctype) return;
    setLinkLoading(true);
    searchLinkOptions(targetDoctype, txt, linkFilters)
      .then((opts) => setLinkOptions(opts || []))
      .catch(() => setLinkOptions([]))
      .finally(() => setLinkLoading(false));
  };

  const activeAdvCount = useMemo(
    () =>
      (advFilters || []).filter(
        (r) => r.fieldname && (r.op === 'is' || String(r.value || '').trim() !== '')
      ).length,
    [advFilters]
  );

  const visibleAdvRows = advFilters.length > 0 ? advFilters : [createEmptyAdvRow()];

  const sortedFilterFields = useMemo(() => {
    const idField = filterableFields.find((f) => f.fieldname === 'name');
    const mainOthers = filterableFields
      .filter((f) => f.fieldname !== 'name' && !f.groupName)
      .map((f) => ({
        ...f,
        displayLabel: f.noTranslate
          ? f.label
          : translateErpLabel(f.label || f.fieldname, i18n.language),
      }))
      .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
    const grouped = filterableFields
      .filter((f) => f.fieldname !== 'name' && Boolean(f.groupName))
      .map((f) => ({
        ...f,
        displayLabel: f.noTranslate
          ? f.label
          : translateErpLabel(f.label || f.fieldname, i18n.language),
      }));
    const groupedSorted = [];
    const seenGroups = [];
    grouped.forEach((f) => {
      if (!seenGroups.includes(f.groupName)) seenGroups.push(f.groupName);
    });
    seenGroups.forEach((g) => {
      const items = grouped
        .filter((f) => f.groupName === g)
        .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
      groupedSorted.push(...items);
    });
    return [
      ...(idField ? [{ ...idField, displayLabel: translateErpLabel('ID', i18n.language) }] : []),
      ...mainOthers,
      ...groupedSorted,
    ];
  }, [filterableFields, i18n.language]);

  const handleOpenFilterPopover = () => {
    setSortMenuOpen(false);
    setOpenOpField('');
    setOpenLinkField('');
    setOpenAdvFieldRow('');
    setAdvFieldQuery('');
    if (!filterOpen && advFilters.length === 0) {
      onAdvChange([createEmptyAdvRow()]);
    }
    setFilterOpen((v) => !v);
  };

  const updateAdvRow = (idx, patch) => {
    const base = advFilters.length > 0 ? [...advFilters] : [createEmptyAdvRow()];
    base[idx] = { ...base[idx], ...patch };
    onAdvChange(base);
  };

  const removeAdvRow = (idx) => {
    const targetRow = visibleAdvRows[idx];
    if (targetRow?.fieldname && stdValues?.[targetRow.fieldname]?.value && onStdChange) {
      onStdChange(targetRow.fieldname, { value: '', op: '=' });
    }
    if (advFilters.length <= 1) {
      onAdvChange([createEmptyAdvRow()]);
      return;
    }
    onAdvChange(advFilters.filter((_, i) => i !== idx));
  };

  const operatorChoices = [
    { val: '=', label: t('listFilter.equals') },
    { val: '!=', label: t('listFilter.notEquals') },
    { val: 'like', label: t('listFilter.like') },
    { val: 'not like', label: t('listFilter.notLike') },
    { val: 'in', label: t('listFilter.in') },
    { val: 'not in', label: t('listFilter.notIn') },
    { val: '>', label: '>' },
    { val: '<', label: '<' },
    { val: '>=', label: '>=' },
    { val: '<=', label: '<=' },
    { val: 'Between', label: t('listFilter.between') },
    { val: 'is', label: t('listFilter.is') },
  ];

  const renderAdvValueControl = (row, idx) => {
    const field = filterableFields.find((f) => f.fieldname === row.fieldname);
    if (row.op === 'is') {
      return (
        <select
          className="flb-adv-select flb-adv-val"
          value={row.value || 'set'}
          onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
        >
          <option value="set">{t('listFilter.set')}</option>
          <option value="not set">{t('listFilter.notSet')}</option>
        </select>
      );
    }
    if (row.op === 'Between') {
      const inputType = field?.fieldtype === 'Date' || field?.fieldtype === 'Datetime' ? 'date' : 'text';
      return (
        <div className="flb-adv-val" style={{ display: 'flex', gap: 5 }}>
          <input
            type={inputType}
            className="flb-adv-input"
            placeholder={t('listFilter.from')}
            value={row.value || ''}
            onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
          />
          <input
            type={inputType}
            className="flb-adv-input"
            placeholder={t('listFilter.to')}
            value={row.valueTo || ''}
            onChange={(e) => updateAdvRow(idx, { valueTo: e.target.value })}
          />
        </div>
      );
    }
    if (field?.fieldtype === 'Check') {
      const normalizedCheckVal =
        row.value === true || row.value === 1 || row.value === '1'
          ? '1'
          : row.value === false || row.value === 0 || row.value === '0'
          ? '0'
          : '';
      return (
        <select
          className="flb-adv-select flb-adv-val"
          value={normalizedCheckVal}
          onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
        >
          <option value="">{t('listFilter.value')}</option>
          <option value="1">{t('common.yes')}</option>
          <option value="0">{t('common.no')}</option>
        </select>
      );
    }
    if (field?.fieldtype === 'Select') {
      const opts = String(field.options || '')
        .split('\n')
        .map((o) => o.trim())
        .filter(Boolean);
      return (
        <select
          className="flb-adv-select flb-adv-val"
          value={row.value}
          onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
        >
          <option value="">{t('listFilter.value')}</option>
          {opts.map((o) => (
            <option key={o} value={o}>
              {field.fieldname === 'docstatus'
                ? o === '0'
                  ? t('status.draft')
                  : o === '1'
                  ? t('status.submitted')
                  : t('status.cancelled')
                : translateErpLabel(o, i18n.language)}
            </option>
          ))}
        </select>
      );
    }
    if (field?.fieldtype === 'Link' && field.options && row.op === '=') {
      return (
        <div className="flb-adv-val" style={{ display: 'flex', gap: 4 }}>
          <input
            type="text"
            className="flb-adv-input"
            placeholder={t('listFilter.value')}
            value={row.value || ''}
            onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
          />
          <button
            type="button"
            className="flb-filter-btn"
            style={{ height: 30, padding: '0 8px' }}
            onClick={() =>
              setAdvLinkModal({
                open: true,
                doctype: field.options,
                label: translateErpLabel(field.label || field.options, i18n.language),
                onPick: (picked) => updateAdvRow(idx, { value: picked }),
              })
            }
            title={t('listFilter.advancedSearch')}
          >
            <Search size={13} />
          </button>
        </div>
      );
    }
    if (field?.fieldtype === 'Date' || field?.fieldtype === 'Datetime') {
      return (
        <input
          type="date"
          className="flb-adv-input flb-adv-val"
          value={row.value || ''}
          onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
        />
      );
    }
    return (
      <input
        type="text"
        className="flb-adv-input flb-adv-val"
        placeholder={t('listFilter.value')}
        value={row.value || ''}
        onChange={(e) => updateAdvRow(idx, { value: e.target.value })}
      />
    );
  };

  const activeExtraStdCount = useMemo(
    () =>
      standardFields.slice(1).filter((f) => {
        const stateVal = stdValues[f.fieldname];
        const raw = typeof stateVal === 'object' ? stateVal?.value : stateVal;
        return raw !== undefined && raw !== null && String(raw).trim() !== '';
      }).length,
    [standardFields, stdValues]
  );

  const mobileBadgeCount = activeAdvCount + activeExtraStdCount;

  const renderStandardControl = (field, extraClassName = '', inPopover = false) => {
    const localizedLabel = translateErpLabel(field.label || field.fieldname, i18n.language);
    const stateVal = stdValues[field.fieldname];
    const val = typeof stateVal === 'object' ? stateVal?.value || '' : stateVal || '';
    const op =
      (typeof stateVal === 'object' ? stateVal?.op : undefined) ||
      (field.isId || TEXT_LIKE_FIELDTYPES.has(field.fieldtype) ? 'like' : '=');

    if (field.fieldtype === 'Select') {
      const opts = String(field.options || '')
        .split('\n')
        .map((o) => o.trim())
        .filter(Boolean);
      return (
        <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
          <select
            className={`flb-pill-select ${val ? 'has-value' : ''}`}
            value={val}
            onChange={(e) => onStdChange(field.fieldname, { value: e.target.value, op: '=' })}
            aria-label={localizedLabel}
          >
            <option value="">{localizedLabel}</option>
            {opts.map((o) => (
              <option key={o} value={o}>
                {translateErpLabel(o, i18n.language)}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.fieldtype === 'Check') {
      if (field.isCheckboxPill) {
        const checked = val === '1' || val === 1 || val === true;
        return (
          <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
            <label className={`flb-check-pill ${checked ? 'has-value' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => onStdChange(field.fieldname, e.target.checked ? { value: '1', op: '=' } : { value: '', op: '=' })}
              />
              <span>{localizedLabel}</span>
            </label>
          </div>
        );
      }
      return (
        <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
          <select
            className={`flb-pill-select ${val !== '' ? 'has-value' : ''}`}
            value={val}
            onChange={(e) => onStdChange(field.fieldname, { value: e.target.value, op: '=' })}
            aria-label={localizedLabel}
          >
            <option value="">{localizedLabel}</option>
            <option value="1">{t('common.yes')}</option>
            <option value="0">{t('common.no')}</option>
          </select>
        </div>
      );
    }

    if (field.fieldtype === 'Link' || field.fieldtype === 'Dynamic Link') {
      const isLinkMenuOpen = openLinkField === field.fieldname;
      const targetDt =
        field.fieldtype === 'Dynamic Link'
          ? stdValues[field.options]?.value || (doctype === 'Payment Entry' ? 'Customer' : '')
          : field.options || '';
      const targetDtLabel = translateErpLabel(targetDt, i18n.language);
      return (
        <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
          <div className={`flb-pill-group ${val ? 'has-value' : ''}`}>
            <input
              type="text"
              className="flb-pill-input"
              placeholder={localizedLabel}
              value={val}
              onFocus={() => {
                setOpenOpField('');
                if (!inPopover) setFilterOpen(false);
                setSortMenuOpen(false);
                setOpenLinkField(field.fieldname);
                loadLinkSuggestions(targetDt, val, field.linkFilters);
              }}
              onChange={(e) => {
                const next = e.target.value;
                onStdChange(field.fieldname, { value: next, op: '=' });
                setOpenLinkField(field.fieldname);
                loadLinkSuggestions(targetDt, next, field.linkFilters);
              }}
            />
            {val && (
              <button
                type="button"
                className="flb-clear-x"
                onClick={() => {
                  onStdChange(field.fieldname, { value: '', op: '=' });
                  setOpenLinkField('');
                }}
                title={t('listFilter.clear')}
              >
                <X size={12} />
              </button>
            )}
          </div>

          {isLinkMenuOpen && targetDt && (
            <div className="flb-menu flb-menu-link">
              {linkLoading ? (
                <div className="flb-menu-item" style={{ color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </div>
              ) : linkOptions.length === 0 ? (
                <div className="flb-menu-item" style={{ color: 'var(--text-muted)' }}>
                  {t('common.noRecords')}
                </div>
              ) : (
                linkOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`flb-menu-item ${val === opt.value ? 'active' : ''}`}
                    onClick={() => {
                      onStdChange(field.fieldname, { value: opt.value, op: '=' });
                      setOpenLinkField('');
                    }}
                  >
                    <span className="flb-link-title">{opt.value}</span>
                    {opt.description && (
                      <span className="flb-link-desc">{opt.description}</span>
                    )}
                  </button>
                ))
              )}

              {field.filterHintKey && (
                <div className="flb-link-hint">{t(field.filterHintKey)}</div>
              )}

              <div className="flb-menu-divider" />
              {canCreateDocType(permissions, targetDt) && (
                <button
                  type="button"
                  className="flb-menu-action"
                  onClick={() => {
                    setOpenLinkField('');
                    navigate(`/doctype/${encodeURIComponent(targetDt)}/new`);
                  }}
                >
                  <Plus size={14} />
                  <span>{t('listFilter.createNew', { name: targetDtLabel })}</span>
                </button>
              )}
              <button
                type="button"
                className="flb-menu-action"
                onClick={() => {
                  setOpenLinkField('');
                  setAdvLinkModal({
                    open: true,
                    doctype: targetDt,
                    label: localizedLabel,
                    onPick: (picked) => onStdChange(field.fieldname, { value: picked, op: '=' }),
                  });
                }}
              >
                <Search size={13} />
                <span>{t('listFilter.advancedSearch')}</span>
              </button>
            </div>
          )}
        </div>
      );
    }

    if (field.isFrappeDatePicker) {
      return (
        <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
          <div className={`flb-pill-group ${val ? 'has-value' : ''}`}>
            <FrappeDatePicker
              className="flb-pill-input"
              placeholder={localizedLabel}
              value={val}
              onChange={(nextVal) => onStdChange(field.fieldname, { value: nextVal, op: '=' })}
            />
          </div>
        </div>
      );
    }

    if (field.fieldtype === 'Date' || field.fieldtype === 'Datetime') {
      return (
        <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
          <div className={`flb-pill-group ${val ? 'has-value' : ''}`}>
            <input
              type={val ? 'date' : 'text'}
              className="flb-pill-input"
              placeholder={localizedLabel}
              title={localizedLabel}
              value={val}
              onFocus={(e) => {
                e.currentTarget.type = 'date';
                if (typeof e.currentTarget.showPicker === 'function') {
                  try {
                    e.currentTarget.showPicker();
                  } catch {
                    // Ignore browser gesture restrictions
                  }
                }
              }}
              onBlur={(e) => {
                if (!e.currentTarget.value) {
                  e.currentTarget.type = 'text';
                }
              }}
              onChange={(e) => onStdChange(field.fieldname, { value: e.target.value, op: '=' })}
            />
            {val && (
              <button
                type="button"
                className="flb-clear-x"
                onClick={() => onStdChange(field.fieldname, { value: '', op: '=' })}
                title={t('listFilter.clear')}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      );
    }

    // Text / ID / Data standard filter with Equals / Like operator toggle (Image 4)
    const isOpOpen = openOpField === field.fieldname;
    return (
      <div key={field.fieldname} className={`flb-std-wrap ${extraClassName}`.trim()}>
        <div className={`flb-pill-group ${val ? 'has-value' : ''}`}>
          <input
            type="text"
            className="flb-pill-input"
            placeholder={localizedLabel}
            value={val}
            onChange={(e) => onStdChange(field.fieldname, { value: e.target.value, op })}
          />
          {val && (
            <button
              type="button"
              className="flb-clear-x"
              onClick={() => onStdChange(field.fieldname, { value: '', op })}
              title={t('listFilter.clear')}
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            className="flb-op-btn"
            onClick={() => {
              setOpenLinkField('');
              if (!inPopover) setFilterOpen(false);
              setSortMenuOpen(false);
              setOpenOpField((prev) => (prev === field.fieldname ? '' : field.fieldname));
            }}
            title={op === 'like' ? t('listFilter.like') : t('listFilter.equals')}
          >
            {op === 'like' ? '≈' : '='}
          </button>
        </div>

        {isOpOpen && (
          <div className="flb-menu" style={{ left: 'auto', right: 0, minWidth: 118 }}>
            <button
              type="button"
              className={`flb-menu-item ${op === '=' ? 'active' : ''}`}
              onClick={() => {
                onStdChange(field.fieldname, { value: val, op: '=' });
                setOpenOpField('');
              }}
            >
              {t('listFilter.equals')}
            </button>
            <button
              type="button"
              className={`flb-menu-item ${op === 'like' ? 'active' : ''}`}
              onClick={() => {
                onStdChange(field.fieldname, { value: val, op: 'like' });
                setOpenOpField('');
              }}
            >
              {t('listFilter.like')}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flb-bar" ref={barRef}>
      <div className="flb-left">
        {standardFields.map((field, idx) =>
          renderStandardControl(field, idx > 0 ? 'flb-std-extra' : '', false)
        )}
      </div>

      <div className="flb-right">
        <button
          type="button"
          className={`flb-filter-btn ${filterOpen || mobileBadgeCount > 0 ? 'active' : ''}`}
          onClick={handleOpenFilterPopover}
        >
          <ListFilter size={14} />
          <span>{t('listFilter.filter')}</span>
          {activeAdvCount > 0 && (
            <span className="flb-count-badge flb-badge-desktop">{activeAdvCount}</span>
          )}
          {mobileBadgeCount > 0 && (
            <span className="flb-count-badge flb-badge-mobile">{mobileBadgeCount}</span>
          )}
        </button>

        <div className="flb-sort-group">
          <button
            type="button"
            className="flb-sort-dir"
            onClick={() => onSortChange(sortField, sortOrder === 'desc' ? 'asc' : 'desc')}
            title={t('listFilter.sortDirection')}
          >
            {sortOrder === 'desc' ? <ArrowDownWideNarrow size={14} /> : <ArrowUpNarrowWide size={14} />}
          </button>
          <button
            type="button"
            className="flb-sort-field"
            onClick={() => {
              setFilterOpen(false);
              setOpenOpField('');
              setOpenLinkField('');
              setSortMenuOpen((v) => !v);
            }}
          >
            <span className="flb-sort-field-text">{activeSortLabel}</span>
            <ChevronDown size={13} />
          </button>

          {sortMenuOpen && (
            <div className="flb-menu flb-menu-right">
              {sortOptions.map((opt) => (
                <button
                  key={opt.fieldname}
                  type="button"
                  className={`flb-menu-item ${sortField === opt.fieldname ? 'active' : ''}`}
                  onClick={() => {
                    onSortChange(opt.fieldname, sortOrder);
                    setSortMenuOpen(false);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {filterOpen && (
        <div className="flb-popover">
          {standardFields.length > 1 && (
            <div className="flb-mobile-std-section">
              <div className="flb-mobile-std-heading">{t('listFilter.quickFilters')}</div>
              <div className="flb-mobile-std-grid">
                {standardFields.slice(1).map((field) => renderStandardControl(field, '', true))}
              </div>
            </div>
          )}

          <div className="flb-adv-rows">
            {visibleAdvRows.map((row, idx) => {
              const selectedFieldObj = sortedFilterFields.find((f) => f.fieldname === row.fieldname);
              const selectedFieldText = selectedFieldObj
                ? selectedFieldObj.displayLabel
                : t('listFilter.selectField');
              const isFieldMenuOpen = openAdvFieldRow === row.id;
              const q = advFieldQuery.trim().toLowerCase();
              const filteredChoices = q
                ? sortedFilterFields.filter(
                    (f) =>
                      f.displayLabel.toLowerCase().includes(q) ||
                      f.fieldname.toLowerCase().includes(q)
                  )
                : sortedFilterFields;
              return (
              <div key={row.id} className="flb-adv-row">
                <div className="flb-adv-where">
                  <span className="flb-adv-label">
                    {idx === 0 ? t('listFilter.where') : t('listFilter.and')}
                  </span>
                </div>

                <div className="flb-adv-field-wrap">
                  <button
                    type="button"
                    className={`flb-adv-select flb-adv-field-trigger ${!selectedFieldObj ? 'placeholder' : ''}`}
                    onClick={() => {
                      setAdvFieldQuery('');
                      setOpenAdvFieldRow((prev) => (prev === row.id ? '' : row.id));
                    }}
                  >
                    <span className="flb-adv-field-text">{selectedFieldText}</span>
                    <ChevronDown size={13} className="flb-adv-field-chevron" />
                  </button>
                  {isFieldMenuOpen && (
                    <div className="flb-field-menu">
                      <div className="flb-field-search-box">
                        <Search size={13} className="flb-field-search-ico" />
                        <input
                          type="text"
                          className="flb-field-search-input"
                          placeholder={t('listFilter.searchFields')}
                          value={advFieldQuery}
                          onChange={(e) => setAdvFieldQuery(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className="flb-field-options">
                        {filteredChoices.length === 0 ? (
                          <div className="flb-menu-item" style={{ color: 'var(--text-muted)' }}>
                            {t('common.noRecords')}
                          </div>
                        ) : (
                          filteredChoices.map((f, fIdx) => {
                            const prevGroup = fIdx > 0 ? filteredChoices[fIdx - 1].groupName : '';
                            const showGroupHdr = Boolean(f.groupName && f.groupName !== prevGroup);
                            return (
                              <React.Fragment key={`${f.groupName || 'main'}-${f.fieldname}`}>
                                {showGroupHdr && (
                                  <div className="flb-field-group-label">
                                    {translateErpLabel(f.groupName, i18n.language)}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  className={`flb-menu-item ${row.fieldname === f.fieldname ? 'active' : ''}`}
                                  onClick={() => {
                                    updateAdvRow(idx, { fieldname: f.fieldname, value: '', valueTo: '' });
                                    setOpenAdvFieldRow('');
                                    setAdvFieldQuery('');
                                  }}
                                >
                                  {f.displayLabel}
                                </button>
                              </React.Fragment>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <select
                  className="flb-adv-select"
                  value={row.op}
                  onChange={(e) => updateAdvRow(idx, { op: e.target.value, value: e.target.value === 'is' ? 'set' : row.value })}
                >
                  {operatorChoices.map((o) => (
                    <option key={o.val} value={o.val}>
                      {o.label}
                    </option>
                  ))}
                </select>

                {renderAdvValueControl(row, idx)}

                <button
                  type="button"
                  className="flb-clear-x flb-adv-remove"
                  style={{ width: 24, height: 28 }}
                  onClick={() => removeAdvRow(idx)}
                  title={t('listFilter.clear')}
                >
                  <X size={14} />
                </button>
              </div>
              );
            })}
          </div>

          <div className="flb-popover-footer">
            <button
              type="button"
              className="flb-add-filter-btn"
              onClick={() => onAdvChange([...visibleAdvRows, createEmptyAdvRow()])}
            >
              <Plus size={13} />
              <span>{t('listFilter.addFilter')}</span>
            </button>
            <button
              type="button"
              className="flb-clear-all-btn"
              onClick={() => {
                onAdvChange([createEmptyAdvRow()]);
                if (onClearAll) onClearAll();
              }}
            >
              {t('listFilter.clearAll')}
            </button>
          </div>
        </div>
      )}

      <LinkPickerModal
        isOpen={advLinkModal.open}
        targetDoctype={advLinkModal.doctype}
        label={advLinkModal.label}
        onClose={() => setAdvLinkModal({ open: false, doctype: '', label: '', onPick: null })}
        onSelect={(picked) => {
          if (advLinkModal.onPick) advLinkModal.onPick(picked);
        }}
      />
    </div>
  );
}
