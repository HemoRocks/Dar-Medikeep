/**
 * FAMILY: a compact "Aa" button that opens the text size choices in a bottom
 * sheet. Works without signing in (login page) and inside the app (menu).
 *
 * `floating` pins it to the top corner (login page); otherwise it sits in
 * the flow of its row.
 */
import { useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Drawer } from '@mantine/core';
import TextSizePicker from './TextSizePicker';
import './textSize.css';

export default function TextSizeButton({ floating = false }) {
  const { t } = useTranslation('family');
  const [open, setOpen] = useState(false);
  // Mounted on first use, so a page without Mantine around it still renders
  const [used, setUsed] = useState(false);

  return (
    <>
      <button
        type="button"
        className={`dar-textsize-open${floating ? ' is-floating' : ''}`}
        aria-label={t('textSize.open')}
        aria-haspopup="dialog"
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <span aria-hidden="true">
          A<small>A</small>
        </span>
      </button>
      {used && (
        <Drawer
          opened={open}
          onClose={() => setOpen(false)}
          position="bottom"
          size="auto"
          zIndex={1600}
          title={t('textSize.title')}
          closeButtonProps={{ 'aria-label': t('textSize.close') }}
          classNames={{ content: 'dar-textsize-sheet' }}
        >
          {/* Escape closes this sheet only, not a menu it was opened from */}
          <div
            onKeyDown={e => {
              if (e.key === 'Escape') e.preventDefault();
            }}
          >
            <TextSizePicker autoFocusSelected />
          </div>
        </Drawer>
      )}
    </>
  );
}

TextSizeButton.propTypes = { floating: PropTypes.bool };
