import * as vscode from 'vscode';
import { Controller } from './controller';
import { ASK_COMMAND, FIX_COMMAND, FixProvider, fixRequest, selectionReference } from './editorActions';
import { openFyxBar, FYX_BAR_COMMAND } from './fyx/bar';
import { FYX_STORE_URL, GET_FYX_COMMAND, getFyx } from './fyx/offer';
import { startGuard } from './guard/guard';
import { sendAsk, watchInbox } from './fyx/inbox';
import { keysConsent, linkKey, PENDING_ASK, pendingFor, readAsk, readShareKeys, sameFolder, takeShot, writeSharedKeys, type PendingAsk } from './fyx/desktop';
import { readHandoff } from './handoff/task';
import { noteInstall } from './updates';
import { ChatViewProvider } from './webview/chatView';
import { openTour, openTourOnce, TOUR_COMMAND } from './welcome/tour';

/** The person let Fyx on the desktop use their keys: kept up to date each time VS Code starts. */
const FYX_KEYS = 'freeagentcoder.fyxKeys';

export function activate(context: vscode.ExtensionContext): void {
    // The silent guard first: browsers left behind stopped, VS Code's own sounds said once, and this start written down,
    // so a start that fails three times in ten minutes comes back as a safe one (guard/guard.ts).
    const guard = startGuard(context);
    try {
        startUp(context);
    } catch (error) {
        guard.failed(error);
        throw error;
    }
    guard.done();
}

