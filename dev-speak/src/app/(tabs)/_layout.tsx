import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../components/ui';
import { useT, type Dict } from '../../i18n';
import { BORDER, FONT, useColors } from '../../lib/theme';

type TabName = keyof Dict['tabs'];

const TABS: { name: string; key: TabName; icon: IconName }[] = [
  { name: 'index', key: 'today', icon: 'check-square' },
  { name: 'cards', key: 'cards', icon: 'layers' },
  { name: 'listen', key: 'listen', icon: 'headphones' },
  { name: 'speak', key: 'speak', icon: 'mic' },
];

const tabIcon = (name: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={name} size={22} tone={focused ? 'primaryText' : 'muted'} />;
  };

const TAB_BAR_HEIGHT = 72;

const TAB_OPTIONS = TABS.map((tab) => ({ ...tab, tabBarIcon: tabIcon(tab.icon) }));

export default function TabsLayout() {
  const colors = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primaryText,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          borderTopWidth: BORDER,
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
        },
        tabBarLabelStyle: { fontFamily: FONT.heavy, fontSize: 12, lineHeight: 18 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      {TAB_OPTIONS.map(({ name, key, tabBarIcon }) => (
        <Tabs.Screen key={name} name={name} options={{ title: t.tabs[key], tabBarIcon }} />
      ))}
    </Tabs>
  );
}
