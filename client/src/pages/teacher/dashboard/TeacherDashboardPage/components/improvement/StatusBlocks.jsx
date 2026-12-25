import { HiOutlineExclamation, HiOutlineRefresh } from 'react-icons/hi';

export const CardSkeleton = ({ rows = 2 }) => (
    <div className="td-card" aria-hidden="true">
        <div className="td-sk" style={{ height: 14, width: '34%' }} />
        {Array.from({ length: rows }, (_, row) => (
            <div className="td-skrow" key={row}>
                <div className="td-sk" style={{ width: 44, height: 44, borderRadius: '50%', flex: '0 0 auto' }} />
                <div className="td-skrow-body">
                    <div className="td-sk" style={{ height: 11, width: '45%' }} />
                    <div className="td-sk" style={{ height: 13, width: '80%', marginTop: 8 }} />
                </div>
            </div>
        ))}
    </div>
);

export const LoadError = ({ message, retryLabel, onRetry }) => (
    <div className="td-empty err" role="alert">
        <i><HiOutlineExclamation size={20} /></i>
        <p>{message}</p>
        <button type="button" className="td-btn" onClick={onRetry}>
            <HiOutlineRefresh size={14} />
            {retryLabel}
        </button>
    </div>
);

/** An empty list is one line of text, so it never takes the place of real results. */
export const EmptyLine = ({ children }) => <p className="ti-none">{children}</p>;
