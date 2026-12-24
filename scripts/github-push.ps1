param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('blog', 'quant', 'crossborder', 'cockpit', 'parking', 'games')]
  [string]$Project,
  [string]$Message = '',
  [string[]]$Files = @(),
  [string]$Proxy = 'http://127.0.0.1:20808',
  [switch]$ValidateOnly,
  [switch]$PushOnly
)

$ErrorActionPreference = 'Stop'
$blogRoot = Split-Path -Parent $PSScriptRoot
$codesRoot = Split-Path -Parent $blogRoot
$definitions = @{
  blog = @{ Directory = 'ai-blog'; Branch = 'main'; Namespace = 'blog' }
  quant = @{ Directory = 'ai-quantitative-trading'; Branch = 'main'; Namespace = 'quant' }
  crossborder = @{ Directory = 'crossborder-trend-report'; Branch = 'main'; Namespace = 'crossborder' }
  cockpit = @{ Directory = 'enterprise-ai-cockpit'; Branch = 'main'; Namespace = 'cockpit' }
  parking = @{ Directory = '3dSmartParking'; Branch = 'main'; Namespace = 'parking' }
  games = @{ Directory = 'games'; Branch = 'main'; Namespace = 'games' }
}
$definition = $definitions[$Project]
$projectRoot = Join-Path $codesRoot $definition.Directory
$sharedCredentialsPath = Join-Path $blogRoot 'credentials.txt'
$localCredentialsPath = Join-Path $projectRoot 'credentials.txt'

function Import-IniFile {
  param([Parameter(Mandatory = $true)][string]$Path)
  $result = @{}
  $section = ''
  foreach ($original in Get-Content -LiteralPath $Path -Encoding UTF8) {
    $line = $original.Trim()
    if (-not $line -or $line.StartsWith('#') -or $line.StartsWith(';')) { continue }
    if ($line -match '^\[(.+)\]$') {
      $section = $Matches[1].Trim().ToLowerInvariant()
      if (-not $result.ContainsKey($section)) { $result[$section] = @{} }
      continue
    }
    $parts = $line.Split('=', 2)
    if ($parts.Count -eq 2 -and $section) {
      $result[$section][$parts[0].Trim().ToLowerInvariant()] = $parts[1].Trim()
    }
  }
  return $result
}

function Find-GithubSection {
  param(
    [Parameter(Mandatory = $true)]$Credentials,
    [Parameter(Mandatory = $true)][string]$Namespace
  )
  foreach ($section in @("$Namespace.github", 'github')) {
    if ($Credentials.ContainsKey($section) -and $Credentials[$section].ContainsKey('token') -and -not [string]::IsNullOrWhiteSpace($Credentials[$section]['token'])) {
      return $Credentials[$section]
    }
  }
  return $null
}

if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.git'))) {
  throw "项目不存在或不是 Git 仓库：$projectRoot"
}

$credentialsPath = ''
$githubSection = $null
if ($Project -eq 'games') {
  $credentialsPath = Join-Path $projectRoot 'credentials/config.ini'
  if (-not (Test-Path -LiteralPath $credentialsPath)) {
    throw "缺少本机凭据：$credentialsPath"
  }
  $githubSection = Find-GithubSection -Credentials (Import-IniFile -Path $credentialsPath) -Namespace $definition.Namespace
} elseif ($Project -eq 'blog') {
  $credentialsPath = $sharedCredentialsPath
  if (-not (Test-Path -LiteralPath $credentialsPath)) {
    throw "缺少本机凭据：$credentialsPath"
  }
  $githubSection = Find-GithubSection -Credentials (Import-IniFile -Path $credentialsPath) -Namespace $definition.Namespace
} else {
  if (Test-Path -LiteralPath $localCredentialsPath) {
    $credentialsPath = $localCredentialsPath
    $githubSection = Find-GithubSection -Credentials (Import-IniFile -Path $localCredentialsPath) -Namespace $definition.Namespace
  }
  if ($null -eq $githubSection -and (Test-Path -LiteralPath $sharedCredentialsPath)) {
    $credentialsPath = $sharedCredentialsPath
    $githubSection = Find-GithubSection -Credentials (Import-IniFile -Path $sharedCredentialsPath) -Namespace $definition.Namespace
  }
  if (-not $credentialsPath) {
    throw "缺少本机凭据：$localCredentialsPath 或 $sharedCredentialsPath"
  }
}
if ($null -eq $githubSection) {
  throw "本机凭据 $credentialsPath 缺少 [github] token。"
}
$token = $githubSection['token']
$gitUserName = if ($githubSection.ContainsKey('user_name') -and -not [string]::IsNullOrWhiteSpace($githubSection['user_name'])) {
  $githubSection['user_name']
} else {
  'caibinice'
}
$gitUserEmail = if ($githubSection.ContainsKey('user_email') -and -not [string]::IsNullOrWhiteSpace($githubSection['user_email'])) {
  $githubSection['user_email']
} else {
  'caibinice@users.noreply.github.com'
}
$branch = (& git -C $projectRoot branch --show-current).Trim()
if ($branch -ne $definition.Branch) {
  throw "$Project 当前分支为 $branch，应为 $($definition.Branch)。"
}

$basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$token"))
$gitEnvironmentNames = @(
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0',
  'GIT_CONFIG_KEY_1', 'GIT_CONFIG_VALUE_1',
  'GIT_CONFIG_KEY_2', 'GIT_CONFIG_VALUE_2',
  'GIT_CONFIG_KEY_3', 'GIT_CONFIG_VALUE_3'
)
$previousEnvironment = @{}
foreach ($name in $gitEnvironmentNames) {
  $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}

try {
  $env:GIT_CONFIG_COUNT = '4'
  $env:GIT_CONFIG_KEY_0 = 'http.proxy'
  $env:GIT_CONFIG_VALUE_0 = $Proxy
  $env:GIT_CONFIG_KEY_1 = 'http.https://github.com/.extraheader'
  $env:GIT_CONFIG_VALUE_1 = "AUTHORIZATION: basic $basic"
  $env:GIT_CONFIG_KEY_2 = 'user.name'
  $env:GIT_CONFIG_VALUE_2 = $gitUserName
  $env:GIT_CONFIG_KEY_3 = 'user.email'
  $env:GIT_CONFIG_VALUE_3 = $gitUserEmail

  $remoteRef = & git -C $projectRoot ls-remote --heads origin $definition.Branch
  if ($LASTEXITCODE -ne 0) { throw 'GitHub 分支检查失败。' }
  $localAhead = 0
  $remoteAhead = 0
  if ($remoteRef) {
    & git -C $projectRoot fetch origin $definition.Branch
    if ($LASTEXITCODE -ne 0) { throw 'GitHub fetch 失败。' }
    & git -C $projectRoot rev-parse --verify HEAD 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw '远端已有历史，请先同步到本地再提交。' }
    $divergenceText = ((& git -C $projectRoot rev-list --left-right --count "HEAD...origin/$($definition.Branch)") -join ' ').Trim()
    $divergence = $divergenceText -split '\s+'
    $localAhead = [int]$divergence[0]
    $remoteAhead = [int]$divergence[1]
  } else {
    # Empty remote: allow the first commit, or retry an already-created initial commit.
    & git -C $projectRoot rev-parse --verify HEAD 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $localAhead = 1 }
  }
  if ($remoteAhead -gt 0) {
    throw "远端领先 $remoteAhead 个提交，请先执行 bootstrap-workspace.ps1 -Sync。"
  }
  if ($ValidateOnly) {
    Write-Host "OK project=$Project branch=$branch localAhead=$localAhead remoteAhead=$remoteAhead token=loaded proxy=$Proxy"
    return
  }
  if ($PushOnly) {
    if ($localAhead -eq 0) {
      Write-Host "$Project 已与远端同步，无需推送。"
      return
    }
  } else {
    if ($localAhead -gt 0) {
      throw "本地已有 $localAhead 个未推送提交；请先用 -PushOnly 推送或人工确认。"
    }
    if ([string]::IsNullOrWhiteSpace($Message) -or $Files.Count -eq 0) {
      throw '提交模式必须同时提供 -Message 和明确的 -Files。'
    }
    & git -C $projectRoot diff --cached --quiet
    if ($LASTEXITCODE -ne 0) {
      throw '仓库已有暂存内容；为避免混入无关修改，请先处理暂存区。'
    }
    & git -C $projectRoot add -- @Files
    if ($LASTEXITCODE -ne 0) { throw '暂存指定文件失败。' }
    & git -C $projectRoot diff --cached --quiet
    if ($LASTEXITCODE -eq 0) { throw '指定文件没有可提交的变化。' }
    & git -C $projectRoot diff --cached --check
    if ($LASTEXITCODE -ne 0) { throw '暂存内容检查失败。' }
    & git -C $projectRoot commit -m $Message
    if ($LASTEXITCODE -ne 0) { throw 'Git 提交失败。' }
  }
  & git -C $projectRoot push --set-upstream origin $definition.Branch
  if ($LASTEXITCODE -ne 0) { throw 'GitHub 推送失败。' }
  $revision = (& git -C $projectRoot rev-parse --short HEAD).Trim()
  Write-Host "Pushed project=$Project branch=$branch commit=$revision" -ForegroundColor Green
} finally {
  foreach ($name in $gitEnvironmentNames) {
    [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process')
  }
}
