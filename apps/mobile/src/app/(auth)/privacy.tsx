import { View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Card } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { space } from '@/theme';

const POINTS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'lock', title: 'خاص بالعائلة', body: 'لا يدخل إلا من يوافق عليه مندوب فرعه أو اللجنة.' },
  { icon: 'household', title: 'ما نحفظه', body: 'الاسم، والفرع، والأسرة، ورقم جوالك لتسجيل الدخول فقط.' },
  { icon: 'offline', title: 'ما لا نجمعه أبدًا', body: 'لا موقع، ولا جهات اتصال، ولا صور من جهازك. الميكروفون لا يعمل إلا حين تضغط زر تسجيل رسالة صوتية.' },
  { icon: 'chats', title: 'المحادثات', body: 'تُحفظ الرسائل على خادم العائلة، وليست مشفّرة بين الطرفين. التطبيق لا يعرض للجنة محادثة ليست طرفًا فيها، إلا رسالة أُبلغ عنها مع نصها قبل التعديل.' },
  { icon: 'health', title: 'الحالة الصحية', body: 'المرض المزمن والإعاقة وإصابة الحرب والحمل والرضاعة: وصف قصير فقط، يراه مندوب الفرع واللجنة العليا ولجنة الأيتام، ورب الأسرة لأسرته. كل اطلاع من اللجان مسجّل.' },
  { icon: 'orphan', title: 'بيانات الأيتام والكفالات', body: 'تراها لجنة الأيتام واللجنة العليا فقط، وكل اطلاع عليها مسجّل. حساب الصرف وهوية الوصي والعنوان والصورة تُحفظ مشفّرة.' },
];
/** Onboarding 2/2 (skippable). */
export default function Privacy() {
  const { c } = useTheme();
  return (
    <Screen footer={<><Button label="متابعة" onPress={() => router.push('/(auth)/phone')} testID="privacy-continue" /></>}>
      <Stack.Screen options={{ title: 'خصوصيتك', headerRight: () => <Button compact variant="text" label="تخطَّ" onPress={() => router.push('/(auth)/phone')} /> }} />
      <Text variant="title" accessibilityRole="header">خصوصيتك أولًا</Text>
      {POINTS.map((p) => (
        <Card key={p.title}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <Icon name={p.icon} size={28} color={c.primary} />
            <View style={{ flex: 1, gap: 2 }}><Text variant="heading">{p.title}</Text><Text color="muted">{p.body}</Text></View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
