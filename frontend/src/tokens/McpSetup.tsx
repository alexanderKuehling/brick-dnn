import { useState } from 'react';
import { Box, Code, SegmentedControl, Stack, Text } from '@mantine/core';
import { apiBaseUrl } from '@/api';
import { usePhone } from '@/components/layout';
import { i18n, Trans, useTranslation } from '@/i18n';
import {
  claudeCodeCommand,
  curlCommand,
  isLocalUrl,
  mcpJsonConfig,
  mcpUrl,
  tablesMcpUrl,
  TOKEN_PLACEHOLDER,
} from './setup';
import { Snippet } from './Snippet';

interface McpSetupProps {
  /**
   * A token that was just created: the instructions then only show how to use it. Without one,
   * they start with signing in (OAuth), and the token snippets have a placeholder.
   */
  token?: string | null;
}

/** The MCP server URL and how to add it to an assistant (or use a token in a script). */
export function McpSetup({ token }: McpSetupProps) {
  useTranslation();
  const apiUrl = apiBaseUrl();
  const url = mcpUrl(apiUrl);
  const secret = token || TOKEN_PLACEHOLDER;
  const [client, setClient] = useState(token ? 'claude-code' : 'claude-app');
  // On phones the three clients share the width instead of running out of the card.
  const phone = usePhone();

  return (
    <Stack gap="md">
      <div>
        <Text size="sm" fw={500} mb={6}>
          {i18n.t('ui.tokens.McpSetup.mcpServerUrl')}
        </Text>
        <Snippet value={url} copyLabel={i18n.t('ui.tokens.McpSetup.copyMcpServerUrl')} />
      </div>

      {/* The same instructions for three kinds of client: a segment, not a register. */}
      <div>
        <SegmentedControl
          value={client}
          onChange={setClient}
          fullWidth={phone}
          size={phone ? 'xs' : 'sm'}
          data={[
            ...(token
              ? []
              : [{ value: 'claude-app', label: i18n.t('ui.tokens.McpSetup.claudeApp') }]),
            { value: 'claude-code', label: i18n.t('ui.tokens.McpSetup.claudeCode') },
            { value: 'json', label: i18n.t('ui.tokens.McpSetup.otherClients') },
          ]}
        />
        {!token && client === 'claude-app' && (
          <Box pt="sm">
            <Text size="sm">
              <Trans
                i18nKey="ui.tokens.McpSetup.inClaudeSettingsConnectorsAdd"
                components={[<strong />]}
              />
            </Text>
            {isLocalUrl(url) && (
              <Text size="xs" c="dimmed" mt="xs">
                {i18n.t('ui.tokens.McpSetup.claudeConnectsToTheServer')}
              </Text>
            )}
          </Box>
        )}
        {client === 'claude-code' && (
          <Box pt="sm">
            {token ? (
              <>
                <Text size="sm" mb={6}>
                  {i18n.t('ui.tokens.McpSetup.runThisInATerminal')}
                </Text>
                <Snippet
                  value={claudeCodeCommand(url, secret)}
                  copyLabel={i18n.t('ui.tokens.McpSetup.copyCommand')}
                />
              </>
            ) : (
              <Stack gap="sm">
                <div>
                  <Text size="sm" mb={6}>
                    <Trans
                      i18nKey="ui.tokens.McpSetup.runThisInATerminal2"
                      components={[<Code />]}
                    />
                  </Text>
                  <Snippet
                    value={claudeCodeCommand(url)}
                    copyLabel={i18n.t('ui.tokens.McpSetup.copyCommand')}
                  />
                </div>
                <div>
                  <Text size="sm" mb={6}>
                    {i18n.t('ui.tokens.McpSetup.orUseAnApiToken')}
                  </Text>
                  <Snippet
                    value={claudeCodeCommand(url, secret)}
                    copyLabel={i18n.t('ui.tokens.McpSetup.copyCommandWithToken')}
                  />
                </div>
              </Stack>
            )}
            <Text size="sm" mt="md" mb={6}>
              {i18n.t('ui.tokens.McpSetup.onlyTables')}
            </Text>
            <Snippet
              value={claudeCodeCommand(tablesMcpUrl(url), token ? secret : undefined)}
              copyLabel={i18n.t('ui.tokens.McpSetup.copyCommandForTables')}
            />
          </Box>
        )}
        {client === 'json' && (
          <Box pt="sm">
            <Text size="sm" mb={6}>
              {!token && i18n.t('ui.tokens.McpSetup.clientsThatCanSignIn')}
              {i18n.t('ui.tokens.McpSetup.forClientsThatSupportRemote')}
            </Text>
            <Snippet
              value={mcpJsonConfig(url, secret)}
              copyLabel={i18n.t('ui.tokens.McpSetup.copyConfiguration')}
            />
          </Box>
        )}
      </div>

      <div>
        <Text size="sm" mb={6}>
          {i18n.t('ui.tokens.McpSetup.yourOwnScriptsCanUse')}
        </Text>
        <Snippet
          value={curlCommand(apiUrl, secret)}
          copyLabel={i18n.t('ui.tokens.McpSetup.copyCurlCommand')}
        />
      </div>

      {!token && (
        <Text size="xs" c="dimmed">
          <Trans
            i18nKey="ui.tokens.McpSetup.replaceWithOneOfYour"
            values={{ TOKEN_PLACEHOLDER }}
            components={[<Code />]}
          />
        </Text>
      )}
    </Stack>
  );
}
