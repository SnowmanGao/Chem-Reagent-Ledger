@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title ReagentLedger
pushd "%~dp0" || exit /b 1
if not exist "src\index.html" (
  echo 请先解压整个 ReagentLedger 文件夹，再双击 启动程序.bat。
  goto failed
)

set "HOST=127.0.0.1"
set "PORT=8238"
set "URL=http://%HOST%:%PORT%/"
rem Reuse the server installed by earlier versions.
set "CACHE=%LOCALAPPDATA%\ChemLog\live-server"
set "FLAGS="
if /i "%~1"=="--no-browser" set "FLAGS=--no-browser"

where.exe node.exe >nul 2>&1 || goto needNode
rem Keep the same browser origin, since inventory is stored there.
node.exe -e "const req=require('http').get(process.env.URL,res=>{let s='';res.setEncoding('utf8');res.on('data',v=>s+=v);res.on('end',()=>process.exit(res.statusCode===200&&s.includes('<title>ReagentLedger')?0:2));res.on('error',()=>process.exit(2))});req.on('error',e=>process.exit(e.code==='ECONNREFUSED'?1:2));setTimeout(()=>process.exit(2),2500)"
if errorlevel 2 goto busy
if errorlevel 1 goto findServer
echo ReagentLedger 已在运行 %URL%
if not defined FLAGS start "" "%URL%"
goto done

:findServer
set "SERVER=node_modules\.bin\live-server.cmd"
if exist "%SERVER%" goto serve
set "SERVER=live-server.cmd"
where.exe live-server.cmd >nul 2>&1 && goto serve
set "SERVER=%CACHE%\node_modules\.bin\live-server.cmd"
if exist "%SERVER%" goto serve
where.exe npm.cmd >nul 2>&1 || goto needNode
echo 首次启动，正在为当前用户安装 live-server，请稍候...
call npm.cmd install --prefix "%CACHE%" --no-save --no-package-lock --no-fund --no-audit --ignore-scripts live-server@1.2.2
if errorlevel 1 goto installFailed
if not exist "%SERVER%" goto installFailed

:serve
echo ReagentLedger %URL%
echo 请保留此窗口。关闭窗口或按 Ctrl+C 可停止服务。
call "%SERVER%" src --host=%HOST% --port=%PORT% %FLAGS%
if errorlevel 1 goto failed
:done
popd
exit /b 0

:needNode
echo 未找到 Node.js 或 npm。请从官方页面下载并安装 Node.js LTS。
echo https://nodejs.org/en/download
if not defined FLAGS start "" "https://nodejs.org/en/download"
echo 安装完成后，请重新双击 启动程序.bat。
goto failed
:busy
echo 端口 %PORT% 已被其他程序占用或无法访问。请释放该端口后重试。
goto failed
:installFailed
echo live-server 安装失败，请检查网络和 npm 配置后重试。
:failed
popd
pause
exit /b 1
