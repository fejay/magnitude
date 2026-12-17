; Per-user installation and current-format replacement under the application lease.
Unicode true
RequestExecutionLevel user
Name "ModelDock"
OutFile "Magnitude-setup.exe"
Icon "Magnitude.ico"
UninstallIcon "Magnitude.ico"
InstallDir "$LOCALAPPDATA\Programs\ModelDock"
SetCompressor zlib
!include "MUI2.nsh"
!include "LogicLib.nsh"
Var Stage
Var PreviousVersion
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ModelDockDesktop"
!define PROTOCOLKEY "Software\Classes\magnitude"
!macro Lease
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=MagnitudeInstallGuard.dll "MagnitudeInstallGuard.dll"
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::HoldOwnership() i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Close ModelDock using Quit from its tray menu, then run setup again. Installation access could not be acquired (code $0)." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend
Function .onInit
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\ModelDock"
  !insertmacro Lease
  StrCpy $PreviousVersion ""
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::ReadInstallationVersion(w "$INSTDIR", w "${REGKEY}", w .r8, i 1024) i .r0'
  ${If} $0 == 0
    StrCpy $PreviousVersion $8
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::FlushInstallationRegistration(w "${REGKEY}") i .r0'
    ${If} $0 != 0
      SetErrorLevel 1
      Abort "The application registration could not be saved. Existing files were preserved. Run setup again."
    ${EndIf}
  ${ElseIf} $0 != 2
    MessageBox MB_OK|MB_ICONSTOP "The existing application registration could not be verified (code $0). It was preserved." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RecoverReplacement(w "$INSTDIR", w "$PreviousVersion") i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "An interrupted installation could not be recovered (code $0). Its files were preserved. Close applications using those files and run setup again." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  ${If} $PreviousVersion != ""
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::ValidateOwnedInstallation(w "$INSTDIR", w "$PreviousVersion") i .r0'
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONSTOP "The installed files could not be verified (code $0). Setup preserved them. Remove the existing installation before installing this version." /SD IDOK
      SetErrorLevel 1
      Abort
    ${EndIf}
    Return
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RequireUnusedRegistration(w "$SMPROGRAMS\ModelDock.lnk", w "${REGKEY}") i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "An existing shortcut or application registration could not be safely replaced (code $0). It was preserved." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::PrepareInstallationDirectory(w "$INSTDIR") i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Setup requires an empty, accessible installation path (code $0). Existing files were preserved. If an earlier removal was interrupted, run $INSTDIR\Uninstall ModelDock.exe to finish it." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
FunctionEnd
Function CleanupStage
  StrCmp $Stage "" done
  SetOutPath "$PLUGINSDIR"
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::CleanupStage() i .r0'
  ${If} $0 == 0
    StrCpy $Stage ""
  ${Else}
    DetailPrint "Temporary extraction could not be removed (code $0). Close files and run setup again."
  ${EndIf}
done:
FunctionEnd
Function .onInstFailed
  Call CleanupStage
FunctionEnd
Section "ModelDock"
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::CreateStage(w .r9, i 1024) i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "Could not create a private installation stage."
  ${EndIf}
  StrCpy $Stage $9
  StrCpy $3 0
  ClearErrors
  SetOutPath "$Stage"
  IfErrors stageFailed
  SetOverwrite try
@PAYLOAD_FILES@
  IfErrors stageFailed
  SetOutPath "$Stage\resources"
  File /oname=installation-files.txt "installation-files.txt"
  IfErrors stageFailed
  WriteUninstaller "$Stage\Uninstall ModelDock.exe"
  IfErrors stageFailed
  SetOutPath "$PLUGINSDIR"
  ${If} $PreviousVersion != ""
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::BeginReplacement(w "$INSTDIR", w "$PreviousVersion", w "${MAGNITUDE_VERSION}") i .r0'
    ${If} $0 != 0
      StrCpy $3 $0
      Goto stageFailed
    ${EndIf}
    ClearErrors
    WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${MAGNITUDE_VERSION}"
    IfErrors replacementRegistrationFailed
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::FlushInstallationRegistration(w "${REGKEY}") i .r0'
    ${If} $0 != 0
      SetErrorLevel 1
      Abort "The update registration could not be saved. Installation files were retained for recovery. Run setup again."
    ${EndIf}
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::FinishReplacement(w "$PreviousVersion") i .r0'
    ${If} $0 != 0
      DetailPrint "The update is installed. Previous files were retained because cleanup could not complete (code $0). Setup will retry cleanup next time."
      StrCpy $Stage ""
    ${Else}
      Call CleanupStage
    ${EndIf}
    Goto installed
  ${EndIf}
  ; A scanner holding a freshly written file open blocks renaming the extracted tree with a
  ; sharing violation, so transient codes are retried before the installation is reported failed.
  StrCpy $1 0
renamePayload:
  System::Call 'kernel32::MoveFileExW(w "$Stage", w "$INSTDIR", i 0) i .r2'
  ${If} $2 != 0
    Goto payloadRenamed
  ${EndIf}
  System::Call 'kernel32::GetLastError() i .r3'
  IntOp $1 $1 + 1
  ${If} $1 >= 20
    Goto stageFailed
  ${EndIf}
  ${If} $3 == 5
  ${OrIf} $3 == 32
  ${OrIf} $3 == 33
    Sleep 500
    Goto renamePayload
  ${EndIf}
  Goto stageFailed
