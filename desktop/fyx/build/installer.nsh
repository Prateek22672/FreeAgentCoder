; A running Fyx is closed by the installer itself, with its helpers, before it installs: the usual check asks Fyx to close,
; and Fyx (which stays in the tray) did not, so the installer sat on "Fyx cannot be closed, close it manually" and an update
; or a reinstall never finished (the owner, 29 Nov). The to-dos and settings are files apart from the app and stay.
!macro customCheckAppRunning
  nsExec::Exec 'taskkill /F /T /IM Fyx.exe'
  Sleep 1000
!macroend

; Removed with the app, so Windows does not try to start what is gone. The to-dos and settings stay for a new install.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Fyx"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Fyx"
    Delete "$PROFILE\.freeagentcoder\fyx-alive"
  ${endIf}
!macroend
