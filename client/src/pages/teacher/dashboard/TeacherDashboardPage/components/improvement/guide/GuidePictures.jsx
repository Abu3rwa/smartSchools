import { useTranslation } from 'react-i18next';
import { HiCheck, HiOutlineChatAlt2, HiOutlineDocumentText, HiOutlinePencilAlt, HiX } from 'react-icons/hi';
import { ringArcs, RING_LEVELS } from '../../../utils/levelRing';
import { toneVar } from '../../../constants';
import { Ring } from '../ClassRing';

// Small drawings of the real cards with made-up names. The step's own words say
// what they show, so screen readers skip them and nothing in them can be pressed.

const LEVELS = { beginning: 4, developing: 22, meets: 24, exceeds: 2 };

const Button = ({ children, main = false, press = false }) => (
    <span className={`ti-btn small ${main ? 'primary' : 'outline'}${press ? ' tg-press' : ''}`}>{children}</span>
);

const Person = ({ name, tone, reason, reasonTone, children }) => (
    <li>
        <span className="td-init" style={{ '--avatar': toneVar(tone) }}>{name.trim().slice(-1)}</span>
        <span className="tg-person">
            <b>{name}</b>
            <span className="tg-reason" style={{ '--tone': toneVar(reasonTone) }}>{reason}</span>
        </span>
        {children}
    </li>
);

/** Helped, Quiz, Done for one student. `reached` counts the ones behind. */
const Progress = ({ reached, score = '', t, names }) => (
    <span className="tg-way">
        {[names.helped, t('path.quiz'), t('path.done')].map((label, index) => (
            <span key={label} data-done={index < reached}>
                <i>{index < reached && <HiCheck size={12} />}</i>
                {label}
                {index === 1 && score && <bdi dir="ltr">{score}</bdi>}
            </span>
        ))}
    </span>
);

const Day = ({ t, names }) => {
    const { t: tDay } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.todaySchedule' });
    return (
        <div className="tg-card tg-day">
            <div className="ti-day-line">
                <p>
                    <span className="ti-day-label">{tDay('next')}</span>
                    <strong>{t('picture.className')}</strong>
                    <span>{t('picture.subject')}</span>
                    <b className="ti-day-when">{tDay('startsIn', { m: 20 })}</b>
                </p>
                <span className="tg-textlink tg-press">{names.showDay}</span>
            </div>
            <div className="tg-soft">
                <small>{names.sitWith}</small>
                <ul className="tg-names">
                    {['studentA', 'studentB'].map((key) => <li key={key}>{t(`picture.${key}`)}</li>)}
                </ul>
            </div>
        </div>
    );
};

const RingPicture = ({ t }) => {
    const { t: tCard } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels' });
    return (
        <div className="tg-card tg-ringcard">
            <Ring arcs={ringArcs(LEVELS)} label={t('picture.className')}>
                <span className="ti-ring-name">{t('picture.className')}</span>
                <b className="tg-mark">{tCard('percentThere', { percent: '50%' })}</b>
            </Ring>
            <ul className="tg-levels">
                {RING_LEVELS.map((level) => (
                    <li key={level}><i data-level={level} />{tCard(`levels.${level}`)}<b>{LEVELS[level]}</b></li>
                ))}
            </ul>
        </div>
    );
};

const Counts = ({ t }) => {
    const { t: tEvidence } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels.evidence' });
    return (
        <div className="tg-card tg-countcard">
            <span className="ti-evidence-button tg-press"><HiOutlineDocumentText size={16} />{tEvidence('quizzes', { count: 2 })}</span>
            <div className="tg-soft">
                <strong>{tEvidence('title')}</strong>
                <ul className="tg-quizzes">
                    <li><HiCheck size={16} />{t('picture.quizOne')}</li>
                    <li><HiCheck size={16} />{t('picture.quizTwo')}</li>
                </ul>
                <small>{tEvidence('onlyReportCard')}</small>
            </div>
        </div>
    );
};

