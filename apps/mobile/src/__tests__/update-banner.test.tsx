import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UpdateBanner } from '@/components/update-banner';
import { useSelfUpdate } from '@/lib/self-update';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const ui = () => <SafeAreaProvider initialMetrics={metrics}><UpdateBanner /></SafeAreaProvider>;
const manifest = { versionCode: 1012, versionName: '1.2.0', apkUrl: 'https://github.com/o/r/releases/download/v1.2.0/a.apk', size: 52_428_800, md5: 'a'.repeat(32), minVersionCode: 0 };

describe('UpdateBanner', () => {
  afterEach(() => { useSelfUpdate.setState({ phase: 'idle', offer: null, progress: 0, error: null, dismissed: false }); });

  it('shows nothing without an offer', async () => {
    await render(ui());
    expect(screen.queryByTestId('update-banner')).toBeNull();
  });

  it('shows the size before downloading, and "later" hides it', async () => {
    useSelfUpdate.setState({ phase: 'available', offer: { manifest, forced: false } });
    await render(ui());
    expect(screen.getByText('تحديث جديد متوفر')).toBeTruthy();
    expect(screen.getByText(/50\.0 م\.ب/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('update-later'));
    expect(screen.queryByTestId('update-banner')).toBeNull();
  });

  it('a forced update has no "later" and stays after dismiss', async () => {
    useSelfUpdate.setState({ phase: 'available', offer: { manifest, forced: true }, dismissed: true });
    await render(ui());
    expect(screen.getByText('تحديث مطلوب')).toBeTruthy();
    expect(screen.queryByTestId('update-later')).toBeNull();
  });

  it('shows progress while downloading and the install button when ready', async () => {
    useSelfUpdate.setState({ phase: 'downloading', progress: 0.42, offer: { manifest, forced: false } });
    const { rerender } = await render(ui());
    expect(screen.getByText(/42%/)).toBeTruthy();
    await act(async () => { useSelfUpdate.setState({ phase: 'ready', progress: 1 }); });
    await rerender(ui());
    expect(screen.getByTestId('update-install')).toBeTruthy();
    expect(screen.getByText(/سيُحذف ملف التحديث تلقائيًا/)).toBeTruthy();
  });
});
