# Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
# Ilha: a janelinha fixa no topo da tela (Windows, WPF, sem instalar nada).
# Mostra um estado por vez, do mais urgente para o menos: pergunta, falhou,
# trabalhando, ociosa. Clicar abre o painel, onde dá para responder ali mesmo.
#
# Quem lê e responde os agentes é a ponte do Escritório (mods/escritorio/ponte.mjs,
# só em 127.0.0.1 e com código). Se ela não estiver ligada, a ilha liga.
# Nada do que os agentes dizem ou do que você escreve vai para arquivo ou log.
#
# Quem abre: mods/sheet-side/ilha.js. Fecha quando o Bees fecha (-Bees <pid>) ou
# quando <casa>/ilha.json diz "ligada": false. A posição fica em <casa>/ilha-lugar.json.
param([string]$Casa, [int]$Bees = 0, [string]$App = "", [int]$Porta = 47900)
$ErrorActionPreference = "Stop"

# Uma ilha por casa do Bees.
$md5 = [Security.Cryptography.MD5]::Create()
$marca = [BitConverter]::ToString($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes($Casa.ToLower()))).Replace("-", "")
$criada = $false
$trava = New-Object Threading.Mutex($true, "Local\BeesIlha-$marca", [ref]$criada)
if (-not $criada) {
  # Pode ser a anterior fechando (desligou e ligou em seguida): espera um pouco por ela.
  $minha = $false; try { $minha = $trava.WaitOne(4000) } catch { $minha = $true }
  if (-not $minha) { exit 0 }
}

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -Namespace Bees -Name Nativo -MemberDefinition @'
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr depois, int x, int y, int cx, int cy, uint f);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int s);
'@

$PONTE = Join-Path $Casa "escritorio-ponte.json"
$AJUSTES = Join-Path $Casa "ilha.json"
$LUGAR = Join-Path $Casa "ilha-lugar.json"
$UTF8 = New-Object Text.UTF8Encoding($false)
function Ler-Json($arq) { try { [IO.File]::ReadAllText($arq, $UTF8) | ConvertFrom-Json } catch { $null } }

# ---------------- conversa com a ponte (fora da janela, para ela nunca travar) ----------------
$Rede = [hashtable]::Synchronized(@{ fim = $false; ligada = $false; foto = $null; versao = 0; erro = ""; ponte = $PONTE; resposta = $null
  script = (Join-Path $Casa "mods\escritorio\ponte.mjs"); casa = $Casa; app = $App; porta = $Porta })
