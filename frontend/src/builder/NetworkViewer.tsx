import { useCallback, useEffect, useMemo, useRef } from 'react';
import { IconAdjustmentsHorizontal, IconPlugConnectedX } from '@tabler/icons-react';
import {
  Background,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Edge,
} from '@xyflow/react';
import {
  Box,
  Button,
  Center,
  Drawer,
  Loader,
  ScrollArea,
  Stack,
  Text,
  useComputedColorScheme,
  useMantineTheme,
} from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import type { GraphDocument } from '@/api';
import { useTranslation } from '@/i18n';
import { useCanvasLabels, useLabelledEdges, useLabelledNodes } from './a11y';
import { BuilderContext, groupIssues, type BuilderContextValue } from './BuilderContext';
import {
  CROWDED_NODES,
  EDGE_DEFAULTS,
  MINIMAP_NODE_RADIUS,
  miniMapColor,
  nodeTypes,
  useDecoratedEdges,
  withEdgeStyle,
} from './flow';
import { fromDocument, type LayerFlowNode } from './graph';
import { Inspector } from './Inspector';
import { useAnalysis } from './useAnalysis';
import { useCatalog } from './useCatalog';
import editorClasses from './Builder.module.css';
import flowClasses from './Flow.module.css';

interface NetworkViewerProps {
  doc: GraphDocument;
  /** Tips in the inspector while no layer is selected (default: those for shared networks). */
  tips?: React.ReactNode[];
}

/**
 * A network on the canvas, read only: layers can be selected to see their settings, but not
 * moved or changed. Draws layers like the builder (same nodes, analysis and inspector).
 */
export function NetworkViewer({ doc, tips }: NetworkViewerProps) {
  return (
    <ReactFlowProvider>
      <Viewer doc={doc} tips={tips} />
    </ReactFlowProvider>
  );
}

const noop = () => undefined;

function Viewer({ doc, tips }: NetworkViewerProps) {
  const { t } = useTranslation();
  const { catalog, error, reload } = useCatalog();
  const { analysis } = useAnalysis(doc);
  const flow = useReactFlow<LayerFlowNode, Edge>();
  const theme = useMantineTheme();
  const colorScheme = useComputedColorScheme('light');
  const wideScreen = useMediaQuery(`(min-width: ${theme.breakpoints.lg})`);
  const mediumScreen = useMediaQuery(`(min-width: ${theme.breakpoints.md})`);
  const [inspectorOpened, inspector] = useDisclosure(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  const initial = useMemo(() => fromDocument(doc), [doc]);
  const [nodes, setNodes, onNodesChange] = useNodesState<LayerFlowNode>(initial.nodes);
  const specs = useMemo(
    () => Object.fromEntries((catalog?.layers ?? []).map((spec) => [spec.type, spec])),
    [catalog]
  );
  const styled = useMemo(() => withEdgeStyle(initial.edges), [initial]);
  const edges = useDecoratedEdges(styled, nodes, specs);
  const selected = nodes.find((node) => node.selected) ?? null;

  // Pinching zooms the network, not the page (Safari's gesture events, see the builder).
  const hasCanvas = Boolean(catalog);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const prevent = (event: Event) => event.preventDefault();
    canvas.addEventListener('gesturestart', prevent);
    canvas.addEventListener('gesturechange', prevent);
    return () => {
      canvas.removeEventListener('gesturestart', prevent);
      canvas.removeEventListener('gesturechange', prevent);
    };
  }, [hasCanvas]);

  const focusNode = useCallback(
    (id: string) => {
      const node = nodes.find((n) => n.id === id);
      if (!node) {
        return;
      }
      setNodes((current) => current.map((n) => ({ ...n, selected: n.id === id })));
      flow.setCenter(node.position.x + 110, node.position.y + 45, {
        zoom: Math.max(flow.getZoom(), 1),
        duration: 400,
      });
      inspector.close();
    },
    [nodes, setNodes, flow, inspector]
  );

  const context: BuilderContextValue = useMemo(
    () => ({
      specs,
      analysis,
      errorsByNode: groupIssues(analysis?.errors),
      warningsByNode: groupIssues(analysis?.warnings),
      readOnly: true,
      updateNode: noop,
      deleteNode: noop,
      duplicateNode: noop,
      focusNode,
      links: doc.edges,
    }),
    [specs, analysis, focusNode, doc.edges]
  );

  const canvasNodes = useLabelledNodes(nodes, specs, context.errorsByNode);
  const canvasEdges = useLabelledEdges(edges, nodes, specs);
  const canvasLabels = useCanvasLabels(true);

  if (!catalog) {
    return (
      <Center style={{ flex: 1 }}>
        {error ? (
          <Stack align="center" maw={420} ta="center" p="md">
            <IconPlugConnectedX size={40} color="var(--mantine-color-red-6)" />
            <Text c="dimmed" size="sm">
              {error}
            </Text>
            <Button onClick={reload}>{t('common.retry')}</Button>
          </Stack>
        ) : (
          <Loader />
        )}
      </Center>
    );
  }

  const inspectorView = <Inspector node={selected} nodes={nodes} tips={tips} />;

  return (
    <BuilderContext.Provider value={context}>
      <Box className={editorClasses.editor} style={{ flex: 1, minHeight: 0 }}>
        <Box
          ref={canvasRef}
          className={editorClasses.canvas}
          data-crowded={nodes.length > CROWDED_NODES || undefined}
        >
          <ReactFlow<LayerFlowNode, Edge>
            nodes={canvasNodes}
            edges={canvasEdges}
            nodeTypes={nodeTypes}
            aria-label={t('a11y.canvas.label')}
            ariaLabelConfig={canvasLabels}
            onNodesChange={onNodesChange}
            nodesDraggable={false}
            nodesConnectable={false}
            deleteKeyCode={null}
            defaultEdgeOptions={EDGE_DEFAULTS}
            colorMode={colorScheme}
            minZoom={0.15}
            maxZoom={2}
            fitView
            fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          >
            <Background gap={20} />
            <Controls showInteractive={false} />
            {mediumScreen && (
              <MiniMap
                pannable
                zoomable
                nodeColor={miniMapColor(theme, specs)}
                nodeBorderRadius={MINIMAP_NODE_RADIUS}
              />
            )}
            <Panel position="top-right">
              <Box hiddenFrom="lg" className={flowClasses.island}>
                <Button
                  variant="subtle"
                  color="gray"
                  size="xs"
                  radius="sm"
                  leftSection={<IconAdjustmentsHorizontal size={14} />}
                  onClick={inspector.open}
                >
                  {t('builder.page.properties')}
                </Button>
              </Box>
            </Panel>
          </ReactFlow>
        </Box>
        <Box
          visibleFrom="lg"
          w={330}
          className={`${editorClasses.panel} ${editorClasses.inspector}`}
        >
          <ScrollArea h="100%">{inspectorView}</ScrollArea>
        </Box>
      </Box>
      <Drawer
        opened={inspectorOpened && !wideScreen}
        onClose={inspector.close}
        position="right"
        title={t('builder.page.properties')}
        size={340}
      >
        {inspectorView}
      </Drawer>
    </BuilderContext.Provider>
  );
}
