# Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
# Ilha: a janelinha fixa no topo da tela (Windows, WPF, sem instalar nada).
# Mostra um estado por vez, do mais urgente para o menos: pergunta, falhou,
# trabalhando, ociosa. Tem três tamanhos: a cápsula (bichinho de um lado, sinal do outro),
# o aviso, que cresce sozinho por uns segundos quando alguém chama ou termina, e o painel
# aberto, onde dá para responder ali mesmo. É uma forma só, que vai de um ao outro com mola.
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
# As molas: abrir passa um pouquinho do ponto e volta; fechar só assenta.
Add-Type -ReferencedAssemblies PresentationCore, WindowsBase -TypeDefinition @'
using System; using System.Windows; using System.Windows.Media.Animation;
namespace Bees {
  public abstract class Mola : EasingFunctionBase {
    protected Mola() { EasingMode = EasingMode.EaseIn; }
    protected double Em(double t, double z, double w) {
      double d = w * Math.Sqrt(1 - z * z);
      return 1 - Math.Exp(-z * w * t) * (Math.Cos(d * t) + z * w / d * Math.Sin(d * t));
    }
  }
  public class MolaAbre : Mola { protected override double EaseInCore(double t) { return Em(t, 0.72, 9.8); } protected override Freezable CreateInstanceCore() { return new MolaAbre(); } }
  public class MolaFecha : Mola { protected override double EaseInCore(double t) { return Em(t, 0.93, 8.5); } protected override Freezable CreateInstanceCore() { return new MolaFecha(); } }
}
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
  ShowActivated="False" ResizeMode="NoResize" Width="520" Height="660" Top="0" UseLayoutRounding="True"
  FontFamily="Segoe UI Variable Text, Segoe UI" FontSize="13" Foreground="#FFFFFF">
  <Window.Resources>
    <Style x:Key="Foco"><Setter Property="Control.Template"><Setter.Value><ControlTemplate>
      <Rectangle Stroke="#F2B53A" StrokeThickness="2" RadiusX="15" RadiusY="15" Margin="-2"/></ControlTemplate></Setter.Value></Setter></Style>
    <Style TargetType="Button">
      <Setter Property="Cursor" Value="Hand"/><Setter Property="Foreground" Value="#FFFFFF"/><Setter Property="Background" Value="#1C1C1E"/>
      <Setter Property="Padding" Value="14,10"/>
      <Setter Property="Focusable" Value="{Binding IsActive, RelativeSource={RelativeSource AncestorType=Window}}"/>
      <Setter Property="HorizontalContentAlignment" Value="Center"/><Setter Property="FocusVisualStyle" Value="{StaticResource Foco}"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" CornerRadius="14" Background="{TemplateBinding Background}" Padding="{TemplateBinding Padding}">
          <ContentPresenter HorizontalAlignment="{TemplateBinding HorizontalContentAlignment}" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#2C2C2E"/></Trigger>
          <Trigger Property="IsPressed" Value="True"><Setter TargetName="b" Property="Background" Value="#3A3A3C"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.45"/></Trigger>
        </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Liso" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Background" Value="Transparent"/><Setter Property="Foreground" Value="#A1A1A8"/><Setter Property="Padding" Value="10,7"/>
    </Style>
    <Style x:Key="Cheio" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Foreground" Value="#000000"/><Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" CornerRadius="15" Background="#FFFFFF" Padding="{TemplateBinding Padding}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#E5E5EA"/></Trigger>
          <Trigger Property="IsPressed" Value="True"><Setter TargetName="b" Property="Background" Value="#C7C7CC"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.45"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Ambar" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Foreground" Value="#1C1405"/><Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" CornerRadius="15" Background="#F2B53A" Padding="{TemplateBinding Padding}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#F6C561"/></Trigger>
          <Trigger Property="IsPressed" Value="True"><Setter TargetName="b" Property="Background" Value="#D99F2B"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.45"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Topo" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="HorizontalContentAlignment" Value="Stretch"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border Background="Transparent"><ContentPresenter VerticalAlignment="Center"/></Border></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style TargetType="ScrollBar">
      <Setter Property="Width" Value="5"/><Setter Property="MinWidth" Value="5"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar">
        <Track x:Name="PART_Track" IsDirectionReversed="True"><Track.Thumb><Thumb><Thumb.Template><ControlTemplate TargetType="Thumb">
          <Border CornerRadius="2.5" Background="#636366"/></ControlTemplate></Thumb.Template></Thumb></Track.Thumb></Track></ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Canvas x:Name="Caixa">
    <Path x:Name="Fundo" Fill="#000000" Stroke="#24FFFFFF" StrokeThickness="1"/>
    <Canvas x:Name="Dentro" Width="520" Height="660">
      <Button x:Name="Topo" Canvas.Top="8" Height="36" Style="{StaticResource Topo}">
        <DockPanel LastChildFill="True">
          <Viewbox x:Name="Quem" DockPanel.Dock="Left" Height="24" Margin="7,0,0,0" VerticalAlignment="Center"/>
          <StackPanel x:Name="Lado" DockPanel.Dock="Right" Orientation="Horizontal" VerticalAlignment="Center" Margin="10,0,12,0"/>
          <StackPanel x:Name="Dizeres" VerticalAlignment="Center" Margin="10,0,0,1">
            <TextBlock x:Name="Frase" TextTrimming="CharacterEllipsis" FontWeight="SemiBold" FontFamily="Segoe UI Variable Display, Segoe UI"/>
            <TextBlock x:Name="Sub" TextTrimming="CharacterEllipsis" TextWrapping="Wrap" MaxHeight="36" LineHeight="17" LineStackingStrategy="BlockLineHeight" Foreground="#A1A1A8" FontSize="13" Margin="0,1,0,0"/>
          </StackPanel>
        </DockPanel>
      </Button>
      <ScrollViewer x:Name="Rolo" Canvas.Top="86" Canvas.Left="44" Width="432" MaxHeight="500" VerticalScrollBarVisibility="Hidden" Visibility="Hidden" IsEnabled="False" Focusable="False">
        <StackPanel x:Name="Corpo" Margin="16,2,16,12"/>
      </ScrollViewer>
    </Canvas>
  </Canvas>
</Window>
'@
$J = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $x))
$ui = @{}
foreach ($n in "Caixa", "Fundo", "Dentro", "Topo", "Quem", "Lado", "Dizeres", "Frase", "Sub", "Rolo", "Corpo") { $ui[$n] = $J.FindName($n) }
# Uma forma só: pinta o fundo e recorta o que está dentro. Só ela (e o topo) se mexe.
$FORMA = New-Object Windows.Media.RectangleGeometry (New-Object Windows.Rect 204, 8, 112, 36), 18, 18
$ui.Fundo.Data = $FORMA; $ui.Dentro.Clip = $FORMA

