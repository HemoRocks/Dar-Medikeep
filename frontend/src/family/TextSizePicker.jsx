/**
 * FAMILY: the text size choices, shared by the Settings card and the "Aa"
 * sheet (TextSizeButton.jsx). Big buttons, each showing an "A" at its own
 * size, a sentence that changes live, and "Match my phone".
 *
 * All five choices are native radios in one group, so VoiceOver reads out
 * the selected one and "n of 5".
 */
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { IconCheck, IconDeviceMobile } from '@tabler/icons-react';
import {
  TEXT_SIZE_CHOICES,
  TEXT_SIZE_PERCENT,
  isIOSDevice,
  useTextSize,
} from './textSize';
import './textSize.css';

export default function TextSizePicker({ autoFocusSelected = false }) {
  const { t } = useTranslation('family');
  const { choice, percent, systemPercent, setChoice } = useTextSize();
  const ios = isIOSDevice();
  const name = useId();

  const radio = id => (
    <input
      type="radio"
      className="dar-textsize-input"
      name={name}
      value={id}
      checked={choice === id}
      data-autofocus={autoFocusSelected && choice === id ? true : undefined}
      onChange={() => setChoice(id)}
    />
  );
  const check = (
    <IconCheck
      className="dar-textsize-check"
      size={20}
      stroke={2.4}
      aria-hidden="true"
    />
  );

  return (
    <fieldset className="dar-textsize">
      <legend className="dar-textsize-legend">{t('textSize.title')}</legend>
      <div className="dar-textsize-choices">
        {TEXT_SIZE_CHOICES.filter(id => id !== 'auto').map(id => (
          <label
            key={id}
            className="dar-textsize-choice"
            data-selected={choice === id || undefined}
            style={{ '--dar-sample': TEXT_SIZE_PERCENT[id] / 100 }}
          >
            {radio(id)}
            <span className="dar-textsize-letter" aria-hidden="true">
              A
            </span>
            <span className="dar-textsize-name">
              {t(`textSize.levels.${id}`)}
            </span>
            {choice === id && check}
          </label>
        ))}
      </div>

      <label
        className="dar-textsize-auto"
        data-selected={choice === 'auto' || undefined}
      >
        {radio('auto')}
        <IconDeviceMobile size={26} stroke={1.6} aria-hidden="true" />
        <span className="dar-textsize-auto-text">
          <span className="dar-textsize-name">{t('textSize.auto')}</span>
          <span className="dar-textsize-hint">
            {ios
              ? t('textSize.autoHint', { percent: systemPercent })
              : t('textSize.autoHintOther')}
          </span>
        </span>
        {choice === 'auto' && check}
      </label>

      <p className="dar-textsize-sample" aria-live="polite">
        {t('textSize.sample')}
        <span className="dar-textsize-now">
          {t('textSize.now', { percent })}
        </span>
      </p>
    </fieldset>
  );
}
