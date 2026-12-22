import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import useFocusTrap from '../../../hooks/useFocusTrap';
import './respond.css';

/**
 * The side window every response opens in: beside the page on a computer, full
 * screen on a phone, with the main button always in view. It asks before closing
 * only when something was changed.
 */
const Sheet = ({ title, subtitle, summary, actions, cancelLabel = '', changed = false, busy = false, onClose, children, testId }) => {
    const { t } = useTranslation('respond');
    const panelRef = useRef(null);
    const titleRef = useRef(null);
    const keepRef = useRef(null);
    const titleId = useId();
    const [asking, setAsking] = useState(false);

    const requestClose = () => {
        if (busy) return;
        if (changed && !asking) setAsking(true);
        else if (asking) setAsking(false);
        else onClose();
    };

    useFocusTrap({ active: true, containerRef: panelRef, initialFocusRef: titleRef, onEscape: requestClose });

    useEffect(() => {
        document.body.classList.add('rs-open');
        return () => document.body.classList.remove('rs-open');
    }, []);

    useEffect(() => {
        if (asking) keepRef.current?.focus();
    }, [asking]);

    return createPortal(
        <div className="rs-veil" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
            <div
                ref={panelRef}
                className="rs-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-testid={testId}
            >
                <header className="rs-head">
                    <div>
                        <h2 id={titleId} ref={titleRef} tabIndex={-1}>{title}</h2>
                        {subtitle}
                    </div>
                    <button type="button" className="rs-x" onClick={requestClose} disabled={busy} aria-label={t('close')}>×</button>
                </header>
                <div className="rs-body">{children}</div>
                <footer className="rs-foot">
                    {asking ? (
                        <div className="rs-ask" role="alertdialog" aria-label={t('leave.title')}>
                            <p><b>{t('leave.title')}</b>{t('leave.text')}</p>
                            <button type="button" ref={keepRef} className="rs-btn" onClick={() => setAsking(false)}>{t('leave.stay')}</button>
                            <button type="button" className="rs-btn danger" onClick={onClose}>{t('leave.close')}</button>
                        </div>
                    ) : (
                        <>
                            {summary && <p className="rs-sum">{summary}</p>}
                            <button type="button" className="rs-btn" onClick={requestClose} disabled={busy}>{cancelLabel || t('cancel')}</button>
                            {actions}
                        </>
                    )}
                </footer>
            </div>
        </div>,
        document.body
    );
};

export default Sheet;