$S = @{
  agentes = @(); versao = -1; aberta = $false; escolhido = $null; desenho = ""; capsula = ""; aviso = $null; avisoAte = [DateTime]::MinValue
  enviando = 0; seq = 0; dispensados = @{}; liberaEm = [DateTime]::MinValue; medida = ""; larg = 0.0; alt = 0.0; ajustes = $null; ajustesEm = [DateTime]::MinValue
  hwnd = [IntPtr]::Zero; arrasto = $null; arrastou = $false; botao = $false; campo = $null; chaveCampo = ""; rascunhos = @{}; oculta = $false; sujo = $true; desenhadaEm = [DateTime]::MinValue; sobre = $false
  antes = $null; alerta = $null; modo = "capsula"; brilho = ""; mover = $null; encolheEm = [DateTime]::MinValue
}
# A janela transparente é redesenhada inteira a cada quadro: fechada, ela fica baixinha e gasta bem menos.
$LARGURA = 432.0; $CIMA = 8.0; $ALTA = 660.0; $BAIXA = 116.0
$CINZA = "#A1A1A8"
$COR = @{ pergunta = "#F2B53A"; falhou = "#FF453A"; trabalhando = "#30D158"; terminou = "#30D158"; ociosa = "#8E8E93" }
$pinceis = @{}
function Pincel($c) { if (-not $pinceis[$c]) { $b = New-Object Windows.Media.SolidColorBrush ([Windows.Media.ColorConverter]::ConvertFromString($c)); $b.Freeze(); $pinceis[$c] = $b }; $pinceis[$c] }
function Anima { [Windows.SystemParameters]::ClientAreaAnimation }
# Leva uma propriedade até o valor: "abre" e "fecha" são as molas; um número é um fade de tantos ms.
$MOLAS = @{ abre = (New-Object Bees.MolaAbre); fecha = (New-Object Bees.MolaFecha) }
function Levar($o, $prop, $valor, $jeito, $de = $null, $espera = 0) {
  if (-not (Anima) -or -not $jeito) { $o.BeginAnimation($prop, $null); $o.SetValue($prop, $valor); return }
  $ms = switch ("$jeito") { "abre" { 620 } "fecha" { 480 } default { [int]$jeito } }
  $tempo = New-Object Windows.Duration ([TimeSpan]::FromMilliseconds($ms))
  $k = if ($valor -is [Windows.Rect]) { New-Object Windows.Media.Animation.RectAnimation $valor, $tempo } else { New-Object Windows.Media.Animation.DoubleAnimation ([double]$valor), $tempo }
  if ($null -ne $de) { $k.From = $de }
  if ($espera) { $k.BeginTime = [TimeSpan]::FromMilliseconds($espera) }
  $k.EasingFunction = if ($MOLAS["$jeito"]) { $MOLAS["$jeito"] } else { New-Object Windows.Media.Animation.QuadraticEase }
  $o.BeginAnimation($prop, $k)
}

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

# Um time entra na lista como se fosse um agente só. Quem está trabalhando para ele não aparece de novo
# embaixo, a não ser que precise de você.
function Juntar-Times($foto) {
  $meia = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - 1800000
  $lista = @($foto.times | Where-Object { $_ -and (@($_.pedidos).Count -or $_.ultima.em -gt $meia) } | ForEach-Object {
    $p = @($_.pedidos | Where-Object { $_ })
    [pscustomobject]@{ address = "time:$($_.id)"; nome = $_.nome; estado = $(if ($p.Count) { "working" } else { "idle" }); desde = $(if ($p.Count) { $p[0].em } else { $_.ultima.em })
      papel = "Time"; espaco = (@($_.membros | ForEach-Object { $_.nome }) -join ", "); cara = ""; time = $_ }
  })
  # O fluxo também: rodando ele trabalha, e na sua etapa ele chama como um agente que fez uma pergunta.
  $lista += @($foto.fluxos | Where-Object { $_ -and ($_.situacao.estado -in "andando", "sua", "erro" -or ($_.situacao.estado -eq "pronto" -and $_.situacao.em -gt $meia)) } | ForEach-Object {
    $sit = $_.situacao; $espera = $sit.estado -in "sua", "erro"
    [pscustomobject]@{ address = "fluxo:$($_.id)"; nome = $_.nome; estado = $(if ($espera) { "blocked" } elseif ($sit.estado -eq "andando") { "working" } else { "idle" }); desde = $sit.em
      papel = "Fluxo"; espaco = (@($_.membros | ForEach-Object { $_.nome }) -join ", "); cara = ""; fluxo = $_; pergunta = $(if ($espera) { [pscustomobject]@{ texto = $sit.texto; vez = $sit.vez } }) }
  })
  @($lista + @($foto.agentes | Where-Object { $_ -and -not ($_.noTime -and $_.estado -notin "blocked", "error") }))
}

function Pedir($nome, $dados, $aviso) {
  $S.seq++; $S.enviando = $S.seq; $S.aviso = $null
  $p = [powershell]::Create()
  [void]$p.AddScript($PEDIDO.ToString()).AddArgument($Rede).AddArgument($nome).AddArgument((ConvertTo-Json $dados -Compress)).AddArgument($aviso).AddArgument($S.seq)
  [void]$p.BeginInvoke()
  $S.desenho = ""; $S.sujo = $true
}

