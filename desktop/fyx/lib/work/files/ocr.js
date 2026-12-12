'use strict';

/**
 * Reading text from a picture or a scanned PDF with Windows' own engines (no package, nothing leaves the computer):
 * Windows.Data.Pdf draws a page, Windows.Media.Ocr reads it. Runs as one short PowerShell script through ctx.run.
 *
 * PowerShell 5.1 notes (both bit us): WinRT streams can come back as a bare System.__ComObject, so their members are
 * called through the interface type by reflection; and no variable is ever called $input (it is reserved and hangs).
 * The file path reaches the script only as base64 JSON, so nothing in a file name can become script text.
 */

const { powershell, psData, lastJson } = require('./common');

const SCRIPT = (request) => `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$req = ${psData(request)}
$result = [ordered]@{ ok = $false; pages = @(); pageCount = 0; error = '' }
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
    $asTaskOp = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
    $asTaskAction = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
    function Await($op, $type) {
        $task = $asTaskOp.MakeGenericMethod($type).Invoke($null, @($op))
        if (-not $task.Wait(25000)) { throw 'Windows took too long' }
        $task.Result
    }
    function AwaitAction($op) {
        $task = $asTaskAction.Invoke($null, @($op))
        if (-not $task.Wait(25000)) { throw 'Windows took too long' }
    }
    [void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
    [void][Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
    [void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
    [void][Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if ($null -eq $engine) { throw 'Windows has no text-reading language installed' }
    $rasType = [Windows.Storage.Streams.IRandomAccessStream]
    function Read-Stream($stream) {
        [void]$rasType.GetMethod('Seek').Invoke($stream, @([uint64]0))
        $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
        $w = [double]$decoder.PixelWidth
        $h = [double]$decoder.PixelHeight
        $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
        if ($w -gt $max -or $h -gt $max) {
            $k = [Math]::Min($max / $w, $max / $h)
            $transform.ScaledWidth = [uint32]([Math]::Floor($w * $k))
            $transform.ScaledHeight = [uint32]([Math]::Floor($h * $k))
        }
        $bitmap = Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $transform, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $ocr = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $lines = @()
        foreach ($line in $ocr.Lines) { $lines += [string]$line.Text }
        return ($lines -join [char]10)
    }
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync([string]$req.path)) ([Windows.Storage.StorageFile])
    if ($req.kind -eq 'pdf') {
        $doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
        $result.pageCount = [int]$doc.PageCount
        $count = [Math]::Min([int]$doc.PageCount, [int]$req.maxPages)
        for ($i = 0; $i -lt $count; $i++) {
            $page = $doc.GetPage([uint32]$i)
            $memory = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
            $options = New-Object Windows.Data.Pdf.PdfPageRenderOptions
            $wide = [double]$page.Size.Width
            if ($wide -le 0) { $wide = 612 }
            # About 200 dpi for a letter-size page, which the engine reads best; never past its limit.
            $options.DestinationWidth = [uint32]([Math]::Min(2400, [Math]::Max(1200, $wide * 2.8)))
            AwaitAction ($page.RenderToStreamAsync($memory, $options))
            $result.pages += (Read-Stream $memory)
            $page.Dispose()
        }
    } else {
        $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $result.pageCount = 1
        $result.pages += (Read-Stream $stream)
    }
    $result.ok = $true
} catch {
    $result.error = [string]$_.Exception.GetBaseException().Message
}
$result | ConvertTo-Json -Compress -Depth 4
`;

/**
 * Text read off a picture or a PDF's pages by Windows. Resolves { ok, text, pages: string[], pageCount, error }.
 * @param {string} file absolute path
 * @param {object} ctx with run()
 * @param {{ kind?: 'pdf'|'image', maxPages?: number, timeoutMs?: number }} options
 */
async function ocrFile(file, ctx, { kind = 'image', maxPages = 3, timeoutMs = 90000 } = {}) {
    const r = await powershell(ctx, SCRIPT({ path: file, kind, maxPages }), { timeoutMs });
    const json = lastJson(r.stdout);
    if (!json) {
        return { ok: false, text: '', pages: [], pageCount: 0, error: (r.stderr || 'Windows could not read it').trim().slice(0, 300) };
    }
    const pages = (Array.isArray(json.pages) ? json.pages : json.pages ? [json.pages] : []).map((p) => String(p || ''));
    return { ok: !!json.ok, text: pages.join('\n\n').trim(), pages, pageCount: json.pageCount || pages.length, error: json.error || '' };
}

module.exports = { ocrFile, _script: SCRIPT };
