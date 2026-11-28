$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$targetBat = Join-Path $root "start-jira.bat"
$desktop = [Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktop "Jira Controller.lnk"

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $targetBat
$shortcut.WorkingDirectory = "$root"
$shortcut.WindowStyle = 7
$shortcut.Description = "Jira Controller - Offline Ticket Vault, Diff & Safe MCP Bridge"
$shortcut.Save()

Write-Output "Created Desktop shortcut: $shortcutPath"
