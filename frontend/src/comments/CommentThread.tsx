import { useState } from 'react';
import {
  IconCircleCheck,
  IconDots,
  IconPencil,
  IconRefresh,
  IconStack2,
  IconTrash,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Avatar,
  Button,
  Group,
  Menu,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import type { ProjectComment } from '@/api';
import type { CollabStore } from '@/collab/store';
import { fullDateTime, relativeTime } from '@/collab/time';
import { i18n, useTranslation } from '@/i18n';
import { CommentComposer } from './CommentComposer';
import {
  canDeleteComment,
  canEditComment,
  canResolveThread,
  type CommentViewer,
  type Thread,
} from './threads';
import classes from './Comments.module.css';

/** The layer a thread is about, as shown above it. */
export interface ThreadLayer {
  /** The layer's name on the canvas; null if it was deleted. */
  name: string | null;
  /** Selects the layer and shows it on the canvas. */
  onFocus?: () => void;
}

interface CommentThreadProps {
  thread: Thread;
  viewer: CommentViewer;
  store: CollabStore;
  /** The layer of a thread on a layer (left out where the layer is clear, e.g. the inspector). */
  layer?: ThreadLayer | null;
  highlight?: boolean;
}

const failed = (title: string) => (error: unknown) => {
  notifications.show({ color: 'red', title, message: (error as Error).message });
};

function LayerChip({ layer }: { layer: ThreadLayer }) {
  useTranslation();
  if (layer.name === null) {
    return (
      <Text span className={classes.layer} c="dimmed">
        <IconStack2 size={12} />
        <span className={classes.layerName}>
          {i18n.t('ui.comments.CommentThread.deletedLayer')}
        </span>
      </Text>
    );
  }
  return (
    <Tooltip label={i18n.t('ui.comments.CommentThread.showThisLayerOnThe')}>
      <UnstyledButton
        className={classes.layer}
        onClick={layer.onFocus}
        aria-label={i18n.t('ui.comments.CommentThread.showLayer', { name: layer.name })}
      >
        <IconStack2 size={12} />
        <span className={classes.layerName}>{layer.name}</span>
      </UnstyledButton>
    </Tooltip>
  );
}

interface CommentItemProps {
  comment: ProjectComment;
  viewer: CommentViewer;
  store: CollabStore;
  /** The first comment of its thread, with the resolve button. */
  root?: boolean;
  /** Number of replies (deleting the first comment deletes them). */
  replyCount?: number;
}

function CommentItem({ comment, viewer, store, root = false, replyCount = 0 }: CommentItemProps) {
  useTranslation();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const canEdit = canEditComment(comment, viewer);
  const canDelete = canDeleteComment(comment, viewer);
  const canResolve = root && canResolveThread(comment, viewer);
  const author = comment.author.username;
  const isMine = viewer.userId === comment.author.id;

  const run = async (action: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      failed(title)(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={classes.comment}>
      <Avatar name={author} color="initials" size={26} mt={2} />
      <div className={classes.commentBody}>
        <div className={classes.commentHeader}>
          <Text size="sm" className={classes.author}>
            {isMine ? i18n.t('ui.comments.CommentThread.you', { author }) : author}
          </Text>
          <Tooltip label={fullDateTime(comment.created_at)}>
            <Text size="xs" c="dimmed" className={classes.time}>
              {relativeTime(comment.created_at)}
            </Text>
          </Tooltip>
          <div className={classes.headerActions}>
            {canResolve && !comment.resolved && (
              <Tooltip label={i18n.t('ui.comments.CommentThread.resolveMarkAsDone')}>
                <ActionIcon
                  variant="subtle"
                  color="green"
                  size="sm"
                  loading={busy}
                  onClick={() =>
                    void run(
                      () => store.setResolved(comment.id, true),
                      i18n.t('ui.comments.CommentThread.couldNotResolveIt')
                    )
                  }
                  aria-label={i18n.t('ui.comments.CommentThread.resolveThread')}
                >
                  <IconCircleCheck size={16} />
                </ActionIcon>
              </Tooltip>
            )}
            {(canEdit || canDelete) && !editing && (
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    aria-label={i18n.t('ui.comments.CommentThread.actionsForTheCommentBy', {
                      author,
                    })}
                  >
                    <IconDots size={16} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {canEdit && (
                    <Menu.Item
                      leftSection={<IconPencil size={14} />}
                      onClick={() => setEditing(true)}
                    >
                      {i18n.t('ui.comments.CommentThread.edit')}
                    </Menu.Item>
                  )}
                  {canDelete && (
                    <Menu.Item
                      className="bd-menu-danger"
                      leftSection={<IconTrash size={14} />}
                      onClick={() => setConfirmDelete(true)}
                    >
                      {i18n.t('ui.comments.CommentThread.delete')}
                    </Menu.Item>
                  )}
                </Menu.Dropdown>
              </Menu>
            )}
          </div>
        </div>

        {editing ? (
          <CommentComposer
            label={i18n.t('ui.comments.CommentThread.editComment')}
            submitLabel={i18n.t('ui.comments.CommentThread.save')}
            initialText={comment.text}
            autoFocus
            onSubmit={async (text) => {
              await store.edit(comment.id, text);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <Text size="sm" className={classes.text}>
            {comment.text}
          </Text>
        )}

        {confirmDelete && (
          <Group gap="xs" mt={6} wrap="wrap">
            <Text size="xs" c="dimmed" style={{ flex: '1 1 10rem' }}>
              {root && replyCount > 0
                ? i18n.t('ui.comments.CommentThread.deleteThisCommentAndIts', {
                    value:
                      replyCount === 1
                        ? i18n.t('ui.comments.CommentThread.reply2')
                        : i18n.t('ui.comments.CommentThread.replies', { replyCount }),
                  })
                : i18n.t('ui.comments.CommentThread.deleteThisComment')}
            </Text>
            <Button variant="default" size="xs" onClick={() => setConfirmDelete(false)}>
              {i18n.t('ui.comments.CommentThread.cancel')}
            </Button>
            <Button
              color="red"
              size="xs"
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await store.remove(comment.id);
                  setConfirmDelete(false);
                }, i18n.t('ui.comments.CommentThread.couldNotDeleteTheComment'))
              }
            >
              {i18n.t('ui.comments.CommentThread.delete')}
            </Button>
          </Group>
        )}
      </div>
    </div>
  );
}

/** A comment with its replies: reply, edit, delete, resolve and reopen as allowed. */
export function CommentThread({ thread, viewer, store, layer, highlight }: CommentThreadProps) {
  useTranslation();
  const { root, replies } = thread;
  const [replying, setReplying] = useState(false);
  const [reopening, setReopening] = useState(false);
  const canResolve = canResolveThread(root, viewer);

  const reopen = async () => {
    setReopening(true);
    try {
      await store.setResolved(root.id, false);
    } catch (error) {
      failed(i18n.t('ui.comments.CommentThread.couldNotReopenIt'))(error);
    } finally {
      setReopening(false);
    }
  };

  return (
    <article
      className={classes.thread}
      data-resolved={root.resolved || undefined}
      data-highlight={highlight || undefined}
      aria-label={i18n.t('ui.comments.CommentThread.commentBy', { username: root.author.username })}
    >
      {layer && <LayerChip layer={layer} />}
      <CommentItem comment={root} viewer={viewer} store={store} root replyCount={replies.length} />
      {replies.length > 0 && (
        <div className={classes.replies}>
          {replies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} viewer={viewer} store={store} />
          ))}
        </div>
      )}

      {root.resolved ? (
        <Group gap="xs" mt="xs" justify="space-between" wrap="wrap">
          <Text size="xs" c="dimmed">
            <IconCircleCheck
              size={14}
              style={{ verticalAlign: 'text-bottom' }}
              color="var(--mantine-color-green-6)"
            />{' '}
            {i18n.t('ui.comments.CommentThread.resolved')}
            {root.resolved_by
              ? i18n.t('ui.comments.CommentThread.by', { resolved_by: root.resolved_by })
              : ''}
          </Text>
          {canResolve && (
            <Button
              variant="subtle"
              size="compact-xs"
              leftSection={<IconRefresh size={12} />}
              loading={reopening}
              onClick={() => void reopen()}
              aria-label={i18n.t('ui.comments.CommentThread.reopenThread')}
            >
              {i18n.t('ui.comments.CommentThread.reopen')}
            </Button>
          )}
        </Group>
      ) : replying ? (
        <div style={{ marginTop: 'var(--mantine-spacing-xs)' }}>
          <CommentComposer
            label={i18n.t('ui.comments.CommentThread.reply')}
            placeholder={i18n.t('ui.comments.CommentThread.writeAReply')}
            submitLabel={i18n.t('ui.comments.CommentThread.reply')}
            autoFocus
            onSubmit={async (text) => {
              await store.reply(root.id, text);
              setReplying(false);
            }}
            onCancel={() => setReplying(false)}
          />
        </div>
      ) : (
        <Button
          variant="subtle"
          size="compact-xs"
          mt={6}
          onClick={() => setReplying(true)}
          aria-label={i18n.t('ui.comments.CommentThread.replyTo', {
            username: root.author.username,
          })}
        >
          {i18n.t('ui.comments.CommentThread.reply')}
        </Button>
      )}
    </article>
  );
}
