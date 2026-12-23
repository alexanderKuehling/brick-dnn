import { signupSource } from '@/auth/signupSource';
import { currentLanguage, type Language } from '@/i18n';
import { request, requestFile, type UploadOptions } from './client';
import type {
  Account,
  AgentActivityPage,
  AgentActivityQuery,
  AgentActivitySummary,
  Analysis,
  ApiToken,
  ApiTokenInput,
  ApprovalList,
  ApprovalRequest,
  ApprovalRule,
  ApprovalRules,
  BillingCheckout,
  BillingInfo,
  BillingInterval,
  BillingState,
  CommentInput,
  Compatibility,
  DataPrep,
  DataPrepInput,
  Dataset,
  DatasetRef,
  DataSource,
  DataStatus,
  EnsembleInput,
  Example,
  ExportedDataset,
  FilePrediction,
  GenerateOptions,
  GenerateResult,
  GraphDocument,
  HubDatasetFiles,
  HubPublishPreview,
  HubPublishRequest,
  HubPublishResult,
  ImportOptions,
  Label,
  LabelAction,
  LabelCounts,
  LabelDownloadFormat,
  LabelImportResult,
  LabelInsights,
  LabelItemsQuery,
  LabelJob,
  LabelJobRequest,
  LabelPage,
  LabelRule,
  LabelSet,
  LabelSetChange,
  LabelTeam,
  LabelWriteResult,
  LayerCatalog,
  LegalInfo,
  LegalPage,
  LegalPageName,
  LoginResult,
  MemberRole,
  NewApiToken,
  OAuthConnection,
  OAuthDecision,
  OAuthRequest,
  PasswordResetLink,
  PlanChangePreview,
  PredictFileOptions,
  PredictionForm,
  PredictionRequest,
  PredictionResult,
  PrepDownloadFormat,
  PreviewRequest,
  PreviewResult,
  Project,
  ProjectComment,
  ProjectData,
  ProjectDataKind,
  ProjectMember,
  ProjectMembers,
  ProjectVersion,
  ProjectVersionDetail,
  RecoveryCodes,
  RowAnalysis,
  RowAnalysisRequest,
  RuleReport,
  RunAnnotations,
  RunComparison,
  RunComparisonInput,
  RunCurves,
  RunDetail,
  RunInput,
  RunPreviews,
  RunSummary,
  RunTable,
  RunTableQuery,
  SharedComparison,
  SharedNetwork,
  ShareLink,
  SimilarRows,
  SimilarRowsRequest,
  StepCatalog,
  SuggestOptions,
  TableLabelSetInput,
  Tokens,
  TrainingConfig,
  TrainingStatus,
  TuningInput,
  TutorialExit,
  TwoFactorEnabled,
  TwoFactorSetup,
  TwoFactorState,
  UploadedLabelSet,
  Usage,
  User,
} from './types';

export * from './types';
export {
  ApiError,
  apiBaseUrl,
  freshAccessToken,
  getTokens,
  onTokensChange,
  setTokens,
  type FileDownload,
  type UploadOptions,
} from './client';

type ProjectInput = Pick<Project, 'name' | 'graph'> & Partial<Pick<Project, 'description'>>;

