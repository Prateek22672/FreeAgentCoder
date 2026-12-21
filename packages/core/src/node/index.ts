import { Agent, type AgentOptions } from '../agent/agent';
import { PermissionPolicy, type PermissionMode } from '../agent/permissions';
import { buildLocalSystemPrompt } from '../agent/prompt';
import type { ModelRouter } from '../providers/router';
import { fileTools } from '../tools/index';
import type { Tool } from '../tools/types';
import { CodeIndex, searchCodeTool } from '../tools/search';
import type { Message, Todo } from '../types';
import { buildRouter, type AgenticConfig } from './config';
import { environmentTool } from './environment';
import { fetchUrlTool } from './fetch-url';
import { diagnoseTool } from './diagnose';
import type { ApiContract } from './bootCheck';
import { addResourceTool } from './resource';
import { addDesignTool, bareWebApp } from './design-tool';
import { addMotionTool } from './motion-tool';
import { applyLookTool } from './look-tool';
import { addShopDeskTool } from './shop-desk';
import { addRecordsTool } from './records';
import { libraryDocsTool } from './library-docs';
import { findImageTool } from './find-image';
import { LocalWorkspace } from './local-workspace';
import { isGitRepo, loadProjectInstructions } from './project';
import { createProjectTool } from './scaffold';
import { detectShell, processTool, ProcessRegistry, runCommandTool, type ShellInfo } from './shell';
import { makeZipTool } from './zip';

export { LocalWorkspace } from './local-workspace';
export { detectShell, execShell, killTree, portBusy, ProcessRegistry, runCommandTool, processTool, type ExecResult, type ShellInfo } from './shell';
export { createProjectTool, landingPlan, type ProjectKind } from './scaffold';
export { addDesignTool, bareWebApp, type BareApp } from './design-tool';
export { addMotionTool } from './motion-tool';
export { applyLookTool } from './look-tool';
export { addShopDeskTool, deskSettings, wantsShopDesk, type DeskSettings } from './shop-desk';
export { checkZip, gb, makeZipTool, planZip, zipCommandMistake, zipFolder, ZIP_LEAVE_OUT, type ZipPlan, type ZipResult } from './zip';
export { gitMistake, GITHUB_FILE_LIMIT, GITHUB_PUSH_LIMIT } from './git-guard';
export { devServers, expectedPort, knownServers, listeners, stopPid, type Listener, type ServerRecord } from './servers';
export { diagnose, diagnoseTool, parseBuild, parseTsc, typeCheck, type DiagnoseOptions, type Problem } from './diagnose';
export { bootCheck, bootCommand, crashOf, isServerPart, mountedLists, startHint, type ApiContract, type ApiContractResult } from './bootCheck';
export { securityScan } from './securityScan';
export { detectSite, hostsFor, HOSTS, lastPublished, preparePublish, publish, type Host, type Plan, type Site } from './hosting';
export { missingIds, pageIdNote } from './pageIds';
export { addResource, addResourceTool, madeScriptIn, pluralOf, resourceProblems, type FieldSpec, type ResourceArgs } from './resource';
export { addRecords, addRecordsTool, recordsProblems, RECORDS_TS, type RecordField, type RecordsArgs } from './records';
export { ShadowCheckpoints, type Checkpoint } from './checkpoints';
export { fetchUrlTool, focusOn, htmlToText, pageFacts, readPage, webFetchTool, type FetchPolicy, type PageRead, type PageRenderer, type PdfReader } from './fetch-url';
export { parseSearchResults, searchWeb, webSearchTool, type SearchHit } from './web-search';
export { libraryDocsTool } from './library-docs';
export { creditLine, findImageTool, stockPhotos, useImageSearch, type ImageCandidate, type ImageSearch } from './find-image';
export { formatRepoMap, importedNames, keyFiles, repoMap } from './repo-map';
export { environmentTool, inspectEnvironment, TOOLCHAINS, type CommandRunner, type ToolchainCheck } from './environment';
export {
  loadConfig,
  saveConfig,
  configDir,
  configPath,
  buildRouter,
  resolveKey,
  usableProviders,
  presetsWithCustom,
  type AgenticConfig,
  type CustomProvider,
} from './config';
export { loadProjectInstructions, isGitRepo, INSTRUCTION_FILES, INIT_PROMPT } from './project';
export { saveSession, loadSession, listSessions, newSessionId, sessionTitle, type SessionData } from './sessions';

