import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  Link2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Save,
  ScanBarcode,
  Search,
  Send,
  Settings,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import AkurenLoader from '../components/AkurenLoader';
import LinkPickerModal from '../components/LinkPickerModal';
import BarcodeScannerModal from '../components/BarcodeScannerModal';
import GridImportModal, { AddMultipleRowsModal } from '../components/GridImportModal';
import RichTextEditor from '../components/RichTextEditor';
import FrappeDatePicker from '../components/FrappeDatePicker';
import QuickJournalEntryModal from '../components/QuickJournalEntryModal';
import AccountCoverageModal from '../components/AccountCoverageModal';
import NewEmailComposerModal from '../components/NewEmailComposerModal';
import DataImportFormPage from './DataImportFormPage';
import RenameToolPage from './RenameToolPage';
import {
  ITEMS_CHILD_TABLE_COLUMNS,
  ITEMS_MODULE_DOCTYPES,
  buildItemsModuleTabs,
  getItemsModuleDefaults,
} from '../config/itemsFormConfig';
import { lookupItemByBarcode } from '../api/items';
import {
  cancelDoc,
  deleteDoc,
  deleteDocAttachment,
  getDoc,
  getDocAttachments,
  getDocTypeMeta,
  listDocs,
  saveDoc,
  searchLinkOptions,
  submitDoc,
  uploadDocFile,
} from '../api/doctype';
import { apiRequest, buildApiUrl, resolveFileUrl } from '../api/client';
import { getRolePermInfo } from '../api/users';
import { docStatusBadge, formatRelativeAge, getTodayIso } from '../utils/formatters';
import { compressImageFile, isImageUrl } from '../utils/image';
import { useAuth } from '../hooks/useAuth';
import { useTranslation } from 'react-i18next';
import { translateErpLabel } from '../utils/erpLabels';

const SKIP_FIELDTYPES = new Set([
  'Section Break',
  'Column Break',
  'Tab Break',
  'HTML',
  'Button',
  'Fold',
  'Heading',
  'Read Only',
]);

function isFieldEditable(field, isSubmitted) {
  if (isSubmitted && !field.allow_on_submit) return false;
  if (field.read_only || field.hidden) return false;
  return true;
}

function normalizeLabelText(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\s+/g, ' ');
}

const QUOTATION_HIDDEN_FIELDNAMES = new Set([
  'company',
  'amended_from',
  'last_scanned_warehouse',
  'total_net_weight',
  'base_total',
  'base_net_total',
  'net_total',
  'named_place',
  'base_grand_total',
  'base_rounding_adjustment',
  'base_rounded_total',
  'base_in_words',
  'in_words',
  'other_charges_calculation',
  'packed_items',
  'pricing_rules',
  'address_display',
  'contact_display',
  'contact_mobile',
  'shipping_address',
  'company_address_display',
  'language',
  'lost_reasons',
  'order_lost_reason',
  'source',
  'utm_source',
  'medium',
  'utm_medium',
  'campaign',
  'utm_campaign',
  'content',
  'utm_content',
  'opportunity',
]);

const QUOTATION_HIDDEN_LABELS = new Set([
  'company',
  'amended from',
  'last scanned warehouse',
  'total net weight',
  'total (company currency)',
  'net total (company currency)',
  'net total',
  'named place',
  'grand total (company currency)',
  'rounding adjustment (company currency)',
  'rounded total (company currency)',
  'in words (company currency)',
  'in words',
  'tax breakup',
  'bundle items',
  'pricing rules',
  'mobile no',
  'print language',
  'lost reason',
  'lost reasons',
  'detailed reason',
  'source',
  'medium',
  'campaign',
  'content',
  'opportunity',
]);

const QUOTATION_NONLINK_HIDDEN_LABELS = new Set([
  'address',
  'contact',
  'shipping address',
  'company address',
]);

const QUOTATION_HIDDEN_SECTIONS = new Set([
  'tax breakup',
  'bundle items',
  'pricing rules',
  'lost reasons',
]);

const QUOTATION_UPLOAD_TABLE_LABELS = new Set([
  'scope matrix - supply',
  'scope matrix - service',
  'technical data',
  'bought out item list',
  'price schedule',
]);

function isQuotationFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (QUOTATION_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const nl = normalizeLabelText(f.label);
  if (QUOTATION_HIDDEN_LABELS.has(nl)) return true;
  if (f.fieldtype !== 'Link' && QUOTATION_NONLINK_HIDDEN_LABELS.has(nl)) return true;
  return false;
}

function isQuotationUploadTable(doctype, field) {
  if (doctype !== 'Quotation' || !field || field.fieldtype !== 'Table') return false;
  if (field.fieldname === 'items') return true;
  const nl = normalizeLabelText(field.label || field.fieldname);
  return QUOTATION_UPLOAD_TABLE_LABELS.has(nl);
}

function isPriceScheduleTable(doctype, field) {
  if (doctype !== 'Quotation' || !field) return false;
  return field.fieldname === 'items' || normalizeLabelText(field.label) === 'price schedule';
}

function isSalesTaxesTable(doctype, field) {
  if (!['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Payment Entry', 'Sales Taxes and Charges Template', 'Purchase Taxes and Charges Template'].includes(doctype) || !field) return false;
  return (
    field.fieldname === 'taxes' ||
    field.options === 'Sales Taxes and Charges' ||
    field.options === 'Purchase Taxes and Charges' ||
    field.options === 'Advance Taxes and Charges' ||
    normalizeLabelText(field.label) === 'sales taxes and charges' ||
    normalizeLabelText(field.label) === 'purchase taxes and charges' ||
    normalizeLabelText(field.label) === 'advance taxes and charges'
  );
}

const SALES_ORDER_HIDDEN_FIELDNAMES = new Set([
  'company',
  'customer_name',
  'transaction_time',
  'time',
  'tax_id',
  'cost_center',
  'project',
  'skip_delivery_note',
  'conversion_rate',
  'price_list_currency',
  'last_scanned_warehouse',
  'reserve_stock',
  'total_qty',
  'total_net_weight',
  'base_total',
  'base_net_total',
  'total',
  'net_total',
  'named_place',
  'in_words',
  'disable_rounded_total',
  'base_grand_total',
  'base_rounding_adjustment',
  'base_rounded_total',
  'base_in_words',
  'other_charges_calculation',
  'packed_items',
  'pricing_rules',
  'apply_additional_discount_on',
  'additional_discount_amount',
  'base_discount_amount',
  'coupon_code',
  'additional_discount_percentage',
  'per_delivered',
  'per_billed',
  'per_picked',
  'sales_partner',
  'amount_eligible_for_commission',
  'commission_rate',
  'total_commission',
  'sales_team',
  'language',
  'source',
  'utm_source',
  'medium',
  'utm_medium',
  'campaign',
  'utm_campaign',
  'content',
  'utm_content',
  'po_date',
  'represents_company',
  'inter_company_order_reference',
]);

const SALES_ORDER_HIDDEN_LABELS = new Set([
  'company',
  'customer name',
  'time',
  'tax id',
  'cost center',
  'project',
  'skip delivery note',
  'exchange rate',
  'price list currency',
  'last scanned warehouse',
  'reserve stock',
  'total quantity',
  'total net weight',
  'total (company currency)',
  'net total (company currency)',
  'total',
  'net total',
  'named place',
  'in words',
  'disable rounded total',
  'totals (company currency)',
  'tax breakup',
  'packing list',
  'pricing rules',
  'apply additional discount on',
  'additional discount amount',
  'coupon code',
  'additional discount percentage',
  '% delivered',
  '% amount billed',
  '% picked',
  'sales partner',
  'amount eligible for commission',
  'commission rate',
  'total commission',
  'sales team',
  'print language',
  'source',
  'medium',
  'campaign',
  'content',
  "customer's purchase order date",
  'represents company',
  'inter company order reference',
  'grand total (company currency)',
  'rounding adjustment (company currency)',
  'rounded total (company currency)',
  'in words (company currency)',
]);

const SALES_ORDER_HIDDEN_SECTIONS = new Set([
  'totals (company currency)',
  'tax breakup',
  'packing list',
  'pricing rules',
  'commission',
  'sales team',
]);

function isSalesOrderFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (SALES_ORDER_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const nl = normalizeLabelText(f.label);
  return SALES_ORDER_HIDDEN_LABELS.has(nl);
}

function isSalesOrderItemsTable(doctype, field) {
  if (doctype !== 'Sales Order' || !field) return false;
  return field.fieldname === 'items' || normalizeLabelText(field.label) === 'items';
}

function isDeliveryNoteItemsTable(doctype, field) {
  if (doctype !== 'Delivery Note' || !field) return false;
  return (
    field.fieldname === 'items' ||
    normalizeLabelText(field.label) === 'items' ||
    normalizeLabelText(field.label) === 'delivery note item'
  );
}

const DELIVERY_NOTE_HIDDEN_FIELDNAMES = new Set([
  'customer_name',
  'company',
  'tax_id',
  'amended_from',
  'cost_center',
  'project',
  'last_scanned_warehouse',
  'set_target_warehouse',
  'total_net_weight',
  'base_total',
  'base_net_total',
  'net_total',
  'named_place',
  'other_charges_calculation',
  'packed_items',
  'pricing_rules',
  'in_words',
  'disable_rounded_total',
  'base_grand_total',
  'base_rounding_adjustment',
  'base_rounded_total',
  'base_in_words',
  'customer_address',
  'address_display',
  'contact_person',
  'contact_display',
  'contact_mobile',
  'contact_email',
  'shipping_address',
  'dispatch_address',
  'company_address_display',
  'per_billed',
  'per_returned',
  'per_installed',
  'installation_status',
  'sales_partner',
  'amount_eligible_for_commission',
  'commission_rate',
  'total_commission',
  'sales_team',
  'language',
  'source',
  'utm_source',
  'medium',
  'utm_medium',
  'campaign',
  'utm_campaign',
  'content',
  'utm_content',
  'represents_company',
  'transporter_name',
  'pick_list',
  'opportunity',
  'driver_name_display',
]);

const DELIVERY_NOTE_HIDDEN_LABELS = new Set([
  'customer name',
  'company',
  'tax id',
  'amended from',
  'cost center',
  'project',
  'last scanned warehouse',
  'set target warehouse',
  'total net weight',
  'total (company currency)',
  'net total (company currency)',
  'net total',
  'named place',
  'tax breakup',
  'packing list',
  'pricing rules',
  'in words',
  'disable rounded total',
  'totals (company currency)',
  'grand total (company currency)',
  'rounding adjustment (company currency)',
  'rounded total (company currency)',
  'in words (company currency)',
  'customer address',
  'contact person',
  'mobile no',
  'print language',
  '% billed',
  '% returned',
  '% installed',
  'installation status',
  'sales partner',
  'amount eligible for commission',
  'commission rate',
  'total commission',
  'sales team',
  'source',
  'medium',
  'campaign',
  'content',
  'represents company',
  'transporter name',
  'opportunity',
]);

const DELIVERY_NOTE_NONLINK_HIDDEN_LABELS = new Set([
  'address',
  'contact',
  'shipping address',
  'dispatch address',
  'company address',
]);

const DELIVERY_NOTE_HIDDEN_SECTIONS = new Set([
  'billing address',
  'totals (company currency)',
  'tax breakup',
  'packing list',
  'pricing rules',
  'commission',
  'sales team',
  'accounting dimensions',
]);

function isDeliveryNoteFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (DELIVERY_NOTE_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const nl = normalizeLabelText(f.label);
  if (DELIVERY_NOTE_HIDDEN_LABELS.has(nl)) return true;
  if (f.fieldtype !== 'Link' && DELIVERY_NOTE_NONLINK_HIDDEN_LABELS.has(nl)) return true;
  return false;
}

function isSalesInvoiceItemsTable(doctype, field) {
  if (doctype !== 'Sales Invoice' || !field) return false;
  return field.fieldname === 'items' || normalizeLabelText(field.label) === 'items';
}

function isSalesInvoiceAdvancesTable(doctype, field) {
  if (doctype !== 'Sales Invoice' || !field) return false;
  return (
    field.fieldname === 'advances' ||
    field.options === 'Sales Invoice Advance' ||
    normalizeLabelText(field.label) === 'advances'
  );
}

function isSalesInvoiceTimesheetsTable(doctype, field) {
  if (doctype !== 'Sales Invoice' || !field) return false;
  return (
    field.fieldname === 'timesheets' ||
    field.options === 'Sales Invoice Timesheet' ||
    normalizeLabelText(field.label) === 'time sheets'
  );
}

const SALES_INVOICE_HIDDEN_FIELDNAMES = new Set([
  'customer_name',
  'company',
  'tax_id',
  'amended_from',
  'cost_center',
  'project',
  'last_scanned_warehouse',
  'set_warehouse',
  'set_target_warehouse',
  'total_net_weight',
  'base_total',
  'base_net_total',
  'net_total',
  'named_place',
  'other_charges_calculation',
  'packed_items',
  'pricing_rules',
  'in_words',
  'disable_rounded_total',
  'base_grand_total',
  'base_rounding_adjustment',
  'base_rounded_total',
  'base_in_words',
  'currency',
  'conversion_rate',
  'selling_price_list',
  'price_list_currency',
  'plc_conversion_rate',
  'ignore_pricing_rule',
  'apply_discount_on',
  'base_discount_amount',
  'additional_discount_percentage',
  'discount_amount',
  'coupon_code',
  'is_cash_or_non_trade_discount',
  'additional_discount_account',
  'address_display',
  'contact_display',
  'contact_mobile',
  'contact_email',
  'shipping_address',
  'dispatch_address',
  'company_address_display',
  'company_tax_id',
  'status',
  'inter_company_invoice_reference',
  'represents_company',
  'is_internal_customer',
  'sales_partner',
  'amount_eligible_for_commission',
  'commission_rate',
  'total_commission',
  'sales_team',
  'language',
  'source',
  'utm_source',
  'medium',
  'utm_medium',
  'campaign',
  'utm_campaign',
  'content',
  'utm_content',
  'is_opening',
  'unrealized_profit_loss_account',
  'against_income_account',
  'remarks',
  'cash_bank_account',
  'paid_amount',
  'base_paid_amount',
  'payments',
  'write_off_amount',
  'base_write_off_amount',
  'write_off_outstanding_amount_automatically',
  'write_off_account',
  'write_off_cost_center',
  'redeem_loyalty_points',
  'loyalty_points',
  'loyalty_amount',
  'loyalty_program',
  'loyalty_redemption_account',
  'loyalty_redemption_cost_center',
  'account_for_change_amount',
  'change_amount',
  'base_change_amount',
  'pos_profile',
  'return_against',
  'update_outstanding_for_self',
  'update_billed_amount_in_sales_order',
  'update_billed_amount_in_delivery_note',
]);

const SALES_INVOICE_HIDDEN_LABELS = new Set([
  'customer name',
  'company',
  'tax id',
  'amended from',
  'cost center',
  'project',
  'last scanned warehouse',
  'total net weight',
  'total (company currency)',
  'net total (company currency)',
  'net total',
  'named place',
  'tax breakup',
  'packing list',
  'pricing rules',
  'in words',
  'disable rounded total',
  'totals (company currency)',
  'grand total (company currency)',
  'rounding adjustment (company currency)',
  'rounded total (company currency)',
  'in words (company currency)',
  'currency and price list',
  'mobile no',
  'print language',
  'sales partner',
  'amount eligible for commission',
  'commission rate',
  'total commission',
  'sales team',
  'source',
  'medium',
  'campaign',
  'content',
  'represents company',
  'is internal customer',
  'is opening entry',
  'unrealized profit / loss account',
  'remarks',
  'status',
  'loyalty points redemption',
  'write off',
]);

const SALES_INVOICE_NONLINK_HIDDEN_LABELS = new Set([
  'address',
  'contact',
  'shipping address',
  'dispatch address',
  'company address',
]);

const SALES_INVOICE_HIDDEN_SECTIONS = new Set([
  'currency and price list',
  'totals (company currency)',
  'tax breakup',
  'packing list',
  'pricing rules',
  'additional discount',
  'accounting dimensions',
  'loyalty points redemption',
  'write off',
  'payments',
  'status',
  'commission',
  'sales team',
  'additional info',
]);

function isSalesInvoiceFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (SALES_INVOICE_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const nl = normalizeLabelText(f.label);
  if (SALES_INVOICE_HIDDEN_LABELS.has(nl)) return true;
  if (f.fieldtype !== 'Link' && SALES_INVOICE_NONLINK_HIDDEN_LABELS.has(nl)) return true;
  return false;
}

function isPurchaseInvoiceItemsTable(doctype, field) {
  if (doctype !== 'Purchase Invoice' || !field) return false;
  return field.fieldname === 'items' || normalizeLabelText(field.label) === 'items';
}

function isPurchaseInvoiceAdvancesTable(doctype, field) {
  if (doctype !== 'Purchase Invoice' || !field) return false;
  return (
    field.fieldname === 'advances' ||
    field.options === 'Purchase Invoice Advance' ||
    normalizeLabelText(field.label) === 'advances'
  );
}

const PURCHASE_INVOICE_HIDDEN_FIELDNAMES = new Set([
  'supplier_name',
  'company',
  'tax_id',
  'amended_from',
  'cost_center',
  'project',
  'last_scanned_warehouse',
  'set_warehouse',
  'set_from_warehouse',
  'rejected_warehouse',
  'is_old_subcontracting_flow',
  'supplier_warehouse',
  'total_net_weight',
  'base_total',
  'base_net_total',
  'net_total',
  'named_place',
  'other_charges_calculation',
  'pricing_rules',
  'in_words',
  'disable_rounded_total',
  'base_grand_total',
  'base_rounding_adjustment',
  'base_rounded_total',
  'base_in_words',
  'base_discount_amount',
  'additional_discount_account',
  'cash_bank_account',
  'paid_amount',
  'base_paid_amount',
  'mode_of_payment',
  'clearance_date',
  'write_off_account',
  'write_off_cost_center',
  'base_write_off_amount',
  'write_off_outstanding_amount_automatically',
  'is_on_hold',
  'release_date',
  'hold_comment',
  'unrealized_profit_loss_account',
  'against_expense_account',
  'language',
  'address_display',
  'contact_display',
  'contact_mobile',
  'contact_email',
  'shipping_address_display',
  'dispatch_address_display',
  'billing_address_display',
  'inter_company_invoice_reference',
  'represents_company',
  'per_received',
  'return_against',
  'update_billed_amount_in_purchase_order',
  'update_billed_amount_in_purchase_receipt',
]);

const PURCHASE_INVOICE_HIDDEN_LABELS = new Set([
  'supplier name',
  'company',
  'tax id',
  'amended from',
  'cost center',
  'project',
  'last scanned warehouse',
  'total net weight',
  'total (company currency)',
  'net total (company currency)',
  'net total',
  'named place',
  'tax breakup',
  'pricing rules',
  'in words',
  'disable rounded total',
  'totals (company currency)',
  'grand total (company currency)',
  'rounding adjustment (company currency)',
  'rounded total (company currency)',
  'in words (company currency)',
  'mobile no',
  'print language',
  'represents company',
  'unrealized profit / loss account',
]);

const PURCHASE_INVOICE_HIDDEN_SECTIONS = new Set([
  'totals (company currency)',
  'tax breakup',
  'pricing rules',
  'accounting dimensions',
  'hold invoice',
  'commission',
]);

function isPurchaseInvoiceFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (PURCHASE_INVOICE_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const nl = normalizeLabelText(f.label);
  if (PURCHASE_INVOICE_HIDDEN_LABELS.has(nl)) return true;
  return false;
}

const PAYMENT_ENTRY_HIDDEN_FIELDNAMES = new Set([
  'company',
  'cost_center',
  'project',
  'amended_from',
  'title',
  'custom_remarks',
  'contact_person',
  'contact_email',
  'party_balance',
  'paid_from_account_currency',
  'paid_from_account_type',
  'paid_from_account_balance',
  'paid_to_account_currency',
  'paid_to_account_type',
  'paid_to_account_balance',
  'source_exchange_rate',
  'target_exchange_rate',
  'base_total_taxes_and_charges',
  'total_taxes_and_charges',
]);

const PAYMENT_ENTRY_STATIC_HIDDEN_SECTIONS = new Set([
  'accounting dimensions',
  'subscription',
  'more information',
  'remarks',
]);

function isPaymentEntryFieldHidden(f, docState = {}, isNewDoc = false) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  if (PAYMENT_ENTRY_HIDDEN_FIELDNAMES.has(f.fieldname)) return true;
  const pType = docState.payment_type || 'Receive';
  if (f.fieldname === 'paid_from' && pType === 'Receive' && !docState.paid_from && !docState.party) {
    return true;
  }
  if (f.fieldname === 'paid_to' && pType === 'Pay' && !docState.paid_to) {
    return true;
  }
  if (
    f.fieldname === 'sales_taxes_and_charges_template' &&
    pType === 'Pay'
  ) {
    return true;
  }
  if (
    f.fieldname === 'purchase_taxes_and_charges_template' &&
    pType !== 'Pay'
  ) {
    return true;
  }
  const hasPartyOrAccounts =
    !isNewDoc ||
    Boolean(docState.party) ||
    (Boolean(docState.paid_from) && Boolean(docState.paid_to)) ||
    Boolean(Number(docState.paid_amount)) ||
    Boolean(Number(docState.received_amount));
  if (
    !hasPartyOrAccounts &&
    [
      'paid_amount',
      'received_amount',
      'base_paid_amount',
      'base_received_amount',
      'total_allocated_amount',
      'base_total_allocated_amount',
      'unallocated_amount',
      'difference_amount',
      'references',
      'get_outstanding_invoices',
      'get_outstanding_orders',
      'deductions',
      'reference_no',
      'reference_date',
      'clearance_date',
      'status',
      'remarks',
      'letter_head',
      'print_heading',
      'bank',
      'bank_account_no',
    ].includes(f.fieldname)
  ) {
    return true;
  }
  return false;
}

function isJournalEntryAccountsTable(doctype, field) {
  if (doctype !== 'Journal Entry' || !field) return false;
  return (
    field.fieldname === 'accounts' ||
    field.options === 'Journal Entry Account' ||
    normalizeLabelText(field.label) === 'accounting entries'
  );
}

const JOURNAL_ENTRY_HIDDEN_FIELDNAMES = new Set([
  'finance_book',
  'amended_from',
  'apply_tds',
  'tax_withholding_category',
  'stock_entry',
  'title',
  'write_off_based_on',
  'write_off_amount',
  'total_amount',
  'difference',
  'clearance_date',
  'remark',
  'user_remark',
  'total_amount_in_words',
  'language',
  'auto_repeat',
  'inter_company_journal_entry_reference',
  'reversal_of',
  'process_deferred_accounting',
  'is_system_generated',
  'voucher_type_note',
]);

const JOURNAL_ENTRY_HIDDEN_SECTIONS = new Set([
  'write off',
  'remarks',
]);

function isJournalEntryFieldHidden(f) {
  if (!f) return true;
  if (
    f.fieldtype === 'Tab Break' ||
    f.fieldtype === 'Section Break' ||
    f.fieldtype === 'Column Break'
  ) {
    return false;
  }
  return JOURNAL_ENTRY_HIDDEN_FIELDNAMES.has(f.fieldname);
}

function isPaymentScheduleTable(doctype, field) {
  if (!['Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice'].includes(doctype) || !field) return false;
  return (
    field.fieldname === 'payment_schedule' ||
    normalizeLabelText(field.label) === 'payment schedule'
  );
}

function getGridTableConfig(doctype, field) {
  if (isQuotationUploadTable(doctype, field)) {
    return { isGrid: true, hasUpload: true, hasMultiple: true };
  }
  if (
    isSalesOrderItemsTable(doctype, field) ||
    isDeliveryNoteItemsTable(doctype, field) ||
    isSalesInvoiceItemsTable(doctype, field) ||
    isPurchaseInvoiceItemsTable(doctype, field)
  ) {
    return { isGrid: true, hasUpload: true, hasMultiple: true };
  }
  if (isPaymentScheduleTable(doctype, field)) {
    return { isGrid: true, hasUpload: false, hasMultiple: false };
  }
  if (['Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Payment Entry', 'Sales Taxes and Charges Template', 'Purchase Taxes and Charges Template'].includes(doctype) && isSalesTaxesTable(doctype, field)) {
    return { isGrid: true, hasUpload: false, hasMultiple: false };
  }
  if (
    isSalesInvoiceAdvancesTable(doctype, field) ||
    isSalesInvoiceTimesheetsTable(doctype, field) ||
    isPurchaseInvoiceAdvancesTable(doctype, field) ||
    isJournalEntryAccountsTable(doctype, field)
  ) {
    return { isGrid: true, hasUpload: false, hasMultiple: false };
  }
  if (
    doctype === 'Bank Clearance' &&
    (field?.fieldname === 'payment_entries' || normalizeLabelText(field?.label) === 'payment entries')
  ) {
    return { isGrid: true, hasUpload: true, hasMultiple: false };
  }
  if (field?.isGridTable || (ITEMS_MODULE_DOCTYPES.has(doctype) && ITEMS_CHILD_TABLE_COLUMNS[field?.fieldname])) {
    return {
      isGrid: true,
      hasUpload: Boolean(field?.hasUpload),
      hasMultiple: Boolean(field?.hasMultiple),
      hasClearTable: Boolean(field?.hasClearTable),
    };
  }
  return { isGrid: false, hasUpload: false, hasMultiple: false, hasClearTable: false };
}

function isLineItemsTable(doctype, field) {
  return (
    isPriceScheduleTable(doctype, field) ||
    isSalesOrderItemsTable(doctype, field) ||
    isDeliveryNoteItemsTable(doctype, field) ||
    isSalesInvoiceItemsTable(doctype, field) ||
    isPurchaseInvoiceItemsTable(doctype, field) ||
    (doctype === 'Purchase Order' && field?.fieldname === 'items')
  );
}

