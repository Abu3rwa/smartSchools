import { useTranslation } from 'react-i18next';

/** Holds a window back until its texts are there, so no text key ever flashes. */
const WhenTextsReady = ({ children }) => (useTranslation('respond').ready ? children : null);

export default WhenTextsReady;