# ---------------- desenho ----------------
function Texto($t, $cor = "#FFFFFF", $tam = 13, $margem = "0") {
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
# O sinal de cada estado: bolinha com ?, ! ou ✓; trabalhando são quatro barrinhas que se mexem.
function Sinal($e, $tam = 18, $texto = "", $fluxo = "") {
  $p = New-Object Windows.Controls.StackPanel; $p.Orientation = "Horizontal"; $p.VerticalAlignment = "Center"
  if ($e -eq "trabalhando") {
    if ($texto) { $t = Texto $texto $COR[$e] 12 "0,0,7,0"; $t.FontWeight = "SemiBold"; $t.TextWrapping = "NoWrap"; $t.VerticalAlignment = "Center"; [void]$p.Children.Add($t) }
    $i = 0
    foreach ($alto in 0.55, 1.0, 0.75, 0.45) {
      $b = New-Object Windows.Shapes.Rectangle; $b.Width = 2.5; $b.Height = $tam * 0.78; $b.RadiusX = 1.25; $b.RadiusY = 1.25; $b.Fill = Pincel $COR[$e]
      $b.Margin = "0,0,2,0"; $b.VerticalAlignment = "Center"; $b.RenderTransformOrigin = "0.5,0.5"; $b.RenderTransform = New-Object Windows.Media.ScaleTransform 1, $alto
      if (Anima) {
        $k = New-Object Windows.Media.Animation.DoubleAnimation 0.28, $alto, (New-Object Windows.Duration ([TimeSpan]::FromMilliseconds(430 + 90 * $i)))
        $k.AutoReverse = $true; $k.RepeatBehavior = [Windows.Media.Animation.RepeatBehavior]::Forever; $k.EasingFunction = New-Object Windows.Media.Animation.SineEase
        [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($k, 15)  # 15 quadros bastam e quase não gastam
        $b.RenderTransform.BeginAnimation([Windows.Media.ScaleTransform]::ScaleYProperty, $k)
      }
      [void]$p.Children.Add($b); $i++
    }
  } elseif ($e -in "pergunta", "falhou", "terminou") {
    $g = New-Object Windows.Controls.Grid; $g.Width = $tam; $g.Height = $tam
    $c = New-Object Windows.Shapes.Ellipse; $c.Fill = Pincel $COR[$e]; [void]$g.Children.Add($c)
    if ($fluxo -eq "sua" -and -not $texto) {
      # Um olho: é para você olhar. O "certo" fica só para o que terminou.
      $m = New-Object Windows.Shapes.Path; $m.Data = [Windows.Media.Geometry]::Parse("M0,4 C2,1.2 4,0 6.5,0 C9,0 11,1.2 13,4 C11,6.8 9,8 6.5,8 C4,8 2,6.8 0,4 Z M6.5,3.9 L6.5,4.1"); $m.Stroke = Pincel "#1C1405"; $m.StrokeThickness = $tam * 0.085
      $m.StrokeStartLineCap = "Round"; $m.StrokeEndLineCap = "Round"; $m.StrokeLineJoin = "Round"; $m.Stretch = "Uniform"; $m.Width = $tam * 0.62; $m.HorizontalAlignment = "Center"; $m.VerticalAlignment = "Center"
    } elseif ($e -eq "terminou") {
      $m = New-Object Windows.Shapes.Path; $m.Data = [Windows.Media.Geometry]::Parse("M0,3.6 L2.9,6.5 L8.2,0.6"); $m.Stroke = Pincel "#000000"; $m.StrokeThickness = 1.9
      $m.StrokeStartLineCap = "Round"; $m.StrokeEndLineCap = "Round"; $m.StrokeLineJoin = "Round"; $m.Stretch = "Uniform"; $m.Width = $tam * 0.5; $m.HorizontalAlignment = "Center"; $m.VerticalAlignment = "Center"
    } else {
      $m = Texto $(if ($texto) { $texto } elseif ($e -eq "falhou" -or $fluxo -eq "erro") { "!" } else { "?" }) "#000000" ($tam * 0.68) "0,-1,0,0"; $m.FontWeight = "Bold"; $m.HorizontalAlignment = "Center"; $m.VerticalAlignment = "Center"
    }
    [void]$g.Children.Add($m); [void]$p.Children.Add($g)
  }
  $p
}
# O bichinho do agente (mod novo-agente): corpo e rosto, um por cima do outro. Sem imagem, a inicial do nome.
$imagens = @{}
function Imagem($arq) {
  if (-not $imagens.ContainsKey($arq)) {
    $b = $null
    try {
      $b = New-Object Windows.Media.Imaging.BitmapImage; $b.BeginInit(); $b.CacheOption = "OnLoad"; $b.DecodePixelWidth = 128
      $b.UriSource = New-Object Uri (Join-Path $Casa "mods\novo-agente\caras\$arq.png"); $b.EndInit(); $b.Freeze()
    } catch { $b = $null }
    $imagens[$arq] = $b
  }
  $imagens[$arq]
}
function Cara($a, $tam) {
  $g = New-Object Windows.Controls.Grid; $g.Width = $tam; $g.Height = $tam; $g.VerticalAlignment = "Center"
  if ($a.time -or $a.fluxo) {  # um time ou um fluxo: dois dos bichinhos dele, um na frente do outro
    $i = 0
    if ($a.fluxo -and @($a.fluxo.membros).Count -eq 1) { return Cara $a.fluxo.membros[0] $tam }
    foreach ($m in @($(if ($a.time) { $a.time } else { $a.fluxo }).membros | Select-Object -First 2)) { $k = Cara $m ($tam * 0.68); $k.HorizontalAlignment = $(if ($i) { "Right" } else { "Left" }); $k.VerticalAlignment = $(if ($i) { "Bottom" } else { "Top" }); [void]$g.Children.Add($k); $i++ }
    return $g
  }
  if ([string]$a.cara -match '^([a-z]+)-([a-z]+)-([a-z]+)$') {
    $f, $c, $o = $Matches[1], $Matches[2], $Matches[3]
    $rosto = switch (Estado-De $a) { "pergunta" { "pergunta" } "falhou" { "falhou" } default { "livre" } }
    foreach ($arq in "corpo-$f-$c", "rosto-$f-$o-$rosto") {
      $b = Imagem $arq; if (-not $b) { continue }
      $i = New-Object Windows.Controls.Image; $i.Source = $b; [Windows.Media.RenderOptions]::SetBitmapScalingMode($i, "HighQuality"); [void]$g.Children.Add($i)
    }
  }
  if (-not $g.Children.Count) {
    $c = New-Object Windows.Shapes.Ellipse; $c.Fill = Pincel "#3A3A3C"; [void]$g.Children.Add($c)
    $l = Texto ([string]$a.nome).Substring(0, [Math]::Min(1, ([string]$a.nome).Length)) "#FFFFFF" ($tam * 0.5) "0"; $l.FontWeight = "SemiBold"; $l.HorizontalAlignment = "Center"; $l.VerticalAlignment = "Center"; [void]$g.Children.Add($l)
  }
  $g
}
# Até três bichinhos, um atrás do outro. Sem ninguém, o favo do Bees.
function Turma($lista) {
  $p = New-Object Windows.Controls.StackPanel; $p.Orientation = "Horizontal"
  $n = 0
  $lista = @($lista | ForEach-Object { if ($_.time) { $_.time.membros } elseif ($_.fluxo) { $_.fluxo.membros } else { $_ } })
  foreach ($a in @($lista | Where-Object { $_ } | Select-Object -First 3)) { $k = Cara $a 64; if ($n) { $k.Margin = "-14,0,0,0" }; [void]$p.Children.Add($k); $n++ }
  if (-not $n) {
    $h = New-Object Windows.Shapes.Polygon; $h.Points = [Windows.Media.PointCollection]::Parse("32,10 51,21 51,43 32,54 13,43 13,21"); $h.Width = 64; $h.Height = 64
    $h.Stroke = Pincel "#F2B53A"; $h.StrokeThickness = 5; $h.StrokeLineJoin = "Round"; [void]$p.Children.Add($h)
  }
  $p
}
$ROTULO = @{ pergunta = "precisa de você"; falhou = "parou com erro"; trabalhando = "trabalhando"; ociosa = "livre" }

function Linha-Agente($a) {
  $e = Estado-De $a
  $d = New-Object Windows.Controls.DockPanel
  $k = Cara $a 32; $k.Margin = "0,0,11,0"; [Windows.Controls.DockPanel]::SetDock($k, "Left"); [void]$d.Children.Add($k)
  $h = if ($e -eq "trabalhando") { $x = Ha-Quanto $a; if ($x -ne "agora") { $x } }
  $q = if ($h) { "trabalhando há $h" } else { $ROTULO[$e] }
  $r = if ($e -eq "ociosa") { Texto "livre" $CINZA 12 } else { Sinal $e 20 $h }
  $r.VerticalAlignment = "Center"; $r.Margin = "10,0,2,0"; [Windows.Controls.DockPanel]::SetDock($r, "Right"); [void]$d.Children.Add($r)
  $w = New-Object Windows.Controls.StackPanel; $w.VerticalAlignment = "Center"
  $n = Texto $a.nome "#FFFFFF" 14; $n.FontWeight = "SemiBold"; $n.TextWrapping = "NoWrap"; $n.TextTrimming = "CharacterEllipsis"; [void]$w.Children.Add($n)
  $l = (@((Limpo $a.papel), (Lugar $a)) | Where-Object { $_ }) -join " · "
  if ($l) { $m = Texto $l $CINZA 12; $m.TextWrapping = "NoWrap"; $m.TextTrimming = "CharacterEllipsis"; [void]$w.Children.Add($m) }
  [void]$d.Children.Add($w)
  $b = Botao $d "Liso" "$($a.nome), $q" { param($o, $ev) Escolher $o.Tag } $a.address
  $b.HorizontalContentAlignment = "Stretch"; $b.Padding = "8,6"; $b.Margin = "-8,0"
  $b
}

function Campo($a, $acao, $dica) {
  $borda = New-Object Windows.Controls.Border
  $borda.CornerRadius = 20; $borda.BorderThickness = 1.5; $borda.BorderBrush = Pincel "#1C1C1E"; $borda.Background = Pincel "#1C1C1E"; $borda.Height = 40; $borda.Margin = "0,4,0,0"
  $g = New-Object Windows.Controls.DockPanel
  $seta = New-Object Windows.Shapes.Path; $seta.Data = [Windows.Media.Geometry]::Parse("M6,12 L6,1 M1,6 L6,1 L11,6"); $seta.Stroke = Pincel "#000000"; $seta.StrokeThickness = 2
  $seta.StrokeStartLineCap = "Round"; $seta.StrokeEndLineCap = "Round"; $seta.StrokeLineJoin = "Round"
  $env = Botao $seta "Cheio" "Enviar para $($a.nome)" { param($o, $ev) Enviar-Texto } $null
  $env.Padding = "0"; $env.Width = 30; $env.Height = 30; $env.Margin = "4,0,3.5,0"; $env.ToolTip = "Enviar"; [Windows.Controls.DockPanel]::SetDock($env, "Right")
  $env.IsEnabled = -not $S.enviando
  [void]$g.Children.Add($env)
  $grade = New-Object Windows.Controls.Grid
  $fantasma = Texto $dica $CINZA 13.5 "15,0,8,1"; $fantasma.VerticalAlignment = "Center"; $fantasma.TextWrapping = "NoWrap"; $fantasma.TextTrimming = "CharacterEllipsis"; $fantasma.IsHitTestVisible = $false
  $t = New-Object Windows.Controls.TextBox
  $t.Background = [Windows.Media.Brushes]::Transparent; $t.Foreground = Pincel "#FFFFFF"; $t.FontSize = 13.5; $t.CaretBrush = Pincel "#F2B53A"; $t.BorderThickness = 0
  $t.VerticalContentAlignment = "Center"; $t.Padding = "12,0,0,1"; $t.MaxLength = $(if ($acao -eq "livre") { 1000 } else { 2000 }); $t.FocusVisualStyle = $null
  [Windows.Automation.AutomationProperties]::SetName($t, $dica)
  $chave = "$($a.address)|$acao|$($a.pergunta.texto)|$($a.pergunta.vez)"
  $t.Tag = @{ address = $a.address; vez = $a.pergunta.vez; acao = $acao; nome = $a.nome; chave = $chave; fantasma = $fantasma; borda = $borda }
  $t.Add_TextChanged({ param($o, $ev) $S.rascunhos[$o.Tag.chave] = $o.Text; $o.Tag.fantasma.Visibility = $(if ($o.Text) { "Hidden" } else { "Visible" }) })
  $t.Add_PreviewMouseLeftButtonDown({ param($o, $ev) Pegar-Teclado; [void]$o.Focus() })
  $t.Add_GotKeyboardFocus({ param($o, $ev) $o.Tag.borda.BorderBrush = Pincel "#8E8E93" })
  $t.Add_LostKeyboardFocus({ param($o, $ev) $o.Tag.borda.BorderBrush = Pincel "#1C1C1E" })
  $t.Add_KeyDown({ param($o, $ev) if ($ev.Key -eq "Return") { $ev.Handled = $true; Enviar-Texto } })
  if ($S.rascunhos[$chave]) { $t.Text = $S.rascunhos[$chave]; $t.CaretIndex = $t.Text.Length }
  [void]$grade.Children.Add($fantasma); [void]$grade.Children.Add($t)
  [void]$g.Children.Add($grade); $borda.Child = $g
  $S.campo = $t
  $borda
}

function Enviar-Texto {
  $t = $S.campo
  if (-not $t -or $S.enviando) { return }
  $v = $t.Text.Trim()
  if (-not $v) { Pegar-Teclado; [void]$t.Focus(); return }
  $S.chaveCampo = $t.Tag.chave
  Pedir $t.Tag.acao $(if ($t.Tag.acao -eq "timeEnviar") { @{ time = $t.Tag.address.Substring(5); texto = $v } } elseif ($t.Tag.acao -eq "fluxoResponder") { @{ fluxo = $t.Tag.address.Substring(6); vez = $t.Tag.vez; acao = "mudar"; nota = $v } } else { @{ address = $t.Tag.address; texto = $v } }) "Enviado para $($t.Tag.nome)."
}

# O time: quem faz o quê, com Parar; ou a última resposta e um campo para o próximo pedido.
$VIVA = @{ fila = "na fila"; ocupado = "ocupado"; abrindo = "abrindo"; trabalhando = "trabalhando"; pergunta = "precisa de você" }
$FEITA = @{ pronta = "pronto"; parada = "parado"; erro = "não conseguiu" }
function Detalhe-Time($a) {
  $c = New-Object Windows.Controls.StackPanel; $t = $a.time
  foreach ($p in @($t.pedidos | Where-Object { $_ })) {
    $partes = @($p.partes | Where-Object { $_ }); if (-not $partes.Count -and $p.vez) { $partes = @($p.vez) }
    foreach ($x in $partes) {
      $d = New-Object Windows.Controls.DockPanel; $d.Margin = "0,0,0,9"
      $k = Cara $x 30; $k.Margin = "0,0,10,0"; [Windows.Controls.DockPanel]::SetDock($k, "Left"); [void]$d.Children.Add($k)
      if ($VIVA[[string]$x.estado]) {
        $b = Botao "Parar" $null "Parar $($x.nome)" { param($o, $ev) if (-not $S.enviando) { Pedir "timeParar" $o.Tag.dados "$($o.Tag.nome) parou." } } @{ nome = $x.nome; dados = $(if (@($p.partes | Where-Object { $_ }).Count) { @{ time = $t.id; pedido = $p.id; parte = $x.id } } else { @{ time = $t.id; pedido = $p.id } }) }
        $b.Padding = "12,5"; $b.Margin = "10,0,0,0"; $b.VerticalAlignment = "Center"; $b.IsEnabled = -not $S.enviando; [Windows.Controls.DockPanel]::SetDock($b, "Right"); [void]$d.Children.Add($b)
      }
      $w = New-Object Windows.Controls.StackPanel; $w.VerticalAlignment = "Center"
      $e = $(if ($VIVA[[string]$x.estado]) { $VIVA[[string]$x.estado] } else { $FEITA[[string]$x.estado] })
      $n = Texto "$($x.nome) · $e" "#FFFFFF" 13.5; $n.FontWeight = "SemiBold"; $n.TextWrapping = "NoWrap"; $n.TextTrimming = "CharacterEllipsis"; [void]$w.Children.Add($n)
      $r = Texto $(if ($p.juntando) { "Juntando tudo no resultado final" } else { Limpo $x.resumo }) $CINZA 12.5; $r.TextWrapping = "NoWrap"; $r.TextTrimming = "CharacterEllipsis"; [void]$w.Children.Add($r)
      [void]$d.Children.Add($w); [void]$c.Children.Add($d)
    }
  }
  if (-not @($t.pedidos | Where-Object { $_ }).Count -and $t.ultima) {
    $q = Texto $t.ultima.nome $CINZA 12.5 "2,0,2,2"; [void]$c.Children.Add($q)
    $tb = Texto (([string]$t.ultima.texto -replace '(?m)^#{1,4}\s+', '' -replace '\*\*|`', '').Trim()) "#FFFFFF" 14 "2,0,2,10"; $tb.LineHeight = 20; $tb.MaxHeight = 200; $tb.TextTrimming = "CharacterEllipsis"
    [void]$c.Children.Add($tb)
  }
  [void]$c.Children.Add((Campo $a "timeEnviar" "Pedir algo ao time"))
  $b = Botao "Ver no Escritório" "Liso" "Ver o time $($a.nome) no Escritório" { param($o, $ev) Pedir "painel" @{ nome = "escritorio" } "Abrindo o Escritório." } $null
  $b.HorizontalAlignment = "Left"; $b.Margin = "-6,5,0,0"; [void]$c.Children.Add($b)
  $c
}

# O fluxo: o que chegou para você conferir, com Aprovar e o campo para pedir mudança.
function Detalhe-Fluxo($a) {
  $c = New-Object Windows.Controls.StackPanel; $f = $a.fluxo; $sit = $f.situacao
  if ($sit.texto) { $tb = Texto $sit.texto "#FFFFFF" 15 "2,0,2,12"; $tb.LineHeight = 20; if ($sit.estado -ne "andando") { $tb.FontWeight = "SemiBold" }; [void]$c.Children.Add($tb) }
  if ($sit.estado -in "sua", "pronto" -and $f.previa) {
    # Quem entregou em cinza, título em destaque, o resto corrido.
    $tb = Texto "" "#E5E5EA" 14 "2,0,2,12"; $tb.LineHeight = 20; $tb.MaxHeight = 182; $tb.TextTrimming = "CharacterEllipsis"
    $linhas = @(([string]$f.previa -replace '\*\*|`', '' -replace '(?m)^\s*[-*]\s+', "$([char]0x2022) ").Trim() -split "\r?\n" | Where-Object { $_.Trim() }); $i = 0
    foreach ($l in $linhas) {
      $t = New-Object Windows.Documents.Run ($l -replace '^#{1,6}\s+', '' -replace '^(.{1,40} entregou):$', '$1')
      if ($l -match '^.{1,40} entregou:$') { $t.Foreground = Pincel $CINZA; $t.FontSize = 12 } elseif ($l -match '^#{1,6}\s') { $t.Foreground = Pincel "#FFFFFF"; $t.FontWeight = "SemiBold" }
      if ($i++) { [void]$tb.Inlines.Add((New-Object Windows.Documents.LineBreak)) }; [void]$tb.Inlines.Add($t)
    }
    [void]$c.Children.Add($tb)
  }
  if ($sit.estado -in "sua", "erro") {
    $g = New-Object Windows.Controls.Primitives.UniformGrid; $g.Rows = 1; $i = 0
    $ops = @(if ($sit.estado -eq "sua") { , @("Aprovar", "aprovar", "Aprovado. $($a.nome) continua.") } else { @("Tentar de novo", "denovo", "Tentando de novo."), @("Seguir sem $($sit.quem)".Trim(), "seguir", "Seguindo sem essa parte.") })
    foreach ($o in $ops) {
      $b = Botao $o[0] $(if ($i -or $sit.texto -match "limite de uso") { $null } else { "Ambar" }) "$($o[0]): $($a.nome)" {
        param($o, $ev)
        if ($S.enviando -or [DateTime]::Now -lt $S.liberaEm) { return }
        Pedir "fluxoResponder" $o.Tag.dados $o.Tag.aviso
      } @{ aviso = $o[2]; dados = @{ fluxo = $f.id; vez = $sit.vez; acao = $o[1] } }
      $b.Padding = "12,9"; $b.Margin = $(if ($i) { "4,0,0,4" } elseif ($ops.Count -gt 1) { "0,0,4,4" } else { "0,0,0,4" }); $b.IsEnabled = -not $S.enviando; [void]$g.Children.Add($b); $i++
    }
    [void]$c.Children.Add($g)
    if ($sit.estado -eq "sua") { [void]$c.Children.Add((Campo $a "fluxoResponder" "Ou diga o que mudar")) }
  }
  $b = Botao "Ver no Escritório" "Liso" "Ver o fluxo $($a.nome) no Escritório" { param($o, $ev) Pedir "painel" @{ nome = "escritorio" } "Abrindo o Escritório." } $null
  $b.HorizontalAlignment = "Left"; $b.Margin = "-6,5,0,0"; [void]$c.Children.Add($b)
  $c
}

function Detalhe($a) {
  if ($a.fluxo) { return Detalhe-Fluxo $a }
  if ($a.time) { return Detalhe-Time $a }
  $c = New-Object Windows.Controls.StackPanel
  $e = Estado-De $a
  $mostrar = $null
  if ($e -eq "pergunta") {
    $q = $a.pergunta; $tx = ([string]$q.texto).Trim()
    $tb = Texto $(if ($tx) { $tx } else { "Está esperando você no terminal." }) "#FFFFFF" 15 "2,0,2,12"; $tb.LineHeight = 21
    [void]$c.Children.Add($tb)
    $ops = @($q.opcoes | Where-Object { $_ })
    # Duas respostas curtas ficam lado a lado; o resto, uma embaixo da outra.
    $par = $ops.Count -eq 2 -and -not @($ops | Where-Object { ($_.desc -and (Limpo $_.desc) -ne (Limpo $_.texto)) -or (Limpo $_.texto).Length -gt 22 }).Count
    $onde = if ($par) { New-Object Windows.Controls.Primitives.UniformGrid } else { New-Object Windows.Controls.StackPanel }
    if ($par) { $onde.Columns = 2; $onde.Rows = 1 }
    $i = 0
    foreach ($o in $ops) {
      $p = New-Object Windows.Controls.StackPanel
      $n = Texto (Limpo $o.texto) "#FFFFFF" 14; $n.FontWeight = "SemiBold"; if ($par) { $n.TextAlignment = "Center" }; [void]$p.Children.Add($n)
      if ($o.desc -and (Limpo $o.desc) -ne (Limpo $o.texto)) { [void]$p.Children.Add((Texto (Limpo $o.desc) $CINZA 12.5 "0,1,0,0")) }
      $b = Botao $p $null "$($o.n). $(Limpo $o.texto)" {
        param($o, $ev)
        # A pergunta acabou de aparecer ou mudar: ignora o clique que era para a tela anterior.
        if ($S.enviando -or [DateTime]::Now -lt $S.liberaEm) { return }
        Pedir "opcao" @{ address = $o.Tag.address; n = $o.Tag.n } "Resposta enviada para $($o.Tag.nome)."
      } @{ address = $a.address; n = [string]$o.n; nome = $a.nome }
      $b.HorizontalContentAlignment = "Stretch"; $b.Margin = $(if ($par) { if ($i) { "4,0,0,6" } else { "0,0,4,6" } } else { "0,0,0,6" }); $b.IsEnabled = -not $S.enviando
      [void]$onde.Children.Add($b); $i++
    }
    [void]$c.Children.Add($onde)
    if ($q.livre) { [void]$c.Children.Add((Campo $a "livre" "Ou escreva outra resposta")) }
    elseif (-not $ops.Count) { [void]$c.Children.Add((Texto "Essa pergunta precisa ser respondida no terminal." $CINZA 13 "2,0,2,8")); $mostrar = "Cheio" }
  } elseif ($e -eq "falhou") {
    [void]$c.Children.Add((Texto "O motivo está no terminal. Se preferir, escreva o que fazer." "#FFFFFF" 14 "2,0,2,6"))
    [void]$c.Children.Add((Campo $a "texto" "Mensagem para $($a.nome)"))
  } elseif ($e -eq "ociosa") {
    [void]$c.Children.Add((Campo $a "texto" "Mensagem para $($a.nome)"))
  } else {
    [void]$c.Children.Add((Texto "Dá para escrever aqui quando terminar." $CINZA 13 "2,0,2,2"))
  }
  $f = New-Object Windows.Controls.StackPanel; $f.Orientation = "Horizontal"; $f.Margin = $(if ($mostrar) { "0,2,0,0" } else { "-6,5,0,0" })
  [void]$f.Children.Add((Botao "Mostrar no app" $(if ($mostrar) { $mostrar } else { "Liso" }) "Mostrar $($a.nome) no app" { param($o, $ev) Pedir "abrir" @{ address = $o.Tag } "Aberto no Bees." } $a.address))
  if ($e -eq "falhou") {
    [void]$f.Children.Add((Botao "Dispensar aviso" "Liso" "Dispensar o aviso de $($a.nome)" { param($o, $ev) $S.dispensados[$o.Tag.address] = "$($o.Tag.desde)"; $S.escolhido = $null; $S.desenho = ""; Atualizar } $a))
  }
  [void]$c.Children.Add($f)
  $c
}
function Risco { $l = New-Object Windows.Controls.Border; $l.Height = 1; $l.Background = Pincel "#1FFFFFFF"; $l.Margin = "2,7,2,5"; $l }

# De quem o painel fala: quem você escolheu, quem chama, o time que está trabalhando, ou o único que existe.
function Selecionado {
  $um = $S.agentes | Where-Object { $_.address -eq $S.escolhido } | Select-Object -First 1
  if (-not $um) { $um = @(@(Com-Estado "pergunta") + @(Com-Estado "falhou") | Where-Object { $_ }) | Select-Object -First 1 }
  if (-not $um) { $um = @(Com-Estado "trabalhando" | Where-Object { $_.time -or $_.fluxo }) | Select-Object -First 1 }
  if (-not $um -and $S.agentes.Count -eq 1) { $um = $S.agentes[0] }
  $um
}

function Desenhar-Painel {
  $ordem = @(@(Com-Estado "pergunta") + @(Com-Estado "falhou") + @(Com-Estado "trabalhando") + @(Com-Estado "ociosa") | Where-Object { $_ })
  $sel = Selecionado
  # O "Aprovado" de antes não fica em cima de uma falha ou pergunta nova.
  $aviso = if ([DateTime]::Now -lt $S.avisoAte -and -not ($S.aviso.ok -and $sel.pergunta)) { $S.aviso } else { $null }
  # Só redesenha quando algo que aparece mudou (senão o que você está digitando piscaria).
  $chave = "$($sel.address)|$($S.enviando)|$($aviso.texto)|$($Rede.ligada)|$($Rede.erro)|" +
    (($ordem | ForEach-Object { "$($_.address),$($_.nome),$($_.cara),$($_.papel),$(Lugar $_),$(Estado-De $_),$(if ((Estado-De $_) -eq 'trabalhando') { Ha-Quanto $_ })" }) -join ";") + "|" + $(if ($sel.pergunta) { ConvertTo-Json $sel.pergunta -Compress -Depth 5 }) + $(if ($sel.time) { ConvertTo-Json @($sel.time.pedidos, $sel.time.ultima.id) -Compress -Depth 5 }) + $(if ($sel.fluxo) { ConvertTo-Json @($sel.fluxo.situacao, $sel.fluxo.previa) -Compress -Depth 5 })
  if ($chave -eq $S.desenho) { return }
  $S.desenho = $chave
  $perg = "$($sel.address)|$(if ($sel.pergunta) { ConvertTo-Json $sel.pergunta -Compress -Depth 5 })"
  if ($perg -ne $S.pergunta) { $S.pergunta = $perg; $S.liberaEm = [DateTime]::Now.AddMilliseconds(450); $ui.Rolo.ScrollToTop(); if ($S.aberta) { Surgir } }
  $tinhaFoco = $S.campo -and $S.campo.IsKeyboardFocused
  $chaveAntes = if ($S.campo) { $S.campo.Tag.chave }
  $S.campo = $null
  $C = $ui.Corpo.Children; $C.Clear()
  if ($aviso -or $S.enviando) {
    $t = Texto $(if ($S.enviando) { "Enviando…" } else { $aviso.texto }) $(if ($S.enviando) { $CINZA } elseif ($aviso.ok) { $COR.terminou } else { "#FF8A80" }) 13 "2,0,2,9"
    [Windows.Automation.AutomationProperties]::SetLiveSetting($t, "Polite")
    [void]$C.Add($t)
  }
  if ($sel) { [void]$C.Add((Detalhe $sel)) }
  $resto = @($ordem | Where-Object { $_.address -ne $sel.address })
  if (-not $Rede.ligada) { [void]$C.Add((Texto $(if ($Rede.erro) { $Rede.erro } else { "Ligando a ponte do Escritório…" }) $CINZA 13.5 "2,2,2,4")) }
  elseif (-not $ordem.Count) { [void]$C.Add((Texto "Nenhum agente aberto agora." $CINZA 13.5 "2,2,2,4")) }
  if ($sel -and $resto.Count) { [void]$C.Add((Risco)) }
  foreach ($a in $resto) { [void]$C.Add((Linha-Agente $a)) }
  [void]$C.Add((Risco))
  $f = New-Object Windows.Controls.StackPanel; $f.Orientation = "Horizontal"; $f.Margin = "-8,0,0,-4"
  [void]$f.Children.Add((Botao "Novo agente" "Liso" "Novo agente" { param($o, $ev) Pedir "painel" @{ nome = "novo-agente" } "Aberto no Bees." } $null))
  [void]$f.Children.Add((Botao "Escritório" "Liso" "Abrir o Escritório" { param($o, $ev) Pedir "painel" @{ nome = "escritorio" } "Abrindo o Escritório." } $null))
  [void]$f.Children.Add((Botao "Ajustes" "Liso" "Ajustes da ilha" { param($o, $ev) Pedir "painel" @{ nome = "ilha" } "Ajustes abertos no Bees." } $null))
  [void]$C.Add($f)
  if ($tinhaFoco -and $S.campo -and $S.campo.Tag.chave -eq $chaveAntes) { [void]$S.campo.Focus() }
}

# O conteúdo chega depois da forma: aparece desfocado e um pouco acima, e assenta.
$desce = New-Object Windows.Media.TranslateTransform; $ui.Corpo.RenderTransform = $desce
function Surgir {
  if (-not (Anima)) { return }
  Levar $ui.Corpo ([Windows.UIElement]::OpacityProperty) 1.0 260 0.0 70
  Levar $desce ([Windows.Media.TranslateTransform]::YProperty) 0.0 "fecha" -10.0
  $b = New-Object Windows.Media.Effects.BlurEffect; $b.Radius = 0; $ui.Corpo.Effect = $b
  $k = New-Object Windows.Media.Animation.DoubleAnimation 10, 0, (New-Object Windows.Duration ([TimeSpan]::FromMilliseconds(260)))
  $k.Add_Completed({ $ui.Corpo.Effect = $null })
  $b.BeginAnimation([Windows.Media.Effects.BlurEffect]::RadiusProperty, $k)
}

function Fazendo($t) {
  $p = @($t.pedidos)[0]; $x = @($p.partes | Where-Object { $_ })
  if ($x.Count) { "esperando $(@($x | Where-Object { $VIVA[[string]$_.estado] } | ForEach-Object { $_.nome }) -join ' e ') · $($p.prontas)/$($p.total)" }
  elseif ($p.juntando) { "$($p.vez.nome) está juntando tudo" } else { "$($p.vez.nome) está cuidando" }
}

# O topo é o mesmo nos três tamanhos: bichinho à esquerda, o que dizer, sinal à direita.
function Desenhar-Capsula {
  $p = @(Com-Estado "pergunta"); $f = @(Com-Estado "falhou"); $t = @(Com-Estado "trabalhando")
  $e = if ($p.Count) { "pergunta" } elseif ($f.Count) { "falhou" } elseif ($t.Count) { "trabalhando" } else { "ociosa" }
  $lista = @(switch ($e) { "pergunta" { $p } "falhou" { $f } "trabalhando" { $t } })
  $nome = if ($lista.Count) { [string]$lista[0].nome }
  $frase = switch ($e) {
    "pergunta" { if ($lista.Count -gt 1) { "$($lista.Count) $(if (@($lista | Where-Object { $_.fluxo }).Count) { "pedidos" } else { "agentes" }) precisam de você" } else { $q = Limpo $lista[0].pergunta.texto; if ($q) { "$nome`: $q" } else { "$nome precisa de você" } } }
    "falhou" { if ($lista.Count -gt 1) { "$($lista.Count) agentes pararam com erro" } else { "$nome parou com erro" } }
    "trabalhando" { if ($lista.Count -eq 1 -and $lista[0].time) { "$nome`: $(Fazendo $lista[0].time)" } elseif ($lista.Count -eq 1 -and $lista[0].fluxo) { "$nome`: etapa $($lista[0].fluxo.situacao.etapa) de $($lista[0].fluxo.total)" } elseif ($lista.Count -gt 1) { "$($lista.Count) agentes trabalhando" } else { "$nome trabalhando" } }
    "ociosa" { if ($Rede.ligada) { "Ninguém precisa de você" } else { "Ligando…" } }
  }
  $alvo = if ($S.alerta) { $S.agentes | Where-Object { $_.address -eq $S.alerta.address } | Select-Object -First 1 }
  if ($S.alerta -and (-not $alvo -or $S.aberta)) { $S.alerta = $null }
  $S.modo = if ($S.aberta) { "aberta" } elseif ($S.alerta) { "aviso" } elseif ($S.sobre) { "espiada" } else { "capsula" }
  $sel = if ($S.aberta) { Selecionado }
  $S.estado = $e
  $S.oculta = ($e -eq "ociosa") -and $S.modo -notin "aberta", "aviso" -and $S.ajustes.ociosa -eq $false

  $sub = ""; $quem = if ($lista.Count) { $lista } else { $S.agentes }; $sinal = $e; $texto = ""
  if ($S.modo -eq "aviso") {
    $quem = @($alvo); $sinal = $S.alerta.tipo; $titulo = [string]$alvo.nome
    $sub = switch ($sinal) { "pergunta" { $q = Limpo $alvo.pergunta.texto; if ($q) { $(if ($alvo.fluxo.situacao.estado -eq "sua") { "Sua vez: " }) + $q } else { "Precisa de você" } } "falhou" { "Parou com erro" } default { if ($alvo.time) { "Resposta pronta" } else { "Terminou" } } }
    $frase = "$titulo`: $sub"
  } elseif ($sel) {
    $quem = @($sel); $sinal = Estado-De $sel; $titulo = [string]$sel.nome
    $sub = (@((Limpo $sel.papel), (Lugar $sel), $(if ($sinal -ne "trabalhando") { $ROTULO[$sinal] })) | Where-Object { $_ }) -join " · "
    if ($sel.time -and $sinal -eq "trabalhando") { $sub = Fazendo $sel.time }
    if ($sel.fluxo -and $sinal -ne "ociosa") { $sub = "Etapa $($sel.fluxo.situacao.etapa) de $($sel.fluxo.total)" + $(if ($sinal -eq "pergunta") { if ($sel.fluxo.situacao.estado -eq "sua") { ", sua vez" } else { ", precisa de você" } }) }
    if ($sinal -eq "trabalhando") { $texto = Ha-Quanto $sel }
  } else {
    $titulo = $frase
    if ($S.aberta) { $n = @(Com-Estado "ociosa" | Where-Object { -not $_.time -and -not $_.fluxo }).Count; $sub = if (-not $S.agentes.Count) { "Nenhum agente aberto" } elseif ($n) { if ($n -eq 1) { "1 livre" } else { "$n livres" } } else { "" } }
    if ($e -eq "trabalhando") { $texto = Ha-Quanto $lista[0] } elseif ($lista.Count -gt 1) { $texto = "$($lista.Count)" }
  }
  if ($texto -eq "agora") { $texto = "" }
  $chave = "$($S.modo)|$titulo|$sub|$sinal|$texto|$(($quem | Where-Object { $_ } | Select-Object -First 3 | ForEach-Object { "$($_.cara)$($_.nome)$(Estado-De $_)" }) -join ',')"
  if ($chave -eq $S.capsula) { return }
  $S.capsula = $chave
  $grande = $S.modo -in "aviso", "aberta"
  $ui.Quem.Child = Turma $quem
  $ui.Lado.Children.Clear()
  if ($sinal -ne "ociosa") { [void]$ui.Lado.Children.Add((Sinal $sinal $(if ($grande) { 26 } else { 20 }) $texto $(if (@($quem).Count -eq 1 -and @($quem)[0].fluxo) { @($quem)[0].fluxo.situacao.estado }))) }
  $ui.Frase.Text = $titulo; $ui.Frase.FontSize = $(if ($grande) { 17 } else { 13 })
  $ui.Sub.Text = $sub; $ui.Sub.Visibility = $(if ($sub) { "Visible" } else { "Collapsed" })
  $ui.Dizeres.Visibility = $(if ($S.modo -eq "capsula") { "Hidden" } else { "Visible" })
  $ui.Dizeres.Margin = $(if ($grande) { "13,0,0,1" } else { "9,0,0,1" })
  $ui.Lado.Margin = $(if ($grande) { "12,0,20,0" } else { "10,0,9,0" })
  # Um brilho leve da cor do estado, só para quem chama. A cápsula calma não tem efeito nenhum.
  $brilho = if ($sinal -in "pergunta", "falhou") { $COR[$sinal] } elseif ($grande) { "#000000" } else { "" }
  if ($brilho -ne $S.brilho) {
    $S.brilho = $brilho; $ui.Fundo.Effect = $null
    if ($brilho) { $d = New-Object Windows.Media.Effects.DropShadowEffect; $d.Color = (Pincel $brilho).Color; $d.BlurRadius = 18; $d.ShadowDepth = 0; $d.Opacity = $(if ($brilho -eq "#000000") { 0.6 } else { 0.5 }); $ui.Fundo.Effect = $d }
  }
  [Windows.Automation.AutomationProperties]::SetName($ui.Topo, "$($frase -replace '([.?!])$', ''). " + $(if ($S.aberta) { "Fechar" } else { "Abrir" }))
}

# O tamanho de cada modo, e a mola que leva de um ao outro.
function Medir {
  $inf = New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)
  $cara = 24.0; $folga = 7.0
  if ($S.aberta) {
    $ui.Corpo.Measure((New-Object Windows.Size $LARGURA, ([double]::PositiveInfinity)))
    $topo = 80.0; $cara = 52.0; $folga = 16.0; $l = $LARGURA; $raio = 38.0
    $a = 78 + [Math]::Min(500, $ui.Corpo.DesiredSize.Height)
    $ui.Rolo.VerticalScrollBarVisibility = $(if ($ui.Corpo.DesiredSize.Height -gt 500) { "Auto" } else { "Hidden" })
  } elseif ($S.modo -eq "aviso") {
    $topo = 80.0; $cara = 54.0; $folga = 15.0; $l = 384.0; $a = 80.0; $raio = 40.0
  } else {
    $topo = $(if ($S.modo -eq "espiada") { 40.0 } else { 36.0 })
    $ui.Quem.Child.Measure($inf); $ui.Lado.Measure($inf)
    $l = $folga + $cara * $ui.Quem.Child.DesiredSize.Width / 64 + $ui.Lado.DesiredSize.Width
    if ($S.modo -eq "espiada") { $ui.Dizeres.Measure($inf); $l = [Math]::Min(400, $l + $ui.Dizeres.DesiredSize.Width + 8) } else { $l = [Math]::Max(112, $l + 26) }
    $a = $topo; $raio = $topo / 2
  }
  $l = [Math]::Ceiling($l); $a = [Math]::Ceiling($a)
  $medida = "$l|$a|$cara"
  if ($medida -eq $S.medida) { return }
  $jeito = if (-not $S.medida) { $null } elseif ($a -lt $S.alt -or ($a -eq $S.alt -and $l -lt $S.larg)) { "fecha" } else { "abre" }
  $S.medida = $medida; $S.larg = $l; $S.alt = $a
  if ($S.modo -ne "capsula" -and $J.Height -ne $ALTA) { $J.Height = $ALTA }
  $S.encolheEm = [DateTime]::Now.AddMilliseconds(700)
  $S.mover = @{ ret = (New-Object Windows.Rect (($J.Width - $l) / 2), $CIMA, $l, $a); raio = [double]$raio; topo = [double]$topo; cara = [double]$cara; folga = $folga; jeito = $jeito; dizer = $S.modo -ne "capsula" }
  # A mola só parte depois que o conteúdo novo foi desenhado: senão o começo dela se perde nesse tempo.
  if ($jeito) { [void]$J.Dispatcher.BeginInvoke([Windows.Threading.DispatcherPriority]::Loaded, [Action]{ try { Mover } catch { Anotar $_ } }) } else { Mover }
}
function Mover {
  $m = $S.mover; if (-not $m) { return }
  $S.mover = $null; $jeito = $m.jeito
  Levar $FORMA ([Windows.Media.RectangleGeometry]::RectProperty) $m.ret $jeito
  Levar $FORMA ([Windows.Media.RectangleGeometry]::RadiusXProperty) $m.raio $jeito
  Levar $FORMA ([Windows.Media.RectangleGeometry]::RadiusYProperty) $m.raio $jeito
  Levar $ui.Topo ([Windows.Controls.Canvas]::LeftProperty) ([double]$m.ret.X) $jeito
  Levar $ui.Topo ([Windows.FrameworkElement]::WidthProperty) ([double]$m.ret.Width) $jeito
  Levar $ui.Topo ([Windows.FrameworkElement]::HeightProperty) $m.topo $jeito
  Levar $ui.Quem ([Windows.FrameworkElement]::HeightProperty) $m.cara $jeito
  $ui.Quem.Margin = New-Object Windows.Thickness $m.folga, 0, 0, 0
  if ($jeito -and $m.dizer) { Levar $ui.Dizeres ([Windows.UIElement]::OpacityProperty) 1.0 220 0.0 60 }
}

function Atualizar {
  Desenhar-Capsula
  # Fechada, o painel já fica pronto atrás (fora da hora de uma mola): abrir é só mover.
  if ($S.aberta -or [DateTime]::Now -gt $S.encolheEm) { Desenhar-Painel }
  Medir
  $v = if ($S.oculta -or $S.telaCheia) { "Hidden" } else { "Visible" }
  if ($ui.Caixa.Visibility -ne $v) { $ui.Caixa.Visibility = $v }
}
function Escolher($address) { $S.escolhido = $address; $S.aviso = $null; $S.desenho = ""; Atualizar }
function Abrir-Fechar([bool]$abrir) {
  $S.aberta = $abrir; $S.escolhido = $null
  $S.alerta = $null
  if ($abrir) { $ui.Rolo.IsEnabled = $true; $ui.Rolo.Visibility = "Visible"; $S.liberaEm = [DateTime]::Now.AddMilliseconds(450); Surgir }
  else {
    $S.aviso = $null; Soltar-Teclado
    $S.sobre = $false  # fechou: volta direto para a cápsula, mesmo com o mouse em cima
    if (Anima) {
      $k = New-Object Windows.Media.Animation.DoubleAnimation 0, (New-Object Windows.Duration ([TimeSpan]::FromMilliseconds(130)))
      $k.Add_Completed({ if (-not $S.aberta) { $ui.Rolo.Visibility = "Hidden"; $ui.Rolo.IsEnabled = $false } })
      $ui.Corpo.BeginAnimation([Windows.UIElement]::OpacityProperty, $k)
    } else { $ui.Rolo.Visibility = "Hidden"; $ui.Rolo.IsEnabled = $false }
  }
  Atualizar
}

# ---------------- teclado: a ilha só pega o foco quando você clica para escrever ----------------
$GWL = -20; $SEM_FOCO = 0x08000000; $FERRAMENTA = 0x80
# A última janela que não é a ilha: é para ela que o teclado volta, seja como for que a ilha o pegou.
function Lembrar-Janela { $f = [Bees.Nativo]::GetForegroundWindow(); if ($f -ne $S.hwnd -and $f -ne [IntPtr]::Zero) { $S.devolver = $f } }
function Pegar-Teclado {
  Lembrar-Janela
  [void][Bees.Nativo]::SetWindowLong($S.hwnd, $GWL, ([Bees.Nativo]::GetWindowLong($S.hwnd, $GWL) -band (-bnot $SEM_FOCO)))
  [void]$J.Activate()
}
function Soltar-Teclado {
  if ($S.hwnd -eq [IntPtr]::Zero) { return }
  # Se o teclado ainda está aqui, volta para a janela em que você estava.
  if ($S.devolver -and [Bees.Nativo]::GetForegroundWindow() -eq $S.hwnd) { [void][Bees.Nativo]::SetForegroundWindow($S.devolver) }
  [void][Bees.Nativo]::SetWindowLong($S.hwnd, $GWL, ([Bees.Nativo]::GetWindowLong($S.hwnd, $GWL) -bor $SEM_FOCO -bor $FERRAMENTA))
}
# Compara com a foto anterior: quem passou a chamar, quem falhou e quem terminou ganha um aviso.
function Avisar {
  $agora = @{}; $novo = $null
  foreach ($a in $S.agentes) {
    $e = Estado-De $a; $agora[$a.address] = $e
    if ($null -eq $S.antes) { continue }
    $era = $S.antes[$a.address]
    if ($e -eq $era) { continue }
    $tipo = if ($e -in "pergunta", "falhou") { $e } elseif ($era -eq "trabalhando" -and $e -eq "ociosa") { "terminou" }
    if ($tipo -and ($tipo -ne "terminou" -or -not $novo)) { $novo = @{ address = $a.address; tipo = $tipo; ate = [DateTime]::Now.AddSeconds($(if ($tipo -eq "terminou") { 4 } else { 7 })) } }
  }
  if ($Rede.ligada) { $S.antes = $agora }
  if ($S.alerta -and $S.alerta.tipo -ne "terminou" -and $agora[$S.alerta.address] -ne $S.alerta.tipo) { $S.alerta = $null }  # já foi respondida
  if ($novo -and -not $S.aberta -and ($novo.tipo -ne "terminou" -or -not $S.alerta)) { $S.alerta = $novo }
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
$ui.Topo.Add_Click({
  if ($S.arrastou) { $S.arrastou = $false; return }
  $de = if (-not $S.aberta -and $S.alerta) { $S.alerta.address }
  Abrir-Fechar (-not $S.aberta)
  if ($de) { Escolher $de }
})
$ui.Caixa.Add_MouseEnter({ $S.sobre = $true; Atualizar })
$ui.Caixa.Add_MouseLeave({ $S.sobre = $false; Atualizar })

# ---------------- o relógio da janela ----------------
function Bater {
  $agora = [DateTime]::Now
  Lembrar-Janela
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
    try { $S.agentes = Juntar-Times (ConvertFrom-Json $Rede.foto) } catch { }
    Avisar
  }
  if (-not $Rede.ligada -and $S.agentes.Count) {
    # Sem ponte há mais de 5 s: melhor não mostrar nada do que mostrar coisa velha.
    if (-not $S.caiu) { $S.caiu = $agora } elseif (($agora - $S.caiu).TotalSeconds -gt 5) { $S.agentes = @() }
  } elseif ($Rede.ligada) { if ($S.caiu) { $S.caiu = $null; $S.versao = -1 } }
  if ($S.modo -eq "capsula" -and $J.Height -ne $BAIXA -and $agora -gt $S.encolheEm) { $J.Height = $BAIXA }
  if ($S.alerta) {
    if ($S.sobre -and ($S.alerta.ate - $agora).TotalSeconds -lt 1.5) { $S.alerta.ate = $agora.AddSeconds(1.5) }  # o mouse em cima segura o aviso
    if ($agora -gt $S.alerta.ate) { $S.alerta = $null; $S.sujo = $true }
  }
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