function getDocCurrencyLabel(field, currency, lang, doctype = '') {
  const fn = field?.fieldname || '';
  const nl = normalizeLabelText(field?.label);
  const curr = currency || 'INR';
  if (fn === 'grand_total' || nl === 'grand total') {
    return `${translateErpLabel('Grand Total', lang)} (${curr})`;
  }
  if (fn === 'rounding_adjustment' || nl === 'rounding adjustment') {
    return `${translateErpLabel('Rounding Adjustment', lang)} (${curr})`;
  }
  if (fn === 'rounded_total' || nl === 'rounded total') {
    return `${translateErpLabel('Rounded Total', lang)} (${curr})`;
  }
  if (fn === 'rate' || nl === 'rate') {
    return `${translateErpLabel('Rate', lang)} (${curr})`;
  }
  if (fn === 'net_amount' || nl === 'net amount') {
    return `${translateErpLabel('Net Amount', lang)} (${curr})`;
  }
  if (fn === 'amount' || nl === 'amount' || fn === 'tax_amount') {
    return `${translateErpLabel('Amount', lang)} (${curr})`;
  }
  if (fn === 'total' || nl === 'total') {
    return `${translateErpLabel('Total', lang)} (${curr})`;
  }
  if (fn === 'total_taxes_and_charges' || nl === 'total taxes and charges') {
    return `${translateErpLabel('Total Taxes and Charges', lang)} (${curr})`;
  }
  if (
    fn === 'base_total_taxes_and_charges' ||
    nl === 'total taxes and charges (company currency)'
  ) {
    return `${translateErpLabel('Total Taxes and Charges (Company Currency)', lang)} (${curr})`;
  }
  if (fn === 'taxes_and_charges_added' || nl === 'taxes and charges added') {
    return `${translateErpLabel('Taxes and Charges Added', lang)} (${curr})`;
  }
  if (
    fn === 'base_taxes_and_charges_added' ||
    nl === 'taxes and charges added (company currency)'
  ) {
    return `${translateErpLabel('Taxes and Charges Added (Company Currency)', lang)} (${curr})`;
  }
  if (fn === 'taxes_and_charges_deducted' || nl === 'taxes and charges deducted') {
    return `${translateErpLabel('Taxes and Charges Deducted', lang)} (${curr})`;
  }
  if (
    fn === 'base_taxes_and_charges_deducted' ||
    nl === 'taxes and charges deducted (company currency)'
  ) {
    return `${translateErpLabel('Taxes and Charges Deducted (Company Currency)', lang)} (${curr})`;
  }
  if (fn === 'outstanding_amount' || nl === 'outstanding amount') {
    return `${translateErpLabel('Outstanding Amount', lang)} (${curr})`;
  }
  if (fn === 'discount_amount' || nl === 'additional discount amount') {
    return `${translateErpLabel('Additional Discount Amount', lang)} (${curr})`;
  }
  if (fn === 'write_off_amount' || nl === 'write off amount') {
    return `${translateErpLabel('Write Off Amount', lang)} (${curr})`;
  }
  if (doctype === 'Purchase Invoice') {
    if (fn === 'total_advance' || nl === 'total advance') {
      return `${translateErpLabel('Total Advance', lang)} (${curr})`;
    }
    if (fn === 'advance_amount' || nl === 'advance amount') {
      return `${translateErpLabel('Advance Amount', lang)} (${curr})`;
    }
    if (fn === 'allocated_amount' || nl === 'allocated amount') {
      return `${translateErpLabel('Allocated Amount', lang)} (${curr})`;
    }
  }
  if (fn === 'payment_amount' || nl === 'payment amount') {
    return `${translateErpLabel('Payment Amount', lang)} (${curr})`;
  }
  return translateErpLabel(field?.label || fn, lang);
}

export default function DocFormPage(props) {
  const { doctype: rawDoctype } = useParams();
  const decoded = decodeURIComponent(rawDoctype || '');
  if (!props?.isSingleMode && decoded === 'Data Import') {
    return <DataImportFormPage />;
  }
  if (props?.isSingleMode && decoded === 'Rename Tool') {
    return <RenameToolPage />;
  }
  return <DocFormPageInner {...props} />;
}

