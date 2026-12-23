import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineBars3BottomLeft,
  HiOutlineBold,
  HiOutlineH2,
  HiOutlineH3,
  HiOutlineItalic,
  HiOutlineListBullet,
  HiOutlineNumberedList
} from 'react-icons/hi2';
import { sanitizeDraftHtml } from '../utils/richText';

const TOOLBAR = [
  { command: 'bold', arg: null, key: 'editorBold', Icon: HiOutlineBold },
  { command: 'italic', arg: null, key: 'editorItalic', Icon: HiOutlineItalic },
  { command: 'formatBlock', arg: '<h2>', key: 'editorHeading2', Icon: HiOutlineH2 },
  { command: 'formatBlock', arg: '<h3>', key: 'editorHeading3', Icon: HiOutlineH3 },
  { command: 'formatBlock', arg: '<p>', key: 'editorParagraph', Icon: HiOutlineBars3BottomLeft },
  { command: 'insertUnorderedList', arg: null, key: 'editorBullets', Icon: HiOutlineListBullet },
  { command: 'insertOrderedList', arg: null, key: 'editorNumbered', Icon: HiOutlineNumberedList }
];

// R19: a minimal editor with no new dependency. It can produce only the eight
// whitelisted tags; everything else is normalised before the draft is saved.
const RichTextEditor = ({ id = 'rg-editor', initialHtml = '', onChange, disabled = false }) => {
  const { t } = useTranslation(['reportGenerator']);
  const editorRef = useRef(null);

  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = sanitizeDraftHtml(initialHtml);
  }, [initialHtml]);

  const emit = () => {
    onChange?.(editorRef.current?.innerHTML || '');
  };

  const run = (command, arg) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    emit();
  };

  return (
    <div className="rg-editor">
      <div className="rg-editor-toolbar" role="toolbar" aria-label={t('editorLabel')}>
        {TOOLBAR.map(({ Icon, ...item }) => (
          <button
            key={item.key}
            type="button"
            className="rg-editor-btn"
            title={t(item.key)}
            aria-label={t(item.key)}
            disabled={disabled}
            // mousedown is prevented so the selection stays where the teacher put it.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(item.command, item.arg)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
      </div>
      <div
        id={id}
        ref={editorRef}
        className="rg-editor-area"
        role="textbox"
        aria-multiline="true"
        aria-label={t('editorLabel')}
        contentEditable={!disabled}
        dir="auto"
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
      />
      <p className="rg-hint">{t('editorHint')}</p>
    </div>
  );
};

export default RichTextEditor;
