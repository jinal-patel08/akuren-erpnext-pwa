import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Calendar,
  GitCompare,
  History,
  Landmark,
  Receipt,
  X,
} from 'lucide-react';
import { formatDmy } from '../../api/banking';

export default function BankingActionLogModal({ isOpen, onClose, actionLog = [] }) {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const getGroupHeader = (action) => {
    switch (action.type) {
      case 'match':
        return { icon: <GitCompare size={15} />, label: t('bankingModule.matched') };
      case 'payment':
        return {
          icon: <Receipt size={15} />,
          label: action.isBulk ? t('bankingModule.bulkPayment') : t('bankingModule.payment'),
        };
      case 'transfer':
        return {
          icon: <ArrowRightLeft size={15} />,
          label: action.isBulk ? t('bankingModule.bulkTransfer') : t('bankingModule.transfer'),
        };
      case 'bank_entry':
        return {
          icon: <Landmark size={15} />,
          label: action.isBulk ? t('bankingModule.bulkBankEntry') : t('bankingModule.bankEntry'),
        };
      default:
        return { icon: <History size={15} />, label: t('bankingModule.actionCol') };
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="erp-card modal-card"
        style={{ maxWidth: 640, width: '95vw', maxHeight: '82vh', overflow: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>{t('bankingModule.reconciliationHistory')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </div>

        {actionLog.length === 0 ? (
          <div className="banking-empty-box" style={{ minHeight: 200 }}>
            <History size={28} color="var(--text-muted)" />
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>
              {t('bankingModule.noActionsFound')}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {t('bankingModule.noActionsDesc')}
            </div>
          </div>
        ) : (
          <div className="stack-md">
            {actionLog.map((action) => {
              const hdr = getGroupHeader(action);
              return (
                <div key={action.timestamp} className="stack-sm">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 12.5 }}>
                    {hdr.icon}
                    <span>{hdr.label}</span>
                  </div>
                  <div className="stack-sm" style={{ paddingLeft: 12, borderLeft: '2px solid var(--border-color)' }}>
                    {(action.items || []).map((item) => {
                      const tx = item.bankTransaction || {};
                      const isWithdrawal = Number(tx.withdrawal || 0) > 0;
                      const amt = isWithdrawal ? tx.withdrawal : tx.deposit;
                      return (
                        <div key={tx.name || item.voucher?.reference_name} className="banking-rule-row">
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 500 }}>{tx.description || tx.name}</div>
                            <div style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--text-muted)', marginTop: 4, flexWrap: 'wrap' }}>
                              <span>{tx.bank_account}</span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Calendar size={12} /> {formatDmy(tx.date)}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                {isWithdrawal ? (
                                  <ArrowUpRight size={13} color="#dc2626" />
                                ) : (
                                  <ArrowDownRight size={13} color="#16a34a" />
                                )}
                                {amt} {tx.currency || ''}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
