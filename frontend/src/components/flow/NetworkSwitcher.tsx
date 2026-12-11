/**
 * The open network in the header (docs/design/wireframe.md 1.1, design concept 5.1): its name
 * and ▾, the "workspace". In the editor the name is a field (renaming it renames the network);
 * elsewhere the name opens the menu. The menu: rename, the networks changed last, all networks,
 * a new network, one from an example, one from a JSON file. It replaces "My networks" in the
 * header and the network items of the editor's former File menu.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import {
  IconChevronDown,
  IconFileImport,
  IconFilePlus,
  IconFolder,
  IconPencil,
  IconSchool,
  IconTopologyStar3,
} from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { ActionIcon, Menu, Text, Tooltip, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, type Project } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { projectDraft } from '@/builder/draft';
import { parseGraphFile } from '@/builder/graph';
import { useOpenInBuilder } from '@/builder/useOpenInBuilder';
import { i18n, useTranslation } from '@/i18n';
import { LoadingExamplePicker } from '../ExamplePicker';
import { useEditorStatus } from './editorStatus';
import classes from './Flow.module.css';

/** How many of the networks changed last the menu lists. */
const RECENT = 5;

export function NetworkSwitcher({
  network = null,
}: {
  /** The open network outside the editor (the editor tells its own). */
  network?: { name: string; projectId: number | null } | null;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const editor = useEditorStatus();
  const openInBuilder = useOpenInBuilder();
  const [recent, setRecent] = useState<Project[] | null>(null);
  const [examples, setExamples] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const name = editor?.name ?? network?.name ?? null;
  const projectId = editor ? editor.projectId : (network?.projectId ?? null);
  const rename = editor?.actions.rename ?? null;

  const loadRecent = () => {
    if (!user) {
      return;
    }
    Promise.resolve()
      .then(() => api.projects.list())
      .then((projects) =>
        setRecent(
          [...projects]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .slice(0, RECENT + 1)
        )
      )
      .catch(() => setRecent([]));
  };

  const open = (project: Project) => {
    if (editor) {
      editor.actions.openProject(project);
    } else {
      openInBuilder(projectDraft(project));
    }
  };
  const newNetwork = () => {
    if (editor) {
      editor.actions.newNetwork();
    } else {
      openInBuilder({
        doc: { version: 1, nodes: [], edges: [] },
        name: i18n.t('builder.untitled'),
        projectId: null,
      });
    }
  };
  const importJson = () => (editor ? editor.actions.importJson() : fileRef.current?.click());
  const importFile = async (file: File) => {
    try {
      const parsed = parseGraphFile(await file.text());
      openInBuilder({
        doc: parsed.doc,
        name: parsed.name ?? file.name.replace(/\.json$/i, ''),
        projectId: null,
      });
    } catch (error) {
      notifications.show({
        color: 'red',
        title: i18n.t('builder.page.cannotOpen'),
        message: (error as Error).message,
      });
    }
  };

  const others = (recent ?? []).filter((project) => project.id !== projectId).slice(0, RECENT);
  const menu = (
    <Menu.Dropdown miw={240} maw={320}>
      {rename && (
        <>
          <Menu.Item
            leftSection={<IconPencil size={16} />}
            onClick={() => {
              // After the menu has given the focus back to its button.
              window.setTimeout(() => {
                nameRef.current?.focus();
                nameRef.current?.select();
              }, 0);
            }}
          >
            {t('nav.switcher.rename')}
          </Menu.Item>
          <Menu.Divider />
        </>
      )}
      {user && others.length > 0 && (
        <>
          <Menu.Label>{t('nav.switcher.recent')}</Menu.Label>
          {others.map((project) => (
            <Menu.Item
              key={project.id}
              leftSection={<IconTopologyStar3 size={16} />}
              onClick={() => open(project)}
            >
              <Text size="sm" truncate maw={240}>
                {project.name}
              </Text>
            </Menu.Item>
          ))}
        </>
      )}
      {user && (
        <Menu.Item component={Link} to="/networks" leftSection={<IconFolder size={16} />}>
          {t('nav.switcher.all')}
        </Menu.Item>
      )}
      {user && <Menu.Divider />}
      <Menu.Item leftSection={<IconFilePlus size={16} />} onClick={newNetwork}>
        {t('nav.switcher.newNetwork')}
      </Menu.Item>
      <Menu.Item leftSection={<IconSchool size={16} />} onClick={() => setExamples(true)}>
        {t('nav.switcher.fromExample')}
      </Menu.Item>
      <Menu.Item leftSection={<IconFileImport size={16} />} onClick={importJson}>
        {t('nav.switcher.importJson')}
      </Menu.Item>
    </Menu.Dropdown>
  );

  return (
    <div className={classes.switcher}>
      {/* Without Mantine's focus placeholder, which axe counts as a child a menu may not have. */}
      <Menu
        position="bottom-start"
        withinPortal
        withInitialFocusPlaceholder={false}
        onOpen={loadRecent}
      >
        {editor ? (
          <>
            <NameField ref={nameRef} name={editor.name} rename={rename} />
            <Menu.Target>
              <Tooltip label={t('nav.switcher.menu')}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="md"
                  aria-label={t('nav.switcher.menu')}
                >
                  <IconChevronDown size={14} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
          </>
        ) : (
          <Menu.Target>
            <UnstyledButton className={classes.switcherButton}>
              <span className={classes.switcherName}>{name ?? t('nav.switcher.none')}</span>
              {/* The name is what the button shows; what it does is read after it. */}
              <VisuallyHidden>{`, ${t('nav.switcher.menu')}`}</VisuallyHidden>
              <IconChevronDown size={14} aria-hidden />
            </UnstyledButton>
          </Menu.Target>
        )}
        {menu}
      </Menu>
      {examples && (
        <LoadingExamplePicker
          onClose={() => setExamples(false)}
          onPick={editor ? (example) => editor.actions.loadExample(example) : undefined}
        />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) {
            void importFile(file);
          }
        }}
      />
    </div>
  );
}

/**
 * The network's name as a field that looks like text: as wide as the name (up to the
 * switcher's width), its background on hover, the focus ring when it is edited. Every change
 * renames the network; Enter ends editing, Escape brings the name back.
 */
function NameField({
  ref,
  name,
  rename,
}: {
  ref: Ref<HTMLInputElement>;
  name: string;
  rename: ((name: string) => void) | null;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(name);
  const editing = useRef(false);
  const before = useRef(name);
  // The name changes from outside too (another network, a collaborator): shown unless the
  // user is typing.
  useEffect(() => {
    if (!editing.current) {
      setValue(name);
    }
  }, [name]);

  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      rename?.(before.current);
      setValue(before.current);
      event.currentTarget.blur();
    }
  };

  return (
    <span className={classes.nameField} data-value={value || ' '}>
      <input
        ref={ref}
        aria-label={t('builder.toolbar.networkName')}
        value={value}
        readOnly={!rename}
        size={1}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          setValue(event.currentTarget.value);
          rename?.(event.currentTarget.value);
        }}
        onFocus={() => {
          editing.current = true;
          before.current = name;
        }}
        onBlur={() => {
          editing.current = false;
          setValue(name);
        }}
        onKeyDown={keyDown}
      />
    </span>
  );
}