/** "?a=1&b=x" for the values that are set, "" for none. */
function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const serverApi = {
  layers: () => request<LayerCatalog>('/api/layers/'),
  examples: () => request<Example[]>('/api/examples/'),
  analyze: (graph: GraphDocument, signal?: AbortSignal) =>
    request<Analysis>('/api/analyze/', { method: 'POST', body: { graph }, signal }),
  generate: (graph: GraphDocument, options: GenerateOptions = {}) =>
    request<GenerateResult>('/api/generate/', { method: 'POST', body: { graph, options } }),

  /** Tokens, or a challenge for the second step if two-factor authentication is on. */
  login: (username: string, password: string) =>
    request<LoginResult>('/api/auth/token/', { method: 'POST', body: { username, password } }),
  /** The second step: a code from the authenticator app or a recovery code. */
  loginWithCode: (challenge: string, code: string) =>
    request<Tokens & { recovery_codes_left?: number }>('/api/auth/token/two-factor/', {
      method: 'POST',
      body: { challenge, code },
    }),
  /** Forgotten passwords: a link by e-mail (only on servers that send e-mail). */
  passwordReset: {
    available: () => request<{ available: boolean }>('/api/auth/password-reset/'),
    /** `login`: username or e-mail address. The answer is the same for any account. */
    request: (login: string) =>
      request<{ detail: string }>('/api/auth/password-reset/', {
        method: 'POST',
        body: { login },
      }),
    /** Whether a link still works (a POST: the token stays out of access logs). */
    check: (uid: string, token: string) =>
      request<PasswordResetLink>('/api/auth/password-reset/check/', {
        method: 'POST',
        body: { uid, token },
      }),
    confirm: (uid: string, token: string, newPassword: string) =>
      request<{ detail: string; username: string }>('/api/auth/password-reset/confirm/', {
        method: 'POST',
        body: { uid, token, new_password: newPassword },
      }),
  },
  /** `acceptTerms` is required when the server has terms of use (LegalInfo). */
  register: (username: string, email: string, password: string, acceptTerms = false) =>
    request<Tokens & { user: User }>('/api/auth/register/', {
      method: 'POST',
      body: {
        username,
        email,
        password,
        ...(acceptTerms ? { accept_terms: true } : {}),
        // The account starts in the app's language (also that of its e-mails).
        language: currentLanguage(),
        // The page of the website the sign-up link was on, if any (auth/signupSource.ts).
        ...(signupSource() ? { source: signupSource() } : {}),
      },
    }),
  logout: (refresh: string) =>
    request<void>('/api/auth/logout/', { method: 'POST', body: { refresh } }),
  me: () => request<User>('/api/auth/me/', { auth: true }),

  /** The own account (website login only, not API tokens). */
  account: {
    get: () => request<Account>('/api/auth/account/', { auth: true }),
    /** The language of the app and of e-mails, saved on the account (docs/translations.md). */
    setLanguage: (language: Language) =>
      request<{ language: string }>('/api/auth/account/language/', {
        method: 'PATCH',
        body: { language },
        auth: true,
      }),
    /** The first-steps tutorial ended (it does not start again by itself). */
    endTutorial: (exit: TutorialExit = 'completed') =>
      request<{ tutorial_due: false; tutorial_exit: TutorialExit }>('/api/auth/account/tutorial/', {
        method: 'POST',
        body: { exit },
        auth: true,
      }),
    changeEmail: (email: string) =>
      request<Account>('/api/auth/account/', { method: 'PATCH', body: { email }, auth: true }),
    /** Ends all other logins; the answer holds new tokens for this one. */
    changePassword: (currentPassword: string, newPassword: string) =>
      request<Tokens>('/api/auth/account/password/', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
        auth: true,
      }),
    /** Confirm the e-mail address with the token from the link in the e-mail. */
    verifyEmail: (token: string) =>
      request<Partial<Account>>('/api/auth/account/email/verify/', {
        method: 'POST',
        body: { token },
        auth: true,
      }),
    /** Send the link that confirms the e-mail address again. */
    resendVerification: () =>
      request<{ detail: string }>('/api/auth/account/email/resend/', {
        method: 'POST',
        auth: true,
      }),
    /** A ZIP file with everything stored about the account. */
    exportData: () => requestFile('/api/auth/account/export/', { auth: true }),
    /** Deletes the account and everything it owns, for good. */
    remove: (password: string, username: string) =>
      request<void>('/api/auth/account/delete/', {
        method: 'POST',
        body: { password, username },
        auth: true,
      }),
    /** This month's usage (compute and storage), the limits and what is left. */
    usage: (signal?: AbortSignal) => request<Usage>('/api/account/usage/', { auth: true, signal }),
    /** The monthly budget for the own account in CPU minutes; null removes it. */
    setBudget: (cpuMinutes: number | null) =>
      request<Usage>('/api/account/usage/', {
        method: 'PATCH',
        body: { budget_cpu_minutes: cpuMinutes },
        auth: true,
      }),
    /** Compute beyond the plan's allowance (to be billed), up to a cap in CPU hours. */
    setOverage: (enabled: boolean, capCpuHours: number | null) =>
      request<Usage>('/api/account/usage/', {
        method: 'PATCH',
        body: { overage_enabled: enabled, overage_cap_cpu_hours: capCpuHours },
        auth: true,
      }),
  },

  /** Two-factor authentication with an authenticator app (website login only). */
  twoFactor: {
    state: () => request<TwoFactorState>('/api/auth/two-factor/', { auth: true }),
    /** A new secret for the app; shown once. */
    setup: (password: string) =>
      request<TwoFactorSetup>('/api/auth/two-factor/setup/', {
        method: 'POST',
        body: { password },
        auth: true,
      }),
    /** Turn it on with a code from the app; ends every other login. */
    enable: (code: string) =>
      request<TwoFactorEnabled>('/api/auth/two-factor/enable/', {
        method: 'POST',
        body: { code },
        auth: true,
      }),
    disable: (password: string, code: string) =>
      request<TwoFactorState>('/api/auth/two-factor/disable/', {
        method: 'POST',
        body: { password, code },
        auth: true,
      }),
    /** New recovery codes; the old ones stop working. */
    recoveryCodes: (password: string, code: string) =>
      request<RecoveryCodes>('/api/auth/two-factor/recovery-codes/', {
        method: 'POST',
        body: { password, code },
        auth: true,
      }),
  },

  /** Paid plans (Paddle). Only `info` answers on a server that sells none. */
  billing: {
    /** Public: whether the server sells plans, the plans and what the checkout needs. */
    info: () => request<BillingInfo>('/api/billing/'),
    /** The account's plan and subscription (website login only, like all below). */
    state: (signal?: AbortSignal) =>
      request<BillingState>('/api/billing/subscription/', { auth: true, signal }),
    /** What Paddle's checkout needs to sell `plan` to this account. */
    /** `interval` "pass": the plan for some months, paid once. */
    checkout: (plan: string, interval: BillingInterval | 'pass' = 'month') =>
      request<BillingCheckout>('/api/billing/checkout/', {
        method: 'POST',
        body: interval === 'month' ? { plan } : { plan, interval },
        auth: true,
      }),
    /** What moving the subscription to `plan` would cost; changes nothing. */
    previewChange: (plan: string) =>
      request<PlanChangePreview>('/api/billing/change-plan/', {
        method: 'POST',
        body: { plan, preview: true },
        auth: true,
      }),
    changePlan: (plan: string) =>
      request<BillingState>('/api/billing/change-plan/', {
        method: 'POST',
        body: { plan },
        auth: true,
      }),
    /** Cancels to the end of the period that is paid for. */
    cancel: () => request<BillingState>('/api/billing/cancel/', { method: 'POST', auth: true }),
    /** Takes a cancellation back. */
    reactivate: () =>
      request<BillingState>('/api/billing/reactivate/', { method: 'POST', auth: true }),
    /** A link to Paddle's customer portal (payment method, invoices), valid for a short time. */
    portal: () => request<{ url: string }>('/api/billing/portal/', { method: 'POST', auth: true }),
    /** Asks Paddle for the subscription now, instead of waiting for its notification. */
    refresh: () => request<BillingState>('/api/billing/refresh/', { method: 'POST', auth: true }),
  },

  /** Imprint, privacy policy and terms of use, as far as the server has them (public). */
  legal: {
    info: () => request<LegalInfo>('/api/legal/'),
    page: (page: LegalPageName) => request<LegalPage>(`/api/legal/${page}/`),
  },

  /** Personal API tokens. Only the normal login can manage them, not the tokens themselves. */
  apiTokens: {
    /** Newest first. */
    list: () => request<ApiToken[]>('/api/auth/api-tokens/', { auth: true }),
    create: (data: ApiTokenInput) =>
      request<NewApiToken>('/api/auth/api-tokens/', { method: 'POST', body: data, auth: true }),
    /** Revoked tokens stop working immediately. */
    revoke: (id: number) =>
      request<void>(`/api/auth/api-tokens/${id}/`, { method: 'DELETE', auth: true }),
    /** The token's monthly compute budget in CPU minutes; null removes it. */
    setBudget: (id: number, cpuMinutes: number | null) =>
      request<ApiToken>(`/api/auth/api-tokens/${id}/`, {
        method: 'PATCH',
        body: { budget_cpu_minutes: cpuMinutes },
        auth: true,
      }),
  },

  /**
   * Signing in apps (OAuth authorization code flow) on the page /oauth/authorize. `query` is
   * the query string of that page without the "?", passed on unchanged. A rejected request
   * fails with HTTP 400 and an OAuthRequestError as `data`.
   */
  oauth: {
    /** Checks the request and says which app asks for what. */
    validate: (query: string) =>
      request<OAuthRequest>(`/api/oauth/authorize/${query ? `?${query}` : ''}`, { auth: true }),
    /** Allows (with or without changes) or denies the request. */
    decide: (query: string, approve: boolean, allowWrite: boolean) =>
      request<OAuthDecision>('/api/oauth/authorize/', {
        method: 'POST',
        body: { query, approve, allow_write: allowWrite },
        auth: true,
      }),
  },

  /** Apps the user allowed through OAuth (see `oauth`). */
  connections: {
    /** Newest first. */
    list: () => request<OAuthConnection[]>('/api/auth/connections/', { auth: true }),
    /** The app loses access immediately (its tokens are revoked). */
    revoke: (id: number) =>
      request<void>(`/api/auth/connections/${id}/`, { method: 'DELETE', auth: true }),
    /** The app's monthly compute budget in CPU minutes; null removes it. */
    setBudget: (id: number, cpuMinutes: number | null) =>
      request<OAuthConnection>(`/api/auth/connections/${id}/`, {
        method: 'PATCH',
        body: { budget_cpu_minutes: cpuMinutes },
        auth: true,
      }),
  },

  /** What AI agents did with the user's API tokens and apps (website login only). */
  agentActivity: {
    /** Newest first; `after` for polling, `before` for older pages. */
    list: (query: AgentActivityQuery = {}, signal?: AbortSignal) =>
      request<AgentActivityPage>(`/api/agent-activity/${queryString(query)}`, {
        auth: true,
        signal,
      }),
    /** The tokens and apps that acted, the tools used and the latest entry. */
    summary: (signal?: AbortSignal) =>
      request<AgentActivitySummary>('/api/agent-activity/summary/', { auth: true, signal }),
  },

  /** Actions of agents that wait for the user's OK, and the rules (website login only). */
  approvals: {
    list: (query: { status?: 'pending' | 'decided'; limit?: number } = {}, signal?: AbortSignal) =>
      request<ApprovalList>(`/api/approvals/${queryString(query)}`, { auth: true, signal }),
    /** Done right away as the agent; the answer says whether it worked. */
    approve: (id: number) =>
      request<ApprovalRequest>(`/api/approvals/${id}/approve/`, { method: 'POST', auth: true }),
    deny: (id: number, message: string) =>
      request<ApprovalRequest>(`/api/approvals/${id}/deny/`, {
        method: 'POST',
        body: { message },
        auth: true,
      }),
    rules: (signal?: AbortSignal) =>
      request<ApprovalRules>('/api/approvals/rules/', { auth: true, signal }),
    /** The rule of a token, an app, or (null) the default for new ones. */
    setRule: (agent: { kind: 'token' | 'app'; id: number } | null, rule: ApprovalRule) =>
      request<ApprovalRule>(
        agent ? `/api/approvals/rules/${agent.kind}/${agent.id}/` : '/api/approvals/rules/default/',
        { method: 'PUT', body: rule, auth: true }
      ),
  },

  projects: {
    /** Own and shared projects (each with the user's `role`), newest first. */
    list: (scope?: 'mine' | 'shared') =>
      request<Project[]>(`/api/projects/${scope ? `?scope=${scope}` : ''}`, { auth: true }),
    get: (id: number) => request<Project>(`/api/projects/${id}/`, { auth: true }),
    create: (data: ProjectInput) =>
      request<Project>('/api/projects/', { method: 'POST', body: data, auth: true }),
    /**
     * Owners and editors. With `version`, a save based on an older version fails with HTTP 409
     * and a ProjectConflict; without it, the save overwrites.
     */
    update: (id: number, data: Partial<ProjectInput> & { version?: number }) =>
      request<Project>(`/api/projects/${id}/`, { method: 'PATCH', body: data, auth: true }),
    /** Owner only. */
    remove: (id: number) => request<void>(`/api/projects/${id}/`, { method: 'DELETE', auth: true }),
    /** A copy owned by the current user, named "<name> (copy)". Any role. */
    duplicate: (id: number) =>
      request<Project>(`/api/projects/${id}/duplicate/`, { method: 'POST', auth: true }),
    members: {
      list: (projectId: number) =>
        request<ProjectMembers>(`/api/projects/${projectId}/members/`, { auth: true }),
      /** Owner only. `user` is a username or an e-mail address. */
      add: (projectId: number, user: string, role: MemberRole) =>
        request<ProjectMember>(`/api/projects/${projectId}/members/`, {
          method: 'POST',
          body: { user, role },
          auth: true,
        }),
      /** Owner only. */
      update: (projectId: number, memberId: number, role: MemberRole) =>
        request<ProjectMember>(`/api/projects/${projectId}/members/${memberId}/`, {
          method: 'PATCH',
          body: { role },
          auth: true,
        }),
      /** The owner removes anyone; members remove themselves (leave). */
      remove: (projectId: number, memberId: number) =>
        request<void>(`/api/projects/${projectId}/members/${memberId}/`, {
          method: 'DELETE',
          auth: true,
        }),
    },
    /** Training datasets and data preparations shared in a project. */
    data: {
      /** Any role. */
      list: (projectId: number, signal?: AbortSignal) =>
        request<ProjectData>(`/api/projects/${projectId}/data/`, { auth: true, signal }),
      /** Owners and editors of the project share one of their own items there. */
      add: (projectId: number, kind: ProjectDataKind, id: number) =>
        request<ProjectData>(`/api/projects/${projectId}/data/`, {
          method: 'POST',
          body: { kind, id },
          auth: true,
        }),
      /** Stop sharing an item there (its owner or the project's owner). */
      remove: (projectId: number, kind: ProjectDataKind, id: number) =>
        request<void>(`/api/projects/${projectId}/data/${kind}/${id}/`, {
          method: 'DELETE',
          auth: true,
        }),
    },
    /** Owner only: turn the view link on or off, or replace it (the old one stops working). */
    setLink: (projectId: number, enabled: boolean, regenerate = false) =>
      request<ShareLink>(`/api/projects/${projectId}/link/`, {
        method: 'POST',
        body: regenerate ? { enabled, regenerate } : { enabled },
        auth: true,
      }),
    /** The history: every change keeps a copy of the new state. */
    versions: {
      /** Newest first. Any role. */
      list: (projectId: number, signal?: AbortSignal) =>
        request<ProjectVersion[]>(`/api/projects/${projectId}/versions/`, { auth: true, signal }),
      /** One version with its graph. Any role. */
      get: (projectId: number, versionId: number, signal?: AbortSignal) =>
        request<ProjectVersionDetail>(`/api/projects/${projectId}/versions/${versionId}/`, {
          auth: true,
          signal,
        }),
      /** Owner and editors: keep the current state (on the server) under a name. */
      create: (projectId: number, label: string) =>
        request<ProjectVersion>(`/api/projects/${projectId}/versions/`, {
          method: 'POST',
          body: { label },
          auth: true,
        }),
      /** Owner and editors: (re)name a version; named versions are kept for good. */
      rename: (projectId: number, versionId: number, label: string) =>
        request<ProjectVersion>(`/api/projects/${projectId}/versions/${versionId}/`, {
          method: 'PATCH',
          body: { label },
          auth: true,
        }),
      /**
       * Owner and editors: make the version the current state (a new entry in the history).
       * Resolves to the updated project; live editors get a `replaced` message.
       */
      restore: (projectId: number, versionId: number) =>
        request<Project>(`/api/projects/${projectId}/versions/${versionId}/restore/`, {
          method: 'POST',
          auth: true,
        }),
    },
    /** Comments on the network and its layers. Everyone with access may comment. */
    comments: {
      /** Oldest first; `node` limits them to one layer. */
      list: (projectId: number, node?: string, signal?: AbortSignal) =>
        request<ProjectComment[]>(
          `/api/projects/${projectId}/comments/${
            node === undefined ? '' : `?node=${encodeURIComponent(node)}`
          }`,
          { auth: true, signal }
        ),
      create: (projectId: number, data: CommentInput) =>
        request<ProjectComment>(`/api/projects/${projectId}/comments/`, {
          method: 'POST',
          body: data,
          auth: true,
        }),
      /** `text`: the author · `resolved`: the author, editors and the owner. */
      update: (projectId: number, commentId: number, data: { text?: string; resolved?: boolean }) =>
        request<ProjectComment>(`/api/projects/${projectId}/comments/${commentId}/`, {
          method: 'PATCH',
          body: data,
          auth: true,
        }),
      /** The author or the owner; replies are deleted with it. */
      remove: (projectId: number, commentId: number) =>
        request<void>(`/api/projects/${projectId}/comments/${commentId}/`, {
          method: 'DELETE',
          auth: true,
        }),
    },
  },

  /** Networks opened through a share link. */
  shared: {
    /** Public: no login needed. 404 if the link is unknown or turned off. */
    get: (token: string) => request<SharedNetwork>(`/api/shared/${encodeURIComponent(token)}/`),
    /** A copy in the current user's account. */
    duplicate: (token: string) =>
      request<Project>(`/api/shared/${encodeURIComponent(token)}/duplicate/`, {
        method: 'POST',
        auth: true,
      }),
  },

  training: {
    /** What the server can do (public, no login needed). */
    status: (signal?: AbortSignal) => request<TrainingStatus>('/api/training/', { signal }),
    datasets: {
      /** The user's own datasets and the ones shared in their projects (`mine`, `owner`). */
      list: (signal?: AbortSignal) =>
        request<Dataset[]>('/api/training/datasets/', { auth: true, signal }),
      /** A CSV file or a ZIP file of images; `upload` can cancel and follow the upload. */
      upload: (file: File, name?: string, upload: UploadOptions = {}) => {
        const form = new FormData();
        form.append('file', file);
        if (name) {
          form.append('name', name);
        }
        return request<Dataset>('/api/training/datasets/', {
          method: 'POST',
          body: form,
          auth: true,
          ...upload,
        });
      },
      remove: (id: number) =>
        request<void>(`/api/training/datasets/${id}/`, { method: 'DELETE', auth: true }),
    },
    check: (graph: GraphDocument, dataset: DatasetRef, signal?: AbortSignal) =>
      request<Compatibility>('/api/training/check/', {
        method: 'POST',
        body: { graph, dataset },
        auth: true,
        signal,
      }),
    /**
     * The check with the planned settings: its `estimate` (CPU time) and `budget` (whether
     * the budgets allow the run) are for exactly these settings.
     */
    estimate: (
      graph: GraphDocument,
      dataset: DatasetRef,
      config: Partial<TrainingConfig>,
      tuning: TuningInput | null,
      signal?: AbortSignal
    ) =>
      request<Compatibility>('/api/training/check/', {
        method: 'POST',
        body: { graph, dataset, config, ...(tuning ? { tuning } : {}) },
        auth: true,
        signal,
      }),
    runs: {
      /** The user's runs and the runs of the projects they can open, newest first. */
      list: (signal?: AbortSignal) =>
        request<RunSummary[]>('/api/training/runs/', { auth: true, signal }),
      get: (id: string, signal?: AbortSignal) =>
        request<RunDetail>(`/api/training/runs/${id}/`, { auth: true, signal }),
      create: (data: RunInput) =>
        request<RunDetail>('/api/training/runs/', { method: 'POST', body: data, auth: true }),
      /** Who started it and the owner and editors of its project; others get HTTP 403. */
      stop: (id: string) =>
        request<RunDetail>(`/api/training/runs/${id}/stop/`, { method: 'POST', auth: true }),
      /** Who started it and the owner of its project; others get HTTP 403. */
      remove: (id: string) =>
        request<void>(`/api/training/runs/${id}/`, { method: 'DELETE', auth: true }),
      downloadWeights: (id: string) =>
        requestFile(`/api/training/runs/${id}/weights/`, { auth: true }),
      /** What publishing to Hugging Face would upload, with the model card (nothing is sent). */
      hubPreview: (id: string, repo: string, signal?: AbortSignal) =>
        request<HubPublishPreview>(
          `/api/training/runs/${id}/huggingface/${queryString({ repo })}`,
          { auth: true, signal }
        ),
      /**
       * Publish the run to the Hugging Face Hub with the user's access token (used for this
       * request only). Errors answer with `{detail, code}` (HubErrorBody).
       */
      publishToHub: (id: string, body: HubPublishRequest) =>
        request<HubPublishResult>(`/api/training/runs/${id}/huggingface/`, {
          method: 'POST',
          body,
          auth: true,
        }),
      /** What the prediction panel needs (everyone who can see the run). */
      predictForm: (id: string, signal?: AbortSignal) =>
        request<PredictionForm>(`/api/training/runs/${id}/predict-form/`, { auth: true, signal }),
      /** Predict up to `max_rows` samples; HTTP 400 answers with PredictionErrorBody. */
      predict: (id: string, body: PredictionRequest, signal?: AbortSignal) =>
        request<PredictionResult>(`/api/training/runs/${id}/predict/`, {
          method: 'POST',
          body,
          auth: true,
          signal,
        }),
      /**
       * Predict every row of a CSV file. The file is sent as it is (never read as text
       * here); the answer has the summary, a preview and the id of the result file.
       */
      predictFile: (
        id: string,
        file: File,
        options: PredictFileOptions,
        upload: UploadOptions = {}
      ) => {
        const form = new FormData();
        form.append('file', file);
        form.append('columns', options.columns === 'all' ? 'all' : JSON.stringify(options.columns));
        form.append('prediction_column', options.prediction_column);
        if (options.output) {
          form.append('output', options.output);
        }
        if (options.class) {
          form.append('class', options.class);
        }
        return request<FilePrediction>(`/api/training/runs/${id}/predict-file/`, {
          method: 'POST',
          body: form,
          auth: true,
          ...upload,
        });
      },
      /** The result file of predictFile. The server deletes it with this download. */
      downloadPredictedFile: (id: string, resultId: string) =>
        requestFile(`/api/training/runs/${id}/predict-file/${resultId}/`, { auth: true }),
      /** Delete a result that is not wanted any more. */
      discardPredictedFile: (id: string, resultId: string) =>
        request<void>(`/api/training/runs/${id}/predict-file/${resultId}/`, {
          method: 'DELETE',
          auth: true,
        }),
      /**
       * Binary classification: the threshold its predictions use (0 to 1). Only who started
       * the run; others get HTTP 403, other runs and values HTTP 400.
       */
      setDecisionThreshold: (id: string, threshold: number) =>
        request<{ id: string; decision_threshold: number }>(
          `/api/training/runs/${id}/decision-threshold/`,
          { method: 'POST', body: { threshold }, auth: true }
        ),
      /** Segmentation runs: a few validation images with the masks the network predicts. */
      previews: (id: string, signal?: AbortSignal) =>
        request<RunPreviews>(`/api/training/runs/${id}/previews/`, { auth: true, signal }),
      /**
       * An ensemble's weights for the weighted average (one per member, scaled to add up to
       * 1), measured again. Only who created it; others get HTTP 403, stacking HTTP 400.
       */
      setEnsembleWeights: (id: string, weights: number[]) =>
        request<RunDetail>(`/api/training/runs/${id}/ensemble/`, {
          method: 'PATCH',
          body: { weights },
          auth: true,
        }),
      /** The runs table: filtered, sorted and paged on the server. */
      table: (query: RunTableQuery = {}, signal?: AbortSignal) =>
        request<RunTable>(`/api/training/runs/table/${queryString(query)}`, {
          auth: true,
          signal,
        }),
      /** The curves of up to 10 runs for one chart. */
      curves: (ids: string[], signal?: AbortSignal) =>
        request<RunCurves>(`/api/training/runs/curves/${queryString({ ids: ids.join(',') })}`, {
          auth: true,
          signal,
        }),
      /** Tags, note and star; who started it and the editors of its network (else 403). */
      annotate: (id: string, body: Partial<Omit<RunAnnotations, 'id'>>) =>
        request<RunAnnotations>(`/api/training/runs/${id}/annotations/`, {
          method: 'PATCH',
          body,
          auth: true,
        }),
      /** The columns of the runs table the user chose (null: the defaults). */
      columns: (signal?: AbortSignal) =>
        request<{ columns: string[] | null }>('/api/training/runs/preferences/', {
          auth: true,
          signal,
        }),
      setColumns: (columns: string[] | null) =>
        request<{ columns: string[] | null }>('/api/training/runs/preferences/', {
          method: 'PUT',
          body: { columns },
          auth: true,
        }),
    },
    /** Comparisons shared with a read-only link. */
    comparisons: {
      list: () => request<RunComparison[]>('/api/training/comparisons/', { auth: true }),
      create: (data: RunComparisonInput) =>
        request<RunComparison>('/api/training/comparisons/', {
          method: 'POST',
          body: data,
          auth: true,
        }),
      /** Turns the link off for good. */
      remove: (id: number) =>
        request<void>(`/api/training/comparisons/${id}/`, { method: 'DELETE', auth: true }),
      /** Public: no login needed. 404 if the link is unknown or was turned off. */
      shared: (token: string, signal?: AbortSignal) =>
        request<SharedComparison>(`/api/shared/runs/${encodeURIComponent(token)}/`, { signal }),
    },
    ensembles: {
      /**
       * Combine finished runs of one dataset into an ensemble (a run of its own); HTTP 400
       * says why runs cannot be combined.
       */
      create: (data: EnsembleInput) =>
        request<RunDetail>('/api/training/ensembles/', { method: 'POST', body: data, auth: true }),
    },
  },

  /**
   * The guest demo (read only, for everyone, without a login): finished example runs and the
   * example table with its preparation, in the same shapes as one's own. Visitors see these
   * instead of their own runs and data; what costs compute or storage is not offered.
   */
  exampleRuns: {
    list: (signal?: AbortSignal) => request<RunSummary[]>('/api/examples/runs/', { signal }),
    get: (id: string, signal?: AbortSignal) =>
      request<RunDetail>(`/api/examples/runs/${id}/`, { signal }),
    table: (query: RunTableQuery = {}, signal?: AbortSignal) =>
      request<RunTable>(`/api/examples/runs/table/${queryString(query)}`, { signal }),
    curves: (ids: string[], signal?: AbortSignal) =>
      request<RunCurves>(`/api/examples/runs/curves/${queryString({ ids: ids.join(',') })}`, {
        signal,
      }),
    previews: (id: string, signal?: AbortSignal) =>
      request<RunPreviews>(`/api/examples/runs/${id}/previews/`, { signal }),
  },
  exampleData: {
    sources: {
      list: (signal?: AbortSignal) =>
        request<DataSource[]>('/api/examples/data/sources/', { signal }),
      get: (id: number, signal?: AbortSignal) =>
        request<DataSource>(`/api/examples/data/sources/${id}/`, { signal }),
    },
    preps: {
      list: (signal?: AbortSignal) => request<DataPrep[]>('/api/examples/data/preps/', { signal }),
      get: (id: number, signal?: AbortSignal) =>
        request<DataPrep>(`/api/examples/data/preps/${id}/`, { signal }),
      /** The saved preparation only: steps and settings in the body are ignored. */
      preview: (id: number, body: PreviewRequest = {}, signal?: AbortSignal) =>
        request<PreviewResult>(`/api/examples/data/preps/${id}/preview/`, {
          method: 'POST',
          body,
          signal,
        }),
      rows: (id: number, body: RowAnalysisRequest = {}, signal?: AbortSignal) =>
        request<RowAnalysis>(`/api/examples/data/preps/${id}/rows/`, {
          method: 'POST',
          body,
          signal,
        }),
      similar: (id: number, body: SimilarRowsRequest, signal?: AbortSignal) =>
        request<SimilarRows>(`/api/examples/data/preps/${id}/similar/`, {
          method: 'POST',
          body,
          signal,
        }),
    },
  },

  /** Data preparation (the Data tab). */
  data: {
    /** What the server can do (public, no login needed). */
    status: (signal?: AbortSignal) => request<DataStatus>('/api/data/', { signal }),
    /** The files of a dataset on the Hugging Face Hub that can be imported. */
    hubFiles: (dataset: string, hfToken: string | null = null, signal?: AbortSignal) =>
      request<HubDatasetFiles>('/api/data/huggingface/files/', {
        method: 'POST',
        body: { dataset, ...(hfToken ? { hf_token: hfToken } : {}) },
        auth: true,
        signal,
      }),
    /** All step types with their settings (public). */
    steps: (signal?: AbortSignal) => request<StepCatalog>('/api/data/steps/', { signal }),
    sources: {
      list: (signal?: AbortSignal) =>
        request<DataSource[]>('/api/data/sources/', { auth: true, signal }),
      get: (id: number, signal?: AbortSignal) =>
        request<DataSource>(`/api/data/sources/${id}/`, { auth: true, signal }),
      /** Import a data file; options left out are detected. `upload` can cancel and follow it. */
      upload: (
        file: File,
        options: Partial<ImportOptions> & { name?: string } = {},
        upload: UploadOptions = {}
      ) => {
        const form = new FormData();
        form.append('file', file);
        for (const [key, value] of Object.entries(options)) {
          if (value === undefined || value === null) {
            continue;
          }
          form.append(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
        }
        return request<DataSource>('/api/data/sources/', {
          method: 'POST',
          body: form,
          auth: true,
          ...upload,
        });
      },
      /** Let the server download and import the file at `url` (http/https). */
      importUrl: (
        url: string,
        options: Partial<ImportOptions> & { name?: string } = {},
        signal?: AbortSignal
      ) =>
        request<DataSource>('/api/data/sources/', {
          method: 'POST',
          body: { url, ...options },
          auth: true,
          signal,
        }),
      /**
       * Import a file of a dataset on the Hugging Face Hub (`ref`: hf://datasets/…/<path>);
       * `hfToken` only for gated or private datasets (used for this request only).
       */
      importFromHub: (
        ref: string,
        options: Partial<ImportOptions> & { name?: string } = {},
        hfToken: string | null = null,
        signal?: AbortSignal
      ) =>
        request<DataSource>('/api/data/sources/', {
          method: 'POST',
          body: { url: ref, ...options, ...(hfToken ? { hf_token: hfToken } : {}) },
          auth: true,
          signal,
        }),
      rename: (id: number, name: string) =>
        request<DataSource>(`/api/data/sources/${id}/`, {
          method: 'PATCH',
          body: { name },
          auth: true,
        }),
      remove: (id: number) =>
        request<void>(`/api/data/sources/${id}/`, { method: 'DELETE', auth: true }),
    },
    preps: {
      /** Own preparations and the ones shared in the user's projects (`role`, `owner`). */
      list: (signal?: AbortSignal) =>
        request<DataPrep[]>('/api/data/preps/', { auth: true, signal }),
      get: (id: number, signal?: AbortSignal) =>
        request<DataPrep>(`/api/data/preps/${id}/`, { auth: true, signal }),
      create: (data: DataPrepInput) =>
        request<DataPrep>('/api/data/preps/', { method: 'POST', body: data, auth: true }),
      /** Owner and editors (who cannot change the source). Viewers get HTTP 403. */
      update: (id: number, data: Partial<DataPrepInput>) =>
        request<DataPrep>(`/api/data/preps/${id}/`, { method: 'PATCH', body: data, auth: true }),
      /** Owner only (others get HTTP 404). */
      remove: (id: number) =>
        request<void>(`/api/data/preps/${id}/`, { method: 'DELETE', auth: true }),
      /** Run the (possibly unsaved) pipeline and return reports, profile and a sample. */
      preview: (id: number, body: PreviewRequest = {}, signal?: AbortSignal) =>
        request<PreviewResult>(`/api/data/preps/${id}/preview/`, {
          method: 'POST',
          body,
          auth: true,
          signal,
        }),
      /** Row statistics of the (unsaved) pipeline's result (Analysis → Rows). */
      rows: (id: number, body: RowAnalysisRequest = {}, signal?: AbortSignal) =>
        request<RowAnalysis>(`/api/data/preps/${id}/rows/`, {
          method: 'POST',
          body,
          auth: true,
          signal,
        }),
      /** The nearest rows of one analysed row, and a column comparison with another. */
      similar: (id: number, body: SimilarRowsRequest, signal?: AbortSignal) =>
        request<SimilarRows>(`/api/data/preps/${id}/similar/`, {
          method: 'POST',
          body,
          auth: true,
          signal,
        }),
      /**
       * Turn the saved preparation into a training dataset (it appears under "Your datasets").
       * If nothing changed since one was made from it, that one comes back (`reused`);
       * `force` makes a new one all the same.
       */
      export: (id: number, options: { name?: string; force?: boolean } = {}) =>
        request<ExportedDataset>(`/api/data/preps/${id}/export/`, {
          method: 'POST',
          body: {
            ...(options.name ? { name: options.name } : {}),
            ...(options.force ? { force: true } : {}),
          },
          auth: true,
        }),
      /** The prepared data (csv), the recipe (JSON) or a pandas script (python). */
      download: (id: number, format: PrepDownloadFormat) =>
        requestFile(`/api/data/preps/${id}/download/?format=${format}`, { auth: true }),
    },
  },
  /** Labeling data (docs/labeling.md): label sets, their items and labels. */
  labeling: {
    jobs: {
      get: (id: number, signal?: AbortSignal) =>
        request<LabelJob>(`/api/labeling/jobs/${id}/`, { auth: true, signal }),
    },
    sets: {
      /** Own label sets; `prep`: of one preparation; `run`: whose data a training learned. */
      list: (query: { prep?: number; run?: string } = {}, signal?: AbortSignal) => {
        const params = new URLSearchParams();
        if (query.prep !== undefined) {
          params.set('prep', String(query.prep));
        }
        if (query.run !== undefined) {
          params.set('run', query.run);
        }
        const search = params.toString();
        return request<LabelSet[]>(`/api/labeling/sets/${search ? `?${search}` : ''}`, {
          auth: true,
          signal,
        });
      },
      get: (id: number, signal?: AbortSignal) =>
        request<LabelSet>(`/api/labeling/sets/${id}/`, { auth: true, signal }),
      createForTable: (data: TableLabelSetInput) =>
        request<LabelSet>('/api/labeling/sets/', { method: 'POST', body: data, auth: true }),
      update: (id: number, data: LabelSetChange) =>
        request<LabelSet>(`/api/labeling/sets/${id}/`, {
          method: 'PATCH',
          body: data,
          auth: true,
        }),
      remove: (id: number) =>
        request<void>(`/api/labeling/sets/${id}/`, { method: 'DELETE', auth: true }),
      items: (id: number, query: LabelItemsQuery = {}, signal?: AbortSignal) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) {
          if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value));
          }
        }
        const search = params.toString();
        return request<LabelPage>(`/api/labeling/sets/${id}/items/${search ? `?${search}` : ''}`, {
          auth: true,
          signal,
        });
      },
      /** Upload a ZIP file of images (or one image) as a new label set. */
      upload: (
        file: File,
        options: { name?: string; kind?: 'images' | 'segmentation' } = {},
        upload: UploadOptions = {}
      ) => {
        const form = new FormData();
        form.append('file', file);
        form.append('kind', options.kind ?? 'images');
        if (options.name) {
          form.append('name', options.name);
        }
        return request<UploadedLabelSet>('/api/labeling/sets/', {
          method: 'POST',
          body: form,
          auth: true,
          ...upload,
        });
      },
      /** Open a training dataset of class folders as a label set. */
      fromDataset: (datasetId: number, name?: string) =>
        request<LabelSet>('/api/labeling/sets/', {
          method: 'POST',
          body: { dataset_id: datasetId, ...(name ? { name } : {}) },
          auth: true,
        }),
      /** More images: ZIP files or image files. */
      addFiles: (id: number, files: File[], upload: UploadOptions = {}) => {
        const form = new FormData();
        for (const file of files) {
          form.append('file', file);
        }
        return request<UploadedLabelSet>(`/api/labeling/sets/${id}/files/`, {
          method: 'POST',
          body: form,
          auth: true,
          ...upload,
        });
      },
      /** A training dataset of the labeled images (unchanged labels: the one made before). */
      export: (
        id: number,
        options: { include_suggestions?: boolean; min_confidence?: number } = {}
      ) =>
        request<ExportedDataset>(`/api/labeling/sets/${id}/export/`, {
          method: 'POST',
          body: options,
          auth: true,
        }),
      /**
       * The labels as CSV or Label Studio JSON, or the confirmed images in one folder per class
       * (ZIP).
       */
      download: (id: number, format: LabelDownloadFormat) =>
        requestFile(`/api/labeling/sets/${id}/download/?format=${format}`, { auth: true }),
      /**
       * Labels from a CSV file (item, value[, confidence]) or a Label Studio export (JSON) as
       * suggestions or confirmed.
       */
      importLabels: (id: number, file: File, state: 'suggested' | 'confirmed') => {
        const form = new FormData();
        form.append('file', file);
        form.append('state', state);
        return request<LabelImportResult>(`/api/labeling/sets/${id}/import/`, {
          method: 'POST',
          body: form,
          auth: true,
        });
      },
      /** The practice set: 300 shapes without classes, generated by the server. */
      practice: (name?: string) =>
        request<LabelSet>('/api/labeling/sets/', {
          method: 'POST',
          body: { practice: true, ...(name ? { name } : {}) },
          auth: true,
        }),
      /** Queue work that helps to label: groups of similar items … (phase C). */
      startJob: (id: number, body: LabelJobRequest) =>
        request<LabelJob>(`/api/labeling/sets/${id}/jobs/`, { method: 'POST', body, auth: true }),
      /** Check and keep the rules of a table's label set; `apply`: write their suggestions. */
      rules: (id: number, body: { rules: LabelRule[]; apply?: boolean }, signal?: AbortSignal) =>
        request<RuleReport>(`/api/labeling/sets/${id}/rules/`, {
          method: 'PUT',
          body,
          auth: true,
          signal,
        }),
      /** The mask of one image: class ids, one byte per pixel (base64; 255 open). */
      mask: (id: number, item: string, signal?: AbortSignal) =>
        request<{ width: number; height: number; data: string | null }>(
          `/api/labeling/sets/${id}/mask/?item=${encodeURIComponent(item)}`,
          { auth: true, signal }
        ),
      /** The region a few clicks on an image mean (phase E): one byte per pixel, 1 inside. */
      clickMask: (
        id: number,
        item: string,
        points: { x: number; y: number; positive: boolean }[]
      ) =>
        request<{ width: number; height: number; data: string }>(
          `/api/labeling/sets/${id}/click-mask/`,
          { method: 'POST', body: { item, points }, auth: true }
        ),
      /** Save a mask painted in the editor (confirmed). */
      saveMask: (id: number, item: string, width: number, height: number, data: string) =>
        request<{ label: Label | null; counts: LabelCounts }>(`/api/labeling/sets/${id}/mask/`, {
          method: 'PUT',
          body: { item, width, height, data },
          auth: true,
        }),
      /** Labeling together (phase E): who labels the set, their items and the agreement. */
      team: (id: number, signal?: AbortSignal) =>
        request<LabelTeam>(`/api/labeling/sets/${id}/team/`, { auth: true, signal }),
      /** Show the set to a project's members, or stop that (owner only). */
      share: (id: number, projectId: number, shared: boolean) =>
        request<LabelTeam>(`/api/labeling/sets/${id}/share/`, {
          method: 'POST',
          body: { project_id: projectId, shared },
          auth: true,
        }),
      /** Give open items to a person (owner only). */
      assign: (id: number, body: { username: string | null; count?: number; items?: string[] }) =>
        request<LabelTeam & { assigned?: number }>(`/api/labeling/sets/${id}/assign/`, {
          method: 'POST',
          body,
          auth: true,
        }),
      /** A second opinion on a confirmed label. */
      review: (id: number, item: string, value: string) =>
        request<{ agrees: boolean }>(`/api/labeling/sets/${id}/review/`, {
          method: 'POST',
          body: { item, value },
          auth: true,
        }),
      /** What the newest groups … found. */
      insights: (id: number, signal?: AbortSignal) =>
        request<LabelInsights>(`/api/labeling/sets/${id}/insights/`, { auth: true, signal }),
      /** The trainings that can suggest, what a run would cost, the latest jobs. */
      suggestOptions: (id: number, signal?: AbortSignal) =>
        request<SuggestOptions>(`/api/labeling/sets/${id}/suggest/`, { auth: true, signal }),
      /** Queue suggestions of a finished training for at most `limit` items. */
      suggest: (id: number, runId: string, limit?: number) =>
        request<LabelJob>(`/api/labeling/sets/${id}/suggest/`, {
          method: 'POST',
          body: { run_id: runId, ...(limit ? { limit } : {}) },
          auth: true,
        }),
      /**
       * Confirm the suggestions at or above `min_confidence` (of one class, or all); with
       * `dry_run` only count them.
       */
      acceptSuggestions: (
        id: number,
        body: { min_confidence: number; value: string | null; dry_run?: boolean }
      ) =>
        request<{ confirmed: number; counts: LabelCounts }>(`/api/labeling/sets/${id}/accept/`, {
          method: 'POST',
          body,
          auth: true,
        }),
      /** Set, confirm, skip, clear or restore up to 500 labels. */
      labels: (id: number, labels: LabelAction[]) =>
        request<LabelWriteResult>(`/api/labeling/sets/${id}/labels/`, {
          method: 'PUT',
          body: { labels },
          auth: true,
        }),
    },
  },
};

export type Api = typeof serverApi;

export const api: Api = serverApi;
