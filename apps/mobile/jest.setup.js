jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-secure-store', () => { const m = new Map(); return { getItemAsync: async (k) => m.get(k) ?? null, setItemAsync: async (k, v) => { m.set(k, v); }, deleteItemAsync: async (k) => { m.delete(k); }, AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu', __store: m }; });
// Minimal stand-in for the few Reanimated APIs the app uses (skeleton shimmer); the official mock needs native worklets.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, useSharedValue: (v) => ({ value: v }), useAnimatedStyle: (f) => f(), withRepeat: (v) => v, withTiming: (v) => v };
});
