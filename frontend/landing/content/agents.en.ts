/**
 * The page for AI agents (/agents/): Brick DNN used by Claude and other MCP clients. Every
 * tool, default and limit named here is in docs/mcp.md; the prices come from site.ts.
 */
import { MCP_URL, PLANS, REPOSITORY_URL, SEMESTER_PASS } from '../site.ts';
import type { AgentsPageContent } from './types.ts';

const starter = PLANS.find((plan) => plan.key === SEMESTER_PASS.plan)!;
const free = PLANS.find((plan) => plan.price === 0)!;

export const agentsEn: AgentsPageContent = {
  title: 'Deep learning for AI agents – MCP server for Claude | Brick DNN',
  description:
    'With Brick DNN’s MCP server, Claude and other AI agents build, check and train deep-learning models in Switzerland, with approvals, budgets and a log.',
  kicker: 'MCP server',
  h1: 'A deep-learning environment for AI agents',
  lead: 'Claude and other MCP clients design, check, train and compare neural networks in Brick DNN. You set the budget, approve what matters and keep readable PyTorch code.',
  primary: 'Create a free account',
  secondary: 'Connect an agent',
  steps: {
    title: 'How it works',
    items: [
      {
        title: 'Connect the agent',
        html: 'Add Brick DNN to Claude as a connector, or give another MCP client an API token. When you allow access, you decide whether the agent may change things or only read.',
      },
      {
        title: 'The agent designs a network',
        html: 'It looks up layer types and examples (<code>list_layer_types</code>, <code>list_examples</code>) and writes the network as a graph of bricks. Classical models such as gradient boosting, SVMs and Gaussian processes are built the same way.',
      },
      {
        title: 'analyze_network explains shape errors',
        html: 'It infers the output shape and parameter count of every layer. When two layers do not fit together, the error names the layer and the shapes involved, so the agent can fix the graph and check again instead of guessing.',
      },
      {
        title: 'check_training catches data mismatches',
        html: 'Before a run, it compares the network with the dataset. If only the Input or the last layer differ, for example 10 outputs for 3 classes, it returns the fix. It also estimates the CPU time and says whether the budgets allow the run.',
      },
      {
        title: 'Training on the server, within a budget',
        html: '<code>start_training</code> runs the training on Brick DNN’s server in Switzerland. The agent follows it with <code>get_training_run</code>. A run that reaches its budget stops by itself and keeps its weights.',
      },
      {
        title: 'Compare, export, publish',
        html: '<code>list_training_runs</code> lists the runs with their metrics, so the agent can tell you which one did better. You get readable PyTorch or scikit-learn code (<code>generate_pytorch_code</code>), the trained weights, or a model repository on the Hugging Face Hub.',
      },
    ],
  },
  image: {
    id: 'agent-activity',
    alt: 'The agent activity page: the calls an AI assistant made through the MCP server with an API token, such as analysing a network, reading a training run and generating code, each with its result and duration.',
    caption:
      'Agent activity: every call of a connected agent, with what it touched and how it went.',
  },
  connect: {
    title: 'Connect your agent',
    intro: `The MCP server of brickdnn.com is at <code>${MCP_URL}</code> (Streamable HTTP). You need a Brick DNN account; the agent signs in to it.`,
    ways: [
      {
        title: 'Claude (web, desktop and mobile)',
        html: 'Open <strong>Settings → Connectors → Add custom connector</strong> and paste the address. Claude then opens Brick DNN in the browser: log in, check which app is asking, choose full access or read only, and allow it.',
        snippet: { label: 'MCP server address', code: MCP_URL },
      },
      {
        title: 'Claude Code',
        html: 'Add the server once:',
        snippet: {
          label: 'Command for Claude Code',
          code: `claude mcp add --transport http brick-dnn ${MCP_URL}`,
        },
        after: 'Then type <code>/mcp</code> in Claude Code and sign in in the browser.',
      },
      {
        title: 'Claude Code, only for tables',
        html: 'To predict a column of a CSV or Excel file, the agent needs a single tool, <code>train_table</code>. This address lists only what belongs to it, so every step of the conversation costs fewer tokens:',
        snippet: {
          label: 'Command for Claude Code, only for tables',
          code: `claude mcp add --transport http brick-dnn "${MCP_URL}?tools=tables"`,
        },
        after: `The documentation has a <a href="${REPOSITORY_URL}/blob/main/docs/mcp.md#a-section-for-your-claudemd">short section for the <code>CLAUDE.md</code></a> of your project.`,
      },
      {
        title: 'Other MCP clients, with an API token',
        html: 'In Brick DNN, open the account menu → <strong>API & agents</strong> and create a token with full access or read only and an expiry. It is shown once. Clients that take remote servers with headers use:',
        snippet: {
          label: 'MCP client configuration',
          code: JSON.stringify(
            {
              mcpServers: {
                'brick-dnn': {
                  type: 'http',
                  url: MCP_URL,
                  headers: { Authorization: 'Bearer <YOUR_TOKEN>' },
                },
              },
            },
            null,
            2
          ),
        },
        after: `Connected apps and tokens are listed in the settings under API & agents. Disconnecting or revoking ends their access at once. The <a href="${REPOSITORY_URL}/blob/main/docs/mcp.md">MCP documentation</a> lists every tool.`,
      },
    ],
  },
  prompts: {
    title: 'What you can ask',
    intro: 'Three requests and what the agent does with them.',
    items: [
      {
        prompt:
          'Build a small CNN for Fashion-MNIST, make sure the shapes work and train it for ten epochs.',
        html: 'It starts from the closest example, adapts the layers and calls <code>analyze_network</code> until every shape fits. <code>check_training</code> gives the estimated CPU time. Below your approval limit the run starts right away; above it, the agent waits until you approve. When the run has finished, it reports the accuracy per epoch.',
      },
      {
        prompt:
          'Here is customers.csv. Predict the column churned and tell me whether gradient boosting beats a small MLP.',
        html: 'In Claude Code, one call of <code>train_table</code> does it all: it returns one command that uploads the file, fills missing values, encodes text columns, trains both models on the same split and writes a finished report. In the Claude app, the agent takes the same steps one by one, starting with <code>import_data</code>.',
      },
      {
        prompt: 'Publish the best run to Hugging Face as a private repository.',
        html: '<code>publish_to_huggingface</code> asks for your approval first. On the Agent activity page you see the run, the repository, whether it will be public or private and the licence. Once you approve, the agent calls the tool again and the upload happens. Your Hugging Face token is used for that call only; Brick DNN does not store it.',
      },
    ],
  },
  guards: {
    title: 'Guard rails',
    intro: 'An agent works with your account, so you decide how far it can go.',
    items: [
      {
        title: 'Approvals',
        html: 'Trainings above a CPU limit you set, and anything that would make data or weights visible to others, wait for your approval on the Agent activity page. Unless you change it, trainings above 15 estimated CPU minutes and all publishing ask first. Deleting can ask too. An agent cannot approve its own requests.',
      },
      {
        title: 'Budgets per token and app',
        html: 'Give each token or connected app a monthly CPU budget, on top of your plan and your own account budget. A token cannot raise its own budget; only you can, in the web app.',
      },
      {
        title: 'Read-only access',
        html: 'A read-only token or app can look up layers, analyse networks, generate code and predict with trained networks, but cannot save, upload, train or delete anything.',
      },
      {
        title: 'Activity log',
        html: 'Every tool call is listed with the token or app, what it touched, whether it worked and how long it took. Arguments are summarised; file contents and secrets are not stored.',
      },
      {
        title: 'Hosted in Switzerland',
        html: 'Your files, trainings and weights are on a server in Geneva, and trainings run there. What the agent reads, for example rows of a dataset, also goes to the provider of the assistant you use.',
      },
      {
        title: 'Code you can read',
        html: 'The generated PyTorch or scikit-learn script is plain code without Brick DNN in it. You can review what the agent built and run it anywhere.',
      },
    ],
  },
  pricing: {
    title: 'Pricing',
    html: `Connecting an agent is free, and on the free plan ${free.name} an agent may do what you may do in the web app: save networks, upload small datasets within your ${free.storageGb} GB of storage, start trainings within ${free.cpuHoursPerMonth} CPU ${free.cpuHoursPerMonth === 1 ? 'hour' : 'hours'} of compute per month and up to ${free.cpuMinutesPerRun} CPU minutes per training, and predict with your trained networks. The same limits, approvals and budgets apply as in the web app. Paid plans, from ${starter.name} at €${starter.price} a month or €${SEMESTER_PASS.price} for ${SEMESTER_PASS.months} months, add more compute and storage, longer trainings, more trials per search, more people to share a network with and sharing comparisons of runs, for you and your agents alike.`,
    button: 'Plans and prices',
  },
};
