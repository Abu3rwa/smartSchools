import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const pad = (value) => String(value).padStart(2, '0');

const clock = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
};
const leftUntil = (endsAt) => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));

const Countdown = ({ endsAt, onEnd }) => {
    const { t } = useTranslation('studentPractice');
    const [left, setLeft] = useState(() => leftUntil(endsAt));
    const end = useRef(onEnd);
    useEffect(() => { end.current = onEnd; });

    useEffect(() => {
        const tick = () => {
            const seconds = leftUntil(endsAt);
            setLeft(seconds);
            // Asked again every second until the server has closed the quiz.
            if (seconds === 0) end.current();
        };
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [endsAt]);

    return (
        <span className={`sq-clock${left <= 60 ? ' is-short' : ''}`} role="timer" aria-label={t('session.timeAria')}>
            {left === 0 ? t('session.timeUp') : t('session.timeLeft', { time: clock(left) })}
        </span>
    );
};

export default Countdown;
