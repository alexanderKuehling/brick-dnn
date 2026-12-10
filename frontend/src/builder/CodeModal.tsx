import { useEffect, useMemo, useState } from 'react';
import { IconDownload } from '@tabler/icons-react';
import {
  Alert,
  Box,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  ScrollArea,
  Switch,
  Text,
  TextInput,
  useMantineTheme,
} from '@mantine/core';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { api, type GenerateOptions, type GraphDocument, type NetworkFamily } from '@/api';
import { StatusGlyph } from '@/components/status';
import { useReturnFocus } from '@/components/useReturnFocus';
import { i18n, useTranslation } from '@/i18n';
import { useOpenedAfterMount } from '@/motion';
import { CodeView } from './CodeView';
import { downloadText } from './download';
import { semanticKey } from './graph';

interface CodeModalProps {
  opened: boolean;
  onClose: () => void;
  doc: GraphDocument;
  filename: string;
  options: GenerateOptions;
  onOptionsChange: (options: GenerateOptions) => void;
  /**
   * classical: the network is a scikit-learn model (Gaussian process, SVM, gradient boosting);
   * hybrid: neural layers learn the features of one (PyTorch and scikit-learn).
   */
  family?: NetworkFamily;
}

export default function CodeModal({
  opened,
  onClose,
  doc,
  filename,
  options,
  onOptionsChange,
  family = 'neural',
}: CodeModalProps) {
  // The builder removes the dialog when it closes: the focus goes back to the Code button.
  useReturnFocus();
  const { t } = useTranslation();
  const classical = family === 'classical';
  const hybrid = family === 'hybrid';
  // Loaded and mounted when the dialog opens: it comes in all the same.
  const shown = useOpenedAfterMount(opened);
  const [debounced] = useDebouncedValue(options, 300);
  const key = useMemo(() => semanticKey(doc), [doc]);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useMantineTheme();
  // Phones (also in landscape) get the whole screen, with the code filling the free height.
  const fullScreen = Boolean(
    useMediaQuery(`(max-width: ${theme.breakpoints.sm}), (max-height: 500px)`)
  );

  useEffect(() => {
    if (!opened) {
      return undefined;
    }
    let cancelled = false;
    setError(null);
    api
      .generate(JSON.parse(key) as GraphDocument, { ...debounced, filename })
      .then((result) => !cancelled && setCode(result.code))
      .catch((err: Error) => {
        if (!cancelled) {
          setCode(null);
          setError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [opened, key, debounced, filename]);

  return (
    <Modal
      opened={shown}
      onClose={onClose}
      title={
        classical
          ? t('builder.code.titleSklearn')
          : hybrid
            ? t('builder.code.titleHybrid')
            : t('builder.code.titlePytorch')
      }
      size="xl"
      fullScreen={fullScreen}
      styles={
        fullScreen
          ? {
              content: { display: 'flex', flexDirection: 'column' },
              body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
            }
          : undefined
      }
    >
      <Group align="flex-end" mb="md" gap="md">
        {/* A classical model is built by make_model(): there is no class to name. */}
        {!classical && (
          <TextInput
            label={t('builder.code.className')}
            value={options.class_name ?? ''}
            onChange={(event) =>
              onOptionsChange({ ...options, class_name: event.currentTarget.value })
            }
            w={220}
          />
        )}
        <Switch
          label={t('builder.code.runnable')}
          checked={options.include_main ?? true}
          onChange={(event) =>
            onOptionsChange({ ...options, include_main: event.currentTarget.checked })
          }
        />
        <Switch
          label={classical ? t('builder.code.fitCsv') : t('builder.code.csvLoop')}
          disabled={options.include_main === false}
          checked={options.include_training ?? true}
          onChange={(event) =>
            onOptionsChange({ ...options, include_training: event.currentTarget.checked })
          }
        />
        {/* Every training logs: the CSV loop, a text dataset, a fit, both hybrid phases. */}
        <Switch
          label={t('experiments.logging.codeSwitch')}
          description={t('experiments.logging.codeSwitchHelp')}
          disabled={options.include_main === false || options.include_training === false}
          checked={options.log_to_brickdnn ?? true}
          onChange={(event) =>
            onOptionsChange({ ...options, log_to_brickdnn: event.currentTarget.checked })
          }
        />
      </Group>
      <Text size="xs" c="dimmed" mb="xs">
        {classical
          ? t('builder.code.noteSklearn')
          : hybrid
            ? t('builder.code.noteHybrid')
            : t('builder.code.notePytorch')}
      </Text>

      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />} mb="md">
          {error}
        </Alert>
      )}
      {!code && !error && (
        <Center h={200}>
          <Loader />
        </Center>
      )}
      {code &&
        (fullScreen ? (
          <ScrollArea type="auto" style={{ flex: 1, minHeight: 120 }}>
            <CodeView code={code} />
          </ScrollArea>
        ) : (
          <ScrollArea.Autosize mah="60vh" type="auto">
            <CodeView code={code} />
          </ScrollArea.Autosize>
        ))}

      <Group justify="flex-end" mt="md">
        <Button variant="default" onClick={onClose}>
          {t('common.close')}
        </Button>
        <Button
          leftSection={<IconDownload size={16} />}
          disabled={!code}
          onClick={() => code && downloadText(`${filename}.py`, code, 'text/x-python')}
        >
          {/* One inline span: the button label is a flex box, which would drop the space. */}
          <span>
            {t('common.download')}{' '}
            <Box component="span" visibleFrom="xs">
              {filename}
            </Box>
            {i18n.t('ui.builder.CodeModal.py')}
          </span>
        </Button>
      </Group>
    </Modal>
  );
}
