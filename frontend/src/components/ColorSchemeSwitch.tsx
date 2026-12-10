import {
  SegmentedControl,
  useMantineColorScheme,
  type MantineColorScheme,
  type MantineSize,
} from '@mantine/core';
import { i18n, useTranslation } from '@/i18n';

export const COLOR_SCHEMES: MantineColorScheme[] = ['light', 'dark', 'auto'];

/** "Light", "Dark", "Auto". */
export function colorSchemeLabel(scheme: MantineColorScheme): string {
  return i18n.t(`settings.profile.${scheme}`);
}

/** Light | Dark | Auto: the app's colour scheme on this device ("Auto" follows the system). */
export function ColorSchemeSwitch({ size = 'sm' }: { size?: MantineSize }) {
  useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  return (
    <SegmentedControl
      size={size}
      value={colorScheme}
      onChange={(value) => setColorScheme(value as MantineColorScheme)}
      aria-label={i18n.t('settings.profile.theme')}
      data={COLOR_SCHEMES.map((scheme) => ({ value: scheme, label: colorSchemeLabel(scheme) }))}
    />
  );
}
