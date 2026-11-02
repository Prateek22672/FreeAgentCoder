; Removed with the app, so Windows does not try to start what is gone. The to-dos and settings stay for a new install.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Fyx"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Fyx"
    Delete "$PROFILE\.freeagentcoder\fyx-alive"
  ${endIf}
!macroend