const People = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.people}</h4>
        <ul className="tg-people">
            <Person name={t('picture.studentA')} tone="blue" reason={t('picture.notThere')} reasonTone="red"><Button main press>{names.support}</Button></Person>
            <Person name={t('picture.studentB')} tone="purple" reason={t('picture.practiceLate')} reasonTone="amber"><Button>{names.remind}</Button></Person>
            <Person name={t('picture.studentC')} tone="cyan" reason={t('picture.passedQuiz')} reasonTone="emerald"><Button>{names.praise}</Button></Person>
        </ul>
    </div>
);

const Skills = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.skills}</h4>
        <div className="tg-row"><b>{t('picture.skill')}</b><b className="ti-decision">{names.group}</b></div>
        <span className="ti-progress">
            <span className="ti-progress-bar"><i style={{ width: '54%' }} /></span>
            {t('picture.notYetOf')}
        </span>
        <div className="tg-buttons"><Button main press>{names.practice}</Button><Button>{names.teach}</Button></div>
    </div>
);

const Choice = ({ icon: Icon, title, text, press }) => (
    <div className={`tg-choice${press ? ' tg-press' : ''}`}>
        <i><Icon size={20} /></i>
        <span><b>{title}</b><small>{text}</small></span>
    </div>
);

const Support = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{t('picture.studentA')}</h4><small>{t('picture.skill')}</small></div>
        <Choice icon={HiOutlineChatAlt2} title={names.explain} text={t('picture.explainText')} press />
        <Choice icon={HiOutlinePencilAlt} title={names.practice} text={t('picture.practiceText')} />
    </div>
);

const Explain = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.explain}</h4>
        <div className="tg-soft">
            <small>{t('picture.ask')}</small>
            <b>{t('picture.question')}</b>
            <span className="tg-sentence" dir="ltr">{t('picture.sentence')}</span>
            <span className="tg-answer"><HiCheck size={16} />{t('picture.answer')}</span>
        </div>
        <div className="tg-buttons even"><Button main press>{names.gotIt}</Button><Button>{names.notYet}</Button></div>
    </div>
);

const Quiz = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{names.reportQuiz}</h4><small>{t('picture.studentA')}</small></div>
        <div className="tg-soft">
            <b>{t('picture.questionsReady')}</b>
            <span className="tg-lines"><i /><i /><i /></span>
        </div>
        <p className="tg-notice">{t('picture.countsNote')}</p>
        <div className="tg-buttons even"><Button main press>{names.sendQuiz}</Button></div>
    </div>
);

const Passed = ({ t, names }) => (
    <div className="tg-card tg-result">
        <i className="tg-badge"><HiCheck size={28} /></i>
        <h4>{t('picture.studentA')}</h4>
        <b className="tg-good">{names.passed} · <bdi dir="ltr">80%</bdi></b>
        <Progress reached={3} t={t} names={names} />
        <small>{t('picture.closed')}</small>
    </div>
);

const Again = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.people}</h4>
        <ul className="tg-people">
            <Person name={t('picture.studentA')} tone="blue" reason={t('picture.quizNotPassed')} reasonTone="red"><Button main press>{names.helpAgain}</Button></Person>
        </ul>
        <div className="tg-soft tg-row">
            <span className="tg-miss"><HiX size={16} />{names.reportQuiz}</span>
            <bdi dir="ltr">40%</bdi>
        </div>
    </div>
);

const Rounds = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{names.allRounds}</h4><small>{t('picture.skill')}</small></div>
        <ul className="tg-rounds">
            <li><b>{t('picture.studentA')}</b><Progress reached={3} score="80%" t={t} names={names} /></li>
            <li><b>{t('picture.studentB')}</b><Progress reached={2} score="40%" t={t} names={names} /></li>
            <li><b>{t('picture.studentC')}</b><Progress reached={1} t={t} names={names} /></li>
        </ul>
    </div>
);

const PICTURES = {
    day: Day,
    ring: RingPicture,
    counts: Counts,
    people: People,
    skills: Skills,
    support: Support,
    explain: Explain,
    quiz: Quiz,
    passed: Passed,
    again: Again,
    rounds: Rounds
};

const GuidePicture = ({ step, t, names }) => {
    const Picture = PICTURES[step];
    return <Picture t={t} names={names} />;
};

export default GuidePicture;
