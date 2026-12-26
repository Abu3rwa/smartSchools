import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_VOICE_ID, SHOW_DICTIONARY_SOURCES, getSpellingVoiceOptions } from '../../utils/voicePlayback';
import { SpeakerIcon } from './spelling/SpellingIcons';

/**
 * The voices beside the big "Hear the word" button: Default, then only the
 * voices this word really has. Choosing a voice plays it and is remembered.
 * Example sentences stay hidden while dictionary sources are switched off.
 */
const SpellingVoicePanel = ({ audio, selectedVoice, disabled, onSelectVoice, onPlayExample }) => {
    const { t } = useTranslation('spelling');
    const voices = useMemo(() => getSpellingVoiceOptions(audio), [audio]);
    const exampleSets = useMemo(
        () => (SHOW_DICTIONARY_SOURCES ? Object.values(audio?.dictionaries || {}) : [])
            .map((section) => section?.examples || [])
            .filter((examples) => examples.length > 0),
        [audio]
    );
    const activeVoice = voices.some((option) => option.id === selectedVoice) ? selectedVoice : DEFAULT_VOICE_ID;
    // Each accent has one generated clip, so "US 1" reads simply "US".
    const options = [
        { id: DEFAULT_VOICE_ID, label: t('voicePanel.default') },
        ...voices.map((option) => ({ id: option.id, label: option.accent ? option.accent.toUpperCase() : option.label }))
    ];

    return (
        <>
            {voices.length > 0 && (
                <div className="spl-voices" role="group" aria-label={t('studentPage.chooseVoice')}>
                    {options.map((option) => (
                        <button
                            key={option.id}
                            type="button"
                            className="sp-chip spl-voice"
                            aria-pressed={activeVoice === option.id}
                            aria-label={option.id === DEFAULT_VOICE_ID ? option.label : t('voicePanel.voiceOption', { label: option.label })}
                            disabled={disabled}
                            onClick={() => onSelectVoice(option.id)}
                            dir="ltr"
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            )}
            {exampleSets.map((examples, index) => (
                <div key={index} className="spl-voices" role="group" aria-label={t('voicePanel.setExamples', { label: t('voicePanel.set', { number: index + 1 }) })}>
                    <span className="spl-muted">{t('voicePanel.hearInSentence')}</span>
                    {examples.map((url, exampleIndex) => (
                        <button
                            key={url}
                            type="button"
                            className="sp-chip spl-voice"
                            disabled={disabled}
                            aria-label={t('voicePanel.exampleSentence', { number: exampleIndex + 1 })}
                            onClick={() => onPlayExample(url)}
                        >
                            <SpeakerIcon size={18} /> {t('voicePanel.example', { number: exampleIndex + 1 })}
                        </button>
                    ))}
                </div>
            ))}
        </>
    );
};

export default SpellingVoicePanel;
