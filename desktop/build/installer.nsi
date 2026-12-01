; Installer for «وصلة» (Wasla) desktop app — compiled by scripts/make-installer.js
; Per-user install (no admin): %LOCALAPPDATA%\Programs\Wasla — 32-bit app, runs on Windows 7 SP1 / 8 / 10 / 11
; App data (invoices, customers, settings, uploaded prices & pictures) lives in %APPDATA%\AlNourInvoice and is never removed.
; Defined by the build script: VERSION, SRC_DIR, OUT_FILE, ICON

Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME   "Wasla"
!define APP_TITLE  "وصلة"
!define APP_EXE    "Wasla.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.wasla.app"
; Older installs under the previous name (removed when installing; their data folder is shared and kept)
!define OLD_DIR    "$LOCALAPPDATA\Programs\AlNour Invoice"
!define OLD_EXE    "AlNour Invoice.exe"
!define OLD_TITLE  "النور لمواد البناء"
!define OLD_KEY    "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.alnour.invoice"

Name "${APP_TITLE}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ManifestDPIAware true
BrandingText "${APP_TITLE} — ${VERSION}"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "تشغيل البرنامج الآن"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ARABIC} "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=${LANG_ARABIC} "FileDescription" "${APP_TITLE} — Setup"
VIAddVersionKey /LANG=${LANG_ARABIC} "CompanyName" "Wasla"
VIAddVersionKey /LANG=${LANG_ARABIC} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ARABIC} "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ARABIC} "LegalCopyright" "Wasla"

Function .onInit
  ; Always our own folder (ignores a /D= override) — the install step below replaces this folder completely
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_NAME}"
FunctionEnd

; The program must be closed so its files can be replaced
!macro EnsureClosed DIR EXE ID
  ${If} ${FileExists} "${DIR}\${EXE}"
    retry_${ID}:
    ClearErrors
    Delete "${DIR}\${EXE}"
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "البرنامج مفتوح حالياً. أغلقه ثم اضغط إعادة المحاولة." IDRETRY retry_${ID}
      Abort
    ${EndIf}
  ${EndIf}
!macroend

Section "Install"
  !insertmacro EnsureClosed "$INSTDIR" "${APP_EXE}" new
  !insertmacro EnsureClosed "${OLD_DIR}" "${OLD_EXE}" old
  SetOutPath "$TEMP"
  ; Remove the previous «النور لمواد البناء» install (program files + shortcuts + uninstall entry)
  RMDir /r "${OLD_DIR}"
  Delete "$DESKTOP\${OLD_TITLE}.lnk"
  Delete "$SMPROGRAMS\${OLD_TITLE}.lnk"
  DeleteRegKey HKCU "${OLD_KEY}"
  ; Replace the whole program folder (no leftovers from an older version; data is in %APPDATA%)
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${SRC_DIR}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${APP_TITLE}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP_TITLE}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_TITLE} (${APP_NAME})"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Wasla"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${APP_TITLE}.lnk"
  Delete "$SMPROGRAMS\${APP_TITLE}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  ; %APPDATA%\AlNourInvoice (the shop's data) and %LOCALAPPDATA%\Wasla (trial start) are intentionally kept
SectionEnd
