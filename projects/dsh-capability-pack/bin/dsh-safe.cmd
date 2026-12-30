@echo off
rem DSH 安全启动：检测到安全模式标记时设置 DSH_SAFE_MODE=1，
rem 让 capability-pack（以及任何引用该环境变量的可选插件）整行跳过，
rem 保证界面一定能起来。标记由 tools/doctor.mjs safe-mode on 或连续崩溃自动写入。
setlocal EnableExtensions

set "STATE=%USERPROFILE%\.dsh\state\capability-pack"
set "EXE=%~1"
if "%EXE%"=="" set "EXE=%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"

if exist "%STATE%\safe-mode.flag" (
  set "DSH_SAFE_MODE=1"
  echo [dsh-safe] 安全模式已开启，第三方插件将被跳过。
  echo [dsh-safe] 恢复：node tools\doctor.mjs safe-mode off
) else (
  echo [dsh-safe] 正常模式启动。
)

if not exist "%EXE%" (
  echo [dsh-safe] 找不到 DSH：%EXE%
  echo [dsh-safe] 用法：dsh-safe.cmd "完整路径\DeepSeek Harness.exe"
  exit /b 1
)

start "" "%EXE%"
