/**
 * FAMILY: "Text size" card at the top of Settings. Everything in the app
 * grows or shrinks with the choice (see textSize.js).
 */
import { useTranslation } from 'react-i18next';
import { Card } from '../components/ui';
import TextSizePicker from './TextSizePicker';

export default function TextSizeCard() {
  const { t } = useTranslation('family');
  return (
    <Card>
      <div className="settings-section dar-textsize-card">
        <h3 className="settings-section-title">{t('textSize.title')}</h3>
        <p className="dar-textsize-intro">{t('textSize.intro')}</p>
        <TextSizePicker />
      </div>
    </Card>
  );
}
