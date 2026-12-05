import { I18nManager, Platform } from 'react-native';
/** Read at render time (module import order runs before the web document direction is set). True when the UI runs right-to-left: always on native (forcesRTL), and on web when the document is RTL. */
export const isRTL = () => I18nManager.isRTL || (Platform.OS === 'web' && typeof document !== 'undefined' && document.documentElement.dir === 'rtl');
