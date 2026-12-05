; Inno Setup script for the git-score setup program on Windows. scripts/package.js runs it:
;   ISCC /DAppVersion=0.1.0 /DSourceDir=dist\work\win\git-score /DOutputDir=dist packaging\git-score.iss
;
; It installs for the current user only (in %LOCALAPPDATA%\Programs\git-score), so it needs no
; administrator password, and puts that folder on the user's PATH so `git-score` works in any new
; terminal. Uninstalling takes it off the PATH again.

#ifndef AppVersion
  #error Pass /DAppVersion=X.Y.Z /DSourceDir=... /DOutputDir=...
#endif

[Setup]
; Never change AppId: Windows uses it to recognise an installed git-score when upgrading.
AppId={{9C3E1B7A-58D4-4F2E-A6B1-2E7D4C0F9A63}
AppName=git-score
AppVersion={#AppVersion}
AppVerName=git-score {#AppVersion}
AppPublisher=git-score
AppPublisherURL=https://github.com/gmiddleton/git-score
DefaultDirName={autopf}\git-score
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ChangesEnvironment=yes
OutputDir={#OutputDir}
OutputBaseFilename=git-score-{#AppVersion}-windows-setup
UninstallDisplayName=git-score
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0

[Messages]
FinishedLabel=git-score is installed. Open a new terminal (PowerShell or Command Prompt) and run git-score --help to start.%n%nIt needs git. For --video it also needs ffmpeg (winget install ffmpeg) and Microsoft Edge or Google Chrome.

[InstallDelete]
; remove the previous version's files first, so nothing old is left mixed in with the new
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\node"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Code]
// Adds the install folder to (and removes it from) this user's PATH.
const
  EnvKey = 'Environment';

function OnPath(Paths, Dir: string): Integer;
begin
  Result := Pos(';' + Uppercase(Dir) + ';', ';' + Uppercase(Paths) + ';');
end;

procedure AddToPath(Dir: string);
var
  Paths: string;
begin
  if not RegQueryStringValue(HKCU, EnvKey, 'Path', Paths) then
    Paths := '';
  if OnPath(Paths, Dir) > 0 then
    exit;
  if (Paths <> '') and (Copy(Paths, Length(Paths), 1) <> ';') then
    Paths := Paths + ';';
  RegWriteExpandStringValue(HKCU, EnvKey, 'Path', Paths + Dir);
end;

procedure RemoveFromPath(Dir: string);
var
  Paths: string;
  P: Integer;
begin
  if not RegQueryStringValue(HKCU, EnvKey, 'Path', Paths) then
    exit;
  Paths := ';' + Paths + ';';
  P := Pos(';' + Uppercase(Dir) + ';', Uppercase(Paths));
  if P = 0 then
    exit;
  Delete(Paths, P, Length(Dir) + 1);           // takes out ";Dir", leaving the ';' after it
  Paths := Copy(Paths, 2, Length(Paths) - 2);  // and the ';' added at each end
  RegWriteExpandStringValue(HKCU, EnvKey, 'Path', Paths);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    AddToPath(ExpandConstant('{app}'));
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    RemoveFromPath(ExpandConstant('{app}'));
end;