export interface LocalAgentOptions {
  cwd: string;
  config: AgenticConfig;
  /** Overrides config.model ("provider:model"). Ignored when `router` is given. */
  model?: string;
  /** A ready-made model chain (e.g. built from keys an editor stores itself) instead of one built from config. */
  router?: ModelRouter;
  mode?: PermissionMode;
  approve?: AgentOptions['approve'];
  messages?: Message[];
  todos?: Todo[];
  maxSteps?: number;
  /** Name the agent goes by in its system prompt. */
  agentName?: string;
  /** Extra system-prompt guidance from the host app. */
  extraInstructions?: string;
  /** Checked before the agent ends a turn; see AgentOptions.reviewCompletion. */
  reviewCompletion?: AgentOptions['reviewCompletion'];
  /** Ticks the plan's last items when the work shows them done; see AgentOptions.settlePlan. */
  settlePlan?: AgentOptions['settlePlan'];
  /** Tools the host app adds to the built-in ones. */
  extraTools?: Tool[];
  /** The host's API check, which diagnose runs against the server it starts. */
  apiContract?: ApiContract;
  /** See AgentOptions.afterEdit. */
  afterEdit?: AgentOptions['afterEdit'];
  /** See AgentOptions.guardWrite. */
  guardWrite?: AgentOptions['guardWrite'];
  /** See AgentOptions.guardCommand. */
  guardCommand?: AgentOptions['guardCommand'];
  /** See AgentOptions.guardRead. */
  guardRead?: AgentOptions['guardRead'];
  /** See AgentOptions.carefulEdits. */
  carefulEdits?: AgentOptions['carefulEdits'];
  /** See AgentOptions.request. */
  request?: AgentOptions['request'];
  /** See AgentOptions.said. */
  said?: AgentOptions['said'];
}

export interface LocalAgent {
  agent: Agent;
  workspace: LocalWorkspace;
  shell: ShellInfo;
  processes: ProcessRegistry;
  /** Local search index over the project, shared with the search_code tool. */
  codeIndex: CodeIndex;
  instructionsFile?: string;
  warnings: string[];
}

/** Everything the CLI needs: workspace, tools, model chain, system prompt. */
export async function createLocalAgent(opts: LocalAgentOptions): Promise<LocalAgent> {
  const workspace = new LocalWorkspace(opts.cwd);
  const shell = detectShell(opts.config.shell);
  const processes = new ProcessRegistry();
  const codeIndex = new CodeIndex(workspace);
  const { router, warnings } = opts.router ? { router: opts.router, warnings: [] } : buildRouter(opts.config, opts.model);
  const instructions = await loadProjectInstructions(workspace.root);

  const systemPrompt = buildLocalSystemPrompt({
    cwd: workspace.root,
    platform: process.platform,
    shell: shell.label,
    isGitRepo: isGitRepo(workspace.root),
    date: new Date().toISOString().slice(0, 10),
    projectInstructions: instructions?.content,
    agentName: opts.agentName,
    extraInstructions: opts.extraInstructions,
  });

  // A tool the host passes replaces the built-in one of the same name (fetch_url that can use the host's browser).
  const extra = opts.extraTools ?? [];
  const agent = new Agent({
    router,
    workspace,
    tools: [
      ...[
        ...fileTools(),
        searchCodeTool(codeIndex),
        runCommandTool(shell, processes),
        diagnoseTool(shell, { contract: opts.apiContract }),
        createProjectTool(shell),
        addResourceTool,
        addRecordsTool,
        addDesignTool,
        addMotionTool,
        applyLookTool,
        addShopDeskTool,
        processTool(processes),
        makeZipTool(),
        fetchUrlTool,
        libraryDocsTool,
        findImageTool,
        environmentTool,
      ].filter((tool) => !extra.some((own) => own.name === tool.name)),
      ...extra,
    ],
    systemPrompt,
    permissions: new PermissionPolicy(opts.mode ?? opts.config.mode ?? 'ask'),
    approve: opts.approve,
    maxSteps: opts.maxSteps,
    maxContextTokens: opts.config.maxContextTokens,
    messages: opts.messages,
    todos: opts.todos,
    reviewCompletion: opts.reviewCompletion,
    settlePlan: opts.settlePlan,
    afterEdit: opts.afterEdit,
    guardWrite: opts.guardWrite,
    guardCommand: opts.guardCommand,
    guardRead: opts.guardRead,
    carefulEdits: opts.carefulEdits,
    request: opts.request,
    said: opts.said,
  });
  return { agent, workspace, shell, processes, codeIndex, instructionsFile: instructions?.file, warnings };
}
