import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';

/** How far a download has got, for a progress the person can see (Fyx's island). */
export type DownloadProgress = (got: number, total: number) => void;

/**
 * A file from the web into `target`, with VS Code's progress (megabytes so far) and a Cancel: written beside it first and
 * moved into place only when whole, so a broken download never runs. True when it is there.
 */
export async function downloadTo(url: string, target: string, title: string, onProgress?: DownloadProgress): Promise<boolean> {
    if (!/^https:\/\//i.test(url)) {
        return false;
    }
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, cancel) => {
        const controller = new AbortController();
        cancel.onCancellationRequested(() => controller.abort());
        try {
            const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
            if (!response.ok || !response.body) {
                return false;
            }
            const total = Number(response.headers.get('content-length')) || 0;
            await fs.promises.mkdir(path.dirname(target), { recursive: true });
            const partial = `${target}.part`;
            const out = fs.createWriteStream(partial);
            let got = 0;
            let shown = 0;
            const reader = response.body.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) {
                    break;
                }
                got += value.length;
                out.write(Buffer.from(value));
                onProgress?.(got, total);
                const percent = total ? Math.floor((got / total) * 100) : 0;
                if (percent > shown) {
                    progress.report({ increment: percent - shown, message: `${Math.round(got / 1_048_576)} MB` });
                    shown = percent;
                }
            }
            await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
            await fs.promises.rm(target, { force: true });
            await fs.promises.rename(partial, target);
            return true;
        } catch {
            return false;
        }
    });
}
