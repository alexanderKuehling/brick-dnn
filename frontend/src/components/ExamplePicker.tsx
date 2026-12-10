import { Link } from 'react-router-dom';
import { Modal, Text } from '@mantine/core';
import type { Example } from '@/api';
import { useCatalog } from '@/builder/useCatalog';
import { useTranslation } from '@/i18n';
import { layerCategories, NetworkPreview } from './NetworkPreview';
import { EDITOR_PATH } from './RedirectToEditor';
import classes from './ExamplePicker.module.css';

/**
 * Start from an example: the examples with a picture each. One opens in the editor: a link to
 * `/app?example=`, or `onPick` where the editor is on the screen already.
 */
export function ExamplePicker({
  opened,
  examples,
  categories,
  onClose,
  onPick,
}: {
  opened: boolean;
  examples: Example[];
  categories: Record<string, string>;
  onClose: () => void;
  onPick?: (example: Example) => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('projects.fromExample')} size="lg">
      <Text size="sm" c="dimmed" mb="md">
        {t('projects.examplesText')}
      </Text>
      <ul className={classes.examples}>
        {[...examples]
          .sort((a, b) => a.order - b.order)
          .map((example) => (
            <li key={example.id}>
              <Link
                className={classes.example}
                to={`${EDITOR_PATH}?example=${encodeURIComponent(example.id)}`}
                onClick={(event) => {
                  if (onPick && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                    event.preventDefault();
                    onPick(example);
                  }
                  onClose();
                }}
              >
                <NetworkPreview
                  graph={example.graph}
                  categories={categories}
                  className={classes.examplePreview}
                />
                <span className={classes.exampleBody}>
                  <span className={classes.exampleName}>{example.name}</span>
                  <Text component="span" lineClamp={3} className={classes.exampleDescription}>
                    {example.description}
                  </Text>
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </Modal>
  );
}

/** The picker with the examples loaded when it opens (outside the editor). */
export function LoadingExamplePicker({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick?: (example: Example) => void;
}) {
  const { catalog, examples } = useCatalog();
  return (
    <ExamplePicker
      opened
      examples={examples}
      categories={layerCategories(catalog)}
      onClose={onClose}
      onPick={onPick}
    />
  );
}