function startUp(context: vscode.ExtensionContext): void {
    // "Add Fyx to my desktop" is in the command list only once Fyx has a store page.
    void vscode.commands.executeCommand('setContext', 'freeagentcoder.fyxOut', !!FYX_STORE_URL);
    // Read before the controller records this version as seen.
    const install = noteInstall(context);
    const controller = new Controller(context);
    const view = new ChatViewProvider(context.extensionUri, controller);

    // A request from Fyx on the desktop: sent like a typed one when its link carried the companion's secret, with the
    // screen grab it names attached; otherwise put in the box for the person to send. While a task runs, a trusted
    // request waits for it to finish and then starts, so the picture is not lost.
    const askFromDesktop = async (text: string, trusted: boolean, shot?: string): Promise<void> => {
        if (!trusted) {
            await view.show({ type: 'focusInput', prefill: text, note: 'From Fyx on your desktop. Check it, then send.' });
            return;
        }
        if (controller.busy) {
            void vscode.window.showInformationMessage('FreeAgentCoder: a request from Fyx will start as soon as the current task finishes.');
            const started = Date.now();
            while (controller.busy && Date.now() - started < 30 * 60 * 1000) {
                await new Promise((resolve) => setTimeout(resolve, 2000));
            }
        }
        const picture = shot ? await takeShot(shot) : undefined;
        await view.show({ type: 'focusInput' });
        await controller.handle({ type: 'send', text, attachments: picture ? [picture] : [] });
    };

    const shareKeys = async (secret: string): Promise<void> => {
        // The person's keys leave VS Code's secret storage only with their OK, asked here, where the keys live.
        const keys = await controller.keysForFyx();
        if (!keys.length) {
            void vscode.window.showInformationMessage('FreeAgentCoder: there is no Groq or Gemini key to share with Fyx yet. Add one in Settings → API Keys.');
            return;
        }
        const count = (provider: string) => keys.filter((k) => k.provider === provider).length;
        const allow = await vscode.window.showInformationMessage(
            `Let Fyx on this computer use your ${[count('groq') && `${count('groq')} Groq`, count('gemini') && `${count('gemini')} Gemini`].filter(Boolean).join(' and ')} key${keys.length === 1 ? '' : 's'}?`,
            { modal: true, detail: 'Fyx uses them for voice and to understand what you ask. They are kept encrypted in your user folder, readable only by FreeAgentCoder and Fyx, and stay up to date when you change keys here.' },
            'Allow',
        );
        if (allow === 'Allow') {
            await writeSharedKeys(keys, secret, Date.now());
            await context.globalState.update(FYX_KEYS, keysConsent(secret));
            void vscode.window.showInformationMessage(`FreeAgentCoder: Fyx can use your keys now (${keys.length}).`);
        }
    };

    // Fyx's shortcut while VS Code is in front and typing is on: VS Code's own box, so VS Code keeps the focus and nothing on
    // the desktop takes the keyboard. What is typed goes to Fyx, which answers in its bar as if it had been typed there.
    const askForFyx = async (): Promise<void> => {
        const text = (
            await vscode.window.showInputBox({
                title: 'Ask Fyx',
                placeHolder: 'A to-do, your day, your mail, or a task for the agent…',
                prompt: 'Enter to send, Esc to close. Fyx answers in its bar.',
            })
        )?.trim();
        const secret = text ? await linkKey() : undefined;
        if (text && secret) {
            await sendAsk(text, controller.liveWindow, secret);
        }
    };

    context.subscriptions.push(
        controller,
        // Fyx on the desktop answering this window's agent, without bringing VS Code to the front.
        watchInbox(
            controller.liveWindow,
            (command) => {
                const { action } = command;
                if (action === 'queue') {
                    void askFromDesktop(command.text, true, command.id || undefined);
                } else if (action === 'focus') {
                    void view.show({ type: 'focusInput' });
                } else if (action === 'ask') {
                    void askForFyx();
                } else if (action === 'get-fyx') {
                    void vscode.commands.executeCommand(GET_FYX_COMMAND);
                } else if (action === 'share-keys') {
                    void linkKey().then((secret) => {
                        if (secret) {
                            void shareKeys(secret);
                        }
                    });
                } else {
                    controller.fromDesktop({ action, id: command.id });
                }
            },
            undefined,
            () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
        ),
        vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, view, {
            webviewOptions: { retainContextWhenHidden: true },
        }),
        vscode.window.registerWebviewViewProvider(ChatViewProvider.leftViewType, view, {
            webviewOptions: { retainContextWhenHidden: true },
        }),
        // Brings back the chat tab that was open when VS Code closed.
        vscode.window.registerWebviewPanelSerializer(ChatViewProvider.panelType, view),
        vscode.commands.registerCommand('freeagentcoder.openInEditor', () => view.openInEditor()),
        vscode.commands.registerCommand('freeagentcoder.open', () => view.show({ type: 'focusInput' })),
        vscode.commands.registerCommand('freeagentcoder.exportChat', () => controller.handle({ type: 'exportChat' })),
        vscode.commands.registerCommand('freeagentcoder.reportProblem', () => controller.handle({ type: 'reportProblem' })),
        vscode.commands.registerCommand('freeagentcoder.newChat', async () => {
            await controller.handle({ type: 'newChat' });
            await view.show({ type: 'focusInput' });
        }),
        vscode.commands.registerCommand('freeagentcoder.manageKeys', () => view.show({ type: 'showSettings', section: 'keys' })),
        vscode.commands.registerCommand('freeagentcoder.showUsage', () => view.show({ type: 'showSettings', section: 'usage' })),
        vscode.commands.registerCommand('freeagentcoder.plans', () => view.show({ type: 'showSettings', section: 'plans' })),
        // The tour's "you stay in control" step: what it may do without asking first.
        vscode.commands.registerCommand('freeagentcoder.permissions', () => view.show({ type: 'showSettings', section: 'permissions' })),
        vscode.commands.registerCommand('freeagentcoder.stop', () => controller.handle({ type: 'stop' })),
        vscode.commands.registerCommand('freeagentcoder.restoreCheckpoint', () => controller.restoreCheckpoint()),
        vscode.commands.registerCommand('freeagentcoder.telemetry', () => controller.chooseTelemetry()),
        vscode.commands.registerCommand('freeagentcoder.crocs', () => controller.showCrocs()),
        vscode.commands.registerCommand('freeagentcoder.runLabTask', () => controller.runLabTask()),
        vscode.commands.registerCommand('freeagentcoder.testProject', async () => {
            await view.show({ type: 'focusInput' });
            await controller.handle({ type: 'testProject' });
        }),
        // vscode://PrateekKoratala.freeagentcoder/task?p=… from Project Brain, /ask?q=… from Fyx on the desktop.
        vscode.window.registerUriHandler({
            handleUri: async (uri) => {
                // /open from Fyx's card: just the chat, in front (anyone may ask for that much).
                if (uri.path === '/open') {
                    await view.show({ type: 'focusInput' });
                    return;
                }
                const secret = await linkKey();
                const share = readShareKeys(uri.path, uri.query, secret);
                if (share !== undefined) {
                    if (!share || !secret) {
                        void vscode.window.showErrorMessage('FreeAgentCoder: that request for your keys did not come from Fyx on this computer, so it was ignored.');
                        return;
                    }
                    await shareKeys(secret);
                    return;
                }
                const ask = readAsk(uri.path, uri.query, secret);
                if (ask) {
                    if (!ask.ok) {
                        void vscode.window.showErrorMessage(`FreeAgentCoder: ${ask.error}`);
                        return;
                    }
                    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
                    // For another project: open it in its own window, which takes the request when it starts.
                    if (ask.folder && !(root && sameFolder(ask.folder, root))) {
                        const pending: PendingAsk = { text: ask.text, folder: ask.folder, trusted: ask.trusted, ...(ask.shot ? { shot: ask.shot } : {}), at: Date.now() };
                        await context.globalState.update(PENDING_ASK, pending);
                        await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(ask.folder), { forceNewWindow: true });
                        return;
                    }
                    await askFromDesktop(ask.text, ask.trusted, ask.shot);
                    return;
                }
                const result = readHandoff(uri.path, uri.query, vscode.workspace.workspaceFolders?.[0]?.name);
                if (!result.ok) {
                    void vscode.window.showErrorMessage(`FreeAgentCoder: ${result.error}`);
                    return;
                }
                await view.show({ type: 'focusInput', prefill: result.task.brief, note: result.note });
            },
        }),
        vscode.languages.registerCodeActionsProvider({ scheme: 'file' }, new FixProvider(), { providedCodeActionKinds: FixProvider.kinds }),
        vscode.commands.registerCommand(FIX_COMMAND, async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
            const text = fixRequest(uri, diagnostic);
            if (!text) {
                void vscode.window.showInformationMessage('FreeAgentCoder: there is no error here to fix.');
                return;
            }
            // While a task runs, the request waits in the input instead of interrupting it.
            if (controller.busy) {
                await view.show({ type: 'focusInput', prefill: text, note: 'Send it when the current task finishes.' });
                return;
            }
            await view.show({ type: 'focusInput' });
            await controller.handle({ type: 'send', text });
        }),
        vscode.commands.registerCommand(ASK_COMMAND, () => view.show({ type: 'focusInput', prefill: selectionReference() })),
        vscode.commands.registerCommand(FYX_BAR_COMMAND, () =>
            openFyxBar(async (text) => {
                if (controller.busy) {
                    await view.show({ type: 'focusInput', prefill: text, note: 'Send it when the current task finishes.' });
                    return;
                }
                await view.show({ type: 'focusInput' });
                await controller.handle({ type: 'send', text });
            }, controller.recentPrompts()),
        ),
        vscode.commands.registerCommand(GET_FYX_COMMAND, () => getFyx(context)),
        vscode.commands.registerCommand(TOUR_COMMAND, () => openTour(context.extension.id)),
    );

    controller
        .init()
        .catch((error) => console.error('FreeAgentCoder: could not migrate saved keys', error))
        // This window was opened by Fyx for one of its requests: take it.
        .then(async () => {
            const secret = await linkKey();
            if (secret && context.globalState.get(FYX_KEYS) === keysConsent(secret)) {
                const keys = await controller.keysForFyx();
                await writeSharedKeys(keys, secret, Date.now()).catch(() => undefined);
            }
            const pending = pendingFor(context.globalState.get<PendingAsk>(PENDING_ASK), vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, Date.now());
            if (pending) {
                await context.globalState.update(PENDING_ASK, undefined);
                await askFromDesktop(pending.text, pending.trusted, pending.shot);
            }
        })
        // Only when the release check opened this window for one of its scenarios.
        .finally(() => void controller.runReleaseCheck().catch((error) => console.error('FreeAgentCoder: the release check failed', error)));

    // Always on screen, bottom right, like the other agents: one click opens the chat wherever it was last.
    const status = vscode.window.createStatusBarItem('freeagentcoder.status', vscode.StatusBarAlignment.Right, 100);
    status.name = 'FreeAgentCoder';
    // Our own mark (an icon font contributed in package.json), not the generic robot every other extension can use.
    status.text = '$(freeagentcoder-logo) FreeAgentCoder';
    status.tooltip = 'Open the FreeAgentCoder chat';
    status.command = 'freeagentcoder.open';
    status.show();
    context.subscriptions.push(status);

    // A new install (or a reinstall) opens the chat on the left, where its icon is, and says where to find it from now on,
    // so nobody is left wondering whether it installed. The 1-minute tour opens beside it the first time only.
    void install.then(async (kind) => {
        if (kind !== 'new') {
            return;
        }
        await vscode.commands.executeCommand(`${ChatViewProvider.leftViewType}.focus`).then(undefined, () => undefined);
        const toured = await openTourOnce(context.globalState, kind, context.extensionMode === vscode.ExtensionMode.Production, () => openTour(context.extension.id));
        // The tour's first step says where it lives: a toast saying the same at the same moment was one thing too many for
        // someone new (30 Nov, the owner: "clear, not a lot at once"). It is said only when the tour did not open.
        if (toured) {
            return;
        }
        const choice = await vscode.window.showInformationMessage(
            'FreeAgentCoder is installed. Find it any time on the left bar, with the button at the top right of any editor, or at the bottom right.',
            'Open the chat',
            'Open in a tab',
        );
        if (choice === 'Open the chat') {
            await vscode.commands.executeCommand(`${ChatViewProvider.leftViewType}.focus`);
        } else if (choice === 'Open in a tab') {
            view.openInEditor();
        }
    });
}

export function deactivate(): void {}