payloadRenamed:
  ; Only the empty stage container remains; remove it so a fresh install leaves nothing behind.
  Call CleanupStage
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors registrationFailed
  SetOutPath "$PLUGINSDIR"
  ClearErrors
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "ModelDock"
  IfErrors registrationFailed
  ClearErrors
  WriteRegStr HKCU "${REGKEY}" "Publisher" "${MAGNITUDE_PUBLISHER}"
  IfErrors registrationFailed
  ClearErrors
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${MAGNITUDE_VERSION}"
  IfErrors registrationFailed
  ClearErrors
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  IfErrors registrationFailed
  ClearErrors
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '$\"$INSTDIR\Uninstall ModelDock.exe$\"'
  IfErrors registrationFailed
  ClearErrors
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  IfErrors registrationFailed
  ClearErrors
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  IfErrors registrationFailed
  Goto installed
replacementRegistrationFailed:
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RollbackReplacement() i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "The update could not finish or restore the old installation. Files were retained for recovery. Run setup again."
  ${EndIf}
  Call CleanupStage
  SetErrorLevel 1
  Abort "The update could not be registered. The previous installation was restored."
registrationFailed:
  SetOutPath "$PLUGINSDIR"
  SetErrorLevel 1
  Abort "Application registration is incomplete. Run $INSTDIR\Uninstall ModelDock.exe before reinstalling."
stageFailed:
  Call CleanupStage
  SetErrorLevel 1
  ${If} $3 == 0
    Abort "Setup could not complete. Installation files were retained for recovery. Close applications using them and run setup again."
  ${EndIf}
  Abort "Setup could not complete (code $3). Installation files were retained for recovery. Close applications using them and run setup again."
installed:
  ; Fresh installs and updates both reach this label, so both shortcuts are ensured once for either path,
  ; and the earlier display name is retired instead of left beside the current one.
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors registrationFailed
  Delete "$SMPROGRAMS\Magnitude.lnk"
  Delete "$DESKTOP\Magnitude.lnk"
  ClearErrors
  CreateShortcut "$SMPROGRAMS\ModelDock.lnk" "$INSTDIR\ModelDock.exe"
  IfErrors registrationFailed
  CreateShortcut "$DESKTOP\ModelDock.lnk" "$INSTDIR\ModelDock.exe"
  IfErrors registrationFailed
  ; Earlier versions registered magnitude:// links; remove that registration while it still names this installation.
  ReadRegStr $9 HKCU "${PROTOCOLKEY}\shell\open\command" ""
  ${If} $9 == '"$INSTDIR\ModelDock.exe" "%1"'
    DeleteRegKey HKCU "${PROTOCOLKEY}"
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::InstallCliLauncher(w "$INSTDIR\resources\magnitude-launcher.exe", w "$LOCALAPPDATA\Programs\ModelDock CLI") i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "ModelDock is installed, but its command could not be published (code $0). Run setup again to repair it."
  ${EndIf}
  ReadRegStr $9 HKCU "${REGKEY}" "OwnedCliPath"
  ${If} $9 == "$INSTDIR\resources"
    System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::ConfigureCliPath(w "$INSTDIR\resources", w "${REGKEY}", i 1) i .r0'
    ${If} $0 != 0
      SetErrorLevel 1
      Abort "The previous command registration could not be retired (code $0). Run setup again."
    ${EndIf}
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::ConfigureCliPath(w "$LOCALAPPDATA\Programs\ModelDock CLI", w "${REGKEY}", i 0) i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "ModelDock is installed, but its command could not be added to PATH (code $0). Run setup again to repair command registration."
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RemovePreviousCliCommands(w "$LOCALAPPDATA\Programs\ModelDock CLI", w "$INSTDIR\resources", w .r8, i 1024) i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "ModelDock is installed, but setup could not replace a previous command: $8 (code $0). Close programs using it and run setup again."
  ${EndIf}
  DetailPrint "The magnitude command is available in new terminals."
SectionEnd
Function un.onInit
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\ModelDock"
  !insertmacro Lease
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::AcquireRemovalExecutable(w "$INSTDIR\Uninstall ModelDock.exe") i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "The installed uninstaller does not match this copy or is in use (code $0). Close applications using these files and retry. Application files were preserved." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
FunctionEnd
Section "Uninstall"
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RetirePreviousForRemoval() i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Previous application files could not be retired (code $0). Close applications using them and run this uninstaller again. The current installation was preserved." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RemoveCliLauncher(w "$LOCALAPPDATA\Programs\ModelDock CLI") i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "Close ModelDock commands and retry uninstall (code $0). Application files were preserved."
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::ConfigureCliPath(w "$LOCALAPPDATA\Programs\ModelDock CLI", w "${REGKEY}", i 1) i .r0'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "Command registration could not be removed (code $0). Application files were preserved."
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RemoveOwnedStartup(w "$INSTDIR\ModelDock.exe") i .r0'
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Startup registration could not be removed (code $0). Application files were preserved." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
@REMOVE_FILES@
@REMOVE_DIRECTORIES@
  ClearErrors
  Delete "$SMPROGRAMS\ModelDock.lnk"
  IfErrors removalFailed
  Delete "$DESKTOP\ModelDock.lnk"
  IfErrors removalFailed
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RemoveRegistration(w "${REGKEY}") i .r0'
  ${If} $0 != 0
    Goto removalFailed
  ${EndIf}
  System::Call '$PLUGINSDIR\MagnitudeInstallGuard.dll::RemoveRemovalExecutable() i .r0'
  ${If} $0 != 0
    Goto removalFailed
  ${EndIf}
  Goto removed
removalFailed:
  SetErrorLevel 1
  Abort "Removal is incomplete. Close applications using these files and run this uninstaller again."
removed:
SectionEnd
