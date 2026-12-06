// D64: the picture beside a conversation, in the chat list and in the chat header.
// Family channel: the family logo. 1:1: the person's photo, or a person shape. Group: its picture, or a group shape.
import { Image, View } from 'react-native';
import type { Conversation } from '@abutair/shared';
import { Avatar } from '../ui';
import { Icon } from '../icon';
import { useTheme } from '@/hooks/use-theme';

const LOGO = require('../../../assets/brand/logo.png');

export function ConversationAvatar({ kind, title, photoId, size = 52 }: { kind: Conversation['kind'] | undefined; title: string; photoId?: string | null; size?: number }) {
  const { c } = useTheme();
  if (kind === 'channel') {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: c.hairline, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Image source={LOGO} style={{ width: size * 0.9, height: size * 0.9 }} resizeMode="contain" accessibilityIgnoresInvertColors accessible={false} />
      </View>
    );
  }
  if (photoId) return <Avatar name={title} size={size} photoId={photoId} />;
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: kind === 'group' ? size * 0.3 : size / 2, backgroundColor: c.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={kind === 'group' ? 'group' : 'person'} size={size * 0.5} color={c.onPrimaryContainer} active />
    </View>
  );
}
