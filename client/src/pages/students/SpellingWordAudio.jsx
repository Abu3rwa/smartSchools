import { useTranslation } from 'react-i18next';
import { accentPlaybackKey } from '../../utils/voicePlayback';
import { SpeakerIcon } from './spelling/SpellingIcons';

// Both accents sit next to the word so a student can hear the difference
// between spellings such as "stationery" and "stationary".
const ACCENTS = [
    { key: 'us', label: 'US', ariaKey: 'playUsAria' },
    { key: 'uk', label: 'UK', ariaKey: 'playUkAria' }
];

const SpellingWordAudio = ({ word, audio = null, disabled = false, playingKey = null, onPlay, wide = false }) => {
    const { t } = useTranslation('spelling');
    if (!String(word || '').trim()) return null;

    return (
        <span className={`spl-accents${wide ? ' spl-accents--wide' : ''}`} dir="ltr">
            {ACCENTS.map((accent) => {
                const playing = playingKey === accentPlaybackKey(word, accent.key);
                return (
                    <button
                        key={accent.key}
                        type="button"
                        className={`spl-accent${playing ? ' is-playing' : ''}`}
                        disabled={disabled}
                        onClick={() => onPlay(word, accent.key, audio)}
                        aria-label={t(accent.ariaKey, { word })}
                        title={t(accent.ariaKey, { word })}
                    >
                        {wide && <SpeakerIcon size={18} />}
                        {accent.label}
                    </button>
                );
            })}
        </span>
    );
};

export default SpellingWordAudio;
