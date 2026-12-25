import { useCallback, useEffect, useRef, useState } from 'react';
import { canSpeak, chunkForSpeech, speakChunks, speechLang } from '../ReadingViewPage/readAloud.js';
import { useBookModelAudio } from '../ReadingViewPage/book/useBookModelAudio.js';
import { pageClips } from './pageClips.js';
import { pageText } from './storyText.js';

const SLOW_RATE = 0.75;

/** Reads the page on screen: the teacher's recording when there is one, else browser speech. */
export const useStoryListening = ({ assignmentId, textId, recorded, level, languageCode }) => {
  const { parts, play, stop: stopRecording, preload, ready } = useBookModelAudio({
    assignmentId,
    textId,
    enabled: Boolean(recorded && assignmentId && textId),
  });
  const [listening, setListening] = useState(false);
  const [slow, setSlow] = useState(false);
  const request = useRef(0);
  const speech = useRef(null);

  const stop = useCallback(() => {
    request.current += 1;
    speech.current?.cancel();
    speech.current = null;
    stopRecording();
    setListening(false);
  }, [stopRecording]);

  useEffect(() => () => {
    request.current += 1;
    speech.current?.cancel();
  }, []);

  const listen = async (page, useSlow) => {
    stop();
    const mine = request.current;
    const rate = useSlow ? SLOW_RATE : 1;
    const finish = () => { if (mine === request.current) setListening(false); };
    setListening(true);
    const clips = pageClips({ page, level, parts: await ready() });
    if (mine !== request.current) return;
    const played = clips ? await play(clips, { rate, onEnd: finish }).catch(() => false) : false;
    if (played || mine !== request.current) return;
    speech.current = speakChunks(chunkForSpeech(pageText(page)), {
      lang: speechLang(languageCode),
      rate,
      onEnd: finish,
    });
  };

  return {
    available: canSpeak() || parts.length > 0,
    listening,
    slow,
    stop,
    toggle: (page) => (listening ? stop() : listen(page, slow)),
    toggleSlow: (page) => {
      setSlow(!slow);
      if (listening) listen(page, !slow);
    },
    prepare: (page) => {
      const clips = pageClips({ page, level, parts });
      if (clips) preload(clips);
    },
  };
};
