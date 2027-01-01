# Downloads

This is an older file, kept for the record. **Install the newest version from [the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=PrateekKoratala.freeagentcoder) or [Open VSX](https://open-vsx.org/extension/PrateekKoratala/freeagentcoder)**: it also updates itself.

| File | Version | SHA-256 |
| --- | --- | --- |
| [freeagentcoder-0.4.0.vsix](freeagentcoder-0.4.0.vsix) | 0.4.0 | `1a452c6bd1852bcc30ed437279931da0d31cb968e670306eaab71e55f0edfc7d` |

## Install from the file

1. Download the `.vsix` file.
2. In VS Code, open the Command Palette (`Ctrl+Shift+P`) and run **Extensions: Install from VSIX…**
3. Pick the file.

Installing from the Marketplace instead gets you automatic updates.

## Check the file

PowerShell:

```powershell
Get-FileHash freeagentcoder-0.4.0.vsix -Algorithm SHA256
```

macOS or Linux:

```bash
shasum -a 256 freeagentcoder-0.4.0.vsix
```

The result should match the SHA-256 above.