$leitor = [powershell]::Create()
[void]$leitor.AddScript({
  param($R)
  $ultima = [DateTime]::MinValue
  while (-not $R.fim) {
    $resp = $null
    try {
      $p = [IO.File]::ReadAllText($R.ponte) | ConvertFrom-Json
      $req = [Net.HttpWebRequest]::Create("http://127.0.0.1:$($p.porta)/api/estado?t=$($p.token)")
      $req.Proxy = $null; $req.Timeout = 4000; $req.ReadWriteTimeout = 45000; $req.KeepAlive = $false
      $resp = $req.GetResponse()
      $sr = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
      $R.ligada = $true; $R.erro = ""
      while (-not $R.fim) {
        $l = $sr.ReadLine()
        if ($null -eq $l) { break }
        if ($l.StartsWith("data: ")) { $R.foto = $l.Substring(6); $R.versao++ }
      }
    } catch { } finally { if ($resp) { $resp.Close() } }
    $R.ligada = $false
    if ($R.fim) { break }
    # A ponte está desligada (ou trocou de versão): liga, no máximo uma vez a cada 20 s.
    if (([DateTime]::Now - $ultima).TotalSeconds -gt 20) {
      $ultima = [DateTime]::Now
      if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $R.erro = "A ilha precisa do Node.js (nodejs.org)." }
      elseif (Test-Path -LiteralPath $R.script) {
        $a = @("`"$($R.script)`"", "`"--casa=$($R.casa)`"", "--porta=$($R.porta)")
        if ($R.app) { $a += "`"--app=$($R.app)`"" }
        try { Start-Process node -WindowStyle Hidden -ArgumentList $a } catch { $R.erro = "Não consegui ligar a ponte do Escritório." }
      }
    }
    Start-Sleep -Milliseconds 1200
  }
}).AddArgument($Rede)
[void]$leitor.BeginInvoke()

$PEDIDO = {
  param($Rd, $nome, $corpo, $aviso, $id)
  $saida = @{ ok = $false; texto = "A ponte do Escritório não respondeu. Tente de novo."; id = $id }
  try {
    $p = [IO.File]::ReadAllText($Rd.ponte) | ConvertFrom-Json
    $req = [Net.HttpWebRequest]::Create("http://127.0.0.1:$($p.porta)/api/$nome")
    $req.Method = "POST"; $req.Proxy = $null; $req.Timeout = 30000; $req.KeepAlive = $false; $req.ContentType = "application/json"
    $req.Headers.Add("x-token", $p.token)
    $b = [Text.Encoding]::UTF8.GetBytes($corpo)
    $s = $req.GetRequestStream(); $s.Write($b, 0, $b.Length); $s.Close()
    $req.GetResponse().Close()
    $saida.ok = $true; $saida.texto = $aviso
  } catch {
    $w = $_.Exception; while ($w -and $w -isnot [Net.WebException]) { $w = $w.InnerException }
    if ($w -and $w.Response) {
      try { $e = (New-Object IO.StreamReader($w.Response.GetResponseStream(), [Text.Encoding]::UTF8)).ReadToEnd() | ConvertFrom-Json; if ($e.erro) { $saida.texto = [string]$e.erro } } catch { }
    }
  }
  $Rd.resposta = $saida
}

# ---------------- a janela ----------------
[xml]$x = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Ilha do Bees" WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True" ShowInTaskbar="False"
  ShowActivated="False" ResizeMode="NoResize" Width="460" Height="600" Top="0" UseLayoutRounding="True" TextOptions.TextFormattingMode="Display"
  FontFamily="Segoe UI Variable Text, Segoe UI" FontSize="13" Foreground="#ECEEF3">
  <Window.Resources>
    <Style x:Key="Foco"><Setter Property="Control.Template"><Setter.Value><ControlTemplate>
      <Rectangle Stroke="#F2B53A" StrokeThickness="2" RadiusX="9" RadiusY="9" Margin="-2"/></ControlTemplate></Setter.Value></Setter></Style>
    <Style TargetType="Button">
      <Setter Property="Cursor" Value="Hand"/><Setter Property="Foreground" Value="#ECEEF3"/><Setter Property="Background" Value="#1B1E27"/>
      <Setter Property="BorderBrush" Value="#2A2E3A"/><Setter Property="BorderThickness" Value="1"/><Setter Property="Padding" Value="11,8"/>
      <Setter Property="Focusable" Value="{Binding IsActive, RelativeSource={RelativeSource AncestorType=Window}}"/>
      <Setter Property="HorizontalContentAlignment" Value="Center"/><Setter Property="FocusVisualStyle" Value="{StaticResource Foco}"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" CornerRadius="9" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" Padding="{TemplateBinding Padding}">
          <ContentPresenter HorizontalAlignment="{TemplateBinding HorizontalContentAlignment}" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="BorderBrush" Value="#5C6379"/><Setter TargetName="b" Property="Background" Value="#262A36"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.5"/></Trigger>
        </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Liso" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Background" Value="Transparent"/><Setter Property="BorderBrush" Value="Transparent"/><Setter Property="Foreground" Value="#A3A9B8"/><Setter Property="Padding" Value="9,6"/>
    </Style>
    <Style x:Key="Cheio" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Foreground" Value="#1C1405"/><Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" CornerRadius="9" Background="#F2B53A" Padding="{TemplateBinding Padding}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#FFC85C"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.5"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Topo" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border Background="Transparent"><ContentPresenter VerticalAlignment="Center"/></Border></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style TargetType="ScrollBar">
      <Setter Property="Width" Value="6"/><Setter Property="MinWidth" Value="6"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar">
        <Track x:Name="PART_Track" IsDirectionReversed="True"><Track.Thumb><Thumb><Thumb.Template><ControlTemplate TargetType="Thumb">
          <Border CornerRadius="3" Background="#5C6379"/></ControlTemplate></Thumb.Template></Thumb></Track.Thumb></Track></ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Canvas>
    <Border x:Name="Caixa" Canvas.Top="6" Background="#0B0C10" BorderBrush="#2A2E3A" BorderThickness="1" CornerRadius="17" ClipToBounds="True">
      <Grid>
        <Grid.RowDefinitions><RowDefinition Height="34"/><RowDefinition Height="*"/></Grid.RowDefinitions>
        <Button x:Name="Topo" Style="{StaticResource Topo}">
          <DockPanel Margin="9,0,13,0" LastChildFill="True">
            <Grid x:Name="Favo" Width="20" Height="20" DockPanel.Dock="Left">
              <Polygon x:Name="Hex" Points="10,0.5 18.5,5.25 18.5,14.75 10,19.5 1.5,14.75 1.5,5.25" StrokeThickness="1.5" StrokeLineJoin="Round"/>
              <TextBlock x:Name="Sinal" HorizontalAlignment="Center" VerticalAlignment="Center" FontSize="12" FontWeight="Bold" Margin="0,-1,0,0"/>
            </Grid>
            <TextBlock x:Name="Lado" DockPanel.Dock="Right" VerticalAlignment="Center" FontSize="12" Foreground="#A3A9B8" Margin="10,0,0,0"/>
            <TextBlock x:Name="Frase" VerticalAlignment="Center" Margin="9,0,0,1" TextTrimming="CharacterEllipsis"/>
          </DockPanel>
        </Button>
        <ScrollViewer x:Name="Rolo" Grid.Row="1" VerticalScrollBarVisibility="Hidden" Visibility="Collapsed" Focusable="False">
          <StackPanel x:Name="Corpo" Margin="12,4,12,10"/>
        </ScrollViewer>
      </Grid>
    </Border>
  </Canvas>
</Window>
'@
$J = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $x))
$ui = @{}
foreach ($n in "Caixa", "Topo", "Hex", "Sinal", "Lado", "Frase", "Rolo", "Corpo") { $ui[$n] = $J.FindName($n) }

$S = @{
  agentes = @(); versao = -1; aberta = $false; escolhido = $null; desenho = ""; capsula = ""; aviso = $null; avisoAte = [DateTime]::MinValue
  enviando = 0; seq = 0; dispensados = @{}; liberaEm = [DateTime]::MinValue; larg = 0.0; alt = 0.0; ajustes = $null; ajustesEm = [DateTime]::MinValue
  hwnd = [IntPtr]::Zero; arrasto = $null; arrastou = $false; botao = $false; campo = $null; chaveCampo = ""; rascunhos = @{}; oculta = $false; sujo = $true; desenhadaEm = [DateTime]::MinValue; sobre = $false
}
$LARGURA = 432.0
$COR = @{ pergunta = "#FF6B4A"; falhou = "#E5484D"; trabalhando = "#9BC26B"; ociosa = "#7B8194" }
$pinceis = @{}
function Pincel($c) { if (-not $pinceis[$c]) { $b = New-Object Windows.Media.SolidColorBrush ([Windows.Media.ColorConverter]::ConvertFromString($c)); $b.Freeze(); $pinceis[$c] = $b }; $pinceis[$c] }
function Anima { [Windows.SystemParameters]::ClientAreaAnimation }

# ---------------- estado ----------------
function Estado-De($a) {
  if ($a.estado -eq "blocked") { return "pergunta" }
  if ($a.estado -eq "error") { if ($S.dispensados[$a.address] -eq "$($a.desde)") { return "ociosa" }; return "falhou" }
  if ($a.estado -eq "working") { return "trabalhando" }
  "ociosa"
}
function Com-Estado($e) { @($S.agentes | Where-Object { (Estado-De $_) -eq $e } | Sort-Object { if ($_.desde) { [double]$_.desde } else { 0 } }) }
function Ha-Quanto($a) {
  if (-not $a.desde) { return "" }
  $s = [Math]::Max(0, ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [double]$a.desde) / 1000)
  if ($s -lt 60) { return "agora" }
  if ($s -lt 3600) { return "$([Math]::Floor($s / 60)) min" }
  "$([Math]::Floor($s / 3600)) h $([Math]::Floor(($s % 3600) / 60)) min"
}
function Limpo($v) { ([string]$v -replace "\s+", " ").Trim() }
function Lugar($a) { if ($a.recepcao) { "" } else { $e = Limpo $a.espaco; if ($e -and $e -ne "~") { $e } else { Limpo ((([string]$a.pasta).TrimEnd("\", "/") -split "[\\/]")[-1]) } } }

function Pedir($nome, $dados, $aviso) {
  $S.seq++; $S.enviando = $S.seq; $S.aviso = $null
  $p = [powershell]::Create()
  [void]$p.AddScript($PEDIDO.ToString()).AddArgument($Rede).AddArgument($nome).AddArgument((ConvertTo-Json $dados -Compress)).AddArgument($aviso).AddArgument($S.seq)
  [void]$p.BeginInvoke()
  $S.desenho = ""; $S.sujo = $true
}

# ---------------- desenho ----------------
function Texto($t, $cor = "#ECEEF3", $tam = 13, $margem = "0") {
  $b = New-Object Windows.Controls.TextBlock
  $b.Text = [string]$t; $b.Foreground = Pincel $cor; $b.FontSize = $tam; $b.TextWrapping = "Wrap"; $b.Margin = $margem
  $b
}
function Botao($conteudo, $estilo, $nome, $aoClicar, $tag) {
  $b = New-Object Windows.Controls.Button
  if ($estilo) { $b.Style = $J.FindResource($estilo) }
  $b.Content = $conteudo; $b.Tag = $tag
  [Windows.Automation.AutomationProperties]::SetName($b, $nome)
  $b.Add_Click($aoClicar)
  $b
}
function Ponto($estado) {
  $h = New-Object Windows.Shapes.Polygon
  $h.Points = [Windows.Media.PointCollection]::Parse("5,0 9.5,2.5 9.5,7.5 5,10 0.5,7.5 0.5,2.5")
  $h.Fill = if ($estado -eq "ociosa") { Pincel "#0B0C10" } else { Pincel $COR[$estado] }
  $h.Stroke = Pincel $COR[$estado]; $h.StrokeThickness = 1.2; $h.VerticalAlignment = "Center"; $h.Margin = "0,1,9,0"
  $h
}
$ROTULO = @{ pergunta = "precisa de você"; falhou = "parou com erro"; trabalhando = "trabalhando"; ociosa = "livre" }

function Linha-Agente($a) {
  $e = Estado-De $a
  $d = New-Object Windows.Controls.DockPanel
  $p = Ponto $e; [Windows.Controls.DockPanel]::SetDock($p, "Left"); [void]$d.Children.Add($p)
  $q = if ($e -eq "trabalhando") { $t = Ha-Quanto $a; if ($t -and $t -ne "agora") { "trabalhando há $t" } else { "trabalhando" } } else { $ROTULO[$e] }
  $r = Texto $q $(if ($e -in "pergunta", "falhou") { "#FFB09E" } else { "#A3A9B8" }) 12 "10,0,0,0"; $r.TextWrapping = "NoWrap"
  [Windows.Controls.DockPanel]::SetDock($r, "Right"); [void]$d.Children.Add($r)
  $n = Texto "" "#ECEEF3" 13; $n.TextWrapping = "NoWrap"; $n.TextTrimming = "CharacterEllipsis"
  $forte = New-Object Windows.Documents.Run ([string]$a.nome); $forte.FontWeight = "SemiBold"; [void]$n.Inlines.Add($forte)
  $l = Lugar $a; if ($l) { $w = New-Object Windows.Documents.Run ("  " + $l); $w.Foreground = Pincel "#A3A9B8"; [void]$n.Inlines.Add($w) }
  [void]$d.Children.Add($n)
  $b = Botao $d "Liso" "$($a.nome), $q" { param($o, $ev) Escolher $o.Tag } $a.address
  $b.HorizontalContentAlignment = "Stretch"; $b.Margin = "-4,0"
  $b
}

function Campo($a, $acao, $dica) {
  $g = New-Object Windows.Controls.DockPanel; $g.Margin = "0,6,0,0"
  $env = Botao "Enviar" "Cheio" "Enviar para $($a.nome)" { param($o, $ev) Enviar-Texto } $null
  $env.Padding = "14,0"; $env.Margin = "8,0,0,0"; $env.Height = 36; [Windows.Controls.DockPanel]::SetDock($env, "Right")
  $env.IsEnabled = -not $S.enviando
  [void]$g.Children.Add($env)
  $borda = New-Object Windows.Controls.Border
  $borda.CornerRadius = 9; $borda.BorderThickness = 1; $borda.BorderBrush = Pincel "#5C6379"; $borda.Background = Pincel "#14161D"; $borda.Height = 36
  $grade = New-Object Windows.Controls.Grid
  $fantasma = Texto $dica "#A3A9B8" 13 "12,0,8,0"; $fantasma.VerticalAlignment = "Center"; $fantasma.TextWrapping = "NoWrap"; $fantasma.TextTrimming = "CharacterEllipsis"; $fantasma.IsHitTestVisible = $false
  $t = New-Object Windows.Controls.TextBox
  $t.Background = [Windows.Media.Brushes]::Transparent; $t.Foreground = Pincel "#ECEEF3"; $t.CaretBrush = Pincel "#F2B53A"; $t.BorderThickness = 0
  $t.VerticalContentAlignment = "Center"; $t.Padding = "9,0"; $t.MaxLength = $(if ($acao -eq "livre") { 1000 } else { 2000 }); $t.FocusVisualStyle = $null
  [Windows.Automation.AutomationProperties]::SetName($t, $dica)
  $chave = "$($a.address)|$acao|$($a.pergunta.texto)"
  $t.Tag = @{ address = $a.address; acao = $acao; nome = $a.nome; chave = $chave; fantasma = $fantasma; borda = $borda }
  $t.Add_TextChanged({ param($o, $ev) $S.rascunhos[$o.Tag.chave] = $o.Text; $o.Tag.fantasma.Visibility = $(if ($o.Text) { "Hidden" } else { "Visible" }) })
  $t.Add_PreviewMouseLeftButtonDown({ param($o, $ev) Pegar-Teclado; [void]$o.Focus() })
  $t.Add_GotKeyboardFocus({ param($o, $ev) $o.Tag.borda.BorderBrush = Pincel "#F2B53A" })
  $t.Add_LostKeyboardFocus({ param($o, $ev) $o.Tag.borda.BorderBrush = Pincel "#5C6379" })
  $t.Add_KeyDown({ param($o, $ev) if ($ev.Key -eq "Return") { $ev.Handled = $true; Enviar-Texto } })
  if ($S.rascunhos[$chave]) { $t.Text = $S.rascunhos[$chave]; $t.CaretIndex = $t.Text.Length }
  [void]$grade.Children.Add($fantasma); [void]$grade.Children.Add($t)
  $borda.Child = $grade; [void]$g.Children.Add($borda)
  $S.campo = $t
  $g
}

function Enviar-Texto {
  $t = $S.campo
  if (-not $t -or $S.enviando) { return }
  $v = $t.Text.Trim()
  if (-not $v) { Pegar-Teclado; [void]$t.Focus(); return }
  $S.chaveCampo = $t.Tag.chave
  Pedir $t.Tag.acao @{ address = $t.Tag.address; texto = $v } "Enviado para $($t.Tag.nome)."
}

function Detalhe($a) {
  $c = New-Object Windows.Controls.StackPanel
  $e = Estado-De $a
  $cab = Texto "" "#ECEEF3" 14 "0,0,0,6"
  $r = New-Object Windows.Documents.Run ([string]$a.nome); $r.FontWeight = "SemiBold"; [void]$cab.Inlines.Add($r)
  $l = Lugar $a
  $r = New-Object Windows.Documents.Run ("  " + $(if ($l) { "$l, " } else { "" }) + $ROTULO[$e]); $r.Foreground = Pincel $(if ($e -in "pergunta", "falhou") { "#FFB09E" } else { "#A3A9B8" }); $r.FontSize = 12
  [void]$cab.Inlines.Add($r)
  [void]$c.Children.Add($cab)
  $mostrar = $null
  if ($e -eq "pergunta") {
    $q = $a.pergunta; $tx = ([string]$q.texto).Trim()
    $tb = Texto $(if ($tx) { $tx } else { "Está esperando você no terminal." }) "#ECEEF3" 14 "0,0,0,8"; $tb.LineHeight = 20
    [void]$c.Children.Add($tb)
    $ops = @($q.opcoes | Where-Object { $_ })
    foreach ($o in $ops) {
      $g = New-Object Windows.Controls.DockPanel
      $n = Texto $o.n "#F2B53A" 13 "0,0,10,0"; $n.FontWeight = "Bold"; [Windows.Controls.DockPanel]::SetDock($n, "Left"); [void]$g.Children.Add($n)
      $p = New-Object Windows.Controls.StackPanel
      [void]$p.Children.Add((Texto (Limpo $o.texto) "#ECEEF3" 13))
      if ($o.desc -and (Limpo $o.desc) -ne (Limpo $o.texto)) { [void]$p.Children.Add((Texto (Limpo $o.desc) "#A3A9B8" 12 "0,1,0,0")) }
      [void]$g.Children.Add($p)
      $b = Botao $g $null "$($o.n). $(Limpo $o.texto)" {
        param($o, $ev)
        # A pergunta acabou de aparecer ou mudar: ignora o clique que era para a tela anterior.
        if ($S.enviando -or [DateTime]::Now -lt $S.liberaEm) { return }
        Pedir "opcao" @{ address = $o.Tag.address; n = $o.Tag.n } "Resposta enviada para $($o.Tag.nome)."
      } @{ address = $a.address; n = [string]$o.n; nome = $a.nome }
      $b.HorizontalContentAlignment = "Stretch"; $b.Margin = "0,0,0,6"; $b.IsEnabled = -not $S.enviando
      [void]$c.Children.Add($b)
    }
    if ($q.livre) { [void]$c.Children.Add((Campo $a "livre" "Ou escreva outra resposta")) }
    elseif (-not $ops.Count) { [void]$c.Children.Add((Texto "Essa pergunta precisa ser respondida no terminal." "#A3A9B8" 12 "0,0,0,4")); $mostrar = "Cheio" }
  } elseif ($e -eq "falhou") {
    [void]$c.Children.Add((Texto "O motivo está no terminal. Se preferir, escreva o que fazer." "#ECEEF3" 13 "0,0,0,2"))
    [void]$c.Children.Add((Campo $a "texto" "Mensagem para $($a.nome)"))
  } elseif ($e -eq "ociosa") {
    [void]$c.Children.Add((Campo $a "texto" "Mensagem para $($a.nome)"))
  } else {
    [void]$c.Children.Add((Texto "Dá para escrever aqui quando terminar." "#A3A9B8" 12 "0,0,0,2"))
  }
  $f = New-Object Windows.Controls.StackPanel; $f.Orientation = "Horizontal"; $f.Margin = "-9,6,0,0"
  if ($mostrar) { $f.Margin = "0,6,0,0" }
  [void]$f.Children.Add((Botao "Mostrar no app" $(if ($mostrar) { $mostrar } else { "Liso" }) "Mostrar $($a.nome) no app" { param($o, $ev) Pedir "abrir" @{ address = $o.Tag } "Aberto no Bees." } $a.address))
  if ($e -eq "falhou") {
    [void]$f.Children.Add((Botao "Dispensar aviso" "Liso" "Dispensar o aviso de $($a.nome)" { param($o, $ev) $S.dispensados[$o.Tag.address] = "$($o.Tag.desde)"; $S.escolhido = $null; $S.desenho = ""; Atualizar } $a))
  }
  [void]$c.Children.Add($f)
  $c
}
function Risco { $l = New-Object Windows.Controls.Border; $l.Height = 1; $l.Background = Pincel "#2A2E3A"; $l.Margin = "0,8,0,6"; $l }

function Desenhar-Painel {
  $ordem = @(@(Com-Estado "pergunta") + @(Com-Estado "falhou") + @(Com-Estado "trabalhando") + @(Com-Estado "ociosa") | Where-Object { $_ })
  $sel = $ordem | Where-Object { $_.address -eq $S.escolhido } | Select-Object -First 1
  if (-not $sel) { $sel = $ordem | Where-Object { (Estado-De $_) -in "pergunta", "falhou" } | Select-Object -First 1 }
  $aviso = if ([DateTime]::Now -lt $S.avisoAte) { $S.aviso } else { $null }
  # Só redesenha quando algo que aparece mudou (senão o que você está digitando piscaria).
  $chave = "$($sel.address)|$($S.enviando)|$($aviso.texto)|$($Rede.ligada)|$($Rede.erro)|" +
    (($ordem | ForEach-Object { "$($_.address),$($_.nome),$(Lugar $_),$(Estado-De $_),$(if ((Estado-De $_) -eq 'trabalhando') { Ha-Quanto $_ })" }) -join ";") + "|" + $(if ($sel.pergunta) { ConvertTo-Json $sel.pergunta -Compress -Depth 5 })
  if ($chave -eq $S.desenho) { return }
  $S.desenho = $chave
  $perg = "$($sel.address)|$(if ($sel.pergunta) { ConvertTo-Json $sel.pergunta -Compress -Depth 5 })"
  if ($perg -ne $S.pergunta) { $S.pergunta = $perg; $S.liberaEm = [DateTime]::Now.AddMilliseconds(450); $ui.Rolo.ScrollToTop() }
  $tinhaFoco = $S.campo -and $S.campo.IsKeyboardFocused
  $chaveAntes = if ($S.campo) { $S.campo.Tag.chave }
  $S.campo = $null
  $C = $ui.Corpo.Children; $C.Clear()
  if ($aviso -or $S.enviando) {
    $t = Texto $(if ($S.enviando) { "Enviando…" } else { $aviso.texto }) $(if ($S.enviando) { "#A3A9B8" } elseif ($aviso.ok) { "#B9DB90" } else { "#FFB09E" }) 12.5 "0,0,0,8"
    [Windows.Automation.AutomationProperties]::SetLiveSetting($t, "Polite")
    [void]$C.Add($t)
  }
  if ($sel) { [void]$C.Add((Detalhe $sel)) }
  $resto = @($ordem | Where-Object { $_.address -ne $sel.address })
  if (-not $Rede.ligada) { [void]$C.Add((Texto $(if ($Rede.erro) { $Rede.erro } else { "Ligando a ponte do Escritório…" }) "#A3A9B8" 13 "0,2,0,4")) }
  elseif (-not $ordem.Count) { [void]$C.Add((Texto "Nenhum agente aberto agora." "#A3A9B8" 13 "0,2,0,4")) }
  if ($sel -and $resto.Count) { [void]$C.Add((Risco)) }
  foreach ($a in $resto) { [void]$C.Add((Linha-Agente $a)) }
  [void]$C.Add((Risco))
  $f = New-Object Windows.Controls.StackPanel; $f.Orientation = "Horizontal"; $f.Margin = "-9,0,0,0"
  [void]$f.Children.Add((Botao "Escritório" "Liso" "Abrir o Escritório" { param($o, $ev) Pedir "painel" @{ nome = "escritorio" } "Abrindo o Escritório." } $null))
  [void]$f.Children.Add((Botao "Ajustes da ilha" "Liso" "Ajustes da ilha" { param($o, $ev) Pedir "painel" @{ nome = "ilha" } "Ajustes abertos no Bees." } $null))
  [void]$C.Add($f)
  if ($tinhaFoco -and $S.campo -and $S.campo.Tag.chave -eq $chaveAntes) { [void]$S.campo.Focus() }
}

function Desenhar-Capsula {
  $p = @(Com-Estado "pergunta"); $f = @(Com-Estado "falhou"); $t = @(Com-Estado "trabalhando")
  $e = if ($p.Count) { "pergunta" } elseif ($f.Count) { "falhou" } elseif ($t.Count) { "trabalhando" } else { "ociosa" }
  $lista = @(switch ($e) { "pergunta" { $p } "falhou" { $f } "trabalhando" { $t } })
  $nome = if ($lista.Count) { [string]$lista[0].nome }
  $frase = switch ($e) {
    "pergunta" { if ($lista.Count -gt 1) { "$($lista.Count) agentes precisam de você" } else { $q = Limpo $lista[0].pergunta.texto; if ($q) { "$nome`: $q" } else { "$nome precisa de você" } } }
    "falhou" { if ($lista.Count -gt 1) { "$($lista.Count) agentes pararam com erro" } else { "$nome parou com erro" } }
    "trabalhando" { if ($lista.Count -gt 1) { "$($lista.Count) agentes trabalhando" } else { "$nome trabalhando" } }
    "ociosa" { if ($S.aberta -or $S.sobre) { if ($Rede.ligada) { "Ninguém precisa de você" } else { "Ligando…" } } else { "" } }
  }
  $lado = if ($e -eq "trabalhando") { $h = Ha-Quanto $lista[0]; if ($h -ne "agora") { $h } else { "" } } elseif ($e -in "pergunta", "falhou" -and $t.Count) { "$($t.Count) trabalhando" } else { "" }
  $S.estado = $e
  $S.oculta = ($e -eq "ociosa") -and -not $S.aberta -and $S.ajustes.ociosa -eq $false
  $chave = "$e|$frase|$lado|$($S.aberta)"
  if ($chave -eq $S.capsula) { return }
  $novo = $e -in "pergunta", "falhou" -and -not $S.capsula.StartsWith("$e|")
  $S.capsula = $chave
  $ui.Frase.Text = $frase; $ui.Lado.Text = $lado
  $ui.Frase.Visibility = $(if ($frase) { "Visible" } else { "Collapsed" }); $ui.Lado.Visibility = $(if ($lado) { "Visible" } else { "Collapsed" })
  $ui.Sinal.Text = switch ($e) { "pergunta" { "?" } "falhou" { "!" } default { "" } }
  $ui.Sinal.Foreground = Pincel $(if ($e -eq "falhou") { "#FFFFFF" } else { "#1D0B05" })
  $ui.Hex.Stroke = Pincel $COR[$e]; $ui.Hex.Fill = if ($e -eq "ociosa") { [Windows.Media.Brushes]::Transparent } else { Pincel $COR[$e] }
  $ui.Caixa.BorderBrush = Pincel $(if ($e -in "pergunta", "falhou") { $COR[$e] } else { "#2A2E3A" })
  [Windows.Automation.AutomationProperties]::SetName($ui.Topo, $(if ($frase) { "$frase. " } else { "Ilha do Bees. " }) + $(if ($S.aberta) { "Fechar" } else { "Abrir" }))
  if ($novo -and (Anima)) {
    # Um aviso só, quando alguém passa a precisar de você: o favo cresce e volta.
    $ui.Hex.RenderTransformOrigin = "0.5,0.5"; $ui.Hex.RenderTransform = New-Object Windows.Media.ScaleTransform 1, 1
    $k = New-Object Windows.Media.Animation.DoubleAnimation 1, 1.35, ([TimeSpan]::FromMilliseconds(160)); $k.AutoReverse = $true
    $ui.Hex.RenderTransform.BeginAnimation([Windows.Media.ScaleTransform]::ScaleXProperty, $k); $ui.Hex.RenderTransform.BeginAnimation([Windows.Media.ScaleTransform]::ScaleYProperty, $k)
  }
}

# A cápsula tem o tamanho do texto; aberta, a largura é fixa e a altura é a do conteúdo.
function Medir {
  $inf = New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)
  if ($S.aberta) {
    $ui.Corpo.Measure((New-Object Windows.Size ($LARGURA - 2), ([double]::PositiveInfinity)))
    $l = $LARGURA; $a = 36 + [Math]::Min(510, $ui.Corpo.DesiredSize.Height)
    $ui.Rolo.VerticalScrollBarVisibility = $(if ($ui.Corpo.DesiredSize.Height -gt 510) { "Auto" } else { "Hidden" })
  } else {
    $l = 40.0
    if ($ui.Frase.Text) { $ui.Frase.Measure($inf); $l += $ui.Frase.DesiredSize.Width + 4 }
    if ($ui.Lado.Text) { $ui.Lado.Measure($inf); $l += $ui.Lado.DesiredSize.Width }
    $l = [Math]::Min($l, 380); $a = 36.0
  }
  $l = [Math]::Ceiling($l); $a = [Math]::Ceiling($a)
  if ($l -eq $S.larg -and $a -eq $S.alt) { return }
  $primeira = $S.larg -eq 0; $S.larg = $l; $S.alt = $a
  $alvos = @(@([Windows.FrameworkElement]::WidthProperty, $l), @([Windows.FrameworkElement]::HeightProperty, $a), @([Windows.Controls.Canvas]::LeftProperty, (($J.Width - $l) / 2)))
  foreach ($v in $alvos) {
    if ($primeira -or -not (Anima)) { $ui.Caixa.BeginAnimation($v[0], $null); $ui.Caixa.SetValue($v[0], [double]$v[1]) }
    else {
      $k = New-Object Windows.Media.Animation.DoubleAnimation ([double]$v[1]), ([TimeSpan]::FromMilliseconds(190))
      $k.EasingFunction = New-Object Windows.Media.Animation.CubicEase
      $ui.Caixa.BeginAnimation($v[0], $k)
    }
  }
}

function Atualizar {
  Desenhar-Capsula
  if ($S.aberta) { Desenhar-Painel }
  Medir
  $v = if ($S.oculta -or $S.telaCheia) { "Hidden" } else { "Visible" }
  if ($ui.Caixa.Visibility -ne $v) { $ui.Caixa.Visibility = $v }
}
function Escolher($address) { $S.escolhido = $address; $S.aviso = $null; $S.desenho = ""; Atualizar }
function Abrir-Fechar([bool]$abrir) {
  $S.aberta = $abrir; $S.escolhido = $null; $S.desenho = ""; $S.pergunta = ""
  if (-not $abrir) { $S.aviso = $null; $S.campo = $null; Soltar-Teclado }
  $ui.Rolo.Visibility = $(if ($abrir) { "Visible" } else { "Collapsed" })
  Atualizar
}

# ---------------- teclado: a ilha só pega o foco quando você clica para escrever ----------------
$GWL = -20; $SEM_FOCO = 0x08000000; $FERRAMENTA = 0x80
function Pegar-Teclado {
  $f = [Bees.Nativo]::GetForegroundWindow(); if ($f -ne $S.hwnd) { $S.devolver = $f }
  [void][Bees.Nativo]::SetWindowLong($S.hwnd, $GWL, ([Bees.Nativo]::GetWindowLong($S.hwnd, $GWL) -band (-bnot $SEM_FOCO)))
  [void]$J.Activate()
}
function Soltar-Teclado {
  if ($S.hwnd -eq [IntPtr]::Zero) { return }
  # Se o teclado ainda está aqui, volta para a janela em que você estava.
  if ($S.devolver -and [Bees.Nativo]::GetForegroundWindow() -eq $S.hwnd) { [void][Bees.Nativo]::SetForegroundWindow($S.devolver) }
  $S.devolver = $null
  [void][Bees.Nativo]::SetWindowLong($S.hwnd, $GWL, ([Bees.Nativo]::GetWindowLong($S.hwnd, $GWL) -bor $SEM_FOCO -bor $FERRAMENTA))
}
$J.Add_SourceInitialized({ $S.hwnd = (New-Object Windows.Interop.WindowInteropHelper $J).Handle; Soltar-Teclado })
$J.Add_Deactivated({ Soltar-Teclado })
$J.Add_PreviewKeyDown({ param($o, $ev) if ($ev.Key -eq "Escape" -and $S.aberta) { $ev.Handled = $true; Abrir-Fechar $false } })

# ---------------- lugar: no topo, no meio; dá para arrastar para os lados ----------------
function Limitar($esq) {
  $meia = $J.Width / 2; $tela = [Windows.SystemParameters]::PrimaryScreenWidth; $folga = $LARGURA / 2 + 6
  [Math]::Max($folga - $meia, [Math]::Min($tela - $folga - $meia, $esq))
}
function Posicionar {
  $meio = 0.5; $g = Ler-Json $LUGAR
  if ($g -and $g.meio -is [ValueType] -and $g.meio -gt 0 -and $g.meio -lt 1) { $meio = [double]$g.meio }
  $J.Left = Limitar ([Windows.SystemParameters]::PrimaryScreenWidth * $meio - $J.Width / 2)
}
$ui.Topo.Add_PreviewMouseLeftButtonDown({ param($o, $ev) $S.arrasto = @{ x = $J.PointToScreen($ev.GetPosition($J)).X; esq = $J.Left }; $S.arrastou = $false })
$ui.Topo.Add_PreviewMouseMove({
  param($o, $ev)
  if (-not $S.arrasto -or $ev.LeftButton -ne "Pressed") { return }
  $fonte = [Windows.PresentationSource]::FromVisual($J).CompositionTarget.TransformFromDevice.M11
  $d = ($J.PointToScreen($ev.GetPosition($J)).X - $S.arrasto.x) * $fonte
  if ($S.arrastou -or [Math]::Abs($d) -gt 5) { $S.arrastou = $true; $J.Left = Limitar ($S.arrasto.esq + $d) }
})
$ui.Topo.Add_PreviewMouseLeftButtonUp({
  param($o, $ev)
  if ($S.arrastou) {
    $meio = ($J.Left + $J.Width / 2) / [Windows.SystemParameters]::PrimaryScreenWidth
    if ([Math]::Abs($meio - 0.5) -lt 0.015) { $meio = 0.5; $J.Left = Limitar ([Windows.SystemParameters]::PrimaryScreenWidth / 2 - $J.Width / 2) }  # perto do meio, encaixa
    try { [IO.File]::WriteAllText($LUGAR, (ConvertTo-Json @{ meio = [Math]::Round($meio, 4) } -Compress), $UTF8) } catch { }
  }
  $S.arrasto = $null
})
$ui.Topo.Add_Click({ if ($S.arrastou) { $S.arrastou = $false; return }; Abrir-Fechar (-not $S.aberta) })
$ui.Caixa.Add_MouseEnter({ $S.sobre = $true; Atualizar })
$ui.Caixa.Add_MouseLeave({ $S.sobre = $false; Atualizar })

# ---------------- o relógio da janela ----------------
function Bater {
  $agora = [DateTime]::Now
  if (($agora - $S.ajustesEm).TotalSeconds -gt 2) {
    $S.ajustesEm = $agora
    $S.ajustes = Ler-Json $AJUSTES
    if ($S.ajustes.ligada -eq $false -or ($Bees -and -not (Get-Process -Id $Bees -ErrorAction SilentlyContinue))) { $J.Close(); return }
    if ("$($S.ajustes.centro)" -ne $S.centro) { $S.centro = "$($S.ajustes.centro)"; Posicionar }
    # Vídeo, jogo ou apresentação em tela cheia: some até acabar.
    $q = 0; [void][Bees.Nativo]::SHQueryUserNotificationState([ref]$q); $S.telaCheia = $q -in 2, 3, 4
    # Outra janela "sempre visível" pode ter passado na frente: volta, sem pegar o foco.
    [void][Bees.Nativo]::SetWindowPos($S.hwnd, [IntPtr](-1), 0, 0, 0, 0, 0x13)
  }
  if ($S.versao -ne $Rede.versao) {
    $S.versao = $Rede.versao; $S.sujo = $true
    try { $S.agentes = @((ConvertFrom-Json $Rede.foto).agentes | Where-Object { $_ }) } catch { }
  }
  if (-not $Rede.ligada -and $S.agentes.Count) {
    # Sem ponte há mais de 5 s: melhor não mostrar nada do que mostrar coisa velha.
    if (-not $S.caiu) { $S.caiu = $agora } elseif (($agora - $S.caiu).TotalSeconds -gt 5) { $S.agentes = @() }
  } elseif ($Rede.ligada) { if ($S.caiu) { $S.caiu = $null; $S.versao = -1 } }
  $r = $Rede.resposta
  if ($r) {
    $Rede.resposta = $null
    if ($r.id -eq $S.enviando) {
      $S.enviando = 0; $S.aviso = $r; $S.avisoAte = $agora.AddSeconds($(if ($r.ok) { 3 } else { 8 }))
      if ($r.ok -and $S.chaveCampo) { $S.rascunhos.Remove($S.chaveCampo); if ($S.campo) { $S.campo.Text = "" } }
      $S.chaveCampo = ""; $S.desenho = ""
    }
  }
  # Clique fora fecha (a janela não tem foco, então o Windows não avisa).
  $ap = [Bees.Nativo]::GetAsyncKeyState(1) -band 0x8000
  if ($S.aberta -and $ap -and -not $S.botao -and -not $ui.Caixa.IsMouseOver) { Abrir-Fechar $false }
  $S.botao = [bool]$ap
  # Parada, ela quase não gasta: só redesenha com novidade, ou 1 vez por segundo (o tempo e os avisos).
  if ($S.sujo -or $r -or ($agora - $S.desenhadaEm).TotalSeconds -ge 1) { $S.sujo = $false; $S.desenhadaEm = $agora; Atualizar }
}
# Um erro num desenho não derruba a ilha; guarda só a mensagem e a linha, nunca o conteúdo.
function Anotar($e) { try { [IO.File]::WriteAllText((Join-Path $Casa "ilha-erro.txt"), "$([DateTime]::Now.ToString('s')) linha $($e.InvocationInfo.ScriptLineNumber): $($e.Exception.GetType().Name)", $UTF8) } catch { } }
$relogio = New-Object Windows.Threading.DispatcherTimer
$relogio.Interval = [TimeSpan]::FromMilliseconds(150)
$relogio.Add_Tick({ try { Bater } catch { Anotar $_ } })
$J.Add_Closed({ $relogio.Stop(); $Rede.fim = $true; [Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown() })

Posicionar
$S.ajustes = Ler-Json $AJUSTES; $S.centro = "$($S.ajustes.centro)"
Atualizar
$relogio.Start()
$J.Show()
[Windows.Threading.Dispatcher]::Run()
$trava.Dispose()
[Environment]::Exit(0)
