import { Suspense, lazy, useCallback, useState } from 'react';
import SentNotice from './SentNotice';
import WhenTextsReady from './WhenTextsReady';

const SHEETS = {
    practice: lazy(() => import('./PracticeSheet')),
    student: lazy(() => import('./StudentSheet')),
    live: lazy(() => import('./LiveSheet')),
    teach: lazy(() => import('./TeachSheet')),
    check: lazy(() => import('./CheckSheet')),
    assess: lazy(() => import('./AssessSheet'))
};

/**
 * Opens the response windows from any page. `openRespond('practice', target)`
 * shows one; `respondUi` is what the page renders. `onChanged` runs after
 * something was really sent or undone, never after a cancel.
 */
const useRespond = ({ onChanged }) => {
    const [request, setRequest] = useState(null);
    const [sent, setSent] = useState(null);

    const openRespond = useCallback((kind, target, extra = {}) => setRequest({ kind, target, ...extra }), []);
    const close = useCallback(() => setRequest(null), []);
    const dismiss = useCallback(() => setSent(null), []);
    const onSent = (result) => {
        setRequest(null);
        setSent(result);
        onChanged();
    };

    const Open = request ? SHEETS[request.kind] : null;
    const respondUi = (
        <>
            {Open && (
                <WhenTextsReady>
                    <Suspense fallback={null}>
                        <Open
                            key={`${request.kind}:${request.target.scope.standardId || request.target.student?.id}`}
                            target={request.target}
                            onSeeDetails={request.onSeeDetails}
                            onClose={close}
                            onSent={onSent}
                            onGivePractice={() => setRequest({ ...request, kind: 'practice' })}
                            onLiveLesson={() => setRequest({ ...request, kind: 'live' })}
                        />
                    </Suspense>
                </WhenTextsReady>
            )}
            {sent && <SentNotice key={sent.rounds[0]?.roundId || sent.assignmentId} sent={sent} onChanged={onChanged} onDismiss={dismiss} />}
        </>
    );

    return { openRespond, respondUi };
};

export default useRespond;
