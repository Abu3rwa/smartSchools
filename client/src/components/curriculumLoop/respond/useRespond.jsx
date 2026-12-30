import { Suspense, lazy, useCallback, useState } from 'react';
import SentNotice from './SentNotice';
import WhenTextsReady from './WhenTextsReady';

/** The student's window, narrowed to one skill. A skill can name its own unit. */
const withSkill = ({ scope, ...target }, { standardId, title, roundId, unitKey = scope.unitKey }) => ({
    ...target, title, roundId, startWith: standardId, scope: { ...scope, standardId, unitKey }
});

const SHEETS = {
    practice: lazy(() => import('./PracticeSheet')),
    student: lazy(() => import('./StudentSheet')),
    explain: lazy(() => import('./ExplainSheet')),
    studentPractice: lazy(() => import('./StudentPracticeSheet')),
    live: lazy(() => import('./LiveSheet')),
    teach: lazy(() => import('./TeachSheet')),
    quiz: lazy(() => import('./ReportQuizSheet')),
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

    const swap = (kind, target = request.target) => setRequest({ ...request, kind, target });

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
                            onSaved={onChanged}
                            onExplain={(need) => swap('explain', withSkill(request.target, need))}
                            onGivePractice={(need) => {
                                if (!request.target.student) swap('practice');
                                else swap('studentPractice', need ? { ...request.target, startWith: need.standardId } : request.target);
                            }}
                            onLiveLesson={() => swap('live')}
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