function DocFormPageInner({ isSingleMode = false }) {
  const { doctype: rawDoctype, name: rawName } = useParams();
  const doctype = decodeURIComponent(rawDoctype || '');
  const docName = isSingleMode ? doctype : decodeURIComponent(rawName || '');
  const isNew = !isSingleMode && docName === 'new';

  const { company } = useAuth();
  const defaultCompanyRef = useRef('');
  defaultCompanyRef.current = company?.name || '';
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [meta, setMeta] = useState(null);
  const [childMetas, setChildMetas] = useState({});
  const [doc, setDoc] = useState({});
  const [attachments, setAttachments] = useState([]);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showAllFields, setShowAllFields] = useState(true);
  const attachCameraRef = useRef(null);
  const attachFileRef = useRef(null);

  const [linkModal, setLinkModal] = useState({
    open: false,
    targetDoctype: '',
    label: '',
    onPick: null,
  });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [gridImportField, setGridImportField] = useState(null);
  const [addMultipleField, setAddMultipleField] = useState(null);
  const [rowEditor, setRowEditor] = useState(null); // { tableField, rowIdx }
  const [colConfigField, setColConfigField] = useState(null);
  const [selectedGridRows, setSelectedGridRows] = useState({});
  const [customGridCols, setCustomGridCols] = useState({});
  const [getItemsOpen, setGetItemsOpen] = useState(false);
  const [rfqToolsOpen, setRfqToolsOpen] = useState(false);
  const [poStatusOpen, setPoStatusOpen] = useState(false);
  const [poCreateOpen, setPoCreateOpen] = useState(false);
  const [rfqPreviewOpen, setRfqPreviewOpen] = useState(false);
  const [quickJeOpen, setQuickJeOpen] = useState(false);
  const [expandedCodeFields, setExpandedCodeFields] = useState({});
  const [revealedPasswords, setRevealedPasswords] = useState({});
  const [collapsedSections, setCollapsedSections] = useState({});
  const [letterHeadPreviewOpen, setLetterHeadPreviewOpen] = useState(false);
  const [codePreviewModal, setCodePreviewModal] = useState({ open: false, title: '', html: '' });
  const [openColorPickerField, setOpenColorPickerField] = useState('');
  const [inlineLinkState, setInlineLinkState] = useState({ fieldname: '', options: [] });
  const [roleViewOpen, setRoleViewOpen] = useState(false);
  const [roleActionOpen, setRoleActionOpen] = useState(false);
  const [singleMoreOpen, setSingleMoreOpen] = useState(false);
  const [accountCoverageOpen, setAccountCoverageOpen] = useState(false);
  const [gridPageMap, setGridPageMap] = useState({});
  const [bankClearanceMsg, setBankClearanceMsg] = useState('');
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [jumpModalOpen, setJumpModalOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailForm, setEmailForm] = useState({ recipients: '', subject: '', content: '' });
  const [sentEmails, setSentEmails] = useState([]);
  const [remindModalOpen, setRemindModalOpen] = useState(false);
  const [remindForm, setRemindForm] = useState({ remind_at: '', description: '' });
  const singleMoreRef = useRef(null);
  const [replicateModalOpen, setReplicateModalOpen] = useState(false);
  const [replicateRoleName, setReplicateRoleName] = useState('');
  const [replicatingRole, setReplicatingRole] = useState(false);
  const [roleLinksData, setRoleLinksData] = useState({
    loading: false,
    role_profiles: [],
    users: [],
    documents: [],
    reports: [],
    pages: [],
    workspaces: [],
  });

  useEffect(() => {
    if (doctype !== 'Role' || isNew || !doc.name) return undefined;
    let active = true;
    setRoleLinksData((prev) => ({ ...prev, loading: true }));
    Promise.all([
      listDocs('Has Role', {
        fields: ['parent', 'parenttype'],
        filters: [['role', '=', doc.name]],
        limit: 500,
      }).catch(() => []),
      getRolePermInfo(doc.name).catch(() => []),
    ])
      .then(([hasRoleRows, permDocs]) => {
        if (!active) return;
        const byType = { role_profiles: [], users: [], reports: [], pages: [], workspaces: [] };
        (hasRoleRows || []).forEach((r) => {
          if (!r?.parent) return;
          if (r.parenttype === 'Role Profile' && !byType.role_profiles.includes(r.parent)) byType.role_profiles.push(r.parent);
          else if (r.parenttype === 'User' && !byType.users.includes(r.parent)) byType.users.push(r.parent);
          else if (r.parenttype === 'Report' && !byType.reports.includes(r.parent)) byType.reports.push(r.parent);
          else if (r.parenttype === 'Page' && !byType.pages.includes(r.parent)) byType.pages.push(r.parent);
          else if (r.parenttype === 'Workspace' && !byType.workspaces.includes(r.parent)) byType.workspaces.push(r.parent);
        });
        setRoleLinksData({
          loading: false,
          role_profiles: byType.role_profiles,
          users: byType.users,
          documents: permDocs || [],
          reports: byType.reports,
          pages: byType.pages,
          workspaces: byType.workspaces,
        });
      })
      .catch(() => {
        if (active) setRoleLinksData((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [doctype, isNew, doc.name]);

  const handleReplicateRoleSubmit = async (e) => {
    e?.preventDefault();
    const targetName = replicateRoleName.trim();
    if (!targetName) return;
    setReplicatingRole(true);
    setError('');
    try {
      let createdName = targetName;
      if (!isNew && doc.name) {
        try {
          await apiRequest('/api/method/frappe.core.doctype.role.role.replicate_role', {
            method: 'POST',
            body: { role: doc.name, new_role_name: targetName },
          });
        } catch {
          const saved = await saveDoc(
            'Role',
            {
              doctype: 'Role',
              role_name: targetName,
              home_page: doc.home_page || '',
              restrict_to_domain: doc.restrict_to_domain || '',
              disabled: Number(doc.disabled) ? 1 : 0,
              is_custom: Number(doc.is_custom) ? 1 : 0,
              desk_access: doc.desk_access === undefined ? 1 : Number(doc.desk_access),
              two_factor_auth: Number(doc.two_factor_auth) ? 1 : 0,
            },
            { isNew: true }
          );
          createdName = saved?.name || targetName;
        }
      } else {
        const saved = await saveDoc(
          'Role',
          {
            doctype: 'Role',
            role_name: targetName,
            home_page: doc.home_page || '',
            restrict_to_domain: doc.restrict_to_domain || '',
            disabled: Number(doc.disabled) ? 1 : 0,
            is_custom: Number(doc.is_custom) ? 1 : 0,
            desk_access: doc.desk_access === undefined ? 1 : Number(doc.desk_access),
            two_factor_auth: Number(doc.two_factor_auth) ? 1 : 0,
          },
          { isNew: true }
        );
        createdName = saved?.name || targetName;
      }
      setReplicateModalOpen(false);
      navigate(`/doctype/Role/${encodeURIComponent(createdName)}`);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setReplicatingRole(false);
    }
  };

  const loadForm = useCallback(async () => {
    setLoading(true);
    setError('');
    setActiveTab(0);
    try {
      const { meta: dtMeta, childMetas: cMetas } = await getDocTypeMeta(doctype);
      setMeta(dtMeta);
      setChildMetas(cMetas || {});

      if (isNew) {
        const initial = { doctype };
        (dtMeta?.fields || []).forEach((f) => {
          if (f.default === 'Today') initial[f.fieldname] = getTodayIso();
          else if (f.default !== undefined && f.default !== null && f.default !== '') {
            initial[f.fieldname] = f.fieldtype === 'Check' ? Number(f.default) : f.default;
          }
          if (f.fieldname === 'company' && defaultCompanyRef.current && !initial.company) {
            initial.company = defaultCompanyRef.current;
          }
        });
        if (ITEMS_MODULE_DOCTYPES.has(doctype)) {
          Object.entries(getItemsModuleDefaults(doctype, getTodayIso())).forEach(([k, v]) => {
            if (initial[k] === undefined || initial[k] === null || initial[k] === '' || Array.isArray(v)) {
              initial[k] = v;
            }
          });
          if (doctype === 'Currency Exchange') {
            const compCurr = company?.default_currency || 'INR';
            initial.from_currency = initial.from_currency || compCurr;
            initial.to_currency = initial.to_currency || compCurr;
          }
          if (['Pricing Rule', 'POS Profile', 'Department', 'Authorization Rule', 'Email Account', 'Email Digest', 'Sales Taxes and Charges Template', 'Purchase Taxes and Charges Template', 'Item Tax Template', 'Tax Rule', 'Budget', 'Cost Center Allocation', 'Material Request', 'Request for Quotation', 'Purchase Order'].includes(doctype) && defaultCompanyRef.current && !initial.company) {
            initial.company = defaultCompanyRef.current;
          }
        }
        if (doctype === 'Payment Entry') {
          if (!initial.payment_type) initial.payment_type = 'Receive';
          if (!initial.party_type && initial.payment_type !== 'Internal Transfer') {
            initial.party_type = initial.payment_type === 'Pay' ? 'Supplier' : 'Customer';
          }
          if (!initial.posting_date) initial.posting_date = getTodayIso();
          if (!initial.naming_series) initial.naming_series = 'ACC-PAY-.YYYY.-';
        }
        if (doctype === 'Journal Entry') {
          if (!initial.voucher_type) initial.voucher_type = 'Journal Entry';
          if (!initial.naming_series) initial.naming_series = 'ACC-JV-.YYYY.-';
          if (!initial.posting_date) initial.posting_date = getTodayIso();
          if (!initial.is_opening) initial.is_opening = 'No';
          if (!initial.letter_head) initial.letter_head = 'Company Letterhead';
          if (initial.total_debit === undefined) initial.total_debit = 0;
          if (initial.total_credit === undefined) initial.total_credit = 0;
          if (!initial.company && defaultCompanyRef.current) {
            initial.company = defaultCompanyRef.current;
          }
          if (!Array.isArray(initial.accounts) || initial.accounts.length === 0) {
            initial.accounts = [
              {
                doctype: 'Journal Entry Account',
                account: '',
                party_type: '',
                party: '',
                debit_in_account_currency: 0,
                credit_in_account_currency: 0,
                debit: 0,
                credit: 0,
              },
            ];
          }
        }
        if (doctype === 'Tax Withholding Category') {
          if (!Array.isArray(initial.accounts) || initial.accounts.length === 0) {
            initial.accounts = [
              {
                doctype: 'Tax Withholding Account',
                company: defaultCompanyRef.current || '',
                account: '',
              },
            ];
          }
        }
        searchParams.forEach((val, key) => {
          if (key && val !== '') {
            const fm = (dtMeta?.fields || []).find((f) => f.fieldname === key);
            initial[key] =
              fm?.fieldtype === 'Check' && (val === '0' || val === '1')
                ? Number(val)
                : val;
          }
        });
        if (location.state?.prefill && typeof location.state.prefill === 'object') {
          Object.entries(location.state.prefill).forEach(([key, val]) => {
            if (key && val !== undefined && val !== null && val !== '') {
              initial[key] = val;
            }
          });
        }
        setDoc(initial);
        setAttachments([]);
      } else {
        const loaded = await getDoc(doctype, docName);
        if (doctype === 'Bank Clearance') {
          const now = new Date();
          const mStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
          const endDateObj = new Date(now.getFullYear(), now.getMonth() + 1, 0);
          const mEnd = `${endDateObj.getFullYear()}-${String(endDateObj.getMonth() + 1).padStart(2, '0')}-${String(endDateObj.getDate()).padStart(2, '0')}`;
          setDoc({
            ...(loaded || {}),
            doctype: 'Bank Clearance',
            name: 'Bank Clearance',
            from_date: loaded?.from_date || mStart,
            to_date: loaded?.to_date || mEnd,
            include_reconciled_entries: Number(loaded?.include_reconciled_entries || 0),
            include_pos_transactions: Number(loaded?.include_pos_transactions || 0),
            payment_entries: Array.isArray(loaded?.payment_entries) ? loaded.payment_entries : [],
          });
        } else if (doctype === 'Accounts Settings') {
          const defs = getItemsModuleDefaults('Accounts Settings');
          setDoc({
            ...defs,
            ...(loaded || {}),
            repost_allowed_types:
              Array.isArray(loaded?.repost_allowed_types) && loaded.repost_allowed_types.length > 0
                ? loaded.repost_allowed_types
                : defs.repost_allowed_types,
          });
        } else if (doctype === 'Subscription Settings') {
          setDoc({
            ...getItemsModuleDefaults('Subscription Settings'),
            ...(loaded || {}),
          });
        } else if (doctype === 'Currency Exchange Settings') {
          const defs = getItemsModuleDefaults('Currency Exchange Settings');
          setDoc({
            ...defs,
            ...(loaded || {}),
            req_params:
              Array.isArray(loaded?.req_params) && loaded.req_params.length > 0
                ? loaded.req_params
                : defs.req_params,
            result_key:
              Array.isArray(loaded?.result_key) && loaded.result_key.length > 0
                ? loaded.result_key
                : defs.result_key,
          });
        } else {
          setDoc(loaded || {});
        }
        if (!dtMeta?.issingle || ['System Settings', 'Global Defaults', 'Accounts Settings', 'Subscription Settings', 'Currency Exchange Settings'].includes(doctype)) {
          const targetName = dtMeta?.issingle ? doctype : docName;
          const [files, cmts] = await Promise.all([
            getDocAttachments(doctype, targetName).catch(() => []),
            listDocs('Comment', {
              fields: ['name', 'content', 'comment_by', 'creation'],
              filters: [
                ['reference_doctype', '=', doctype],
                ['reference_name', '=', targetName],
                ['comment_type', '=', 'Comment'],
              ],
              limit: 20,
            }).catch(() => []),
          ]);
          setAttachments(files);
          setComments(cmts);
        }
      }
    } catch (err) {
      setError(err?.message || `Failed to load ${doctype}`);
    } finally {
      setLoading(false);
    }
  }, [doctype, docName, isNew]);

  useEffect(() => {
    loadForm();
  }, [loadForm]);

  const isSingle = Boolean(meta?.issingle || isSingleMode);
  const isSubmitted = Number(doc?.docstatus) === 1;
  const isCancelled = Number(doc?.docstatus) === 2;

  const tabbedSections = useMemo(() => {
    const rawFields = (meta?.fields || []).filter((f) => {
      if (f.hidden) return false;
      if (doctype === 'Customer' && (f.fieldname === 'gender' || f.fieldname === 'loyalty_program_tier')) {
        return false;
      }
      if (doctype === 'Customer' && isNew) {
        const lowerLabel = String(f.label || '').trim().toLowerCase();
        if (
          f.fieldname === 'companies' ||
          lowerLabel === 'allowed to transact with' ||
          f.fieldname === 'customer_pos_id' ||
          lowerLabel === 'customer pos id'
        ) {
          return false;
        }
      }
      if (doctype === 'Quotation' && isQuotationFieldHidden(f)) {
        return false;
      }
      if (doctype === 'Sales Order' && isSalesOrderFieldHidden(f)) {
        return false;
      }
      if (doctype === 'Delivery Note' && isDeliveryNoteFieldHidden(f)) {
        return false;
      }
      if (doctype === 'Sales Invoice' && isSalesInvoiceFieldHidden(f)) {
        return false;
      }
      if (doctype === 'Purchase Invoice' && isPurchaseInvoiceFieldHidden(f)) {
        return false;
      }
      if (doctype === 'Payment Entry' && isPaymentEntryFieldHidden(f, doc, isNew)) {
        return false;
      }
      if (doctype === 'Journal Entry' && isJournalEntryFieldHidden(f)) {
        return false;
      }
      return true;
    });
    const tabs = [{ label: 'Details', sections: [{ label: '', fields: [] }] }];

    rawFields.forEach((f) => {
      if (f.fieldtype === 'Tab Break') {
        tabs.push({ label: f.label || `Tab ${tabs.length + 1}`, sections: [{ label: '', fields: [] }] });
        return;
      }
      const curTab = tabs[tabs.length - 1];
      if (f.fieldtype === 'Section Break') {
        curTab.sections.push({ label: f.label || '', fields: [] });
        return;
      }
      const allowGetAdvancesBtn =
        (doctype === 'Sales Invoice' &&
          (f.fieldname === 'get_advances' || normalizeLabelText(f.label) === 'get advances received')) ||
        (doctype === 'Purchase Invoice' &&
          (f.fieldname === 'get_advances' || normalizeLabelText(f.label) === 'get advances paid'));
      if (SKIP_FIELDTYPES.has(f.fieldtype) && !allowGetAdvancesBtn) return;

      const hasVal =
        doc[f.fieldname] !== undefined && doc[f.fieldname] !== null && doc[f.fieldname] !== '';
      const include =
        showAllFields ||
        isSingle ||
        f.reqd ||
        f.in_list_view ||
        f.fieldtype === 'Table' ||
        hasVal ||
        ['naming_series', 'title', 'company', 'posting_date', 'transaction_date', 'status'].includes(
          f.fieldname
        );

      if (include) {
        curTab.sections[curTab.sections.length - 1].fields.push(f);
      }
    });

    const nonEmptyTabs = tabs
      .filter(
        (tb) =>
          !(
            doctype === 'Customer' &&
            isNew &&
            String(tb.label || '').trim().toLowerCase() === 'address & contact'
          ) &&
          !(
            doctype === 'Sales Order' &&
            normalizeLabelText(tb.label) === 'address & contact'
          )
      )
      .map((tb) => ({
        ...tb,
        sections: tb.sections.filter((sec) => {
          if (
            doctype === 'Customer' &&
            isNew &&
            String(sec.label || '').trim().toLowerCase() === 'references'
          ) {
            return false;
          }
          if (
            doctype === 'Quotation' &&
            QUOTATION_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          if (
            doctype === 'Sales Order' &&
            SALES_ORDER_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          if (
            doctype === 'Delivery Note' &&
            DELIVERY_NOTE_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          if (
            doctype === 'Sales Invoice' &&
            SALES_INVOICE_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          if (
            doctype === 'Purchase Invoice' &&
            PURCHASE_INVOICE_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          if (doctype === 'Payment Entry') {
            const sl = normalizeLabelText(sec.label);
            if (PAYMENT_ENTRY_STATIC_HIDDEN_SECTIONS.has(sl)) return false;
            if ((doc.payment_type || 'Receive') === 'Internal Transfer' && sl === 'payment from / to') {
              return false;
            }
          }
          if (
            doctype === 'Journal Entry' &&
            JOURNAL_ENTRY_HIDDEN_SECTIONS.has(normalizeLabelText(sec.label))
          ) {
            return false;
          }
          return sec.fields.length > 0;
        }),
      }))
      .filter((tb) => tb.sections.length > 0);

    if (ITEMS_MODULE_DOCTYPES.has(doctype)) {
      return buildItemsModuleTabs(doctype, meta, nonEmptyTabs, isNew);
    }

    return nonEmptyTabs.length > 0 ? nonEmptyTabs : [{ label: 'Details', sections: [] }];
  }, [meta, doc, showAllFields, isSingle, doctype, isNew]);

  const visibleTabs = useMemo(
    () =>
      tabbedSections.filter((tb) => {
        if (tb.showTabWhenCheckedField && !Number(doc[tb.showTabWhenCheckedField])) {
          return false;
        }
        if (tb.showTabWhenSaved && isNew) {
          return false;
        }
        if (Array.isArray(tb.showTabWhenNewOrAnyFieldSet) && !isNew && Number(doc.docstatus) > 0) {
          const anySet = tb.showTabWhenNewOrAnyFieldSet.some((fn) => String(doc[fn] ?? '').trim());
          if (!anySet) return false;
        }
        return true;
      }),
    [tabbedSections, doc, isNew]
  );

  const safeActiveTab = activeTab < visibleTabs.length ? activeTab : 0;
  const currentTabObj = visibleTabs[safeActiveTab] || visibleTabs[0] || tabbedSections[0];

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || !doc.name) return;
    setSaving(true);
    setError('');
    try {
      await saveDoc(
        'Comment',
        {
          comment_type: 'Comment',
          reference_doctype: doctype,
          reference_name: doc.name,
          content: commentText.trim(),
        },
        { isNew: true }
      );
      setCommentText('');
      const cmts = await listDocs('Comment', {
        fields: ['name', 'content', 'comment_by', 'creation'],
        filters: [
          ['reference_doctype', '=', doctype],
          ['reference_name', '=', doc.name],
          ['comment_type', '=', 'Comment'],
        ],
        limit: 20,
      }).catch(() => []);
      setComments(cmts);
    } catch (err) {
      setError(err?.message || 'Unable to add comment');
    } finally {
      setSaving(false);
    }
  };

  const setField = (fieldname, value) => {
    setDoc((prev) => {
      if (['Print Settings', 'System Settings', 'Global Defaults', 'Financial Report Template', 'Accounts Settings', 'Subscription Settings', 'Currency Exchange Settings'].includes(doctype)) {
        setUndoStack((u) => [...u.slice(-24), prev]);
        setRedoStack([]);
      }
      if (doctype === 'Currency Exchange Settings' && fieldname === 'service_provider') {
        if (value === 'frankfurter.dev - v2') {
          return {
            ...prev,
            service_provider: value,
            api_endpoint: 'https://api.frankfurter.dev/v2/rate/{from_currency}/{to_currency}',
            req_params: [{ doctype: 'Currency Exchange Settings Details', key: 'date', value: '{transaction_date}' }],
            result_key: [{ doctype: 'Currency Exchange Settings Result', key: 'rate' }],
          };
        }
        if (value === 'frankfurter.dev') {
          return {
            ...prev,
            service_provider: value,
            api_endpoint: 'https://api.frankfurter.dev/v1/{transaction_date}',
            req_params: [
              { doctype: 'Currency Exchange Settings Details', key: 'base', value: '{from_currency}' },
              { doctype: 'Currency Exchange Settings Details', key: 'symbols', value: '{to_currency}' },
            ],
            result_key: [
              { doctype: 'Currency Exchange Settings Result', key: 'rates' },
              { doctype: 'Currency Exchange Settings Result', key: '{to_currency}' },
            ],
          };
        }
        if (value === 'exchangerate.host') {
          return {
            ...prev,
            service_provider: value,
            api_endpoint: 'https://api.exchangerate.host/convert',
            req_params: [
              { doctype: 'Currency Exchange Settings Details', key: 'from', value: '{from_currency}' },
              { doctype: 'Currency Exchange Settings Details', key: 'to', value: '{to_currency}' },
              { doctype: 'Currency Exchange Settings Details', key: 'date', value: '{transaction_date}' },
            ],
            result_key: [{ doctype: 'Currency Exchange Settings Result', key: 'result' }],
          };
        }
      }
      if (doctype === 'Material Request' && fieldname === 'set_warehouse') {
        const nextRows = Array.isArray(prev.items)
          ? prev.items.map((row) => ({ ...row, warehouse: value || '' }))
          : prev.items;
        return { ...prev, [fieldname]: value, items: nextRows };
      }
      if (doctype === 'Purchase Order') {
        let next = { ...prev, [fieldname]: value };
        if (fieldname === 'set_warehouse' && Array.isArray(prev.items)) {
          next.items = prev.items.map((row) => ({ ...row, warehouse: value || '' }));
        } else if (fieldname === 'schedule_date' && Array.isArray(prev.items)) {
          next.items = prev.items.map((row) =>
            !row.schedule_date ? { ...row, schedule_date: value || '' } : row
          );
        } else if (fieldname === 'currency' && value === compCurrency) {
          next.conversion_rate = 1;
        }
        if (
          [
            'conversion_rate',
            'currency',
            'disable_rounded_total',
            'apply_discount_on',
            'additional_discount_percentage',
            'discount_amount',
            'base_discount_amount',
          ].includes(fieldname)
        ) {
          return computePurchaseOrderTotals(next, fieldname);
        }
        return next;
      }
      if (doctype === 'Accounting Dimension' && fieldname === 'document_type') {
        const nextDefaults = Array.isArray(prev.dimension_defaults)
          ? prev.dimension_defaults.map((row) => ({ ...row, reference_document: value || '' }))
          : prev.dimension_defaults;
        const shouldAutoLabel = !prev.label || prev.label === prev.document_type;
        return {
          ...prev,
          [fieldname]: value,
          ...(shouldAutoLabel ? { label: value || '' } : {}),
          dimension_defaults: nextDefaults,
        };
      }
      return { ...prev, [fieldname]: value };
    });
    if (doctype === 'Purchase Order' && fieldname === 'taxes_and_charges') {
      const tplName = String(value || '').trim();
      if (!tplName) {
        setDoc((prev) => computePurchaseOrderTotals({ ...prev, taxes: [] }));
        return;
      }
      getDoc('Purchase Taxes and Charges Template', tplName)
        .then((tpl) => {
          const tplTaxes = Array.isArray(tpl?.taxes) ? tpl.taxes : [];
          const mappedTaxes = tplTaxes.map((tRow) => ({
            doctype: 'Purchase Taxes and Charges',
            charge_type: tRow.charge_type || 'On Net Total',
            account_head: tRow.account_head || '',
            description: tRow.description || '',
            rate: Number(tRow.rate) || 0,
            tax_amount: Number(tRow.tax_amount) || 0,
            total: 0,
          }));
          setDoc((prev) => computePurchaseOrderTotals({ ...prev, taxes: mappedTaxes }));
        })
        .catch(() => {});
    }
  };

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setDoc((curr) => {
        setRedoStack((r) => [...r.slice(-24), curr]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setDoc((curr) => {
        setUndoStack((u) => [...u.slice(-24), curr]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    if (!singleMoreOpen) return undefined;
    const onOutside = (e) => {
      if (singleMoreRef.current && !singleMoreRef.current.contains(e.target)) {
        setSingleMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [singleMoreOpen]);

  useEffect(() => {
    if (!['Print Settings', 'System Settings', 'Global Defaults', 'Financial Report Template', 'Accounts Settings', 'Subscription Settings', 'Currency Exchange Settings'].includes(doctype)) return undefined;
    const onKey = (e) => {
      const tag = String(e.target?.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setEmailForm((p) => ({ ...p, subject: p.subject || doc.name || doctype }));
        setEmailModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setJumpQuery('');
        setJumpModalOpen(true);
      } else if (!inInput && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setRemindModalOpen(true);
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doctype, doc.name, handleUndo, handleRedo]);

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const saved = await saveDoc(doctype, doc, { isNew, isSingle });
      setDoc(saved);
      setSuccess(isSingle ? `${translateErpLabel(doctype, i18n.language)} — ${t('mySettings.savedMsg')}` : `${t('common.save')}: ${saved.name}`);
      if (isNew && saved?.name) {
        navigate(`/doctype/${encodeURIComponent(doctype)}/${encodeURIComponent(saved.name)}`, {
          replace: true,
        });
      }
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const saved = isNew || !doc.name ? await saveDoc(doctype, doc, { isNew: true }) : await saveDoc(doctype, doc, { isNew: false });
      const submitted = await submitDoc(saved);
      setDoc(submitted);
      setSuccess(`${t('common.submit')}: ${submitted.name}`);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm(`${t('common.cancel')} ${translateErpLabel(doctype, i18n.language)} ${doc.name}?`)) return;
    setError('');
    setSaving(true);
    try {
      await cancelDoc(doctype, doc.name);
      await loadForm();
      setSuccess(`${t('common.cancel')}: ${doc.name}`);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`${t('common.delete')} ${translateErpLabel(doctype, i18n.language)} ${doc.name}?`)) return;
    setError('');
    setSaving(true);
    try {
      await deleteDoc(doctype, doc.name);
      navigate(`/doctype/${encodeURIComponent(doctype)}`, { replace: true });
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleAttachFile = async (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (!selectedFiles.length || !doc.name) return;
    setSaving(true);
    setError('');
    try {
      for (const file of selectedFiles) {
        const prepared =
          file.type.startsWith('image/') || isImageUrl(file.name)
            ? await compressImageFile(file)
            : file;
        await uploadDocFile(doctype, doc.name, prepared, false);
      }
      const files = await getDocAttachments(doctype, doc.name);
      setAttachments(files);
      setSuccess(t('parts.uploadSuccess'));
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveAttachment = async (file) => {
    if (!doc.name) return;
    setSaving(true);
    setError('');
    try {
      await deleteDocAttachment(doctype, doc.name, file);
      setAttachments((prev) =>
        prev.filter((f) => !(f.name === file.name && f.file_url === file.file_url))
      );
      setSuccess(t('parts.photoRemoved'));
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const docCurrency = doc.currency || company?.default_currency || 'INR';
  const currSymbol =
    docCurrency === 'INR'
      ? '₹'
      : docCurrency === 'USD'
      ? '$'
      : docCurrency === 'EUR'
      ? '€'
      : `${docCurrency} `;
  const compCurrency = company?.default_currency || 'INR';
  const compCurrSymbol =
    compCurrency === 'INR'
      ? '₹'
      : compCurrency === 'USD'
      ? '$'
      : compCurrency === 'EUR'
      ? '€'
      : `${compCurrency} `;

  const computePurchaseOrderTotals = (docState, discountSource = null) => {
    const exchangeRate = Number(docState.conversion_rate) || 1;
    const rawItems = Array.isArray(docState.items) ? docState.items : [];
    const nextItems = rawItems.map((row) => {
      const qty = Number(row.qty) || 0;
      const rate = Number(row.rate) || 0;
      const amt = Number((qty * rate).toFixed(2));
      return { ...row, amount: amt };
    });
    const totalQty = Number(nextItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0).toFixed(3));
    const total = Number(nextItems.reduce((sum, r) => sum + (Number(r.amount) || 0), 0).toFixed(2));

    const applyOn = docState.apply_discount_on || 'Grand Total';
    const pct = Number(docState.additional_discount_percentage) || 0;
    let discAmt = Number(docState.discount_amount) || 0;
    if (discountSource === 'base_discount_amount') {
      discAmt = Number(((Number(docState.base_discount_amount) || 0) / exchangeRate).toFixed(2));
    }

    let netTotal = total;
    if (applyOn === 'Net Total') {
      if (
        discountSource === 'additional_discount_percentage' ||
        ((!discountSource || discountSource === 'apply_discount_on') && pct > 0)
      ) {
        discAmt = Number(((total * pct) / 100).toFixed(2));
      }
      netTotal = Number(Math.max(0, total - discAmt).toFixed(2));
    }

    const rawTaxes = Array.isArray(docState.taxes) ? docState.taxes : [];
    let prevTaxAmt = 0;
    let runningTotal = netTotal;
    const nextTaxes = rawTaxes.map((tRow) => {
      const ctype = tRow.charge_type || 'On Net Total';
      const tRate = Number(tRow.rate) || 0;
      let tAmt = 0;
      if (ctype === 'Actual') {
        tAmt = Number(tRow.tax_amount) || 0;
      } else if (ctype === 'On Previous Row Amount') {
        tAmt = Number(((prevTaxAmt * tRate) / 100).toFixed(2));
      } else if (ctype === 'On Previous Row Total') {
        tAmt = Number(((runningTotal * tRate) / 100).toFixed(2));
      } else {
        tAmt = Number(((netTotal * tRate) / 100).toFixed(2));
      }
      prevTaxAmt = tAmt;
      runningTotal = Number((runningTotal + tAmt).toFixed(2));
      return {
        ...tRow,
        net_amount: netTotal,
        tax_amount: tAmt,
        total: runningTotal,
      };
    });
    const taxesTotal = Number(nextTaxes.reduce((sum, r) => sum + (Number(r.tax_amount) || 0), 0).toFixed(2));

    let grandTotal = 0;
    if (applyOn === 'Grand Total') {
      const preDiscGrand = Number((netTotal + taxesTotal).toFixed(2));
      if (
        discountSource === 'additional_discount_percentage' ||
        ((!discountSource || discountSource === 'apply_discount_on') && pct > 0)
      ) {
        discAmt = Number(((preDiscGrand * pct) / 100).toFixed(2));
      }
      grandTotal = Number(Math.max(0, preDiscGrand - discAmt).toFixed(2));
    } else {
      grandTotal = Number(Math.max(0, netTotal + taxesTotal).toFixed(2));
    }

    const disableRound = Boolean(Number(docState.disable_rounded_total));
    const roundedTotal = disableRound ? grandTotal : Math.round(grandTotal);
    const roundingAdj = Number((roundedTotal - grandTotal).toFixed(2));

    const baseTotal = Number((total * exchangeRate).toFixed(2));
    const baseNetTotal = Number((netTotal * exchangeRate).toFixed(2));
    const baseDiscountAmount = Number((discAmt * exchangeRate).toFixed(2));
    const baseGrandTotal = Number((grandTotal * exchangeRate).toFixed(2));
    const baseRoundedTotal = disableRound ? baseGrandTotal : Math.round(baseGrandTotal);
    const baseRoundingAdj = Number((baseRoundedTotal - baseGrandTotal).toFixed(2));

    return {
      ...docState,
      items: nextItems,
      taxes: nextTaxes,
      total_qty: totalQty,
      total,
      net_total: netTotal,
      total_taxes_and_charges: taxesTotal,
      base_total_taxes_and_charges: Number((taxesTotal * exchangeRate).toFixed(2)),
      discount_amount: discAmt,
      base_discount_amount: baseDiscountAmount,
      grand_total: grandTotal,
      rounding_adjustment: roundingAdj,
      rounded_total: roundedTotal,
      base_total: baseTotal,
      base_net_total: baseNetTotal,
      base_grand_total: baseGrandTotal,
      base_rounding_adjustment: baseRoundingAdj,
      base_rounded_total: baseRoundedTotal,
    };
  };

  const withSalesDocTotals = (prevDoc, itemsFieldname, nextItems) => {
    if (doctype === 'Purchase Order' && (itemsFieldname === 'items' || itemsFieldname === 'taxes')) {
      return computePurchaseOrderTotals({ ...prevDoc, [itemsFieldname]: nextItems });
    }
    if (doctype === 'Journal Entry' && itemsFieldname === 'accounts') {
      const totalDebit = (nextItems || []).reduce(
        (sum, r) => sum + (Number(r.debit_in_account_currency ?? r.debit) || 0),
        0
      );
      const totalCredit = (nextItems || []).reduce(
        (sum, r) => sum + (Number(r.credit_in_account_currency ?? r.credit) || 0),
        0
      );
      return {
        ...prevDoc,
        [itemsFieldname]: nextItems,
        total_debit: Number(totalDebit.toFixed(2)),
        total_credit: Number(totalCredit.toFixed(2)),
        total_amount: Number(Math.max(totalDebit, totalCredit).toFixed(2)),
      };
    }
    if (doctype === 'Holiday List' && itemsFieldname === 'holidays') {
      return {
        ...prevDoc,
        [itemsFieldname]: nextItems,
        total_holidays: (nextItems || []).length,
      };
    }
    if (
      !['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice'].includes(doctype) ||
      itemsFieldname !== 'items'
    ) {
      return { ...prevDoc, [itemsFieldname]: nextItems };
    }
    const totalQty = (nextItems || []).reduce((sum, row) => sum + (Number(row.qty) || 0), 0);
    const itemsTotal = (nextItems || []).reduce((sum, row) => {
      const qty = Number(row.qty) || 0;
      const rate = Number(row.rate) || 0;
      const amt = row.amount !== undefined && row.amount !== '' ? Number(row.amount) || 0 : qty * rate;
      return sum + amt;
    }, 0);
    const taxesTotal = (Array.isArray(prevDoc.taxes) ? prevDoc.taxes : []).reduce(
      (sum, row) => sum + (Number(row.tax_amount) || 0),
      0
    );
    const grandTotal = Number((itemsTotal + taxesTotal).toFixed(2));
    const roundedTotal = prevDoc.disable_rounded_total ? grandTotal : Math.round(grandTotal);
    const roundingAdj = Number((roundedTotal - grandTotal).toFixed(2));
    return {
      ...prevDoc,
      [itemsFieldname]: nextItems,
      total_qty: Number(totalQty.toFixed(3)),
      total: Number(itemsTotal.toFixed(2)),
      total_taxes_and_charges: Number(taxesTotal.toFixed(2)),
      base_total_taxes_and_charges: Number(taxesTotal.toFixed(2)),
      grand_total: grandTotal,
      rounding_adjustment: roundingAdj,
      rounded_total: roundedTotal,
      ...(doctype === 'Purchase Invoice'
        ? {
            outstanding_amount: Number(
              Math.max(0, roundedTotal - (Number(prevDoc.total_advance) || 0)).toFixed(2)
            ),
          }
        : {}),
    };
  };

  const addChildRow = (tableField) => {
    const existing = Array.isArray(doc[tableField.fieldname]) ? doc[tableField.fieldname] : [];
    const blankRow = { doctype: tableField.options };
    if (isLineItemsTable(doctype, tableField)) {
      blankRow.qty = 0;
      blankRow.rate = 0;
      blankRow.amount = 0;
      if (doctype === 'Sales Order' && doc.delivery_date) {
        blankRow.delivery_date = doc.delivery_date;
      }
    }
    if (doctype === 'Incoming Call Settings' && tableField.fieldname === 'call_handling_schedule') {
      blankRow.day_of_week = 'Monday';
      blankRow.from_time = '09:00:00';
      blankRow.to_time = '17:00:00';
    }
    if (doctype === 'Accounting Dimension' && tableField.fieldname === 'dimension_defaults') {
      blankRow.reference_document = doc.document_type || '';
      if (defaultCompanyRef.current) blankRow.company = defaultCompanyRef.current;
      blankRow.mandatory_for_bs = 0;
      blankRow.mandatory_for_pl = 0;
    }
    if (doctype === 'Payment Terms Template' && tableField.fieldname === 'terms') {
      blankRow.payment_term = '';
      blankRow.description = '';
      blankRow.invoice_portion = 0;
      blankRow.due_date_based_on = 'Day(s) after invoice date';
      blankRow.credit_days = 0;
    }
    if (doctype === 'Material Request' && tableField.fieldname === 'items') {
      blankRow.schedule_date = doc.schedule_date || '';
      blankRow.qty = 0;
      blankRow.warehouse = doc.set_warehouse || '';
      blankRow.uom = '';
    }
    if (doctype === 'Purchase Order') {
      if (tableField.fieldname === 'items') {
        blankRow.item_code = '';
        blankRow.schedule_date = doc.schedule_date || getTodayIso();
        blankRow.qty = 0;
        blankRow.uom = '';
        blankRow.rate = 0;
        blankRow.amount = 0;
        blankRow.warehouse = doc.set_warehouse || '';
      } else if (tableField.fieldname === 'taxes') {
        blankRow.charge_type = 'On Net Total';
        blankRow.account_head = '';
        blankRow.rate = 0;
        blankRow.net_amount = 0;
        blankRow.tax_amount = 0;
        blankRow.total = 0;
      }
    }
    if (doctype === 'Request for Quotation') {
      if (tableField.fieldname === 'suppliers') {
        blankRow.supplier = '';
        blankRow.contact = '';
        blankRow.email_id = '';
        blankRow.send_email = 1;
      } else if (tableField.fieldname === 'items') {
        blankRow.item_code = '';
        blankRow.schedule_date = doc.schedule_date || getTodayIso();
        blankRow.qty = 0;
        blankRow.uom = '';
        blankRow.warehouse = '';
      }
    }
    setDoc((prev) => withSalesDocTotals(prev, tableField.fieldname, [...existing, blankRow]));
  };

  const addMultipleChildRows = (tableField, rowsToAdd) => {
    if (!Array.isArray(rowsToAdd) || rowsToAdd.length === 0) return;
    setDoc((prev) => {
      const existing = Array.isArray(prev[tableField.fieldname]) ? prev[tableField.fieldname] : [];
      const prepared = rowsToAdd.map((r) => {
        const isLine = isLineItemsTable(doctype, tableField);
        const qty = r.qty !== undefined ? Number(r.qty) || 0 : isLine ? 1 : r.qty;
        const rate = r.rate !== undefined ? Number(r.rate) || 0 : 0;
        return {
          doctype: tableField.options,
          ...r,
          ...(isLine
            ? {
                qty,
                rate,
                amount: r.amount !== undefined ? Number(r.amount) || 0 : Number((qty * rate).toFixed(2)),
                ...(doctype === 'Sales Order' && !r.delivery_date && prev.delivery_date
                  ? { delivery_date: prev.delivery_date }
                  : {}),
              }
            : doctype === 'Material Request' && tableField.fieldname === 'items'
            ? {
                qty: r.qty !== undefined ? Number(r.qty) || 0 : 1,
                schedule_date: r.schedule_date || prev.schedule_date || getTodayIso(),
                warehouse: r.warehouse || prev.set_warehouse || '',
                uom: r.uom || r.stock_uom || 'Nos',
              }
            : doctype === 'Request for Quotation' && tableField.fieldname === 'items'
            ? {
                qty: r.qty !== undefined ? Number(r.qty) || 0 : 1,
                schedule_date: r.schedule_date || prev.schedule_date || getTodayIso(),
                uom: r.uom || r.stock_uom || 'Nos',
                warehouse: r.warehouse || '',
              }
            : doctype === 'Purchase Order' && tableField.fieldname === 'items'
            ? {
                qty: r.qty !== undefined ? Number(r.qty) || 0 : 1,
                rate: r.rate !== undefined ? Number(r.rate) || 0 : 0,
                amount:
                  r.amount !== undefined
                    ? Number(r.amount) || 0
                    : Number(((Number(r.qty) || 1) * (Number(r.rate) || 0)).toFixed(2)),
                schedule_date: r.schedule_date || prev.schedule_date || getTodayIso(),
                uom: r.uom || r.stock_uom || 'Nos',
                warehouse: r.warehouse || prev.set_warehouse || '',
              }
            : {}),
        };
      });
      return withSalesDocTotals(prev, tableField.fieldname, [...existing, ...prepared]);
    });
  };

  const handleBankClearanceGetEntries = async () => {
    setError('');
    setSuccess('');
    if (!String(doc.account || '').trim()) {
      setBankClearanceMsg(t('bankClearanceModule.accountMandatoryMsg'));
      return;
    }
    if (!doc.from_date || !doc.to_date) {
      setBankClearanceMsg(t('bankClearanceModule.datesMandatoryMsg'));
      return;
    }
    setSaving(true);
    try {
      const payloadDoc = {
        doctype: 'Bank Clearance',
        name: 'Bank Clearance',
        account: doc.account,
        account_currency: doc.account_currency || 'INR',
        from_date: doc.from_date,
        to_date: doc.to_date,
        bank_account: doc.bank_account || '',
        include_reconciled_entries: Number(doc.include_reconciled_entries || 0),
        include_pos_transactions: Number(doc.include_pos_transactions || 0),
        payment_entries: Array.isArray(doc.payment_entries) ? doc.payment_entries : [],
      };
      const res = await apiRequest('/api/method/run_doc_method', {
        method: 'POST',
        body: {
          docs: payloadDoc,
          method: 'get_payment_entries',
        },
      });
      const nextDoc = res?.docs?.[0];
      if (nextDoc) {
        setDoc((prev) => ({
          ...prev,
          payment_entries: Array.isArray(nextDoc.payment_entries) ? nextDoc.payment_entries : [],
        }));
      }
    } catch (err) {
      if (err?.message) {
        setBankClearanceMsg(err.message);
      } else {
        setError(t('common.loadError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBankClearanceUpdateDates = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const payloadDoc = {
        doctype: 'Bank Clearance',
        name: 'Bank Clearance',
        ...doc,
      };
      await apiRequest('/api/method/run_doc_method', {
        method: 'POST',
        body: {
          docs: payloadDoc,
          method: 'update_clearance_date',
        },
      });
      setSuccess(t('bankClearanceModule.clearanceUpdatedMsg'));
      await handleBankClearanceGetEntries();
    } catch (err) {
      setBankClearanceMsg(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const applyImportedGridRows = (tableField, importedRows, importType) => {
    if (!Array.isArray(importedRows) || importedRows.length === 0) return;
    setDoc((prev) => {
      const existing = Array.isArray(prev[tableField.fieldname]) ? [...prev[tableField.fieldname]] : [];
      let nextRows;
      if (importType === 'Update Existing Records') {
        nextRows = [...existing];
        importedRows.forEach((imp) => {
          const matchIdx = imp.name
            ? nextRows.findIndex((r) => r.name && r.name === imp.name)
            : -1;
          if (matchIdx !== -1) {
            nextRows[matchIdx] = { ...nextRows[matchIdx], ...imp };
          } else {
            nextRows.push({ doctype: tableField.options, ...imp });
          }
        });
      } else {
        const prepared = importedRows.map((imp) => {
          const copy = { doctype: tableField.options, ...imp };
          if (isLineItemsTable(doctype, tableField)) {
            const q = Number(copy.qty) || 0;
            const rt = Number(copy.rate) || 0;
            if (copy.amount === undefined) copy.amount = Number((q * rt).toFixed(2));
          }
          return copy;
        });
        nextRows = [...existing, ...prepared];
      }
      return withSalesDocTotals(prev, tableField.fieldname, nextRows);
    });
    setSuccess(t('gridImport.rowsImported', { count: importedRows.length }));
  };

  const updateChildCell = (tableFieldname, rowIdx, cellName, val) => {
    setDoc((prev) => {
      const rows = Array.isArray(prev[tableFieldname]) ? [...prev[tableFieldname]] : [];
      const updated = { ...rows[rowIdx], [cellName]: val };
      if (
        ['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Purchase Order'].includes(doctype) &&
        tableFieldname === 'items' &&
        (cellName === 'qty' || cellName === 'rate')
      ) {
        const q = Number(cellName === 'qty' ? val : updated.qty) || 0;
        const r = Number(cellName === 'rate' ? val : updated.rate) || 0;
        updated.amount = Number((q * r).toFixed(2));
      }
      rows[rowIdx] = updated;
      return withSalesDocTotals(prev, tableFieldname, rows);
    });
    if (
      doctype === 'Purchase Order' &&
      tableFieldname === 'items' &&
      cellName === 'item_code' &&
      String(val || '').trim()
    ) {
      const code = String(val).trim();
      getDoc('Item', code)
        .then((it) => {
          if (!it) return;
          setDoc((prev) => {
            const rows = Array.isArray(prev.items) ? [...prev.items] : [];
            if (!rows[rowIdx] || rows[rowIdx].item_code !== code) return prev;
            const cur = rows[rowIdx];
            const nextQty = Number(cur.qty) > 0 ? Number(cur.qty) : 1;
            const nextRate =
              Number(cur.rate) > 0
                ? Number(cur.rate)
                : Number(it.last_purchase_rate || it.valuation_rate || it.standard_rate || 0) || 0;
            rows[rowIdx] = {
              ...cur,
              item_name: it.item_name || cur.item_name || code,
              uom: cur.uom || it.purchase_uom || it.stock_uom || 'Nos',
              schedule_date: cur.schedule_date || prev.schedule_date || getTodayIso(),
              warehouse: cur.warehouse || prev.set_warehouse || '',
              qty: nextQty,
              rate: nextRate,
              amount: Number((nextQty * nextRate).toFixed(2)),
            };
            return computePurchaseOrderTotals({ ...prev, items: rows });
          });
        })
        .catch(() => {});
    }
    if (
      doctype === 'Payment Terms Template' &&
      tableFieldname === 'terms' &&
      cellName === 'payment_term' &&
      String(val || '').trim()
    ) {
      getDoc('Payment Term', String(val).trim())
        .then((pt) => {
          if (!pt) return;
          setDoc((prev) => {
            const rows = Array.isArray(prev[tableFieldname]) ? [...prev[tableFieldname]] : [];
            if (!rows[rowIdx] || rows[rowIdx].payment_term !== val) return prev;
            rows[rowIdx] = {
              ...rows[rowIdx],
              description: pt.description ?? rows[rowIdx].description ?? '',
              invoice_portion: pt.invoice_portion ?? rows[rowIdx].invoice_portion ?? 0,
              due_date_based_on: pt.due_date_based_on || rows[rowIdx].due_date_based_on || 'Day(s) after invoice date',
              credit_days: pt.credit_days ?? rows[rowIdx].credit_days ?? 0,
              credit_months: pt.credit_months ?? rows[rowIdx].credit_months ?? 0,
              mode_of_payment: pt.mode_of_payment ?? rows[rowIdx].mode_of_payment ?? '',
            };
            return { ...prev, [tableFieldname]: rows };
          });
        })
        .catch(() => {});
    }
  };

  const removeChildRow = (tableFieldname, rowIdx) => {
    setDoc((prev) => {
      const rows = Array.isArray(prev[tableFieldname]) ? prev[tableFieldname] : [];
      return withSalesDocTotals(
        prev,
        tableFieldname,
        rows.filter((_, idx) => idx !== rowIdx)
      );
    });
  };

  const toggleGridRowSelected = (fieldname, rowIdx) => {
    setSelectedGridRows((prev) => {
      const cur = new Set(prev[fieldname] || []);
      if (cur.has(rowIdx)) cur.delete(rowIdx);
      else cur.add(rowIdx);
      return { ...prev, [fieldname]: Array.from(cur) };
    });
  };

  const toggleAllGridRows = (fieldname, totalRows) => {
    setSelectedGridRows((prev) => {
      const cur = prev[fieldname] || [];
      if (cur.length === totalRows && totalRows > 0) {
        return { ...prev, [fieldname]: [] };
      }
      return { ...prev, [fieldname]: Array.from({ length: totalRows }, (_, i) => i) };
    });
  };

  const removeSelectedGridRows = (fieldname) => {
    const picked = new Set(selectedGridRows[fieldname] || []);
    if (picked.size === 0) return;
    setDoc((prev) => {
      const rows = Array.isArray(prev[fieldname]) ? prev[fieldname] : [];
      return withSalesDocTotals(
        prev,
        fieldname,
        rows.filter((_, idx) => !picked.has(idx))
      );
    });
    setSelectedGridRows((prev) => ({ ...prev, [fieldname]: [] }));
  };

  const handleBarcodeLookup = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) return;
    setError('');
    try {
      const match = await lookupItemByBarcode(code);
      if (!match?.item_code) {
        setError(t('quotation.barcodeNotFound', { code }));
        return;
      }
      let itemDoc = null;
      if (!match.item_name) {
        itemDoc = await getDoc('Item', match.item_code).catch(() => null);
      }
      const itemName = match.item_name || itemDoc?.item_name || match.item_code;
      const uom = match.uom || match.stock_uom || itemDoc?.stock_uom || 'Nos';
      const rate = Number(match.rate ?? itemDoc?.standard_rate ?? 0) || 0;
      const rowDoctype =
        doctype === 'Sales Order'
          ? 'Sales Order Item'
          : doctype === 'Delivery Note'
          ? 'Delivery Note Item'
          : doctype === 'Sales Invoice'
          ? 'Sales Invoice Item'
          : doctype === 'Purchase Invoice'
          ? 'Purchase Invoice Item'
          : doctype === 'Purchase Order'
          ? 'Purchase Order Item'
          : doctype === 'Material Request'
          ? 'Material Request Item'
          : 'Quotation Item';

      setDoc((prev) => {
        const rows = Array.isArray(prev.items) ? [...prev.items] : [];
        const existingIdx = rows.findIndex(
          (r) => r.item_code === match.item_code || r.item_name === itemName
        );
        if (existingIdx !== -1) {
          const cur = rows[existingIdx];
          const nextQty = (Number(cur.qty) || 0) + 1;
          const nextRate = Number(cur.rate ?? rate) || 0;
          rows[existingIdx] = {
            ...cur,
            qty: nextQty,
            amount: Number((nextQty * nextRate).toFixed(2)),
          };
        } else {
          rows.push({
            doctype: rowDoctype,
            item_code: match.item_code,
            item_name: itemName,
            uom,
            ...(doctype === 'Sales Order'
              ? { delivery_date: prev.delivery_date || getTodayIso() }
              : {}),
            ...(doctype === 'Material Request' || doctype === 'Purchase Order'
              ? { schedule_date: prev.schedule_date || getTodayIso() }
              : {}),
            ...(['Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Material Request', 'Purchase Order'].includes(doctype) && prev.set_warehouse
              ? { warehouse: prev.set_warehouse }
              : {}),
            qty: 1,
            rate,
            amount: Number(rate.toFixed(2)),
          });
        }
        return {
          ...withSalesDocTotals(prev, 'items', rows),
          scan_barcode: '',
        };
      });
      setSuccess(
        t(
          doctype === 'Sales Order'
            ? 'salesOrder.barcodeAdded'
            : doctype === 'Delivery Note'
            ? 'deliveryNote.barcodeAdded'
            : doctype === 'Sales Invoice'
            ? 'salesInvoice.barcodeAdded'
            : 'quotation.barcodeAdded',
          { item: itemName }
        )
      );
    } catch (err) {
      setError(err?.message || t('quotation.barcodeNotFound', { code }));
    }
  };

  const handlePullItemsFromQuotation = async (quotationName) => {
    if (!quotationName) return;
    setError('');
    setSaving(true);
    try {
      const qtn = await getDoc('Quotation', quotationName);
      const qItems = Array.isArray(qtn?.items) ? qtn.items : [];
      const rowDoctype = doctype === 'Sales Invoice' ? 'Sales Invoice Item' : 'Sales Order Item';
      const mappedItems = qItems.map((it) => {
        const qty = Number(it.qty) || 0;
        const rate = Number(it.rate) || 0;
        return {
          doctype: rowDoctype,
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          uom: it.uom || '',
          qty,
          rate,
          amount: Number((it.amount !== undefined ? Number(it.amount) || 0 : qty * rate).toFixed(2)),
          ...(doctype === 'Sales Order'
            ? {
                delivery_date: doc.delivery_date || qtn.valid_till || getTodayIso(),
                prevdoc_docname: qtn.name,
              }
            : {}),
        };
      });
      setDoc((prev) => {
        const nextDoc = {
          ...prev,
          ...(qtn.quotation_to === 'Customer' && qtn.party_name ? { customer: qtn.party_name } : {}),
          ...(qtn.currency ? { currency: qtn.currency } : {}),
          ...(qtn.selling_price_list ? { selling_price_list: qtn.selling_price_list } : {}),
          ...(qtn.taxes_and_charges ? { taxes_and_charges: qtn.taxes_and_charges } : {}),
          ...(Array.isArray(qtn.taxes) && qtn.taxes.length > 0 ? { taxes: qtn.taxes } : {}),
          ...(qtn.tc_name ? { tc_name: qtn.tc_name } : {}),
          ...(qtn.terms ? { terms: qtn.terms } : {}),
        };
        return withSalesDocTotals(nextDoc, 'items', mappedItems);
      });
      setSuccess(t('salesOrder.pulledFromQuotation', { name: quotationName, count: mappedItems.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromSalesOrder = async (salesOrderName) => {
    if (!salesOrderName) return;
    setError('');
    setSaving(true);
    try {
      const so = await getDoc('Sales Order', salesOrderName);
      const soItems = Array.isArray(so?.items) ? so.items : [];
      if (doctype === 'Material Request') {
        const mappedMrItems = soItems.map((it) => ({
          doctype: 'Material Request Item',
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          uom: it.uom || it.stock_uom || 'Nos',
          qty: Number(it.qty) || 1,
          warehouse: it.warehouse || doc.set_warehouse || so.set_warehouse || '',
          schedule_date: doc.schedule_date || it.delivery_date || so.delivery_date || getTodayIso(),
          sales_order: so.name,
          sales_order_item: it.name,
        }));
        setDoc((prev) => {
          const existing = Array.isArray(prev.items)
            ? prev.items.filter((r) => String(r.item_code || '').trim())
            : [];
          return {
            ...prev,
            items: [...existing, ...mappedMrItems],
          };
        });
        setSuccess(t('materialRequestModule.pulledItems', { name: salesOrderName, count: mappedMrItems.length }));
        return;
      }
      const rowDoctype = doctype === 'Sales Invoice' ? 'Sales Invoice Item' : 'Delivery Note Item';
      const mappedItems = soItems.map((it) => {
        const qty = Number(it.qty) || 0;
        const rate = Number(it.rate) || 0;
        return {
          doctype: rowDoctype,
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          uom: it.uom || '',
          qty,
          rate,
          amount: Number((it.amount !== undefined ? Number(it.amount) || 0 : qty * rate).toFixed(2)),
          warehouse: it.warehouse || doc.set_warehouse || so.set_warehouse || '',
          ...(doctype === 'Delivery Note'
            ? { against_sales_order: so.name, so_detail: it.name }
            : { sales_order: so.name, so_detail: it.name }),
        };
      });
      setDoc((prev) => {
        const nextDoc = {
          ...prev,
          ...(so.customer ? { customer: so.customer } : {}),
          ...(so.currency ? { currency: so.currency } : {}),
          ...(so.selling_price_list ? { selling_price_list: so.selling_price_list } : {}),
          ...(so.set_warehouse ? { set_warehouse: so.set_warehouse } : {}),
          ...(so.taxes_and_charges ? { taxes_and_charges: so.taxes_and_charges } : {}),
          ...(Array.isArray(so.taxes) && so.taxes.length > 0 ? { taxes: so.taxes } : {}),
          ...(so.tc_name ? { tc_name: so.tc_name } : {}),
          ...(so.terms ? { terms: so.terms } : {}),
        };
        return withSalesDocTotals(nextDoc, 'items', mappedItems);
      });
      setSuccess(t('deliveryNote.pulledFromSalesOrder', { name: salesOrderName, count: mappedItems.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromDeliveryNote = async (deliveryNoteName) => {
    if (!deliveryNoteName) return;
    setError('');
    setSaving(true);
    try {
      const dn = await getDoc('Delivery Note', deliveryNoteName);
      const dnItems = Array.isArray(dn?.items) ? dn.items : [];
      const mappedItems = dnItems.map((it) => {
        const qty = Number(it.qty) || 0;
        const rate = Number(it.rate) || 0;
        return {
          doctype: 'Sales Invoice Item',
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          uom: it.uom || '',
          qty,
          rate,
          amount: Number((it.amount !== undefined ? Number(it.amount) || 0 : qty * rate).toFixed(2)),
          warehouse: it.warehouse || dn.set_warehouse || '',
          delivery_note: dn.name,
          dn_detail: it.name,
        };
      });
      setDoc((prev) => {
        const nextDoc = {
          ...prev,
          ...(dn.customer ? { customer: dn.customer } : {}),
          ...(dn.currency ? { currency: dn.currency } : {}),
          ...(dn.selling_price_list ? { selling_price_list: dn.selling_price_list } : {}),
          ...(dn.taxes_and_charges ? { taxes_and_charges: dn.taxes_and_charges } : {}),
          ...(Array.isArray(dn.taxes) && dn.taxes.length > 0 ? { taxes: dn.taxes } : {}),
          ...(dn.tc_name ? { tc_name: dn.tc_name } : {}),
          ...(dn.terms ? { terms: dn.terms } : {}),
        };
        return withSalesDocTotals(nextDoc, 'items', mappedItems);
      });
      setSuccess(t('salesInvoice.pulledFromDeliveryNote', { name: deliveryNoteName, count: mappedItems.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromTimesheet = async (timesheetName) => {
    if (!timesheetName) return;
    setError('');
    setSaving(true);
    try {
      const ts = await getDoc('Timesheet', timesheetName);
      const hrs = Number(ts.total_hours) || 0;
      const billAmt = Number(ts.total_billable_amount) || 0;
      setDoc((prev) => {
        const existingTs = Array.isArray(prev.timesheets) ? prev.timesheets : [];
        return {
          ...prev,
          ...(ts.customer ? { customer: ts.customer } : {}),
          timesheets: [
            ...existingTs,
            {
              doctype: 'Sales Invoice Timesheet',
              time_sheet: ts.name,
              billing_hours: hrs,
              billing_amount: billAmt,
            },
          ],
        };
      });
      setSuccess(t('salesInvoice.pulledFromTimesheet', { name: timesheetName }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromBuyingDoc = async (sourceDoctype, sourceName) => {
    if (!sourceName) return;
    setError('');
    setSaving(true);
    try {
      const src = await getDoc(sourceDoctype, sourceName);
      const srcItems = Array.isArray(src?.items) ? src.items : [];
      const linkField = sourceDoctype === 'Purchase Order' ? 'purchase_order' : 'purchase_receipt';
      const detailField = sourceDoctype === 'Purchase Order' ? 'po_detail' : 'pr_detail';
      const mappedItems = srcItems.map((it) => {
        const qty = Number(it.qty) || 0;
        const rate = Number(it.rate) || 0;
        return {
          doctype: 'Purchase Invoice Item',
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          uom: it.uom || it.stock_uom || 'Nos',
          qty,
          rate,
          amount: Number((qty * rate).toFixed(2)),
          warehouse: it.warehouse || doc.set_warehouse || '',
          [linkField]: src.name,
          [detailField]: it.name,
        };
      });
      setDoc((prev) => {
        const nextDoc = {
          ...prev,
          ...(src.supplier ? { supplier: src.supplier } : {}),
          ...(src.taxes_and_charges ? { taxes_and_charges: src.taxes_and_charges } : {}),
          ...(Array.isArray(src.taxes) && src.taxes.length > 0
            ? {
                taxes: src.taxes.map((tRow) => ({
                  doctype: 'Purchase Taxes and Charges',
                  charge_type: tRow.charge_type || 'On Net Total',
                  account_head: tRow.account_head || '',
                  description: tRow.description || '',
                  rate: tRow.rate || 0,
                  tax_amount: tRow.tax_amount || 0,
                  total: tRow.total || 0,
                })),
              }
            : {}),
          ...(src.tc_name ? { tc_name: src.tc_name } : {}),
          ...(src.terms ? { terms: src.terms } : {}),
        };
        return withSalesDocTotals(nextDoc, 'items', mappedItems);
      });
      setSuccess(
        t('purchaseInvoice.pulledFromBuying', {
          doctype: translateErpLabel(sourceDoctype, i18n.language),
          name: sourceName,
          count: mappedItems.length,
        })
      );
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handleGetAdvances = async () => {
    const isPurchaseInv = doctype === 'Purchase Invoice';
    const party = isPurchaseInv ? doc.supplier : doc.customer;
    if (!party) {
      setError(t(isPurchaseInv ? 'purchaseInvoice.selectSupplierFirst' : 'salesInvoice.selectCustomerFirst'));
      return;
    }
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest(
        '/api/method/erpnext.controllers.accounts_controller.get_advance_entries',
        {
          method: 'POST',
          body: {
            party_type: isPurchaseInv ? 'Supplier' : 'Customer',
            party,
            account: isPurchaseInv ? doc.credit_to || '' : doc.debit_to || '',
            order_doctype: isPurchaseInv ? 'Purchase Order' : 'Sales Order',
          },
        }
      ).catch(() => null);
      const entries = Array.isArray(res?.message) ? res.message : [];
      if (entries.length === 0) {
        setSuccess(t(isPurchaseInv ? 'purchaseInvoice.noAdvancesFound' : 'salesInvoice.noAdvancesFound'));
      } else {
        const mapped = entries.map((e) => ({
          doctype: isPurchaseInv ? 'Purchase Invoice Advance' : 'Sales Invoice Advance',
          reference_type: e.reference_type || 'Payment Entry',
          reference_name: e.reference_name || '',
          remarks: e.remarks || '',
          advance_amount: Number(e.amount || 0),
          allocated_amount: Number(e.amount || 0),
        }));
        setField('advances', mapped);
        setSuccess(
          t(isPurchaseInv ? 'purchaseInvoice.advancesFetched' : 'salesInvoice.advancesFetched', {
            count: mapped.length,
          })
        );
      }
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullRfqItems = async (sourceDoctype, sourceName) => {
    if (!sourceName) return;
    setError('');
    setSaving(true);
    try {
      const src = await getDoc(sourceDoctype, sourceName);
      const rawItems = Array.isArray(src?.items) ? src.items : [];
      const mapped = rawItems.map((it) => ({
        doctype: 'Request for Quotation Item',
        item_code: it.item_code || '',
        item_name: it.item_name || '',
        description: it.description || '',
        qty: Number(it.qty) || 1,
        uom: it.uom || it.stock_uom || 'Nos',
        warehouse: it.warehouse || '',
        schedule_date: doc.schedule_date || it.schedule_date || getTodayIso(),
        ...(sourceDoctype === 'Material Request'
          ? { material_request: src.name, material_request_item: it.name }
          : {}),
      }));
      setDoc((prev) => {
        const existing = Array.isArray(prev.items)
          ? prev.items.filter((r) => String(r.item_code || '').trim())
          : [];
        return { ...prev, items: [...existing, ...mapped] };
      });
      setSuccess(t('materialRequestModule.pulledItems', { name: sourceName, count: mapped.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handleAppendRfqSupplier = async (supplierName) => {
    if (!supplierName) return;
    setError('');
    try {
      const sup = await getDoc('Supplier', supplierName).catch(() => null);
      setDoc((prev) => {
        const existing = Array.isArray(prev.suppliers)
          ? prev.suppliers.filter((r) => String(r.supplier || '').trim())
          : [];
        if (existing.some((r) => r.supplier === supplierName)) return prev;
        return {
          ...prev,
          suppliers: [
            ...existing,
            {
              doctype: 'Request for Quotation Supplier',
              supplier: supplierName,
              supplier_name: sup?.supplier_name || supplierName,
              contact: sup?.supplier_primary_contact || '',
              email_id: sup?.email_id || '',
              send_email: 1,
            },
          ],
        };
      });
      setSuccess(t('rfqModule.supplierAdded', { name: supplierName }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    }
  };

  const handlePoUpdateStatus = async (statusVal) => {
    if (!doc.name) return;
    setError('');
    setSaving(true);
    try {
      await apiRequest('/api/method/erpnext.buying.doctype.purchase_order.purchase_order.update_status', {
        method: 'POST',
        body: { status: statusVal, name: doc.name },
      });
      await loadForm();
      setSuccess(`${translateErpLabel('Status', i18n.language)}: ${translateErpLabel(statusVal, i18n.language)}`);
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePoCreateDoc = (targetDt) => {
    const mappedItems = (Array.isArray(doc.items) ? doc.items : []).map((it) => ({
      ...it,
      name: undefined,
      doctype:
        targetDt === 'Purchase Receipt'
          ? 'Purchase Receipt Item'
          : targetDt === 'Purchase Invoice'
          ? 'Purchase Invoice Item'
          : undefined,
      purchase_order: doc.name,
      po_detail: it.name,
    }));
    const prefill =
      targetDt === 'Payment Entry'
        ? {
            payment_type: 'Pay',
            party_type: 'Supplier',
            party: doc.supplier || '',
            company: doc.company || defaultCompanyRef.current || '',
            paid_amount: Number(doc.grand_total || 0),
          }
        : {
            supplier: doc.supplier || '',
            company: doc.company || defaultCompanyRef.current || '',
            currency: doc.currency || compCurrency,
            set_warehouse: doc.set_warehouse || '',
            taxes_and_charges: doc.taxes_and_charges || '',
            items: mappedItems.filter((x) => x.doctype),
          };
    navigate(`/doctype/${encodeURIComponent(targetDt)}/new`, { state: { prefill } });
  };

  const handlePullPoItems = async (sourceDoctype, sourceName) => {
    if (!sourceName) return;
    setError('');
    setSaving(true);
    try {
      const src = await getDoc(sourceDoctype, sourceName);
      const rawItems = Array.isArray(src?.items) ? src.items : [];
      const mapped = rawItems.map((it) => {
        const qty = Number(it.qty) || 1;
        const rate = Number(it.rate) || 0;
        return {
          doctype: 'Purchase Order Item',
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          qty,
          uom: it.uom || it.stock_uom || 'Nos',
          rate,
          amount: Number((qty * rate).toFixed(2)),
          warehouse: it.warehouse || doc.set_warehouse || '',
          schedule_date: doc.schedule_date || it.schedule_date || getTodayIso(),
          ...(sourceDoctype === 'Material Request'
            ? { material_request: src.name, material_request_item: it.name }
            : sourceDoctype === 'Supplier Quotation'
            ? { supplier_quotation: src.name, supplier_quotation_item: it.name }
            : {}),
        };
      });
      setDoc((prev) => {
        const existing = Array.isArray(prev.items)
          ? prev.items.filter((r) => String(r.item_code || '').trim())
          : [];
        const nextDoc = {
          ...prev,
          ...(sourceDoctype === 'Supplier Quotation' && src?.supplier ? { supplier: src.supplier } : {}),
          ...(sourceDoctype === 'Supplier Quotation' && src?.taxes_and_charges
            ? { taxes_and_charges: src.taxes_and_charges }
            : {}),
          ...(sourceDoctype === 'Supplier Quotation' && Array.isArray(src?.taxes) && src.taxes.length > 0
            ? {
                taxes: src.taxes.map((tRow) => ({
                  doctype: 'Purchase Taxes and Charges',
                  charge_type: tRow.charge_type || 'On Net Total',
                  account_head: tRow.account_head || '',
                  description: tRow.description || '',
                  rate: Number(tRow.rate) || 0,
                  tax_amount: Number(tRow.tax_amount) || 0,
                  total: Number(tRow.total) || 0,
                })),
              }
            : {}),
        };
        return computePurchaseOrderTotals({ ...nextDoc, items: [...existing, ...mapped] });
      });
      setSuccess(t('materialRequestModule.pulledItems', { name: sourceName, count: mapped.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePoLastPurchaseRates = async () => {
    const items = Array.isArray(doc.items) ? doc.items : [];
    const codes = Array.from(new Set(items.map((r) => String(r.item_code || '').trim()).filter(Boolean)));
    if (codes.length === 0) return;
    setError('');
    setSaving(true);
    try {
      const rateMap = {};
      await Promise.all(
        codes.map(async (code) => {
          const it = await getDoc('Item', code).catch(() => null);
          if (it) {
            rateMap[code] = Number(it.last_purchase_rate || it.valuation_rate || it.standard_rate || 0) || 0;
          }
        })
      );
      setDoc((prev) => {
        const nextItems = (Array.isArray(prev.items) ? prev.items : []).map((r) => {
          const c = String(r.item_code || '').trim();
          const newRate = c && rateMap[c] !== undefined ? rateMap[c] : Number(r.rate) || 0;
          return { ...r, rate: newRate };
        });
        return computePurchaseOrderTotals({ ...prev, items: nextItems });
      });
      setSuccess(t('purchaseOrderModule.ratesUpdated'));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromMaterialSource = async (sourceDoctype, sourceName) => {
    if (!sourceName) return;
    setError('');
    setSaving(true);
    try {
      const src = await getDoc(sourceDoctype, sourceName);
      const rawItems = Array.isArray(src?.items) ? src.items : [];
      const mapped = rawItems.map((it) => ({
        doctype: 'Material Request Item',
        item_code: it.item_code || '',
        item_name: it.item_name || '',
        description: it.description || '',
        uom: it.uom || it.stock_uom || 'Nos',
        qty: Number(it.qty) || 1,
        warehouse: it.source_warehouse || it.warehouse || doc.set_warehouse || '',
        schedule_date: doc.schedule_date || getTodayIso(),
        ...(sourceDoctype === 'BOM' ? { bom_no: src.name } : {}),
      }));
      setDoc((prev) => {
        const existing = Array.isArray(prev.items)
          ? prev.items.filter((r) => String(r.item_code || '').trim())
          : [];
        return { ...prev, items: [...existing, ...mapped] };
      });
      setSuccess(t('materialRequestModule.pulledItems', { name: sourceName, count: mapped.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const handlePullItemsFromPickList = async (pickListName) => {
    if (!pickListName) return;
    setError('');
    setSaving(true);
    try {
      const pl = await getDoc('Pick List', pickListName);
      const locs = Array.isArray(pl?.locations) ? pl.locations : [];
      const mappedItems = locs.map((it) => {
        const qty = Number(it.picked_qty ?? it.qty) || 0;
        const rate = Number(it.rate) || 0;
        return {
          doctype: 'Delivery Note Item',
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          uom: it.uom || it.stock_uom || 'Nos',
          qty,
          rate,
          amount: Number((qty * rate).toFixed(2)),
          warehouse: it.warehouse || doc.set_warehouse || '',
          against_sales_order: it.sales_order || '',
          pick_list_item: it.name,
        };
      });
      setDoc((prev) => {
        const nextDoc = {
          ...prev,
          ...(pl.customer ? { customer: pl.customer } : {}),
        };
        return withSalesDocTotals(nextDoc, 'items', mappedItems);
      });
      setSuccess(t('deliveryNote.pulledFromPickList', { name: pickListName, count: mappedItems.length }));
    } catch (err) {
      setError(err?.message || t('common.loadError'));
    } finally {
      setSaving(false);
    }
  };

  const getChildTableColumns = (tableField, cMeta) => {
    const allFields = (cMeta?.fields || []).filter(
      (cf) => cf?.fieldname && !SKIP_FIELDTYPES.has(cf.fieldtype) && !cf.hidden
    );

    if (isPriceScheduleTable(doctype, tableField)) {
      const excluded = new Set(['item_code', 'conversion_factor']);
      const excludedLabels = new Set(['item code', 'uom conversion factor']);
      const visiblePool = allFields.filter(
        (cf) =>
          !excluded.has(cf.fieldname) &&
          !excludedLabels.has(normalizeLabelText(cf.label))
      );
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return visiblePool.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['item_name', 'uom', 'qty', 'rate', 'amount'];
      const ordered = [];
      order.forEach((fn) => {
        const found = visiblePool.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
        else if (fn === 'amount') {
          ordered.push({
            fieldname: 'amount',
            label: 'Amount',
            fieldtype: 'Currency',
            read_only: 1,
          });
        } else if (fn === 'item_name') {
          ordered.push({ fieldname: 'item_name', label: 'Item Name', fieldtype: 'Data', reqd: 1 });
        } else if (fn === 'uom') {
          ordered.push({ fieldname: 'uom', label: 'UOM', fieldtype: 'Link', options: 'UOM', reqd: 1 });
        } else if (fn === 'qty') {
          ordered.push({ fieldname: 'qty', label: 'Quantity', fieldtype: 'Float', reqd: 1 });
        } else if (fn === 'rate') {
          ordered.push({ fieldname: 'rate', label: 'Rate', fieldtype: 'Currency' });
        }
      });
      return ordered;
    }

    if (isSalesOrderItemsTable(doctype, tableField)) {
      const excluded = new Set(['item_name', 'uom', 'conversion_factor']);
      const excludedLabels = new Set(['item name', 'uom', 'uom conversion factor']);
      const visiblePool = allFields.filter(
        (cf) =>
          !excluded.has(cf.fieldname) &&
          !excludedLabels.has(normalizeLabelText(cf.label))
      );
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return visiblePool.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['item_code', 'delivery_date', 'qty', 'rate', 'amount'];
      const ordered = [];
      order.forEach((fn) => {
        const found = visiblePool.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
        else if (fn === 'item_code') {
          ordered.push({ fieldname: 'item_code', label: 'Item Code', fieldtype: 'Link', options: 'Item', reqd: 1 });
        } else if (fn === 'delivery_date') {
          ordered.push({ fieldname: 'delivery_date', label: 'Delivery Date', fieldtype: 'Date' });
        } else if (fn === 'qty') {
          ordered.push({ fieldname: 'qty', label: 'Quantity', fieldtype: 'Float', reqd: 1 });
        } else if (fn === 'rate') {
          ordered.push({ fieldname: 'rate', label: 'Rate', fieldtype: 'Currency' });
        } else if (fn === 'amount') {
          ordered.push({
            fieldname: 'amount',
            label: 'Amount',
            fieldtype: 'Currency',
            read_only: 1,
          });
        }
      });
      return ordered;
    }

    if (isDeliveryNoteItemsTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['item_code', 'qty', 'uom', 'rate', 'amount', 'warehouse'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
        else if (fn === 'item_code') {
          ordered.push({ fieldname: 'item_code', label: 'Item Code', fieldtype: 'Link', options: 'Item', reqd: 1 });
        } else if (fn === 'qty') {
          ordered.push({ fieldname: 'qty', label: 'Quantity', fieldtype: 'Float', reqd: 1 });
        } else if (fn === 'uom') {
          ordered.push({ fieldname: 'uom', label: 'UOM', fieldtype: 'Link', options: 'UOM', reqd: 1 });
        } else if (fn === 'rate') {
          ordered.push({ fieldname: 'rate', label: 'Rate', fieldtype: 'Currency' });
        } else if (fn === 'amount') {
          ordered.push({
            fieldname: 'amount',
            label: 'Amount',
            fieldtype: 'Currency',
            read_only: 1,
          });
        } else if (fn === 'warehouse') {
          ordered.push({ fieldname: 'warehouse', label: 'Warehouse', fieldtype: 'Link', options: 'Warehouse' });
        }
      });
      return ordered;
    }

    if (isSalesInvoiceItemsTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['item_code', 'qty', 'rate', 'amount', 'warehouse'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) {
          ordered.push(fn === 'item_code' ? { ...found, label: 'Item' } : found);
        } else if (fn === 'item_code') {
          ordered.push({ fieldname: 'item_code', label: 'Item', fieldtype: 'Link', options: 'Item' });
        } else if (fn === 'qty') {
          ordered.push({ fieldname: 'qty', label: 'Quantity', fieldtype: 'Float' });
        } else if (fn === 'rate') {
          ordered.push({ fieldname: 'rate', label: 'Rate', fieldtype: 'Currency', reqd: 1 });
        } else if (fn === 'amount') {
          ordered.push({
            fieldname: 'amount',
            label: 'Amount',
            fieldtype: 'Currency',
            reqd: 1,
            read_only: 1,
          });
        } else if (fn === 'warehouse') {
          ordered.push({ fieldname: 'warehouse', label: 'Warehouse', fieldtype: 'Link', options: 'Warehouse' });
        }
      });
      return ordered;
    }

    if (isPurchaseInvoiceItemsTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['item_code', 'qty', 'rate', 'amount'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) {
          ordered.push(
            fn === 'item_code'
              ? { ...found, label: 'Item' }
              : fn === 'qty'
              ? { ...found, label: 'Accepted Qty', reqd: 1 }
              : found
          );
        } else if (fn === 'item_code') {
          ordered.push({ fieldname: 'item_code', label: 'Item', fieldtype: 'Link', options: 'Item' });
        } else if (fn === 'qty') {
          ordered.push({ fieldname: 'qty', label: 'Accepted Qty', fieldtype: 'Float', reqd: 1 });
        } else if (fn === 'rate') {
          ordered.push({ fieldname: 'rate', label: 'Rate', fieldtype: 'Currency', reqd: 1 });
        } else if (fn === 'amount') {
          ordered.push({ fieldname: 'amount', label: 'Amount', fieldtype: 'Currency', reqd: 1, read_only: 1 });
        }
      });
      return ordered;
    }

    if (isJournalEntryAccountsTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['account', 'party_type', 'party', 'debit_in_account_currency', 'credit_in_account_currency'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) {
          ordered.push(
            fn === 'debit_in_account_currency'
              ? { ...found, label: 'Debit' }
              : fn === 'credit_in_account_currency'
              ? { ...found, label: 'Credit' }
              : found
          );
        } else if (fn === 'account') {
          ordered.push({ fieldname: 'account', label: 'Account', fieldtype: 'Link', options: 'Account', reqd: 1 });
        } else if (fn === 'party_type') {
          ordered.push({ fieldname: 'party_type', label: 'Party Type', fieldtype: 'Link', options: 'Party Type' });
        } else if (fn === 'party') {
          ordered.push({ fieldname: 'party', label: 'Party', fieldtype: 'Dynamic Link', options: 'party_type' });
        } else if (fn === 'debit_in_account_currency') {
          ordered.push({ fieldname: 'debit_in_account_currency', label: 'Debit', fieldtype: 'Currency' });
        } else if (fn === 'credit_in_account_currency') {
          ordered.push({ fieldname: 'credit_in_account_currency', label: 'Credit', fieldtype: 'Currency' });
        }
      });
      return ordered;
    }

    if (isSalesInvoiceAdvancesTable(doctype, tableField) || isPurchaseInvoiceAdvancesTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = [
        'reference_name',
        'remarks',
        'advance_amount',
        'allocated_amount',
        'difference_posting_date',
      ];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
      });
      return ordered.length > 0
        ? ordered
        : allFields.filter((cf) => cf.in_list_view || cf.reqd).slice(0, 5);
    }

    if (isPaymentScheduleTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['payment_term', 'description', 'due_date', 'invoice_portion', 'payment_amount'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
      });
      return ordered.length > 0
        ? ordered
        : allFields.filter((cf) => cf.in_list_view || cf.reqd).slice(0, 5);
    }

    if (isSalesInvoiceTimesheetsTable(doctype, tableField)) {
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return allFields.filter((cf) => picked.includes(cf.fieldname));
      }
      const order = ['activity_type', 'description', 'billing_hours', 'billing_amount', 'time_sheet'];
      const ordered = [];
      order.forEach((fn) => {
        const found = allFields.find((cf) => cf.fieldname === fn);
        if (found) ordered.push(found);
      });
      return ordered.length > 0
        ? ordered
        : allFields.filter((cf) => cf.in_list_view || cf.reqd).slice(0, 5);
    }

    if (isSalesTaxesTable(doctype, tableField)) {
      const pool = allFields.filter(
        (cf) => cf.fieldname !== 'description' && normalizeLabelText(cf.label) !== 'description'
      );
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        return pool.filter((cf) => picked.includes(cf.fieldname));
      }
      if (doctype === 'Sales Invoice' || doctype === 'Purchase Invoice' || doctype === 'Payment Entry' || doctype === 'Sales Taxes and Charges Template' || doctype === 'Purchase Taxes and Charges Template') {
        const siTaxOrder = ['charge_type', 'account_head', 'rate', 'net_amount', 'tax_amount', 'total'];
        const ordered = [];
        siTaxOrder.forEach((fn) => {
          const found = pool.find((cf) => cf.fieldname === fn);
          if (found) ordered.push(found);
        });
        if (ordered.length > 0) return ordered;
        if (doctype === 'Sales Taxes and Charges Template' || doctype === 'Purchase Taxes and Charges Template') {
          return [
            { fieldname: 'charge_type', label: 'Type', fieldtype: 'Select', reqd: 1, options: '\nActual\nOn Net Total\nOn Previous Row Amount\nOn Previous Row Total\nOn Item Quantity' },
            { fieldname: 'account_head', label: 'Account Head', fieldtype: 'Link', options: 'Account', reqd: 1 },
            { fieldname: 'rate', label: 'Tax Rate', fieldtype: 'Float' },
            { fieldname: 'net_amount', label: 'Net Amount', fieldtype: 'Currency', read_only: 1 },
            { fieldname: 'tax_amount', label: 'Amount', fieldtype: 'Currency' },
            { fieldname: 'total', label: 'Total', fieldtype: 'Currency', read_only: 1 },
          ];
        }
      }
      const cols = pool.filter((cf) => cf.in_list_view || cf.reqd).slice(0, 5);
      if (!cols.some((c) => c.fieldname === 'total')) {
        const totalCol =
          pool.find((c) => c.fieldname === 'total') || {
            fieldname: 'total',
            label: 'Total',
            fieldtype: 'Currency',
            read_only: 1,
          };
        cols.push(totalCol);
      }
      return cols;
    }

    if (Array.isArray(tableField?.gridColumns) && tableField.gridColumns.length > 0) {
      const resolved = tableField.gridColumns.map((spec) => {
        const fromMeta = allFields.find(
          (cf) =>
            cf.fieldname === spec.fieldname ||
            (spec.label && normalizeLabelText(cf.label) === normalizeLabelText(spec.label))
        );
        return fromMeta
          ? {
              ...fromMeta,
              ...spec,
              fieldname: fromMeta.fieldname,
              options: spec.options ?? fromMeta.options,
            }
          : spec;
      });
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        const pool = [...resolved, ...allFields.filter((cf) => !resolved.some((r) => r.fieldname === cf.fieldname))];
        return pool.filter((cf) => picked.includes(cf.fieldname));
      }
      return resolved;
    }

    if (ITEMS_MODULE_DOCTYPES.has(doctype) && ITEMS_CHILD_TABLE_COLUMNS[tableField?.fieldname]) {
      const specCols = ITEMS_CHILD_TABLE_COLUMNS[tableField.fieldname];
      const resolved = specCols.map((spec) => {
        const fromMeta = allFields.find(
          (cf) =>
            cf.fieldname === spec.fieldname ||
            (spec.label && normalizeLabelText(cf.label) === normalizeLabelText(spec.label))
        );
        return fromMeta
          ? {
              ...fromMeta,
              ...spec,
              fieldname: fromMeta.fieldname,
              options: spec.options ?? fromMeta.options,
            }
          : spec;
      });
      if (Array.isArray(customGridCols[tableField.fieldname])) {
        const picked = customGridCols[tableField.fieldname];
        const pool = [...resolved, ...allFields.filter((cf) => !resolved.some((r) => r.fieldname === cf.fieldname))];
        return pool.filter((cf) => picked.includes(cf.fieldname));
      }
      return resolved;
    }

    if (Array.isArray(customGridCols[tableField.fieldname])) {
      const picked = customGridCols[tableField.fieldname];
      return allFields.filter((cf) => picked.includes(cf.fieldname));
    }

    const primary = allFields.filter((cf) => cf.in_list_view || cf.reqd).slice(0, 6);
    return primary.length > 0 ? primary : allFields.slice(0, 5);
  };

  const renderFieldInput = (field, value, onChange, disabled) => {
    if (field.fieldtype === 'Check') {
      const showDebitNoteHelp =
        doctype === 'Sales Invoice' &&
        (field.fieldname === 'is_debit_note' ||
          normalizeLabelText(field.label) === 'is rate adjustment entry (debit note)');
      const showUpdateStockTip =
        (doctype === 'Sales Invoice' || doctype === 'Purchase Invoice') &&
        field.fieldname === 'update_stock';
      return (
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', minHeight: 34 }}>
            <input
              type="checkbox"
              checked={Boolean(Number(value))}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked ? 1 : 0)}
              style={{ width: 18, height: 18 }}
            />
            <span style={{ fontSize: 13.5, fontWeight: 500 }}>
              {translateErpLabel(field.label || field.fieldname, i18n.language)}
            </span>
            {showUpdateStockTip && (
              <span
                title={t(
                  doctype === 'Purchase Invoice'
                    ? 'purchaseInvoice.updateStockTip'
                    : 'salesInvoice.updateStockTip'
                )}
                style={{ display: 'inline-flex', color: 'var(--text-muted)' }}
              >
                <Info size={13} />
              </span>
            )}
          </label>
          {showDebitNoteHelp && (
            <div className="items-field-help">{t('salesInvoice.debitNoteHelp')}</div>
          )}
        </div>
      );
    }

    if (field.fieldtype === 'Select') {
      const opts = String(field.options || '')
        .split('\n')
        .map((o) => o.trim())
        .filter(Boolean);
      return (
        <select
          className="form-select"
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t('common.select')}</option>
          {opts.map((o) => (
            <option key={o} value={o}>
              {translateErpLabel(o, i18n.language)}
            </option>
          ))}
        </select>
      );
    }

    if (field.fieldtype === 'Link' || field.fieldtype === 'Dynamic Link') {
      const targetDt = field.dynamicTargetMap
        ? field.dynamicTargetMap[String(doc[field.dynamicTargetSource] || '').trim()] || ''
        : field.fieldtype === 'Dynamic Link'
        ? String(doc[field.options] || '').trim()
        : field.options;
      const isInlineOpen = inlineLinkState.fieldname === field.fieldname && inlineLinkState.options.length > 0;
      const loadInlineSuggestions = (txt = '') => {
        if (!targetDt) {
          setInlineLinkState({ fieldname: '', options: [] });
          return;
        }
        searchLinkOptions(targetDt, String(txt || '').trim(), field.linkFilters || undefined, 20)
          .then((opts) => setInlineLinkState({ fieldname: field.fieldname, options: opts || [] }))
          .catch(() => setInlineLinkState({ fieldname: field.fieldname, options: [] }));
      };
      return (
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="form-input"
              value={value ?? ''}
              disabled={disabled}
              onFocus={() => loadInlineSuggestions(value ?? '')}
              onBlur={() => setTimeout(() => setInlineLinkState((p) => (p.fieldname === field.fieldname ? { fieldname: '', options: [] } : p)), 160)}
              onChange={(e) => {
                onChange(e.target.value);
                loadInlineSuggestions(e.target.value);
              }}
              placeholder={targetDt ? t('desk.selectItemTitle', { name: translateErpLabel(targetDt, i18n.language) }) : ''}
            />
            {!disabled && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: 42, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  if (!targetDt) return;
                  setLinkModal({
                    open: true,
                    targetDoctype: targetDt,
                    label: translateErpLabel(field.label || field.fieldname, i18n.language),
                    filters: field.linkFilters || undefined,
                    onPick: (picked) => onChange(picked),
                  });
                }}
                title={targetDt ? t('desk.searchItemTitle', { name: translateErpLabel(targetDt, i18n.language) }) : ''}
              >
                <Search size={16} />
              </button>
            )}
          </div>
          {!disabled && isInlineOpen && (
            <div className="qe-suggestions">
              {inlineLinkState.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="qe-suggestion-item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt.value);
                    setInlineLinkState({ fieldname: '', options: [] });
                  }}
                >
                  <strong>{opt.value}</strong>
                  {opt.description && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (field.fieldtype === 'Check' && field.fieldname === 'disabled' && doctype === 'Supplier') {
      // keep standard check
    }
    if (['Int', 'Float', 'Currency', 'Percent'].includes(field.fieldtype)) {
      if (field.isReadOnlyCurrency && disabled) {
        const num = Number(value) || 0;
        const sym = field.useCompanyCurrency ? compCurrSymbol : currSymbol;
        return (
          <div className="form-input form-input-readonly-curr">
            {sym}{' '}
            {num.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
        );
      }
      return (
        <input
          type="number"
          step={field.fieldtype === 'Int' ? '1' : 'any'}
          className="form-input"
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }

    if (['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Material Request', 'Purchase Order'].includes(doctype) && (field.fieldname === 'scan_barcode' || normalizeLabelText(field.label) === 'scan barcode')) {
      return (
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className="form-input"
            value={value ?? ''}
            disabled={disabled}
            placeholder={t('quotation.scanBarcodePlaceholder')}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !disabled && e.currentTarget.value.trim()) {
                e.preventDefault();
                handleBarcodeLookup(e.currentTarget.value);
              }
            }}
          />
          {!disabled && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: 42, padding: 0, flexShrink: 0 }}
              onClick={() => setScannerOpen(true)}
              title={t('quotation.scanBarcodeTitle')}
              aria-label={t('quotation.scanBarcodeTitle')}
            >
              <ScanBarcode size={17} />
            </button>
          )}
        </div>
      );
    }

    if (field.fieldtype === 'Date') {
      return (
        <FrappeDatePicker
          className="form-input"
          value={value ?? ''}
          disabled={disabled}
          onChange={onChange}
        />
      );
    }

    if (
      (['Quotation', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice'].includes(doctype) &&
        (field.fieldtype === 'Text Editor' ||
          field.fieldname === 'terms' ||
          normalizeLabelText(field.label) === 'term details' ||
          normalizeLabelText(field.label) === 'terms details' ||
          normalizeLabelText(field.label) === 'terms and conditions details')) ||
      (doctype === 'Item' && field.fieldname === 'description') ||
      (doctype === 'Email Account' && field.fieldtype === 'Text Editor') ||
      (doctype === 'Email Template' && field.fieldtype === 'Text Editor')
    ) {
      return (
        <RichTextEditor
          value={value ?? ''}
          disabled={disabled}
          placeholder={t('quotation.termsPlaceholder')}
          onChange={onChange}
        />
      );
    }

    if (field.fieldtype === 'Password') {
      const shown = Boolean(revealedPasswords[field.fieldname]);
      return (
        <div className="ea-password-wrap">
          <input
            type={shown ? 'text' : 'password'}
            className="form-input"
            style={{ paddingRight: 36 }}
            value={value ?? ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
          />
          <button
            type="button"
            className="ea-password-eye"
            onClick={() =>
              setRevealedPasswords((prev) => ({
                ...prev,
                [field.fieldname]: !prev[field.fieldname],
              }))
            }
            aria-label={shown ? 'Hide password' : 'Show password'}
          >
            {shown ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      );
    }

    if (field.fieldtype === 'Attach' || field.fieldtype === 'Attach Image') {
      const fileUrl = String(value || '').trim();
      const handleAttachFieldUpload = async (e) => {
        const picked = e.target.files?.[0];
        e.target.value = '';
        if (!picked) return;
        setSaving(true);
        setError('');
        try {
          const uploaded = await uploadDocFile(
            doctype,
            doc.name || doc.letter_head_name || 'temp',
            picked
          );
          const nextUrl = uploaded?.file_url || uploaded?.message?.file_url || '';
          if (nextUrl) onChange(nextUrl);
          if (!isNew && doc.name) {
            getDocAttachments(doctype, doc.name).then(setAttachments).catch(() => {});
          }
        } catch (err) {
          setError(err?.message || t('common.saveError'));
        } finally {
          setSaving(false);
        }
      };

      return (
        <div className="lh-attach-wrap">
          {fileUrl ? (
            <div className="lh-attach-pill">
              <a
                href={resolveFileUrl(fileUrl)}
                target="_blank"
                rel="noreferrer"
                className="lh-attach-link"
              >
                <Link2 size={13} />
                <span>{fileUrl}</span>
              </a>
              {!disabled && (
                <button
                  type="button"
                  className="lh-attach-clear-btn"
                  onClick={() => onChange('')}
                >
                  {translateErpLabel('Clear', i18n.language)}
                </button>
              )}
            </div>
          ) : (
            <label className={`btn btn-secondary btn-sm lh-attach-btn ${disabled ? 'disabled' : ''}`}>
              <span>{translateErpLabel('Attach', i18n.language)}</span>
              {!disabled && (
                <input
                  type="file"
                  accept={field.fieldtype === 'Attach Image' ? 'image/*' : '*/*'}
                  style={{ display: 'none' }}
                  onChange={handleAttachFieldUpload}
                />
              )}
            </label>
          )}
        </div>
      );
    }

    if (field.isCodeEditor) {
      const codeStr = String(value ?? '');
      const lineCount = Math.max(1, codeStr.split('\n').length);
      const isExpanded = Boolean(expandedCodeFields[field.fieldname]);
      return (
        <div className="pr-code-editor-wrap">
          {field.hasCodePreview && (
            <div style={{ marginBottom: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm pr-expand-btn"
                onClick={() =>
                  setCodePreviewModal({
                    open: true,
                    title: translateErpLabel(field.label || 'Preview', i18n.language),
                    html: codeStr,
                  })
                }
              >
                {translateErpLabel('Preview', i18n.language)}
              </button>
            </div>
          )}
          <div className={`pr-code-box ${isExpanded ? 'expanded' : ''}`}>
            <div className="pr-code-gutter" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, idx) => (
                <div key={idx + 1} className="pr-code-line-no">
                  {idx + 1}
                </div>
              ))}
            </div>
            <textarea
              className="pr-code-textarea"
              value={codeStr}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
          {field.helperKey && (
            <p className="items-field-help" style={{ marginTop: 6 }}>
              {t(field.helperKey)}
            </p>
          )}
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm pr-expand-btn"
              onClick={() =>
                setExpandedCodeFields((prev) => ({
                  ...prev,
                  [field.fieldname]: !prev[field.fieldname],
                }))
              }
            >
              {isExpanded ? t('itemsModule.collapseBtn') : t('itemsModule.expandBtn')}
            </button>
          </div>
        </div>
      );
    }

    if (
      (doctype === 'Sales Invoice' &&
        (field.fieldname === 'get_advances' || normalizeLabelText(field.label) === 'get advances received')) ||
      (doctype === 'Purchase Invoice' &&
        (field.fieldname === 'get_advances' || normalizeLabelText(field.label) === 'get advances paid'))
    ) {
      return (
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={disabled || saving}
            onClick={handleGetAdvances}
          >
            {translateErpLabel(
              field.label || (doctype === 'Purchase Invoice' ? 'Get Advances Paid' : 'Get Advances Received'),
              i18n.language
            )}
          </button>
        </div>
      );
    }

    if (field.isColorPicker || field.fieldtype === 'Color') {
      const presetColors = [
        '#1f272e', '#687178', '#d32f2f', '#e65100', '#ed8936', '#b7791f', '#2f855a',
        '#00897b', '#0097a7', '#1e88e5', '#5e35b1', '#8e24aa', '#d81b60',
      ];
      const currentHex = String(value || '').trim();
      const isPickerOpen = openColorPickerField === field.fieldname;
      return (
        <div className="hl-color-wrap">
          <button
            type="button"
            className="hl-color-trigger"
            disabled={disabled}
            onClick={() => setOpenColorPickerField((prev) => (prev === field.fieldname ? '' : field.fieldname))}
          >
            <span
              className={`hl-color-swatch ${currentHex ? 'filled' : 'wheel'}`}
              style={currentHex ? { background: currentHex } : undefined}
            />
            <span className={currentHex ? 'hl-color-val' : 'hl-color-placeholder'}>
              {currentHex || t('holidayListModule.chooseColor')}
            </span>
          </button>
          {isPickerOpen && !disabled && (
            <div className="hl-color-popover" onClick={(e) => e.stopPropagation()}>
              <div className="hl-color-native-row">
                <input
                  type="color"
                  className="hl-color-spectrum"
                  value={/^#[0-9a-f]{6}$/i.test(currentHex) ? currentHex : '#d32f2f'}
                  onChange={(e) => onChange(e.target.value)}
                />
                <input
                  type="text"
                  className="form-input"
                  value={currentHex}
                  placeholder="#rrggbb"
                  onChange={(e) => onChange(e.target.value)}
                  style={{ height: 30, fontSize: 12.5 }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onChange('');
                    setOpenColorPickerField('');
                  }}
                >
                  {t('listFilter.clear')}
                </button>
              </div>
              <div className="hl-color-dots">
                {presetColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`hl-color-dot ${currentHex.toLowerCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    onClick={() => {
                      onChange(hex);
                      setOpenColorPickerField('');
                    }}
                    title={hex}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (['Small Text', 'Text', 'Long Text', 'Text Editor', 'Code'].includes(field.fieldtype)) {
      return (
        <textarea
          rows={field.rows || 2}
          className="form-textarea"
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }

    if (field.fieldtype === 'Table MultiSelect' || Array.isArray(value)) {
      const selectedRows = Array.isArray(value) ? value : [];
      const linkTargetDt = field.childLinkDoctype || 'Role';
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {selectedRows.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {selectedRows.map((r, idx) => {
                const labelVal = typeof r === 'object' && r ? (r.role || r.user || r.name || '') : String(r || '');
                return (
                  <span key={`${labelVal}-${idx}`} className="chip active" style={{ minHeight: 26, fontSize: 12, padding: '0 8px', gap: 6 }}>
                    <span>{labelVal}</span>
                    {!disabled && (
                      <button
                        type="button"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', display: 'inline-flex' }}
                        onClick={() => onChange(selectedRows.filter((_, i) => i !== idx))}
                        aria-label={t('common.delete')}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="form-input"
              readOnly
              value=""
              disabled={disabled}
              placeholder={disabled ? '' : t('desk.selectItemTitle', { name: translateErpLabel(linkTargetDt, i18n.language) })}
              onClick={() => {
                if (disabled) return;
                setLinkModal({
                  open: true,
                  targetDoctype: linkTargetDt,
                  label: translateErpLabel(field.label || field.fieldname, i18n.language),
                  onPick: (picked) => {
                    if (!picked) return;
                    const exists = selectedRows.some((r) => (typeof r === 'object' && r ? r.role || r.name : r) === picked);
                    if (!exists) onChange([...selectedRows, { role: picked }]);
                  },
                });
              }}
            />
          </div>
        </div>
      );
    }

    return (
      <input
        type="text"
        className="form-input"
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  };

  const badge = meta?.is_submittable && !isNew ? docStatusBadge(doc.docstatus) : null;

  const localizedDoctype = translateErpLabel(doctype, i18n.language);

  return (
    <AppShell
      title={isSingle ? localizedDoctype : isNew ? `New ${doctype}` : doc.name || localizedDoctype}
      subtitle={isSingle ? undefined : localizedDoctype}
      showBack
    >
      {loading ? (
        <AkurenLoader size="md" label={localizedDoctype} />
      ) : (
        <div className="stack-md">
          {error && <div className="banner banner-danger">{error}</div>}
          {success && <div className="banner banner-success">{success}</div>}

          {/* Action Toolbar */}
          <div className="erp-card erp-card-amber row-between" style={{ flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 15 }}>
                {isSingle
                  ? localizedDoctype
                  : isNew
                  ? translateErpLabel(`New ${doctype}`, i18n.language)
                  : doc.name}
              </strong>
              {badge && <span className={`badge ${badge.className}`}>{t(badge.labelKey)}</span>}
              {doctype === 'Purchase Order' && !isNew && doc.status && (
                <span
                  className={`dlv-status-pill ${
                    ['Approved', 'Completed', 'Delivered', 'Submitted'].includes(doc.status)
                      ? 'active'
                      : ['Cancelled', 'Draft', 'Closed'].includes(doc.status)
                      ? 'disabled'
                      : ['To Receive and Bill', 'To Bill', 'To Receive', 'On Hold'].includes(doc.status)
                      ? 'warning'
                      : 'enabled'
                  }`}
                >
                  {translateErpLabel(doc.status, i18n.language)}
                </span>
              )}
              {!isSingle && isNew && <span className="badge badge-warning">{t('desk.notSaved')}</span>}
              {doctype === 'Bank Clearance' && (
                <span className="badge badge-warning">{t('desk.notSaved')}</span>
              )}
              {(['Letter Head', 'Financial Report Template'].includes(doctype) && !isNew) || doctype === 'Currency Exchange Settings' ? (
                <span className={`dlv-status-pill ${!Number(doc.disabled) ? 'enabled' : 'disabled'}`}>
                  {!Number(doc.disabled) ? t('common.enabled') : t('common.disabled')}
                </span>
              ) : null}
              {doctype === 'Mode of Payment' && !isNew && (
                <span className={`dlv-status-pill ${Number(doc.enabled) !== 0 ? 'enabled' : 'disabled'}`}>
                  {Number(doc.enabled) !== 0 ? t('common.enabled') : t('common.disabled')}
                </span>
              )}
              {doctype === 'Email Account' && !isNew && (() => {
                const eaLabel = Number(doc.default_outgoing)
                  ? 'Default Sending'
                  : Number(doc.default_incoming)
                  ? 'Default Inbox'
                  : Number(doc.enable_incoming) || Number(doc.enable_outgoing)
                  ? 'Active'
                  : 'Inactive';
                const eaEnabled = Boolean(
                  Number(doc.default_outgoing) ||
                    Number(doc.default_incoming) ||
                    Number(doc.enable_incoming) ||
                    Number(doc.enable_outgoing)
                );
                return (
                  <span className={`dlv-status-pill ${eaEnabled ? 'enabled' : 'disabled'}`}>
                    {translateErpLabel(eaLabel, i18n.language)}
                  </span>
                );
              })()}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {doctype === 'Purchase Order' && !isNew && isSubmitted && (
                <>
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={saving}
                      onClick={() => {
                        setPoCreateOpen(false);
                        setPoStatusOpen((v) => !v);
                      }}
                    >
                      <span>{translateErpLabel('Status', i18n.language)}</span>
                      <ChevronDown size={14} />
                    </button>
                    {poStatusOpen && (
                      <div className="dlv-popover" style={{ minWidth: 140, right: 0, left: 'auto' }}>
                        {doc.status !== 'Closed' ? (
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setPoStatusOpen(false);
                              handlePoUpdateStatus('Closed');
                            }}
                          >
                            <span>{translateErpLabel('Close', i18n.language)}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setPoStatusOpen(false);
                              handlePoUpdateStatus('Submitted');
                            }}
                          >
                            <span>{translateErpLabel('Re-open', i18n.language)}</span>
                          </button>
                        )}
                        {doc.status !== 'On Hold' ? (
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setPoStatusOpen(false);
                              handlePoUpdateStatus('On Hold');
                            }}
                          >
                            <span>{translateErpLabel('Hold', i18n.language)}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setPoStatusOpen(false);
                              handlePoUpdateStatus('Submitted');
                            }}
                          >
                            <span>{translateErpLabel('Resume', i18n.language)}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={saving}
                      onClick={() => {
                        setPoStatusOpen(false);
                        setPoCreateOpen((v) => !v);
                      }}
                    >
                      <span>{t('common.create')}</span>
                      <ChevronDown size={14} />
                    </button>
                    {poCreateOpen && (
                      <div className="dlv-popover" style={{ minWidth: 170, right: 0, left: 'auto' }}>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setPoCreateOpen(false);
                            handlePoCreateDoc('Purchase Receipt');
                          }}
                        >
                          <span>{translateErpLabel('Purchase Receipt', i18n.language)}</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setPoCreateOpen(false);
                            handlePoCreateDoc('Purchase Invoice');
                          }}
                        >
                          <span>{translateErpLabel('Purchase Invoice', i18n.language)}</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setPoCreateOpen(false);
                            handlePoCreateDoc('Payment Entry');
                          }}
                        >
                          <span>{translateErpLabel('Payment', i18n.language)}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {!isSingle && !isNew && doc.name && (
                <a
                  href={buildApiUrl(
                    `/printview?doctype=${encodeURIComponent(doctype)}&name=${encodeURIComponent(doc.name)}`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <Printer size={15} />
                  <span>{t('common.print')}</span>
                </a>
              )}

              {!isSingle && doctype !== 'Journal Entry' && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowAllFields((v) => !v)}
                >
                  {showAllFields ? t('desk.compactFields') : t('desk.allFields')}
                </button>
              )}

              {doctype === 'Journal Entry' && !isSubmitted && !isCancelled && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => setQuickJeOpen(true)}
                >
                  {t('journalEntry.quickEntryBtn')}
                </button>
              )}

              {['Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Material Request', 'Request for Quotation', 'Purchase Order'].includes(doctype) && !isSubmitted && !isCancelled && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={saving}
                    onClick={() => {
                      setRfqToolsOpen(false);
                      setGetItemsOpen((v) => !v);
                    }}
                  >
                    <span>{t('salesOrder.getItemsFrom')}</span>
                    <ChevronDown size={14} />
                  </button>
                  {getItemsOpen && (
                    <div className="dlv-popover" style={{ minWidth: 165, right: 0, left: 'auto' }}>
                      {doctype === 'Purchase Order' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Product Bundle',
                                label: translateErpLabel('Product Bundle', i18n.language),
                                onPick: (pickedPb) => handlePullPoItems('Product Bundle', pickedPb),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Product Bundle', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Material Request',
                                label: translateErpLabel('Material Request', i18n.language),
                                onPick: (pickedMr) => handlePullPoItems('Material Request', pickedMr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Material Request', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Supplier Quotation',
                                label: translateErpLabel('Supplier Quotation', i18n.language),
                                onPick: (pickedSq) => handlePullPoItems('Supplier Quotation', pickedSq),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Supplier Quotation', i18n.language)}</span>
                          </button>
                        </>
                      ) : doctype === 'Request for Quotation' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Material Request',
                                label: translateErpLabel('Material Request', i18n.language),
                                onPick: (pickedMr) => handlePullRfqItems('Material Request', pickedMr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Material Request', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Opportunity',
                                label: translateErpLabel('Opportunity', i18n.language),
                                onPick: (pickedOpp) => handlePullRfqItems('Opportunity', pickedOpp),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Opportunity', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Supplier',
                                label: translateErpLabel('Possible Supplier', i18n.language),
                                onPick: (pickedSup) => handleAppendRfqSupplier(pickedSup),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Possible Supplier', i18n.language)}</span>
                          </button>
                        </>
                      ) : doctype === 'Material Request' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'BOM',
                                label: translateErpLabel('Bill of Materials', i18n.language),
                                onPick: (pickedBom) => handlePullItemsFromMaterialSource('BOM', pickedBom),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Bill of Materials', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Sales Order',
                                label: translateErpLabel('Sales Order', i18n.language),
                                onPick: (pickedSo) => handlePullItemsFromSalesOrder(pickedSo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Sales Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Product Bundle',
                                label: translateErpLabel('Product Bundle', i18n.language),
                                onPick: (pickedPb) =>
                                  handlePullItemsFromMaterialSource('Product Bundle', pickedPb),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Product Bundle', i18n.language)}</span>
                          </button>
                        </>
                      ) : doctype === 'Sales Order' ? (
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setGetItemsOpen(false);
                            setLinkModal({
                              open: true,
                              targetDoctype: 'Quotation',
                              label: translateErpLabel('Quotation', i18n.language),
                              onPick: (pickedQtn) => handlePullItemsFromQuotation(pickedQtn),
                            });
                          }}
                        >
                          <span>{translateErpLabel('Quotation', i18n.language)}</span>
                        </button>
                      ) : doctype === 'Delivery Note' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Sales Order',
                                label: translateErpLabel('Sales Order', i18n.language),
                                onPick: (pickedSo) => handlePullItemsFromSalesOrder(pickedSo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Sales Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Pick List',
                                label: translateErpLabel('Pick List', i18n.language),
                                onPick: (pickedPl) => handlePullItemsFromPickList(pickedPl),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Pick List', i18n.language)}</span>
                          </button>
                        </>
                      ) : doctype === 'Purchase Invoice' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Order',
                                label: translateErpLabel('Purchase Order', i18n.language),
                                onPick: (pickedPo) => handlePullItemsFromBuyingDoc('Purchase Order', pickedPo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Receipt',
                                label: translateErpLabel('Purchase Receipt', i18n.language),
                                onPick: (pickedPr) => handlePullItemsFromBuyingDoc('Purchase Receipt', pickedPr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Receipt', i18n.language)}</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Sales Order',
                                label: translateErpLabel('Sales Order', i18n.language),
                                onPick: (pickedSo) => handlePullItemsFromSalesOrder(pickedSo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Sales Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Quotation',
                                label: translateErpLabel('Quotation', i18n.language),
                                onPick: (pickedQtn) => handlePullItemsFromQuotation(pickedQtn),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Quotation', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Timesheet',
                                label: translateErpLabel('Timesheet', i18n.language),
                                onPick: (pickedTs) => handlePullItemsFromTimesheet(pickedTs),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Timesheet', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Delivery Note',
                                label: translateErpLabel('Delivery Note', i18n.language),
                                onPick: (pickedDn) => handlePullItemsFromDeliveryNote(pickedDn),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Delivery Note', i18n.language)}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(doctype === 'Request for Quotation' || doctype === 'Purchase Order') && !isSubmitted && !isCancelled && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={saving}
                    onClick={() => {
                      setGetItemsOpen(false);
                      setRfqToolsOpen((v) => !v);
                    }}
                  >
                    <span>{translateErpLabel('Tools', i18n.language)}</span>
                    <ChevronDown size={14} />
                  </button>
                  {rfqToolsOpen && (
                    <div className="dlv-popover" style={{ minWidth: 210, right: 0, left: 'auto' }}>
                      {doctype === 'Purchase Order' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setRfqToolsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Material Request',
                                label: translateErpLabel('Link to Material Requests', i18n.language),
                                onPick: (pickedMr) => handlePullPoItems('Material Request', pickedMr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Link to Material Requests', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setRfqToolsOpen(false);
                              handleUpdatePoLastPurchaseRates();
                            }}
                          >
                            <span>{translateErpLabel('Update Rate as per Last Purchase', i18n.language)}</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setRfqToolsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Material Request',
                                label: translateErpLabel('Link to Material Requests', i18n.language),
                                onPick: (pickedMr) => handlePullRfqItems('Material Request', pickedMr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Link to Material Requests', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setRfqToolsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Supplier',
                                label: translateErpLabel('Get Suppliers', i18n.language),
                                onPick: (pickedSup) => handleAppendRfqSupplier(pickedSup),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Get Suppliers', i18n.language)}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {doctype === 'Price List' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    navigate(
                      `/doctype/${encodeURIComponent('Item Price')}${
                        !isNew && doc.name ? `?price_list=${encodeURIComponent(doc.name)}` : ''
                      }`
                    )
                  }
                >
                  <span>{t('itemsModule.addEditPrices')}</span>
                </button>
              )}

              {doctype === 'User Permission' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    navigate(
                      `/desk/query-report/${encodeURIComponent('Permitted Documents For User')}${
                        doc.user ? `?user=${encodeURIComponent(doc.user)}` : ''
                      }`
                    )
                  }
                >
                  <span>{t('userPermissionModule.viewPermittedDocuments')}</span>
                </button>
              )}

              {doctype === 'Financial Report Template' && !isNew && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setAccountCoverageOpen(true)}
                  >
                    <span>{translateErpLabel('View Account Coverage', i18n.language)}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const rt = doc.report_type;
                      const reportName =
                        rt === 'Balance Sheet'
                          ? 'Balance Sheet'
                          : rt === 'Cash Flow'
                          ? 'Cash Flow'
                          : 'Profit and Loss Statement';
                      navigate(
                        `/desk/query-report/${encodeURIComponent(reportName)}?report_template=${encodeURIComponent(
                          doc.name || ''
                        )}`
                      );
                    }}
                  >
                    <span>{translateErpLabel('View Report', i18n.language)}</span>
                  </button>
                  <div style={{ position: 'relative' }} ref={singleMoreRef}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ width: 34, padding: 0 }}
                      onClick={() => setSingleMoreOpen((v) => !v)}
                      title={t('common.moreOptions')}
                      aria-label={t('common.moreOptions')}
                    >
                      <MoreHorizontal size={15} />
                    </button>
                    {singleMoreOpen && (
                      <div className="dlv-popover ps-more-popover">
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            window.dispatchEvent(new CustomEvent('akuren:toggle-sidebar'));
                          }}
                        >
                          <span>{translateErpLabel('Toggle Sidebar', i18n.language)}</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            setEmailForm((p) => ({ ...p, subject: p.subject || doc.name || doctype }));
                            setEmailModalOpen(true);
                          }}
                        >
                          <span>{translateErpLabel('Email', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Ctrl+E</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            loadForm();
                          }}
                        >
                          <span>{translateErpLabel('Reload', i18n.language)}</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            handleDelete();
                          }}
                        >
                          <span>{t('common.delete')}</span>
                          <span className="ps-shortcut-hint">Shift+Ctrl+D</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            const { name: _dropName, creation: _c, modified: _m, ...cloneFields } = doc || {};
                            navigate(`/doctype/${encodeURIComponent(doctype)}/new`, {
                              state: { prefill: { ...cloneFields, template_name: '' } },
                            });
                          }}
                        >
                          <span>{translateErpLabel('Duplicate', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Shift+D</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            navigate(`/doctype/${encodeURIComponent(doctype)}/new`);
                          }}
                        >
                          <span>{translateErpLabel(`New ${doctype}`, i18n.language)}</span>
                          <span className="ps-shortcut-hint">Ctrl+B</span>
                        </button>
                        <div className="ps-menu-divider" />
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            setJumpQuery('');
                            setJumpModalOpen(true);
                          }}
                        >
                          <span>{translateErpLabel('Jump to field', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Ctrl+J</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            if (navigator.clipboard?.writeText) {
                              navigator.clipboard
                                .writeText(JSON.stringify(doc || {}, null, 2))
                                .then(() => setSuccess(t('listTools.actionCopy')))
                                .catch(() => {});
                            }
                          }}
                        >
                          <span>{t('listTools.actionCopy')}</span>
                        </button>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            setRemindModalOpen(true);
                          }}
                        >
                          <span>{translateErpLabel('Remind Me', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Shift+R</span>
                        </button>
                        <button
                          type="button"
                          className={`dlv-menu-row ${undoStack.length === 0 ? 'disabled' : ''}`}
                          onClick={() => {
                            if (undoStack.length === 0) return;
                            setSingleMoreOpen(false);
                            handleUndo();
                          }}
                        >
                          <span>{translateErpLabel('Undo', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Ctrl+Z</span>
                        </button>
                        <button
                          type="button"
                          className={`dlv-menu-row ${redoStack.length === 0 ? 'disabled' : ''}`}
                          onClick={() => {
                            if (redoStack.length === 0) return;
                            setSingleMoreOpen(false);
                            handleRedo();
                          }}
                        >
                          <span>{translateErpLabel('Redo', i18n.language)}</span>
                          <span className="ps-shortcut-hint">Ctrl+Y</span>
                        </button>
                        <div className="ps-menu-divider" />
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setSingleMoreOpen(false);
                            navigate(`/settings/Customize%20Form?doc_type=${encodeURIComponent(doctype)}`);
                          }}
                        >
                          <span>{translateErpLabel('Customize', i18n.language)}</span>
                        </button>
                        <a
                          href="https://docs.erpnext.com/docs/user/manual/en/accounts/financial-report-template"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="dlv-menu-row"
                          onClick={() => setSingleMoreOpen(false)}
                        >
                          <span>{t('quotation.documentationBtn')}</span>
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    )}
                  </div>
                </>
              )}

              {doctype === 'Letter Head' && !isNew && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setLetterHeadPreviewOpen(true)}
                >
                  <span>{translateErpLabel('Preview', i18n.language)}</span>
                </button>
              )}

              {['Print Settings', 'System Settings', 'Global Defaults', 'Accounts Settings', 'Subscription Settings', 'Currency Exchange Settings'].includes(doctype) && (
                <div style={{ position: 'relative' }} ref={singleMoreRef}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: 34, padding: 0 }}
                    onClick={() => setSingleMoreOpen((v) => !v)}
                    title={t('common.moreOptions')}
                    aria-label={t('common.moreOptions')}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                  {singleMoreOpen && (
                    <div className="dlv-popover ps-more-popover">
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          window.dispatchEvent(new CustomEvent('akuren:toggle-sidebar'));
                        }}
                      >
                        <span>{translateErpLabel('Toggle Sidebar', i18n.language)}</span>
                      </button>
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          setEmailForm((p) => ({ ...p, subject: p.subject || doc.name || doctype }));
                          setEmailModalOpen(true);
                        }}
                      >
                        <span>{translateErpLabel('Email', i18n.language)}</span>
                        <span className="ps-shortcut-hint">Ctrl+E</span>
                      </button>
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          loadForm();
                        }}
                      >
                        <span>{translateErpLabel('Reload', i18n.language)}</span>
                      </button>

                      <div className="ps-menu-divider" />

                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          setJumpQuery('');
                          setJumpModalOpen(true);
                        }}
                      >
                        <span>{translateErpLabel('Jump to field', i18n.language)}</span>
                        <span className="ps-shortcut-hint">Ctrl+J</span>
                      </button>
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          if (navigator.clipboard?.writeText) {
                            navigator.clipboard
                              .writeText(JSON.stringify(doc || {}, null, 2))
                              .then(() => setSuccess(t('listTools.actionCopy')))
                              .catch(() => {});
                          }
                        }}
                      >
                        <span>{t('listTools.actionCopy')}</span>
                      </button>
                      <button
                        type="button"
                        className="dlv-menu-row"
                        onClick={() => {
                          setSingleMoreOpen(false);
                          setRemindModalOpen(true);
                        }}
                      >
                        <span>{translateErpLabel('Remind Me', i18n.language)}</span>
                        <span className="ps-shortcut-hint">Shift+R</span>
                      </button>
                      <button
                        type="button"
                        className={`dlv-menu-row ${undoStack.length === 0 ? 'disabled' : ''}`}
                        onClick={() => {
                          if (undoStack.length === 0) return;
                          setSingleMoreOpen(false);
                          handleUndo();
                        }}
                      >
                        <span>{translateErpLabel('Undo', i18n.language)}</span>
                        <span className="ps-shortcut-hint">Ctrl+Z</span>
                      </button>
                      <button
                        type="button"
                        className={`dlv-menu-row ${redoStack.length === 0 ? 'disabled' : ''}`}
                        onClick={() => {
                          if (redoStack.length === 0) return;
                          setSingleMoreOpen(false);
                          handleRedo();
                        }}
                      >
                        <span>{translateErpLabel('Redo', i18n.language)}</span>
                        <span className="ps-shortcut-hint">Ctrl+Y</span>
                      </button>

                      <div className="ps-menu-divider" />

                      <a
                        href={
                          doctype === 'Accounts Settings'
                            ? 'https://docs.erpnext.com/docs/user/manual/en/accounts/accounts-settings'
                            : doctype === 'Subscription Settings'
                            ? 'https://docs.erpnext.com/docs/user/manual/en/accounts/subscription-settings'
                            : doctype === 'Currency Exchange Settings'
                            ? 'https://docs.erpnext.com/docs/user/manual/en/accounts/currency-exchange-settings'
                            : 'https://docs.erpnext.com/docs/user/manual/en/print-settings'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="dlv-menu-row"
                        onClick={() => setSingleMoreOpen(false)}
                      >
                        <span>{t('quotation.documentationBtn')}</span>
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {doctype === 'Role' && (
                <>
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setRoleActionOpen(false);
                        setRoleViewOpen((v) => !v);
                      }}
                    >
                      <span>{translateErpLabel('View', i18n.language)}</span>
                      <ChevronDown size={13} />
                    </button>
                    {roleViewOpen && (
                      <div className="dlv-popover" style={{ minWidth: 215, right: 0, left: 'auto' }}>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setRoleViewOpen(false);
                            const rName = !isNew && doc.name ? doc.name : doc.role_name || '';
                            navigate(
                              rName
                                ? `/page/permission-manager?role=${encodeURIComponent(rName)}`
                                : '/page/permission-manager'
                            );
                          }}
                        >
                          <span>{translateErpLabel('Role Permissions Manager', i18n.language)}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setRoleViewOpen(false);
                        setRoleActionOpen((v) => !v);
                      }}
                    >
                      <span>{translateErpLabel('Action', i18n.language)}</span>
                      <ChevronDown size={13} />
                    </button>
                    {roleActionOpen && (
                      <div className="dlv-popover" style={{ minWidth: 165, right: 0, left: 'auto' }}>
                        <button
                          type="button"
                          className="dlv-menu-row"
                          onClick={() => {
                            setRoleActionOpen(false);
                            const defaultRand = `new-role-${Math.random().toString(36).slice(2, 12)}`;
                            setReplicateRoleName(doc.name ? `${doc.name}-copy` : defaultRand);
                            setReplicateModalOpen(true);
                          }}
                        >
                          <span>{translateErpLabel('Replicate Role', i18n.language)}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {doctype === 'Bank Clearance' && (
                <>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      Array.isArray(doc.payment_entries) && doc.payment_entries.length > 0
                        ? 'btn-secondary'
                        : 'btn-primary'
                    }`}
                    disabled={saving}
                    onClick={handleBankClearanceGetEntries}
                  >
                    <span>{t('bankClearanceModule.getPaymentEntries')}</span>
                  </button>
                  {Array.isArray(doc.payment_entries) && doc.payment_entries.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={saving}
                      onClick={handleBankClearanceUpdateDates}
                    >
                      <span>{t('bankClearanceModule.updateClearanceDate')}</span>
                    </button>
                  )}
                </>
              )}

              {!isSubmitted && !isCancelled && doctype !== 'Bank Clearance' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={handleSave}
                >
                  <Save size={15} />
                  <span>{saving ? t('common.saving') : t('common.save')}</span>
                </button>
              )}

              {Boolean(meta?.is_submittable) && !isSubmitted && !isCancelled && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={saving}
                  onClick={handleSubmit}
                >
                  <Check size={15} />
                  <span>{t('common.submit')}</span>
                </button>
              )}

              {Boolean(meta?.is_submittable) && isSubmitted && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={saving}
                  onClick={handleCancel}
                >
                  <XCircle size={15} />
                  <span>{t('common.cancel')}</span>
                </button>
              )}

              {!isSingle && !isNew && !isSubmitted && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={saving}
                  onClick={handleDelete}
                >
                  <Trash2 size={15} />
                  <span>{t('common.delete')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Frappe Form Tabs */}
          {visibleTabs.length > 1 && (
            <div className="chip-row">
              {visibleTabs.map((tb, idx) => (
                <button
                  key={`${tb.label}-${idx}`}
                  type="button"
                  className={`chip ${safeActiveTab === idx ? 'active' : ''}`}
                  onClick={() => setActiveTab(idx)}
                >
                  {translateErpLabel(tb.label, i18n.language)}
                </button>
              ))}
            </div>
          )}

          {(() => {
            const renderTableField = (field, disabled) => {
              const cMeta = childMetas[field.options];
              const childFields = getChildTableColumns(field, cMeta);
              const rows = Array.isArray(doc[field.fieldname]) ? doc[field.fieldname] : [];
              const gridCfg = getGridTableConfig(doctype, field);

              if (gridCfg.isGrid) {
                const pickedSet = new Set(selectedGridRows[field.fieldname] || []);
                const allChecked = rows.length > 0 && pickedSet.size === rows.length;
                const tableDisplayTitle = field.label
                  ? translateErpLabel(field.label, i18n.language)
                  : '';
                const gridPageSize = 50;
                const gridPageCount = rows.length > gridPageSize ? Math.ceil(rows.length / gridPageSize) : 1;
                const safeGridPage = Math.min(Math.max(1, gridPageMap[field.fieldname] || 1), gridPageCount);
                const gridStart = (safeGridPage - 1) * gridPageSize;
                const visibleGridRows =
                  rows.length > gridPageSize
                    ? rows.slice(gridStart, gridStart + gridPageSize).map((r, i) => ({ r, rIdx: gridStart + i }))
                    : rows.map((r, rIdx) => ({ r, rIdx }));
                return (
                  <div key={field.fieldname} className="grid-import-section">
                    {tableDisplayTitle && <div className="grid-import-title">{tableDisplayTitle}</div>}
                    {field.subtitleKey && (
                      <p className="items-section-sub" style={{ marginTop: 0, marginBottom: 8 }}>
                        {t(field.subtitleKey)}
                      </p>
                    )}
                    <div className="grid-import-table-wrap">
                      <table className="grid-import-table">
                        <thead>
                          <tr>
                            <th className="grid-col-check">
                              <input
                                type="checkbox"
                                checked={allChecked}
                                disabled={disabled || rows.length === 0}
                                onChange={() => toggleAllGridRows(field.fieldname, rows.length)}
                              />
                            </th>
                            <th className="grid-col-no">{t('gridImport.noCol')}</th>
                            {childFields.map((cf) => (
                              <th key={cf.fieldname}>
                                <span>
                                  {['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Purchase Order'].includes(doctype)
                                    ? ['min_price', 'max_price'].includes(cf.fieldname)
                                      ? translateErpLabel(cf.label || cf.fieldname, i18n.language)
                                      : getDocCurrencyLabel(cf, docCurrency, i18n.language, doctype)
                                    : translateErpLabel(cf.label || cf.fieldname, i18n.language)}
                                </span>
                                {cf.reqd ? <span className="grid-req-star"> *</span> : null}
                              </th>
                            ))}
                            <th className="grid-col-gear">
                              <button
                                type="button"
                                className="grid-icon-btn"
                                onClick={() => setColConfigField(field)}
                                title={t('gridImport.configureColumns')}
                                aria-label={t('gridImport.configureColumns')}
                              >
                                <Settings size={14} />
                              </button>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={childFields.length + 3}
                                style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 14 }}
                              >
                                {t('desk.noRows')}
                              </td>
                            </tr>
                          ) : (
                            visibleGridRows.map(({ r, rIdx }) => (
                              <tr key={r.name || rIdx}>
                                <td className="grid-col-check">
                                  <input
                                    type="checkbox"
                                    checked={pickedSet.has(rIdx)}
                                    disabled={disabled}
                                    onChange={() => toggleGridRowSelected(field.fieldname, rIdx)}
                                  />
                                </td>
                                <td className="grid-col-no">{rIdx + 1}</td>
                                {childFields.map((cf) => {
                                  const isNum = ['Int', 'Float', 'Currency', 'Percent'].includes(cf.fieldtype);
                                  const isCurr = cf.fieldtype === 'Currency';
                                  const cellReadOnly = disabled || Boolean(cf.read_only);
                                  const rawCellVal = r[cf.fieldname];
                                  return (
                                    <td key={cf.fieldname} className={isNum ? 'grid-cell-num' : ''}>
                                      {isCurr && cellReadOnly ? (
                                        <span className="grid-currency-readonly">
                                          {currSymbol}{' '}
                                          {(Number(rawCellVal) || 0).toLocaleString('en-IN', {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 2,
                                          })}
                                        </span>
                                      ) : cf.fieldtype === 'Check' ? (
                                        <input
                                          type="checkbox"
                                          checked={Boolean(Number(rawCellVal))}
                                          disabled={cellReadOnly}
                                          onChange={(e) =>
                                            updateChildCell(
                                              field.fieldname,
                                              rIdx,
                                              cf.fieldname,
                                              e.target.checked ? 1 : 0
                                            )
                                          }
                                        />
                                      ) : cf.fieldtype === 'Select' ? (
                                        <select
                                          className="grid-cell-input"
                                          value={rawCellVal ?? ''}
                                          disabled={cellReadOnly}
                                          onChange={(e) =>
                                            updateChildCell(field.fieldname, rIdx, cf.fieldname, e.target.value)
                                          }
                                        >
                                          <option value="">{t('common.select')}</option>
                                          {String(cf.options || '')
                                            .split('\n')
                                            .map((o) => o.trim())
                                            .filter(Boolean)
                                            .map((o) => (
                                              <option key={o} value={o}>
                                                {translateErpLabel(o, i18n.language)}
                                              </option>
                                            ))}
                                        </select>
                                      ) : (cf.fieldtype === 'Link' || cf.fieldtype === 'Dynamic Link') ? (
                                        <div className="grid-cell-link">
                                          <input
                                            type="text"
                                            className="grid-cell-input"
                                            value={rawCellVal ?? ''}
                                            disabled={cellReadOnly}
                                            onChange={(e) =>
                                              updateChildCell(field.fieldname, rIdx, cf.fieldname, e.target.value)
                                            }
                                          />
                                          {!cellReadOnly && (
                                            <button
                                              type="button"
                                              className="grid-icon-btn"
                                              onClick={() => {
                                                const rowTargetDt =
                                                  cf.fieldtype === 'Dynamic Link'
                                                    ? String(
                                                        r[cf.options] ||
                                                          (cf.parentFallbackField ? doc[cf.parentFallbackField] : '') ||
                                                          ''
                                                      ).trim()
                                                    : cf.options;
                                                if (!rowTargetDt) return;
                                                setLinkModal({
                                                  open: true,
                                                  targetDoctype: rowTargetDt,
                                                  label: translateErpLabel(cf.label || cf.fieldname, i18n.language),
                                                  onPick: (picked) =>
                                                    updateChildCell(field.fieldname, rIdx, cf.fieldname, picked),
                                                });
                                              }}
                                            >
                                              <Search size={12} />
                                            </button>
                                          )}
                                        </div>
                                      ) : (
                                        <input
                                          type={isNum ? 'number' : cf.fieldtype === 'Date' ? 'date' : 'text'}
                                          step={cf.fieldtype === 'Int' ? '1' : isNum ? 'any' : undefined}
                                          className={`grid-cell-input ${isNum ? 'num' : ''}`}
                                          value={rawCellVal ?? ''}
                                          disabled={cellReadOnly}
                                          onChange={(e) =>
                                            updateChildCell(field.fieldname, rIdx, cf.fieldname, e.target.value)
                                          }
                                        />
                                      )}
                                    </td>
                                  );
                                })}
                                <td className="grid-col-gear">
                                  <button
                                    type="button"
                                    className="grid-icon-btn"
                                    onClick={() => setRowEditor({ tableField: field, rowIdx: rIdx })}
                                    title={t('common.edit')}
                                    aria-label={t('common.edit')}
                                  >
                                    <Pencil size={13} />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                    {!disabled && (
                      <div className="grid-import-actions-bar">
                        <div className="grid-actions-left">
                          <button
                            type="button"
                            className="grid-action-btn"
                            onClick={() => addChildRow(field)}
                          >
                            {t('gridImport.addRowBtn')}
                          </button>
                          {gridCfg.hasMultiple && (
                            <button
                              type="button"
                              className="grid-action-btn"
                              onClick={() => setAddMultipleField(field)}
                            >
                              {t('gridImport.addMultipleBtn')}
                            </button>
                          )}
                          {pickedSet.size > 0 && (
                            <button
                              type="button"
                              className="grid-action-btn danger"
                              onClick={() => removeSelectedGridRows(field.fieldname)}
                            >
                              <Trash2 size={13} />
                              {t('common.delete')} ({pickedSet.size})
                            </button>
                          )}
                        </div>
                        {gridPageCount > 1 && (
                          <div className="frt-grid-pager">
                            <button
                              type="button"
                              className="grid-action-btn"
                              disabled={safeGridPage <= 1}
                              onClick={() => setGridPageMap((p) => ({ ...p, [field.fieldname]: 1 }))}
                            >
                              {translateErpLabel('First', i18n.language)}
                            </button>
                            <button
                              type="button"
                              className="grid-action-btn"
                              disabled={safeGridPage <= 1}
                              onClick={() => setGridPageMap((p) => ({ ...p, [field.fieldname]: safeGridPage - 1 }))}
                            >
                              ‹
                            </button>
                            <span className="frt-grid-page-label">
                              {safeGridPage} {t('listTools.ofCount')} {gridPageCount}
                            </span>
                            <button
                              type="button"
                              className="grid-action-btn"
                              disabled={safeGridPage >= gridPageCount}
                              onClick={() => setGridPageMap((p) => ({ ...p, [field.fieldname]: safeGridPage + 1 }))}
                            >
                              ›
                            </button>
                            <button
                              type="button"
                              className="grid-action-btn"
                              disabled={safeGridPage >= gridPageCount}
                              onClick={() => setGridPageMap((p) => ({ ...p, [field.fieldname]: gridPageCount }))}
                            >
                              {translateErpLabel('Last', i18n.language)}
                            </button>
                          </div>
                        )}
                        {gridCfg.hasUpload && (
                          <button
                            type="button"
                            className="grid-action-btn"
                            onClick={() => setGridImportField(field)}
                          >
                            <Upload size={13} />
                            {t('gridImport.uploadBtn')}
                          </button>
                        )}
                      </div>
                    )}
                    {disabled && gridCfg.hasUpload && rows.length > 0 && (
                      <div className="grid-import-actions-bar" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="grid-action-btn"
                          onClick={() => {
                            const headers = childFields.map((cf) => cf.label || cf.fieldname);
                            const lines = [
                              headers.join(','),
                              ...rows.map((r) =>
                                childFields
                                  .map((cf) => `"${String(r[cf.fieldname] ?? '').replace(/"/g, '""')}"`)
                                  .join(',')
                              ),
                            ];
                            const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${doc.name || doctype}-${field.fieldname}.csv`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                        >
                          {translateErpLabel('Download', i18n.language)}
                        </button>
                      </div>
                    )}
                    {!disabled && gridCfg.hasClearTable && (
                      <div style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="grid-action-btn"
                          onClick={() => {
                            setDoc((prev) => withSalesDocTotals(prev, field.fieldname, []));
                            setSelectedGridRows((prev) => ({ ...prev, [field.fieldname]: [] }));
                          }}
                        >
                          {t('holidayListModule.clearTableBtn')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={field.fieldname}
                  style={{
                    marginTop: 10,
                    marginBottom: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-color)',
                  }}
                >
                  <div className="section-header">
                    <strong className="form-label">
                      {translateErpLabel(field.label || field.fieldname, i18n.language)}
                    </strong>
                    {!disabled && (
                      <button
                        type="button"
                        className="btn btn-amber btn-sm"
                        onClick={() => addChildRow(field)}
                      >
                        <Plus size={14} /> {t('desk.addRow')}
                      </button>
                    )}
                  </div>

                  {rows.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t('desk.noRows')}</div>
                  ) : (
                    <div className="stack-sm">
                      {rows.map((r, rIdx) => (
                        <div key={r.name || rIdx} className="child-row-card">
                          <div className="row-between" style={{ marginBottom: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 700 }}>
                              {t('desk.rowNumber')}
                              {rIdx + 1}
                            </span>
                            {!disabled && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ minHeight: 28, padding: '0 8px' }}
                                onClick={() => removeChildRow(field.fieldname, rIdx)}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                          <div className="grid-2">
                            {childFields.map((cf) => (
                              <div key={cf.fieldname}>
                                {cf.fieldtype !== 'Check' && (
                                  <label className="form-label" style={{ fontSize: 11.5 }}>
                                    {getDocCurrencyLabel(cf, docCurrency, i18n.language)}
                                  </label>
                                )}
                                {renderFieldInput(
                                  cf,
                                  r[cf.fieldname],
                                  (val) => updateChildCell(field.fieldname, rIdx, cf.fieldname, val),
                                  disabled || Boolean(cf.read_only)
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            };

            const isDividedFieldVisible = (field) => {
              if (!field) return false;
              if (field.showOnlyWhenNew && !isNew) return false;
              if (
                field.hideWhenFieldSet &&
                !isNew &&
                String(doc[field.hideWhenFieldSet] ?? '').trim()
              ) {
                return false;
              }
              if (field.showWhenUncheckedField && Number(doc[field.showWhenUncheckedField])) return false;
              if (field.showWhenCheckedField && !Number(doc[field.showWhenCheckedField])) return false;
              if (field.hideWhenCheckedField && Number(doc[field.hideWhenCheckedField])) return false;
              if (field.showWhenSaved && isNew) return false;
              if (field.hideWhenSaved && !isNew) return false;
              if (field.hideWhenSubmitted && (isSubmitted || isCancelled)) return false;
              if (field.hideWhenSavedSameCurrency && !isNew && docCurrency === compCurrency) return false;
              if (
                field.hideWhenSavedSameNetTotal &&
                !isNew &&
                Number(doc.total || 0) === Number(doc.net_total || 0)
              ) {
                return false;
              }
              if (
                field.showWhenValues &&
                !field.showWhenValues.values.includes(String(doc[field.showWhenValues.fieldname] ?? ''))
              ) {
                return false;
              }
              if (
                field.hideWhenValues &&
                field.hideWhenValues.values.includes(String(doc[field.hideWhenValues.fieldname] ?? ''))
              ) {
                return false;
              }
              return true;
            };

            const renderDividedField = (field) => {
              if (!isDividedFieldVisible(field)) {
                return null;
              }
              const disabled = !isFieldEditable(field, isSubmitted || isCancelled);
              if (field.isCurrencyExchangeHelp) {
                return (
                  <div key={field.fieldname} className="ces-help-box">
                    <h4 className="ces-help-title">{t('currencyExchangeSettingsModule.helpTitle')}</h4>
                    <p>{t('currencyExchangeSettingsModule.helpLine1')}</p>
                    <p>{t('currencyExchangeSettingsModule.helpLine2')}</p>
                    <p>{t('currencyExchangeSettingsModule.helpLine3')}</p>
                  </div>
                );
              }
              if (field.isRfqEmailHelp) {
                return (
                  <div key={field.fieldname} className="rfq-email-help">
                    <p>{t('rfqModule.emailHelpIntro')}</p>
                    <ul>
                      <li>
                        <code>{'{{ update_password_link }}'}</code>: {t('rfqModule.varUpdatePassword')}
                      </li>
                      <li>
                        <code>{'{{ portal_link }}'}</code>: {t('rfqModule.varPortalLink')}
                      </li>
                      <li>
                        <code>{'{{ supplier_name }}'}</code>: {t('rfqModule.varSupplierName')}
                      </li>
                      <li>
                        <code>{'{{ contact.salutation }} {{ contact.last_name }}'}</code>: {t('rfqModule.varContactName')}
                      </li>
                      <li>
                        <code>{'{{ user_fullname }}'}</code>: {t('rfqModule.varUserFullname')}
                      </li>
                    </ul>
                    <p>
                      {t('rfqModule.emailHelpOutroPrefix')}{' '}
                      <code>{'{{ message_for_supplier }}'}</code> {t('rfqModule.emailHelpOutroOr')}{' '}
                      <code>{'{{ terms }}'}</code>.
                    </p>
                  </div>
                );
              }
              if (field.isRfqPreviewBtn) {
                return (
                  <div key={field.fieldname}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setRfqPreviewOpen(true)}
                    >
                      {translateErpLabel(field.label || 'Preview Email', i18n.language)}
                    </button>
                  </div>
                );
              }
              if (field.fieldtype === 'Table') {
                return renderTableField(field, disabled);
              }
              return (
                <div
                  key={field.fieldname}
                  data-fieldname={field.fieldname}
                  className="form-group"
                  style={{ marginBottom: 0 }}
                >
                  {field.fieldtype !== 'Check' ? (
                    <label className="form-label items-label-row">
                      <span>
                        {doctype === 'Currency Exchange' && field.fieldname === 'exchange_rate'
                          ? `${translateErpLabel('Exchange Rate', i18n.language)} (1 ${doc.from_currency || 'INR'} = [?] ${doc.to_currency || 'INR'})`
                          : translateErpLabel(field.label || field.fieldname, i18n.language)}
                        {field.appendCurrency
                          ? ` (${field.useCompanyCurrency ? compCurrency : docCurrency})`
                          : ''}
                        {field.reqd || (field.reqdWhenCheckedField && Number(doc[field.reqdWhenCheckedField])) ? (
                          <span className="grid-req-star"> *</span>
                        ) : null}
                      </span>
                      {field.infoTipKey && (
                        <span className="items-info-icon" title={t(field.infoTipKey)}>
                          <Info size={13} />
                        </span>
                      )}
                    </label>
                  ) : null}
                  {field.fieldtype === 'Check' ? (
                    <div className="items-check-wrap">
                      {renderFieldInput(
                        field,
                        doc[field.fieldname],
                        (val) => setField(field.fieldname, val),
                        disabled
                      )}
                      {field.infoTipKey && (
                        <span className="items-info-icon" title={t(field.infoTipKey)}>
                          <Info size={13} />
                        </span>
                      )}
                    </div>
                  ) : (
                    renderFieldInput(
                      field,
                      doc[field.fieldname],
                      (val) => setField(field.fieldname, val),
                      disabled
                    )
                  )}
                  {field.helperKey && !field.isCodeEditor && <p className="items-field-help">{t(field.helperKey)}</p>}
                </div>
              );
            };

            if (currentTabObj?.isDocumentNamingTab) {
              const namingRows =
                doctype === 'Accounts Settings'
                  ? [
                      { doctypeName: 'Journal Entry', series: ['ACC-JV-.YYYY.-'] },
                      { doctypeName: 'Payment Entry', series: ['ACC-PAY-.YYYY.-'] },
                      { doctypeName: 'Purchase Invoice', series: ['ACC-PINV-.YYYY.-', 'ACC-PINV-RET-.YYYY.-'] },
                      { doctypeName: 'Purchase Order', series: ['PUR-ORD-.YYYY.-'] },
                      { doctypeName: 'Purchase Receipt', series: ['MAT-PRE-.YYYY.-', 'MAT-PR-RET-.YYYY.-'] },
                      { doctypeName: 'Sales Invoice', series: ['ACC-SINV-.YYYY.-', 'ACC-SINV-RET-.YYYY.-'] },
                    ]
                  : [
                      { doctypeName: 'Quotation', series: ['SAL-QTN-.YYYY.-'] },
                      { doctypeName: 'Sales Order', series: ['SAL-ORD-.YYYY.-'] },
                      { doctypeName: 'Sales Invoice', series: ['ACC-SINV-.YYYY.-', 'ACC-SINV-RET-.YYYY.-'] },
                      { doctypeName: 'Delivery Note', series: ['MAT-DN-.YYYY.-', 'MAT-DN-RET-.YYYY.-'] },
                      { doctypeName: 'Proforma Invoice', series: ['PRO-.YYYY.-'] },
                    ];
              return (
                <div className="erp-card qtn-addr-card">
                  <div className="qtn-addr-section">
                    <div className="grid-import-table-wrap">
                      <table className="grid-import-table doc-naming-table">
                        <thead>
                          <tr>
                            <th>{t('setupModule.transactionCol')}</th>
                            <th>{t('setupModule.currentSeriesCol')}</th>
                            <th style={{ width: 44 }} />
                          </tr>
                        </thead>
                        <tbody>
                          {namingRows.map((nr) => (
                            <tr key={nr.doctypeName}>
                              <td style={{ padding: '10px 12px', fontWeight: 500 }}>
                                {translateErpLabel(nr.doctypeName, i18n.language)}
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <div className="doc-naming-pills">
                                  {nr.series.map((s) => (
                                    <code key={s} className="doc-naming-pill">
                                      {s}
                                    </code>
                                  ))}
                                </div>
                              </td>
                              <td className="grid-col-gear" style={{ textAlign: 'center' }}>
                                <button
                                  type="button"
                                  className="grid-icon-btn"
                                  title={t('common.edit')}
                                  onClick={() =>
                                    navigate(
                                      `/settings/${encodeURIComponent('Document Naming Settings')}?transaction_type=${encodeURIComponent(nr.doctypeName)}`
                                    )
                                  }
                                >
                                  <Pencil size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              );
            }

            if (currentTabObj?.isPricingRuleHelpArticle) {
              return (
                <div className="erp-card qtn-addr-card">
                  <div className="qtn-addr-section">
                    <div className="pr-help-article-box">
                      <h4 className="pr-help-heading">
                        <span className="pr-help-badge">i</span>
                        <span>{t('itemsModule.helpNotesHeading')}</span>
                      </h4>
                      <ul className="pr-help-ul">
                        <li>{t('itemsModule.helpNote1')}</li>
                        <li>{t('itemsModule.helpNote2')}</li>
                        <li>{t('itemsModule.helpNote3')}</li>
                        <li>{t('itemsModule.helpNote4')}</li>
                      </ul>

                      <h4 className="pr-help-heading" style={{ marginTop: 18 }}>
                        <span className="pr-help-badge">?</span>
                        <span>{t('itemsModule.helpHowHeading')}</span>
                      </h4>
                      <ol className="pr-help-ol">
                        <li>{t('itemsModule.helpStep1')}</li>
                        <li>{t('itemsModule.helpStep2')}</li>
                        <li>{t('itemsModule.helpStep3')}</li>
                        <li>{t('itemsModule.helpStep4')}</li>
                        <li>
                          {t('itemsModule.helpStep5')}
                          <ul className="pr-help-sub-ul">
                            <li>{t('itemsModule.helpStep5a')}</li>
                            <li>{t('itemsModule.helpStep5b')}</li>
                            <li>{t('itemsModule.helpStep5c')}</li>
                          </ul>
                        </li>
                        <li>{t('itemsModule.helpStep6')}</li>
                      </ol>
                    </div>
                  </div>
                </div>
              );
            }

            if (currentTabObj?.isRoleInfoTab) {
              const infoKey = currentTabObj.isRoleInfoTab;
              return (
                <div className="erp-card qtn-addr-card">
                  <div className="qtn-addr-section">
                    {isNew ? (
                      <p className="role-info-empty-msg">{t('roleModule.saveFirstMsg')}</p>
                    ) : roleLinksData.loading ? (
                      <AkurenLoader size="sm" />
                    ) : infoKey === 'documents' ? (
                      roleLinksData.documents.length === 0 ? (
                        <p className="role-info-empty-msg">{t('roleModule.noLinkedRecords')}</p>
                      ) : doctype === 'Purchase Invoice' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Order',
                                label: translateErpLabel('Purchase Order', i18n.language),
                                onPick: (pickedPo) => handlePullItemsFromBuyingDoc('Purchase Order', pickedPo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Receipt',
                                label: translateErpLabel('Purchase Receipt', i18n.language),
                                onPick: (pickedPr) => handlePullItemsFromBuyingDoc('Purchase Receipt', pickedPr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Receipt', i18n.language)}</span>
                          </button>
                        </>
                      ) : (
                        <div className="grid-import-table-wrap">
                          <table className="grid-import-table">
                            <thead>
                              <tr>
                                <th>{t('permManager.doctype')}</th>
                                <th>{t('permManager.read')}</th>
                                <th>{t('permManager.write')}</th>
                                <th>{t('permManager.create')}</th>
                                <th>{t('permManager.delete')}</th>
                                <th>{t('permManager.submit')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {roleLinksData.documents.map((p, pIdx) => (
                                <tr key={`${p.parent}-${pIdx}`}>
                                  <td>
                                    <button
                                      type="button"
                                      className="role-link-text-btn"
                                      onClick={() =>
                                        navigate(`/doctype/${encodeURIComponent(p.parent)}`)
                                      }
                                    >
                                      {translateErpLabel(p.parent, i18n.language)}
                                    </button>
                                  </td>
                                  <td>{p.read ? '✓' : '—'}</td>
                                  <td>{p.write ? '✓' : '—'}</td>
                                  <td>{p.create ? '✓' : '—'}</td>
                                  <td>{p.delete ? '✓' : '—'}</td>
                                  <td>{p.submit ? '✓' : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )
                    ) : (
                      (() => {
                        const list = roleLinksData[infoKey] || [];
                        if (list.length === 0) {
                          return <p className="role-info-empty-msg">{t('roleModule.noLinkedRecords')}</p>;
                        }
                        const linkTargetDt =
                          infoKey === 'users'
                            ? 'User'
                            : infoKey === 'role_profiles'
                            ? 'Role Profile'
                            : infoKey === 'reports'
                            ? 'Report'
                            : infoKey === 'pages'
                            ? 'Page'
                            : 'Workspace';
                        return (
                          <div className="role-pill-grid">
                            {list.map((item) => (
                              <button
                                key={item}
                                type="button"
                                className="role-pill-link"
                                onClick={() =>
                                  navigate(`/doctype/${encodeURIComponent(linkTargetDt)}/${encodeURIComponent(item)}`)
                                }
                              >
                                {item}
                              </button>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                </div>
              );
            }

            if (currentTabObj?.isPoConnectionsTab) {
              const linkedDoctypes = ['Purchase Receipt', 'Purchase Invoice', 'Payment Entry'];
              return (
                <div className="erp-card qtn-addr-card">
                  <div className="qtn-addr-section">
                    <h3 className="qtn-addr-title">{translateErpLabel('Connections', i18n.language)}</h3>
                    <div className="items-divided-cols-3">
                      {linkedDoctypes.map((dt) => (
                        <div
                          key={dt}
                          style={{
                            border: '1px solid var(--border-color)',
                            borderRadius: 10,
                            padding: '10px 12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            background: 'var(--bg-subtle)',
                          }}
                        >
                          <button
                            type="button"
                            className="role-link-text-btn"
                            style={{ fontWeight: 500, fontSize: 13.5 }}
                            onClick={() => navigate(`/doctype/${encodeURIComponent(dt)}`)}
                          >
                            {translateErpLabel(dt, i18n.language)}
                          </button>
                          {isSubmitted && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ minWidth: 28, height: 26, padding: '0 8px' }}
                              onClick={() => handlePoCreateDoc(dt)}
                              title={t('common.create')}
                            >
                              +
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            }

            if (currentTabObj?.isDividedCard) {
              return (
                <div className="erp-card qtn-addr-card">
                  {(currentTabObj.sections || []).map((section, sIdx) => {
                    if (
                      section.showSectionWhenValues &&
                      !section.showSectionWhenValues.values.includes(
                        String(doc[section.showSectionWhenValues.fieldname] ?? '')
                      )
                    ) {
                      return null;
                    }
                    if (
                      section.showSectionWhenCheckedField &&
                      !Number(doc[section.showSectionWhenCheckedField])
                    ) {
                      return null;
                    }
                    if (
                      section.hideSectionWhenCheckedField &&
                      Number(doc[section.hideSectionWhenCheckedField])
                    ) {
                      return null;
                    }
                    if (section.showSectionWhenSaved && isNew) {
                      return null;
                    }
                    if (section.hideSectionWhenSavedSameCurrency && !isNew && docCurrency === compCurrency) {
                      return null;
                    }
                    if (Array.isArray(section.hideSectionWhenSavedAndAllEmpty) && !isNew) {
                      const allEmpty = section.hideSectionWhenSavedAndAllEmpty.every((fn) => {
                        const v = doc[fn];
                        if (Array.isArray(v)) return v.length === 0;
                        return !String(v ?? '').trim();
                      });
                      if (allEmpty) return null;
                    }
                    const secKey = `${doctype}:${section.label || sIdx}`;
                    const isCollapsed = Boolean(
                      section.collapsible &&
                        (collapsedSections[secKey] !== undefined
                          ? collapsedSections[secKey]
                          : !isNew && section.collapsedByDefaultWhenSaved)
                    );
                    return (
                    <div key={`${section.label || 'sec'}-${sIdx}`} className="qtn-addr-section">
                      {section.label && (
                        <h3
                          className="qtn-addr-title"
                          style={section.collapsible ? { cursor: 'pointer', userSelect: 'none' } : undefined}
                          onClick={
                            section.collapsible
                              ? () =>
                                  setCollapsedSections((prev) => ({
                                    ...prev,
                                    [secKey]: !prev[secKey],
                                  }))
                              : undefined
                          }
                        >
                          {translateErpLabel(section.label, i18n.language)}
                          {section.appendCurrency
                            ? ` (${section.useCompanyCurrency ? compCurrency : docCurrency})`
                            : ''}
                          {section.collapsible && (
                            <ChevronDown
                              size={14}
                              style={{
                                marginLeft: 4,
                                verticalAlign: 'middle',
                                opacity: 0.7,
                                transform: isCollapsed ? 'rotate(-90deg)' : 'none',
                                transition: 'transform 0.15s ease',
                              }}
                            />
                          )}
                        </h3>
                      )}
                      {!isCollapsed && (
                        <>
                      {section.subtitleKey && (
                        <p className="items-section-sub">
                          {t(section.subtitleKey)}
                          {section.learnMoreUrl && (
                            <>
                              {' '}
                              <a
                                href={section.learnMoreUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="items-learn-more"
                              >
                                {t('itemsModule.learnMore')}
                              </a>
                            </>
                          )}
                        </p>
                      )}
                      {section.bannerKey && (
                        <div className="items-amber-notice">
                          <AlertTriangle size={15} />
                          <span>{t(section.bannerKey)}</span>
                        </div>
                      )}
                      {section.topFullFields?.length > 0 && (
                        <div
                          className="items-col-stack"
                          style={{
                            marginBottom:
                              section.leftFields?.length ||
                              section.midFields?.length ||
                              section.rightFields?.length ||
                              section.fullWidthFields?.length
                                ? 14
                                : 0,
                          }}
                        >
                          {section.topFullFields.map((f) => renderDividedField(f))}
                        </div>
                      )}
                      {(section.leftFields?.length > 0 || section.midFields?.length > 0 || section.rightFields?.length > 0) && (
                        <div
                          className={
                            section.midFields?.length > 0
                              ? 'items-divided-cols-3'
                              : (section.rightFields?.length > 0 || section.twoColLayout)
                              ? 'items-divided-cols'
                              : 'items-divided-single'
                          }
                        >
                          {(section.leftFields?.length > 0 || section.rightFields?.length > 0) && (
                            <div className="items-col-stack">
                              {section.leftTitle && (
                                <div className="ed-col-subheading">
                                  {translateErpLabel(section.leftTitle, i18n.language)}
                                </div>
                              )}
                              {(section.leftFields || []).map((f) => renderDividedField(f))}
                            </div>
                          )}
                          {section.midFields?.length > 0 && (
                            <div className="items-col-stack">
                              {section.midTitle && (
                                <div className="ed-col-subheading">
                                  {translateErpLabel(section.midTitle, i18n.language)}
                                </div>
                              )}
                              {section.midFields.map((f) => renderDividedField(f))}
                            </div>
                          )}
                          {section.rightFields?.length > 0 && (
                            <div className="items-col-stack">
                              {section.rightTitle && (
                                <div className="ed-col-subheading">
                                  {translateErpLabel(section.rightTitle, i18n.language)}
                                </div>
                              )}
                              {section.rightFields.map((f) => renderDividedField(f))}
                            </div>
                          )}
                        </div>
                      )}
                      {section.fullWidthFields?.length > 0 && (
                        <div className="items-col-stack" style={{ marginTop: section.leftFields?.length || section.rightFields?.length ? 12 : 0 }}>
                          {section.fullWidthFields.map((f) => renderDividedField(f))}
                        </div>
                      )}
                      {(section.bottomLeftFields?.some(isDividedFieldVisible) ||
                        section.bottomMidFields?.some(isDividedFieldVisible) ||
                        section.bottomRightFields?.some(isDividedFieldVisible)) && (
                        <div
                          className={
                            section.bottomMidFields?.some(isDividedFieldVisible)
                              ? 'items-divided-cols-3'
                              : 'items-divided-cols'
                          }
                          style={{ marginTop: 14 }}
                        >
                          <div className="items-col-stack">
                            {(section.bottomLeftFields || []).map((f) => renderDividedField(f))}
                          </div>
                          {section.bottomMidFields?.some(isDividedFieldVisible) && (
                            <div className="items-col-stack">
                              {section.bottomMidFields.map((f) => renderDividedField(f))}
                            </div>
                          )}
                          <div className="items-col-stack">
                            {(section.bottomRightFields || []).map((f) => renderDividedField(f))}
                          </div>
                        </div>
                      )}
                      {section.isPrintStylePreview && (
                        <div className="ps-no-preview">{t('printSettingsModule.noPreview')}</div>
                      )}
                      {section.isLetterHeadScriptsHelp && (
                        <div className="lh-scripts-help">
                          <h4>{t('letterHeadModule.scriptsHelpTitle')}</h4>
                          <p>{t('letterHeadModule.scriptsHelpSub')}</p>
                          <pre className="lh-scripts-pre">{`// The following Header Script will add the current date to an element in 'Header HTML' with class 'header-content'
var el = document.getElementsByClassName("header-content");
if (el.length > 0) {
    el[0].textContent += " " + new Date().toGMTString();
}`}</pre>
                          <p>{t('letterHeadModule.scriptsWkhtmlNote')}</p>
                          <pre className="lh-scripts-pre">{`// Get Header and Footer wkhtmltopdf variables
// Snippet and more variables: https://wkhtmltopdf.org/usage/wkhtmltopdf.txt
var vars = {};
var query_strings_from_url = document.location.search.substring(1).split('&');
for (var query_string in query_strings_from_url) {
    if (query_strings_from_url.hasOwnProperty(query_string)) {
        var temp_var = query_strings_from_url[query_string].split('=', 2);
        vars[temp_var[0]] = decodeURI(temp_var[1]);
    }
}
var el = document.getElementsByClassName("header-content");
if (el.length > 0 && vars["page"] == 1) {
    el[0].textContent += " : " + vars["date"];
}`}</pre>
                        </div>
                      )}
                      {section.isEmailTemplateHelp && (
                        <div className="lh-scripts-help" style={{ marginTop: 4 }}>
                          <h4>{t('emailTemplateModule.replyExampleTitle')}</h4>
                          <pre className="lh-scripts-pre">{`Order Overdue

Transaction {{ name }} has exceeded Due Date. Please take necessary action.

Details

- Customer: {{ customer }}
- Amount: {{ grand_total }}`}</pre>
                          <h4>{t('emailTemplateModule.howToGetFieldnamesTitle')}</h4>
                          <p>{t('emailTemplateModule.howToGetFieldnamesBody')}</p>
                          <h4>{t('emailTemplateModule.templatingTitle')}</h4>
                          <p>
                            {t('emailTemplateModule.templatingPrefix')}{' '}
                            <a
                              href="https://jinja.palletsprojects.com/en/latest/templates/"
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: 'inherit', fontWeight: 700, textDecoration: 'none' }}
                            >
                              {t('emailTemplateModule.templatingLink')}
                            </a>
                          </p>
                        </div>
                      )}
                      {section.isFrappectlHelp && (
                        <div className="lh-scripts-help" style={{ marginTop: 4 }}>
                          <p>{t('systemSettingsModule.frappectlIntro')}</p>
                          <p>{t('systemSettingsModule.frappectlInstallLabel')}</p>
                          <pre className="lh-scripts-pre">{`uv tool install frappectl`}</pre>
                          <p>{t('systemSettingsModule.frappectlSigninLabel')}</p>
                          <pre className="lh-scripts-pre">{`frappectl auth login https://next.akuren.cloud`}</pre>
                          <p>{t('systemSettingsModule.frappectlUseLabel')}</p>
                          <pre className="lh-scripts-pre">{`frappectl doc list ToDo\nfrappectl guide\nfrappectl assistant claude`}</pre>
                          <p>
                            {t('systemSettingsModule.frappectlMorePrefix')}{' '}
                            <a
                              href="https://github.com/frappe/frappectl"
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: 'inherit', fontWeight: 700, textDecoration: 'none' }}
                            >
                              github.com/frappe/frappectl
                            </a>
                            .
                          </p>
                        </div>
                      )}
                      {section.roleInfoKey && (
                        isNew ? (
                          <p className="role-info-empty-msg">{t('roleModule.saveFirstMsg')}</p>
                        ) : roleLinksData.loading ? (
                          <AkurenLoader size="sm" />
                        ) : doctype === 'Purchase Invoice' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Order',
                                label: translateErpLabel('Purchase Order', i18n.language),
                                onPick: (pickedPo) => handlePullItemsFromBuyingDoc('Purchase Order', pickedPo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Receipt',
                                label: translateErpLabel('Purchase Receipt', i18n.language),
                                onPick: (pickedPr) => handlePullItemsFromBuyingDoc('Purchase Receipt', pickedPr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Receipt', i18n.language)}</span>
                          </button>
                        </>
                      ) : (roleLinksData[section.roleInfoKey] || []).length === 0 ? (
                          <p className="role-info-empty-msg">{t('roleModule.noLinkedRecords')}</p>
                        ) : doctype === 'Purchase Invoice' ? (
                        <>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Order',
                                label: translateErpLabel('Purchase Order', i18n.language),
                                onPick: (pickedPo) => handlePullItemsFromBuyingDoc('Purchase Order', pickedPo),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Order', i18n.language)}</span>
                          </button>
                          <button
                            type="button"
                            className="dlv-menu-row"
                            onClick={() => {
                              setGetItemsOpen(false);
                              setLinkModal({
                                open: true,
                                targetDoctype: 'Purchase Receipt',
                                label: translateErpLabel('Purchase Receipt', i18n.language),
                                onPick: (pickedPr) => handlePullItemsFromBuyingDoc('Purchase Receipt', pickedPr),
                              });
                            }}
                          >
                            <span>{translateErpLabel('Purchase Receipt', i18n.language)}</span>
                          </button>
                        </>
                      ) : (
                          <div className="role-pill-grid">
                            {(roleLinksData[section.roleInfoKey] || []).map((rp) => (
                              <button
                                key={rp}
                                type="button"
                                className="role-pill-link"
                                onClick={() =>
                                  navigate(`/doctype/${encodeURIComponent('Role Profile')}/${encodeURIComponent(rp)}`)
                                }
                              >
                                {rp}
                              </button>
                            ))}
                          </div>
                        )
                      )}
                        </>
                      )}
                    </div>
                  );
                  })}
                </div>
              );
            }

            if (
              (doctype === 'Quotation' &&
                normalizeLabelText(currentTabObj?.label) === 'address & contact') ||
              (['Delivery Note', 'Sales Invoice', 'Purchase Invoice', 'Journal Entry'].includes(doctype) &&
                ['address & contact', 'more info'].includes(
                  normalizeLabelText(currentTabObj?.label)
                ))
            ) {
              return (
                <div className="erp-card qtn-addr-card">
                  {(currentTabObj?.sections || []).map((section, sIdx) => (
                    <div key={`${section.label}-${sIdx}`} className="qtn-addr-section">
                      {section.label && (
                        <h3 className="qtn-addr-title">
                          {translateErpLabel(section.label, i18n.language)}
                          {section.appendCurrency
                            ? ` (${section.useCompanyCurrency ? compCurrency : docCurrency})`
                            : ''}
                        </h3>
                      )}
                      <div className="qe-grid-2">
                        {section.fields.map((field) => {
                          const disabled = !isFieldEditable(field, isSubmitted || isCancelled);
                          const piHelperKey =
                            doctype === 'Purchase Invoice' && field.fieldname === 'from_date'
                              ? 'purchaseInvoice.fromDateHelp'
                              : doctype === 'Purchase Invoice' && field.fieldname === 'to_date'
                              ? 'purchaseInvoice.toDateHelp'
                              : '';
                          return (
                            <div key={field.fieldname} className="form-group" style={{ marginBottom: 0 }}>
                              {field.fieldtype !== 'Check' && (
                                <label className="form-label">
                                  {getDocCurrencyLabel(field, docCurrency, i18n.language, doctype)}
                                  {field.reqd ? ' *' : ''}
                                </label>
                              )}
                              {renderFieldInput(
                                field,
                                doc[field.fieldname],
                                (val) => setField(field.fieldname, val),
                                disabled
                              )}
                              {piHelperKey && (
                                <div className="items-field-help">{t(piHelperKey)}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            return (
              <div className="stack-md">
                {(currentTabObj?.sections || []).map((section, sIdx) => (
                  <div key={`${section.label}-${sIdx}`} className="erp-card">
                    {section.label && (
                      <div className="section-header">
                        <h3 className="section-title">
                          {['Delivery Note', 'Sales Invoice', 'Purchase Invoice'].includes(doctype) &&
                          normalizeLabelText(section.label) === 'totals'
                            ? `${translateErpLabel('Totals', i18n.language)} (${docCurrency})`
                            : translateErpLabel(section.label, i18n.language)}
                        </h3>
                      </div>
                    )}
                    {section.fields.map((field) => {
                      const disabled = !isFieldEditable(field, isSubmitted || isCancelled);
                      if (field.isCurrencyExchangeHelp) {
                return (
                  <div key={field.fieldname} className="ces-help-box">
                    <h4 className="ces-help-title">{t('currencyExchangeSettingsModule.helpTitle')}</h4>
                    <p>{t('currencyExchangeSettingsModule.helpLine1')}</p>
                    <p>{t('currencyExchangeSettingsModule.helpLine2')}</p>
                    <p>{t('currencyExchangeSettingsModule.helpLine3')}</p>
                  </div>
                );
              }
              if (field.isRfqEmailHelp) {
                return (
                  <div key={field.fieldname} className="rfq-email-help">
                    <p>{t('rfqModule.emailHelpIntro')}</p>
                    <ul>
                      <li>
                        <code>{'{{ update_password_link }}'}</code>: {t('rfqModule.varUpdatePassword')}
                      </li>
                      <li>
                        <code>{'{{ portal_link }}'}</code>: {t('rfqModule.varPortalLink')}
                      </li>
                      <li>
                        <code>{'{{ supplier_name }}'}</code>: {t('rfqModule.varSupplierName')}
                      </li>
                      <li>
                        <code>{'{{ contact.salutation }} {{ contact.last_name }}'}</code>: {t('rfqModule.varContactName')}
                      </li>
                      <li>
                        <code>{'{{ user_fullname }}'}</code>: {t('rfqModule.varUserFullname')}
                      </li>
                    </ul>
                    <p>
                      {t('rfqModule.emailHelpOutroPrefix')}{' '}
                      <code>{'{{ message_for_supplier }}'}</code> {t('rfqModule.emailHelpOutroOr')}{' '}
                      <code>{'{{ terms }}'}</code>.
                    </p>
                  </div>
                );
              }
              if (field.isRfqPreviewBtn) {
                return (
                  <div key={field.fieldname}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setRfqPreviewOpen(true)}
                    >
                      {translateErpLabel(field.label || 'Preview Email', i18n.language)}
                    </button>
                  </div>
                );
              }
              if (field.fieldtype === 'Table') {
                        return renderTableField(field, disabled);
                      }
                      return (
                        <div key={field.fieldname} className="form-group">
                          {field.fieldtype !== 'Check' && (
                            <label className="form-label">
                              {['Quotation', 'Sales Order', 'Delivery Note', 'Sales Invoice', 'Purchase Invoice'].includes(doctype)
                                ? getDocCurrencyLabel(field, docCurrency, i18n.language, doctype)
                                : translateErpLabel(
                                    doctype === 'Customer' && field.fieldname === 'default_currency'
                                      ? 'Billing Currency'
                                      : field.label || field.fieldname,
                                    i18n.language
                                  )}
                              {field.reqd ? ' *' : ''}
                            </label>
                          )}
                          {renderFieldInput(
                            field,
                            doc[field.fieldname],
                            (val) => setField(field.fieldname, val),
                            disabled
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Attachments */}
          {!isSingle && !isNew && doc.name && (
            <div className="erp-card">
              <div className="section-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <h2 className="section-title">
                  {t('desk.attachments')} ({attachments.length})
                </h2>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saving}
                    onClick={() => attachCameraRef.current?.click()}
                  >
                    <Camera size={15} />
                    <span>{t('parts.capturePhoto')}</span>
                  </button>
                  <input
                    ref={attachCameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ position: 'fixed', left: '-9999px', width: 1, height: 1, opacity: 0 }}
                    onChange={handleAttachFile}
                  />

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() => attachFileRef.current?.click()}
                  >
                    <ImageIcon size={15} />
                    <span>{t('desk.uploadAttachment')}</span>
                  </button>
                  <input
                    ref={attachFileRef}
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv"
                    multiple
                    style={{ position: 'fixed', left: '-9999px', width: 1, height: 1, opacity: 0 }}
                    onChange={handleAttachFile}
                  />
                </div>
              </div>
              {attachments.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('desk.noAttachments')}</div>
              ) : (
                <div className="stack-sm">
                  {attachments.map((f) => (
                    <div
                      key={f.name || f.file_url}
                      className="erp-card"
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10 }}
                    >
                      <a
                        href={resolveFileUrl(f.file_url)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}
                      >
                        {isImageUrl(f.file_url || f.file_name) && (
                          <img
                            src={resolveFileUrl(f.file_url)}
                            alt={f.file_name}
                            style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                          />
                        )}
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {f.file_name}
                        </span>
                      </a>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ width: 34, padding: 0, flexShrink: 0, color: 'var(--status-danger-text)' }}
                        disabled={saving}
                        onClick={() => handleRemoveAttachment(f)}
                        title={t('parts.removePhoto')}
                        aria-label={t('parts.removePhoto')}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Comments / Timeline */}
          {(!isSingle || ['Print Settings', 'System Settings', 'Global Defaults', 'Accounts Settings', 'Subscription Settings', 'Currency Exchange Settings'].includes(doctype)) && !isNew && (doc.name || isSingle) && (
            <div className="erp-card stack-sm">
              <div className="section-header">
                <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquare size={15} color="var(--akuren-maroon)" />
                  <span>
                    {t('desk.comments')} ({comments.length})
                  </span>
                </h2>
              </div>
              <form onSubmit={handleAddComment} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="form-input"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={t('desk.writeComment')}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  <Send size={15} />
                </button>
              </form>
              {comments.map((c) => (
                <div key={c.name} className="child-row-card" style={{ fontSize: 13 }}>
                  <div className="row-between" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <strong>{c.comment_by || 'User'}</strong>
                    <span>{String(c.creation || '').slice(0, 16)}</span>
                  </div>
                  <div dangerouslySetInnerHTML={{ __html: c.content || '' }} />
                </div>
              ))}

              <div className="activity-timeline-section">
                <div className="row-between" style={{ marginBottom: 10 }}>
                  <h2 className="section-title" style={{ margin: 0 }}>
                    {translateErpLabel('Activity', i18n.language)}
                  </h2>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const targetId = doc.name || doctype;
                      setEmailForm((p) => ({
                        ...p,
                        subject: p.subject || `${localizedDoctype} (#${targetId})`,
                      }));
                      setEmailModalOpen(true);
                    }}
                  >
                    <Plus size={14} />
                    <span>{translateErpLabel('New Email', i18n.language)}</span>
                  </button>
                </div>

                <div className="activity-timeline-list">
                  {sentEmails.map((em, idx) => (
                    <div key={`sent-${idx}`} className="activity-timeline-item">
                      <span className="activity-timeline-dot" />
                      <div className="activity-timeline-text">
                        <strong>{em.subject}</strong> → {em.recipients}
                        <span className="activity-timeline-age"> · {t('emailActivity.justNow')}</span>
                      </div>
                    </div>
                  ))}
                  {doc.creation && (
                    <div className="activity-timeline-item">
                      <span className="activity-timeline-dot" />
                      <div className="activity-timeline-text">
                        {t('emailActivity.createdEntry')} · {formatRelativeAge(doc.creation) || String(doc.creation).slice(0, 16)}
                      </div>
                    </div>
                  )}
                  <div className="activity-timeline-item">
                    <span className="activity-timeline-dot" />
                    <div className="activity-timeline-text">
                      {t('emailActivity.lastEditedEntry')} ·{' '}
                      {doc.modified
                        ? formatRelativeAge(doc.modified) || String(doc.modified).slice(0, 16)
                        : t('emailActivity.recently')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <GridImportModal
        isOpen={Boolean(gridImportField)}
        doctype={doctype}
        docname={doc.name || ''}
        tableField={gridImportField}
        childMeta={
          gridImportField
            ? childMetas[gridImportField.options] ||
              (gridImportField.options === 'Bank Clearance Detail'
                ? { name: 'Bank Clearance Detail', fields: [] }
                : null)
            : null
        }
        existingRows={
          gridImportField && Array.isArray(doc[gridImportField.fieldname])
            ? doc[gridImportField.fieldname]
            : []
        }
        onClose={() => setGridImportField(null)}
        onImportRows={(rowsToApply, importType) => {
          if (gridImportField) applyImportedGridRows(gridImportField, rowsToApply, importType);
        }}
      />

      <AddMultipleRowsModal
        isOpen={Boolean(addMultipleField)}
        title={
          addMultipleField
            ? translateErpLabel(addMultipleField.label || addMultipleField.fieldname, i18n.language)
            : ''
        }
        linkField={
          addMultipleField
            ? isLineItemsTable(doctype, addMultipleField)
              ? { fieldname: 'item_code', options: 'Item' }
              : (childMetas[addMultipleField.options]?.fields || []).find(
                  (cf) => cf.fieldtype === 'Link' && !cf.hidden && cf.options
                ) || null
            : null
        }
        onClose={() => setAddMultipleField(null)}
        onAddRows={(newRows) => {
          if (addMultipleField) addMultipleChildRows(addMultipleField, newRows);
        }}
      />

      {rowEditor && (() => {
        const tf = rowEditor.tableField;
        const rIdx = rowEditor.rowIdx;
        const rowsArr = Array.isArray(doc[tf.fieldname]) ? doc[tf.fieldname] : [];
        const currentRow = rowsArr[rIdx];
        if (!currentRow) return null;
        const cMeta = childMetas[tf.options];
        const editableFields = (cMeta?.fields || []).filter((cf) => {
          if (!cf?.fieldname || SKIP_FIELDTYPES.has(cf.fieldtype) || cf.hidden) return false;
          if (
            isPriceScheduleTable(doctype, tf) &&
            (cf.fieldname === 'item_code' ||
              cf.fieldname === 'conversion_factor' ||
              normalizeLabelText(cf.label) === 'item code' ||
              normalizeLabelText(cf.label) === 'uom conversion factor')
          ) {
            return false;
          }
          if (
            isSalesOrderItemsTable(doctype, tf) &&
            (cf.fieldname === 'item_name' ||
              cf.fieldname === 'uom' ||
              cf.fieldname === 'conversion_factor' ||
              normalizeLabelText(cf.label) === 'item name' ||
              normalizeLabelText(cf.label) === 'uom' ||
              normalizeLabelText(cf.label) === 'uom conversion factor')
          ) {
            return false;
          }
          if (
            isSalesTaxesTable(doctype, tf) &&
            (cf.fieldname === 'description' || normalizeLabelText(cf.label) === 'description')
          ) {
            return false;
          }
          return true;
        });
        const tableDisabled = !isFieldEditable(tf, isSubmitted || isCancelled);
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setRowEditor(null)}>
            <div className="modal-sheet grid-import-modal" onClick={(e) => e.stopPropagation()}>
              <div className="section-header" style={{ marginBottom: 12 }}>
                <strong>
                  {t('gridImport.editingRow', { num: rIdx + 1 })} —{' '}
                  {translateErpLabel(tf.label || tf.fieldname, i18n.language)}
                </strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 32, height: 32, padding: 0 }}
                  onClick={() => setRowEditor(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="stack-sm" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                {editableFields.map((cf) => (
                  <div key={cf.fieldname} className="form-group">
                    {cf.fieldtype !== 'Check' && (
                      <label className="form-label">
                        {getDocCurrencyLabel(cf, docCurrency, i18n.language)}
                        {cf.reqd ? ' *' : ''}
                      </label>
                    )}
                    {renderFieldInput(
                      cf,
                      currentRow[cf.fieldname],
                      (val) => updateChildCell(tf.fieldname, rIdx, cf.fieldname, val),
                      tableDisabled || Boolean(cf.read_only)
                    )}
                  </div>
                ))}
              </div>
              <div className="grid-import-footer">
                {!tableDisabled ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ color: 'var(--status-danger-text)' }}
                    onClick={() => {
                      removeChildRow(tf.fieldname, rIdx);
                      setRowEditor(null);
                    }}
                  >
                    <Trash2 size={14} /> {t('common.delete')}
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setRowEditor(null)}>
                  {t('common.done')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {colConfigField && (() => {
        const cMeta = childMetas[colConfigField.options];
        const allCols = (cMeta?.fields || []).filter((cf) => {
          if (!cf?.fieldname || SKIP_FIELDTYPES.has(cf.fieldtype) || cf.hidden) return false;
          if (
            isPriceScheduleTable(doctype, colConfigField) &&
            (cf.fieldname === 'item_code' ||
              cf.fieldname === 'conversion_factor' ||
              normalizeLabelText(cf.label) === 'item code' ||
              normalizeLabelText(cf.label) === 'uom conversion factor')
          ) {
            return false;
          }
          if (
            isSalesOrderItemsTable(doctype, colConfigField) &&
            (cf.fieldname === 'item_name' ||
              cf.fieldname === 'uom' ||
              cf.fieldname === 'conversion_factor' ||
              normalizeLabelText(cf.label) === 'item name' ||
              normalizeLabelText(cf.label) === 'uom' ||
              normalizeLabelText(cf.label) === 'uom conversion factor')
          ) {
            return false;
          }
          return true;
        });
        const currentVisible = getChildTableColumns(colConfigField, cMeta).map((c) => c.fieldname);
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setColConfigField(null)}>
            <div className="modal-sheet grid-import-modal" onClick={(e) => e.stopPropagation()}>
              <div className="section-header" style={{ marginBottom: 10 }}>
                <strong>{t('gridImport.configureColumns')}</strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 32, height: 32, padding: 0 }}
                  onClick={() => setColConfigField(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="grid-multi-list" style={{ maxHeight: 280 }}>
                {allCols.map((cf) => {
                  const checked = currentVisible.includes(cf.fieldname);
                  return (
                    <label key={cf.fieldname} className="grid-multi-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setCustomGridCols((prev) => {
                            const cur = prev[colConfigField.fieldname] || currentVisible;
                            const next = cur.includes(cf.fieldname)
                              ? cur.filter((k) => k !== cf.fieldname)
                              : [...cur, cf.fieldname];
                            return { ...prev, [colConfigField.fieldname]: next };
                          });
                        }}
                      />
                      <span style={{ fontSize: 13 }}>
                        {getDocCurrencyLabel(cf, docCurrency, i18n.language)}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="grid-import-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setCustomGridCols((prev) => {
                      const next = { ...prev };
                      delete next[colConfigField.fieldname];
                      return next;
                    })
                  }
                >
                  {t('common.reset')}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setColConfigField(null)}>
                  {t('common.done')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {rfqPreviewOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setRfqPreviewOpen(false)}
        >
          <div
            className="erp-card modal-card"
            style={{ maxWidth: 560, width: '94vw', padding: 0, overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row-between"
              style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color)' }}
            >
              <strong style={{ fontSize: 14 }}>
                {translateErpLabel('Preview Email', i18n.language)}
              </strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRfqPreviewOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: 16 }} className="stack-sm">
              <div style={{ fontSize: 13 }}>
                <strong>{translateErpLabel('Subject', i18n.language)}:</strong>{' '}
                <span>{doc.subject || 'Request for Quotation'}</span>
              </div>
              {doc.email_template && (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {translateErpLabel('Email Template', i18n.language)}: {doc.email_template}
                </div>
              )}
              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: 12,
                  background: 'var(--bg-subtle)',
                  fontSize: 13,
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {String(
                  doc.message_for_supplier ||
                    'Please supply the specified items at the best possible rates'
                ).replace(/<[^>]+>/g, '')}
              </div>
            </div>
          </div>
        </div>
      )}

      {bankClearanceMsg && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setBankClearanceMsg('')}
        >
          <div
            className="erp-card modal-card"
            style={{ maxWidth: 460, width: '92vw', padding: 0, overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row-between"
              style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: '#dc2626',
                    display: 'inline-block',
                  }}
                />
                <strong style={{ fontSize: 14 }}>{t('bankClearanceModule.messageTitle')}</strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBankClearanceMsg('')}
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '16px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
              {bankClearanceMsg}
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title={t('quotation.scanBarcodeTitle')}
        onClose={() => setScannerOpen(false)}
        onDetected={(decoded) => {
          setScannerOpen(false);
          handleBarcodeLookup(decoded);
        }}
      />

      <LinkPickerModal
        isOpen={linkModal.open}
        targetDoctype={linkModal.targetDoctype}
        label={linkModal.label}
        filters={linkModal.filters}
        onClose={() => setLinkModal((prev) => ({ ...prev, open: false }))}
        onSelect={(val) => {
          linkModal.onPick?.(val);
          setLinkModal((prev) => ({ ...prev, open: false }));
        }}
      />

      {replicateModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !replicatingRole && setReplicateModalOpen(false)}
        >
          <div className="qe-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{t('roleModule.replicateRoleTitle')}</h3>
              <button
                type="button"
                className="qe-close-btn"
                onClick={() => !replicatingRole && setReplicateModalOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={17} />
              </button>
            </div>
            <form onSubmit={handleReplicateRoleSubmit}>
              <div className="qe-body">
                <div className="qe-field" style={{ marginBottom: 4 }}>
                  <label className="qe-label">
                    {t('roleModule.newRoleNameLabel')} <span className="qe-req">*</span>
                  </label>
                  <input
                    type="text"
                    className="qe-input qe-input-highlight"
                    value={replicateRoleName}
                    onChange={(e) => setReplicateRoleName(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
              </div>
              <div className="qe-footer" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm qe-save-btn"
                  disabled={replicatingRole || !replicateRoleName.trim()}
                >
                  {replicatingRole ? t('common.saving') : t('roleModule.replicateBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {letterHeadPreviewOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setLetterHeadPreviewOpen(false)}
        >
          <div className="qe-modal lh-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{translateErpLabel('Preview', i18n.language)}</h3>
              <button
                type="button"
                className="qe-close-btn"
                onClick={() => setLetterHeadPreviewOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={17} />
              </button>
            </div>
            <div className="qe-body">
              <div className="lh-preview-canvas">
                {doc.source === 'Image' && doc.image ? (
                  <div
                    style={{
                      textAlign: String(doc.align || 'Left').toLowerCase(),
                      marginBottom: doc.footer || doc.footer_image ? 24 : 0,
                    }}
                  >
                    <img
                      src={resolveFileUrl(doc.image)}
                      alt={doc.letter_head_name || doc.name || 'Letter Head'}
                      style={{
                        maxWidth: '100%',
                        height: Number(doc.image_height) > 0 ? `${Number(doc.image_height)}px` : 'auto',
                        width: Number(doc.image_width) > 0 ? `${Number(doc.image_width)}px` : undefined,
                      }}
                    />
                  </div>
                ) : doc.source === 'HTML' && doc.content ? (
                  <div
                    className="lh-preview-html"
                    dangerouslySetInnerHTML={{ __html: doc.content }}
                  />
                ) : (
                  <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                    {t('letterHeadModule.noPreviewHeader')}
                  </div>
                )}

                {doc.footer_source === 'Image' && doc.footer_image ? (
                  <div style={{ textAlign: String(doc.footer_align || 'Left').toLowerCase(), marginTop: 20 }}>
                    <img
                      src={resolveFileUrl(doc.footer_image)}
                      alt="Footer"
                      style={{
                        maxWidth: '100%',
                        height:
                          Number(doc.footer_image_height) > 0
                            ? `${Number(doc.footer_image_height)}px`
                            : 'auto',
                        width:
                          Number(doc.footer_image_width) > 0
                            ? `${Number(doc.footer_image_width)}px`
                            : undefined,
                      }}
                    />
                  </div>
                ) : doc.footer_source === 'HTML' && doc.footer ? (
                  <div
                    className="lh-preview-html"
                    style={{ marginTop: 20 }}
                    dangerouslySetInnerHTML={{ __html: doc.footer }}
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {codePreviewModal.open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setCodePreviewModal({ open: false, title: '', html: '' })}
        >
          <div className="qe-modal lh-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{codePreviewModal.title}</h3>
              <button
                type="button"
                className="qe-close-btn"
                onClick={() => setCodePreviewModal({ open: false, title: '', html: '' })}
                aria-label={t('common.close')}
              >
                <X size={17} />
              </button>
            </div>
            <div className="qe-body">
              <div className="lh-preview-canvas">
                {codePreviewModal.html ? (
                  <div dangerouslySetInnerHTML={{ __html: codePreviewModal.html }} />
                ) : (
                  <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>
                    {t('letterHeadModule.emptyHtmlPreview')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {jumpModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setJumpModalOpen(false)}
        >
          <div className="qe-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{translateErpLabel('Jump to field', i18n.language)}</h3>
              <button
                type="button"
                className="qe-close-btn"
                onClick={() => setJumpModalOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={17} />
              </button>
            </div>
            <div className="qe-body">
              <input
                type="text"
                className="qe-input"
                placeholder={t('desk.searchPlaceholder')}
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                autoFocus
                style={{ marginBottom: 10 }}
              />
              <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {(tabs || [])
                  .flatMap((tb) => (tb.sections || []).flatMap((sec) => sec.fields || []))
                  .filter((f) => {
                    if (!f?.fieldname) return false;
                    if (!jumpQuery.trim()) return true;
                    const q = jumpQuery.trim().toLowerCase();
                    const lbl = translateErpLabel(f.label || f.fieldname, i18n.language).toLowerCase();
                    return lbl.includes(q) || f.fieldname.toLowerCase().includes(q);
                  })
                  .map((f) => (
                    <button
                      key={f.fieldname}
                      type="button"
                      className="dlv-menu-row"
                      onClick={() => {
                        setJumpModalOpen(false);
                        setTimeout(() => {
                          const el = document.querySelector(`[data-fieldname="${f.fieldname}"]`);
                          if (el) {
                            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            const input = el.querySelector('input, select, textarea');
                            input?.focus?.();
                          }
                        }, 60);
                      }}
                    >
                      <span>{translateErpLabel(f.label || f.fieldname, i18n.language)}</span>
                      <span className="ps-shortcut-hint">{f.fieldname}</span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <NewEmailComposerModal
        isOpen={emailModalOpen}
        doctype={doctype}
        docname={doc.name || doctype}
        defaultSubject={emailForm.subject || `${localizedDoctype} (#${doc.name || doctype})`}
        defaultRecipients={emailForm.recipients || ''}
        onClose={() => setEmailModalOpen(false)}
        onSent={(sentInfo) => {
          setEmailModalOpen(false);
          setEmailForm({ recipients: '', subject: '', content: '' });
          setSentEmails((prev) => [sentInfo, ...prev]);
          setSuccess(t('printSettingsModule.emailSent'));
        }}
      />

      {remindModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setRemindModalOpen(false)}
        >
          <div className="qe-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="qe-header">
              <h3>{translateErpLabel('Remind Me', i18n.language)}</h3>
              <button
                type="button"
                className="qe-close-btn"
                onClick={() => setRemindModalOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={17} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!remindForm.remind_at) return;
                setSaving(true);
                setError('');
                try {
                  await saveDoc(
                    'Reminder',
                    {
                      doctype: 'Reminder',
                      remind_at: remindForm.remind_at.replace('T', ' '),
                      description: remindForm.description || doc.name || doctype,
                      reminder_doctype: doctype,
                      reminder_docname: doc.name || doctype,
                    },
                    { isNew: true }
                  );
                  setRemindModalOpen(false);
                  setRemindForm({ remind_at: '', description: '' });
                  setSuccess(t('printSettingsModule.reminderCreated'));
                } catch (err) {
                  setError(err?.message || t('common.saveError'));
                } finally {
                  setSaving(false);
                }
              }}
            >
              <div className="qe-body">
                <div className="qe-field">
                  <label className="qe-label">{t('printSettingsModule.remindAt')} *</label>
                  <input
                    type="datetime-local"
                    className="qe-input"
                    value={remindForm.remind_at}
                    onChange={(e) => setRemindForm((p) => ({ ...p, remind_at: e.target.value }))}
                    required
                  />
                </div>
                <div className="qe-field" style={{ marginBottom: 4 }}>
                  <label className="qe-label">{t('printSettingsModule.remindDesc')}</label>
                  <input
                    type="text"
                    className="qe-input"
                    value={remindForm.description}
                    onChange={(e) => setRemindForm((p) => ({ ...p, description: e.target.value }))}
                  />
                </div>
              </div>
              <div className="qe-footer" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm qe-save-btn" disabled={saving}>
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <AccountCoverageModal
        isOpen={accountCoverageOpen}
        templateName={!isNew ? doc.name : ''}
        reportType={doc.report_type || ''}
        defaultCompany={defaultCompanyRef.current || ''}
        templateRows={Array.isArray(doc.rows) ? doc.rows : []}
        onClose={() => setAccountCoverageOpen(false)}
      />
      <QuickJournalEntryModal
        isOpen={quickJeOpen}
        company={doc.company || defaultCompanyRef.current || ''}
        defaultDate={doc.posting_date || getTodayIso()}
        defaultSeries={doc.naming_series || 'ACC-JV-.YYYY.-'}
        seriesOptions={String(
          (meta?.fields || []).find((f) => f.fieldname === 'naming_series')?.options ||
            'ACC-JV-.YYYY.-'
        )
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)}
        onClose={() => setQuickJeOpen(false)}
        onCreated={(saved) => {
          setQuickJeOpen(false);
          if (saved?.name) {
            navigate(`/doctype/Journal%20Entry/${encodeURIComponent(saved.name)}`);
          } else {
            loadForm();
          }
        }}
      />
    </AppShell>
  );
}
