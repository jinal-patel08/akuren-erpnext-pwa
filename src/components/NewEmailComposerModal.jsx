import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Paperclip,
  Printer,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { getDoc, searchLinkOptions, uploadDocFile } from '../api/doctype';
import { translateErpLabel } from '../utils/erpLabels';

export default function NewEmailComposerModal({
  isOpen,
  doctype,
  docname,
  defaultSubject = '',
  defaultRecipients = '',
  onClose,
  onSent,
}) {
  const { t, i18n } = useTranslation();
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [recipients, setRecipients] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [attachPrint, setAttachPrint] = useState(false);
  const [sendMeACopy, setSendMeACopy] = useState(false);
  const [readReceipt, setReadReceipt] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [recipientSuggestions, setRecipientSuggestions] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMinimized(false);
    setExpanded(false);
    setRecipients(defaultRecipients || '');
    setCc('');
    setBcc('');
    setShowCc(false);
    setShowBcc(false);
    setSubject(defaultSubject || '');
    setContent('');
    setUploadedFiles([]);
    setAttachPrint(false);
    setSendMeACopy(false);
    setReadReceipt(false);
    setMoreOpen(false);
    setTemplateMenuOpen(false);
    setError('');
  }, [isOpen, defaultSubject, defaultRecipients]);

  if (!isOpen) return null;

  const targetName = docname || doctype;

  const handleLoadTemplates = async () => {
    const nextOpen = !templateMenuOpen;
    setTemplateMenuOpen(nextOpen);
    if (!nextOpen) return;
    try {
      const list = await searchLinkOptions('Email Template', '', undefined, 25);
      setTemplates(list || []);
    } catch {
      setTemplates([]);
    }
  };

  const handlePickTemplate = async (tplName) => {
    setTemplateMenuOpen(false);
    try {
      const tpl = await getDoc('Email Template', tplName);
      if (tpl?.subject) setSubject(tpl.subject);
      const rawBody = tpl?.use_html ? tpl?.response_html : tpl?.response;
      if (rawBody) {
        const plain = String(rawBody).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        setContent((prev) => (prev ? `${prev}\n\n${plain}` : plain));
      }
    } catch {
      // ignore fetch error
    }
  };

  const handleAttachUpload = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!picked.length) return;
    setError('');
    for (const file of picked) {
      try {
        const res = await uploadDocFile(doctype, targetName, file, false);
        const fileName = res?.file_name || file.name;
        const fileUrl = res?.file_url || '';
        const fid = res?.name || fileName;
        setUploadedFiles((prev) => [...prev, { name: fid, file_name: fileName, file_url: fileUrl }]);
      } catch (err) {
        setError(err?.message || t('common.saveError'));
      }
    }
  };

  const applyFormatSnippet = (prefix, suffix = prefix) => {
    setContent((prev) => `${prev}${prev ? ' ' : ''}${prefix}text${suffix}`);
  };

  const handleDiscard = () => {
    setRecipients('');
    setCc('');
    setBcc('');
    setContent('');
    setUploadedFiles([]);
    setError('');
    onClose?.();
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!String(recipients || '').trim()) {
      setError(`${t('printSettingsModule.emailTo')} ${t('listTools.isRequired')}`);
      return;
    }
    setSending(true);
    setError('');
    try {
      await apiRequest('/api/method/frappe.core.doctype.communication.email.make', {
        method: 'POST',
        body: {
          recipients: recipients.trim(),
          ...(cc.trim() ? { cc: cc.trim() } : {}),
          ...(bcc.trim() ? { bcc: bcc.trim() } : {}),
          subject: subject.trim() || targetName,
          content: content || '',
          doctype,
          name: targetName,
          send_email: 1,
          print_html: attachPrint ? 1 : 0,
          send_me_a_copy: sendMeACopy ? 1 : 0,
          read_receipt: readReceipt ? 1 : 0,
          attachments:
            uploadedFiles.length > 0
              ? JSON.stringify(uploadedFiles.map((f) => f.name).filter(Boolean))
              : undefined,
        },
      });
      onSent?.({
        recipients: recipients.trim(),
        subject: subject.trim() || targetName,
        content,
      });
    } catch (err) {
      setError(err?.message || t('common.saveError'));
    } finally {
      setSending(false);
    }
  };

  if (minimized) {
    return (
      <div className="email-composer-minimized" onClick={() => setMinimized(false)}>
        <strong>{translateErpLabel('New Email', i18n.language)}</strong>
        <div className="email-composer-win-btns" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => setMinimized(false)} aria-label="Restore">
            <Maximize2 size={14} />
          </button>
          <button type="button" onClick={onClose} aria-label={t('common.close')}>
            <X size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop email-composer-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={`email-composer-dialog ${expanded ? 'expanded' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="email-composer-header">
          <span className="email-composer-title">{translateErpLabel('New Email', i18n.language)}</span>
          <div className="email-composer-win-btns">
            <button type="button" onClick={() => setMinimized(true)} aria-label="Minimize" title="Minimize">
              <Minus size={14} />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Restore' : 'Expand'}
              title={expanded ? 'Restore' : 'Expand'}
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <button type="button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}>
              <X size={15} />
            </button>
          </div>
        </div>

        <form className="email-composer-form" onSubmit={handleSend}>
          {error && (
            <div className="banner banner-danger" style={{ margin: '8px 16px 0' }}>
              {error}
            </div>
          )}

          {/* To Row */}
          <div className="email-composer-field-row" style={{ position: 'relative' }}>
            <input
              type="text"
              className="email-composer-line-input"
              placeholder={t('printSettingsModule.emailTo')}
              value={recipients}
              onChange={(e) => {
                const v = e.target.value;
                setRecipients(v);
                if (error) setError('');
                const q = v.split(',').pop()?.trim() || '';
                if (q.length >= 1) {
                  searchLinkOptions('User', q, undefined, 8)
                    .then(setRecipientSuggestions)
                    .catch(() => setRecipientSuggestions([]));
                } else {
                  setRecipientSuggestions([]);
                }
              }}
              onBlur={() => setTimeout(() => setRecipientSuggestions([]), 160)}
              autoFocus
            />
            <div className="email-composer-cc-toggles">
              {!showCc && (
                <button type="button" className="email-cc-link" onClick={() => setShowCc(true)}>
                  CC
                </button>
              )}
              {!showBcc && (
                <button type="button" className="email-cc-link" onClick={() => setShowBcc(true)}>
                  BCC
                </button>
              )}
            </div>
            {recipientSuggestions.length > 0 && (
              <div className="qe-suggestions" style={{ top: '100%', left: 16, right: 16 }}>
                {recipientSuggestions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="qe-suggestion-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const parts = recipients.split(',');
                      parts[parts.length - 1] = ` ${opt.value}`;
                      setRecipients(parts.join(',').replace(/^,\s*/, '').trim());
                      setRecipientSuggestions([]);
                    }}
                  >
                    <strong>{opt.value}</strong>
                    {opt.description && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showCc && (
            <div className="email-composer-field-row">
              <input
                type="text"
                className="email-composer-line-input"
                placeholder="CC"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
              />
            </div>
          )}

          {showBcc && (
            <div className="email-composer-field-row">
              <input
                type="text"
                className="email-composer-line-input"
                placeholder="BCC"
                value={bcc}
                onChange={(e) => setBcc(e.target.value)}
              />
            </div>
          )}

          {/* Subject Row */}
          <div className="email-composer-field-row" style={{ position: 'relative' }}>
            <input
              type="text"
              className="email-composer-line-input email-composer-subject-input"
              placeholder={t('printSettingsModule.emailSubject')}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <button
              type="button"
              className="email-cc-link"
              onClick={handleLoadTemplates}
            >
              {translateErpLabel('Use template', i18n.language)}
            </button>
            {templateMenuOpen && (
              <div className="dlv-popover email-tpl-popover">
                {templates.length === 0 ? (
                  <div className="dlv-sub-header">{t('common.noRecords')}</div>
                ) : (
                  templates.map((tpl) => (
                    <button
                      key={tpl.value}
                      type="button"
                      className="dlv-menu-row"
                      onClick={() => handlePickTemplate(tpl.value)}
                    >
                      <span>{tpl.value}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Formatting bar (when T toggled) */}
          {showFormatBar && (
            <div className="email-composer-format-bar">
              <button type="button" onClick={() => applyFormatSnippet('**')}>
                <strong>B</strong>
              </button>
              <button type="button" onClick={() => applyFormatSnippet('*')}>
                <em>I</em>
              </button>
              <button type="button" onClick={() => applyFormatSnippet('<u>', '</u>')}>
                <u>U</u>
              </button>
              <button type="button" onClick={() => setContent((p) => `${p}${p ? '\n' : ''}- `)}>
                List
              </button>
            </div>
          )}

          {/* Body Area */}
          <div className="email-composer-body-wrap">
            <textarea
              className="email-composer-textarea"
              placeholder={t('emailActivity.bodyPlaceholder')}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            {(uploadedFiles.length > 0 || attachPrint) && (
              <div className="email-composer-chips">
                {attachPrint && (
                  <span className="chip active" style={{ fontSize: 11.5, minHeight: 24, padding: '0 8px', gap: 5 }}>
                    <Printer size={12} />
                    <span>{t('emailActivity.attachPrintLabel')}</span>
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer' }}
                      onClick={() => setAttachPrint(false)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}
                {uploadedFiles.map((f, idx) => (
                  <span key={`${f.name}-${idx}`} className="chip" style={{ fontSize: 11.5, minHeight: 24, padding: '0 8px', gap: 5 }}>
                    <Paperclip size={12} />
                    <span>{f.file_name}</span>
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer' }}
                      onClick={() => setUploadedFiles((p) => p.filter((_, i) => i !== idx))}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Footer Toolbar */}
          <div className="email-composer-footer">
            <div className="email-composer-tools">
              <label className="email-tool-btn" title={t('emailActivity.attachFile')}>
                <Paperclip size={15} />
                <input type="file" multiple style={{ display: 'none' }} onChange={handleAttachUpload} />
              </label>
              <button
                type="button"
                className={`email-tool-btn ${attachPrint ? 'active' : ''}`}
                title={t('emailActivity.attachPrintLabel')}
                onClick={() => setAttachPrint((v) => !v)}
              >
                <Printer size={15} />
              </button>
              <button
                type="button"
                className={`email-tool-btn ${showFormatBar ? 'active' : ''}`}
                title={t('emailActivity.formatting')}
                onClick={() => setShowFormatBar((v) => !v)}
              >
                <span style={{ fontWeight: 700, fontSize: 14, fontFamily: 'serif' }}>T</span>
              </button>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="email-tool-btn"
                  title={t('common.moreOptions')}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={15} />
                </button>
                {moreOpen && (
                  <div className="dlv-popover email-more-popover">
                    <label className="dlv-menu-row" style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={sendMeACopy}
                        onChange={(e) => setSendMeACopy(e.target.checked)}
                      />
                      <span>{t('emailActivity.sendMeCopy')}</span>
                    </label>
                    <label className="dlv-menu-row" style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={readReceipt}
                        onChange={(e) => setReadReceipt(e.target.checked)}
                      />
                      <span>{t('emailActivity.sendReadReceipt')}</span>
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="email-composer-actions">
              <button type="button" className="email-discard-btn" onClick={handleDiscard} disabled={sending}>
                {translateErpLabel('Discard', i18n.language)}
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={sending}>
                {sending ? t('common.saving') : translateErpLabel('Send', i18n.language)}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
