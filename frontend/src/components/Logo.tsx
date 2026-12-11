import { Group, Text, type MantineBreakpoint } from '@mantine/core';
import { i18n, useTranslation } from '@/i18n';

export function Logo({
  size = 30,
  nameVisibleFrom,
}: {
  size?: number;
  /** Below this width only the mark is shown (the header next to the steps). */
  nameVisibleFrom?: MantineBreakpoint;
}) {
  useTranslation();
  return (
    <Group gap={8} wrap="nowrap">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="" />
      <Text
        fw={800}
        size="lg"
        visibleFrom={nameVisibleFrom}
        style={{ letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}
      >
        {i18n.t('ui.components.Logo.brickDnn')}
      </Text>
    </Group>
  );
}
