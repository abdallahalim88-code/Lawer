using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace SanadSystemLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool createdNew = false;
            using (Mutex mutex = new Mutex(true, "Local\\SanadSystem_SingleInstance_Mutex", out createdNew))
            {
                string appDir = AppDomain.CurrentDomain.BaseDirectory;
                string dataDir = ResolveDataDir(appDir);
                string portFile = Path.Combine(dataDir, ".active-port");

                if (!createdNew)
                {
                    int existingPort = ReadActivePort(portFile, 3001);
                    OpenAppWindow("http://127.0.0.1:" + existingPort.ToString());
                    return;
                }

                string nodeExe = Path.Combine(appDir, "runtime", "node.exe");
                if (!File.Exists(nodeExe))
                {
                    nodeExe = "node";
                }

                string serverScript = Path.Combine(appDir, "app", "server.mjs");
                string staticDir = Path.Combine(appDir, "app", "client", "dist");

                if (!File.Exists(serverScript))
                {
                    MessageBox.Show(
                        "لم يتم العثور على ملف تشغيل الخادم:\n" + serverScript,
                        "سند سيستم | Sanad System",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error,
                        MessageBoxDefaultButton.Button1,
                        MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                    );
                    return;
                }

                int port = 3001;
                while (!IsPortAvailable(port) && port < 3020)
                {
                    port++;
                }
                if (!IsPortAvailable(port))
                {
                    port = FindFreePort();
                }

                Application.Run(new LauncherContext(appDir, dataDir, portFile, nodeExe, serverScript, staticDir, port));
            }
        }

        private static string ResolveDataDir(string appDir)
        {
            string localData = Path.Combine(appDir, "data");
            try
            {
                Directory.CreateDirectory(localData);
                string probe = Path.Combine(localData, ".write-probe");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return localData;
            }
            catch
            {
                string fallback = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SanadSystem",
                    "data"
                );
                Directory.CreateDirectory(fallback);
                return fallback;
            }
        }

        private static int ReadActivePort(string portFile, int fallback)
        {
            try
            {
                if (File.Exists(portFile))
                {
                    string raw = File.ReadAllText(portFile).Trim();
                    int parsed;
                    if (int.TryParse(raw, out parsed) && parsed > 0 && parsed <= 65535)
                    {
                        return parsed;
                    }
                }
            }
            catch
            {
            }
            return fallback;
        }

        private static bool IsPortAvailable(int port)
        {
            try
            {
                IPGlobalProperties props = IPGlobalProperties.GetIPGlobalProperties();
                IPEndPoint[] active = props.GetActiveTcpListeners();
                for (int i = 0; i < active.Length; i++)
                {
                    if (active[i].Port == port)
                    {
                        return false;
                    }
                }
            }
            catch
            {
            }

            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Any, port);
                listener.ExclusiveAddressUse = true;
                listener.Start();
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (listener != null)
                {
                    try { listener.Stop(); } catch { }
                }
            }
        }

        private static int FindFreePort()
        {
            TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            return port;
        }

        internal static bool CheckHealth(int port)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port.ToString() + "/api/health");
                req.Timeout = 800;
                req.Method = "GET";
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static string FindChromiumAppBrowser()
        {
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);

            string[] candidates = new string[]
            {
                Path.Combine(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(localApp, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(pf86, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(localApp, "Google", "Chrome", "Application", "chrome.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                {
                    return candidates[i];
                }
            }
            return null;
        }

        internal static void OpenAppWindow(string url)
        {
            try
            {
                string browser = FindChromiumAppBrowser();
                if (!string.IsNullOrEmpty(browser))
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = browser;
                    psi.Arguments = "--app=" + url;
                    psi.UseShellExecute = false;
                    Process.Start(psi);
                    return;
                }
            }
            catch
            {
            }

            OpenInDefaultBrowser(url);
        }

        internal static void OpenInDefaultBrowser(string url)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = url;
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "تعذر فتح المتصفح تلقائيًا. يمكنك فتح الرابط يدويًا:\n" + url + "\n\n" + ex.Message,
                    "سند سيستم | Sanad System",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
            }
        }
    }

    internal sealed class SplashForm : Form
    {
        public SplashForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(430, 155);
            BackColor = Color.FromArgb(15, 41, 66);
            TopMost = true;
            ShowInTaskbar = false;

            Panel card = new Panel();
            card.Dock = DockStyle.Fill;
            card.Padding = new Padding(20);
            card.BackColor = Color.FromArgb(15, 41, 66);

            Panel accent = new Panel();
            accent.Dock = DockStyle.Top;
            accent.Height = 4;
            accent.BackColor = Color.FromArgb(197, 155, 67);

            Label title = new Label();
            title.Text = "سند سيستم | Sanad System";
            title.ForeColor = Color.White;
            title.Font = new Font("Segoe UI", 14f, FontStyle.Bold);
            title.TextAlign = ContentAlignment.MiddleCenter;
            title.Dock = DockStyle.Top;
            title.Height = 46;

            Label subtitle = new Label();
            subtitle.Text = "جارٍ تشغيل خادم المكتب الآمن وتهيئة قاعدة البيانات...";
            subtitle.ForeColor = Color.FromArgb(228, 234, 242);
            subtitle.Font = new Font("Segoe UI", 10f, FontStyle.Regular);
            subtitle.TextAlign = ContentAlignment.MiddleCenter;
            subtitle.Dock = DockStyle.Fill;
            subtitle.RightToLeft = RightToLeft.Yes;

            card.Controls.Add(subtitle);
            card.Controls.Add(title);
            Controls.Add(card);
            Controls.Add(accent);
        }
    }

    internal sealed class LauncherContext : ApplicationContext
    {
        private readonly string _appDir;
        private readonly string _dataDir;
        private readonly string _portFile;
        private readonly string _tunnelUrlFile;
        private readonly int _port;
        private readonly string _localUrl;
        private readonly string _logPath;

        private Process _serverProcess;
        private Process _tunnelProcess;
        private string _tunnelUrl = "";
        private readonly Control _uiMarshaller;
        private readonly NotifyIcon _trayIcon;
        private readonly ToolStripMenuItem _tunnelMenuItem;
        private readonly ToolStripMenuItem _copyTunnelUrlMenuItem;
        private bool _exiting = false;

        public LauncherContext(
            string appDir,
            string dataDir,
            string portFile,
            string nodeExe,
            string serverScript,
            string staticDir,
            int port
        )
        {
            _appDir = appDir;
            _dataDir = dataDir;
            _portFile = portFile;
            _tunnelUrlFile = Path.Combine(dataDir, ".tunnel-url");
            _port = port;
            _localUrl = "http://127.0.0.1:" + port.ToString();
            _logPath = Path.Combine(dataDir, "server.log");
            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }

            _uiMarshaller = new Control();
            _uiMarshaller.CreateControl();

            Icon appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;

            _tunnelMenuItem = new ToolStripMenuItem("تشغيل رابط أونلاين (Cloudflare Tunnel)");
            _tunnelMenuItem.Click += OnToggleTunnelClick;

            _copyTunnelUrlMenuItem = new ToolStripMenuItem("نسخ الرابط الأونلاين الحالي");
            _copyTunnelUrlMenuItem.Visible = false;
            _copyTunnelUrlMenuItem.Click += delegate
            {
                if (!string.IsNullOrEmpty(_tunnelUrl))
                {
                    try { Clipboard.SetText(_tunnelUrl); } catch { }
                    _trayIcon.ShowBalloonTip(3000, "الرابط الأونلاين", "تم نسخ الرابط:\n" + _tunnelUrl, ToolTipIcon.Info);
                }
            };

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.RightToLeft = RightToLeft.Yes;
            menu.Items.Add("فتح نافذة النظام (Sanad System)", null, delegate { Program.OpenAppWindow(_localUrl); });
            menu.Items.Add("فتح في المتصفح العادي", null, delegate { Program.OpenInDefaultBrowser(_localUrl); });
            menu.Items.Add("نسخ رابط الشبكة الداخلية للمكتب (LAN)", null, OnCopyLanUrlClick);
            menu.Items.Add(_tunnelMenuItem);
            menu.Items.Add(_copyTunnelUrlMenuItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("فتح مجلد البيانات والنسخ الاحتياطي", null, OnOpenDataDirClick);
            menu.Items.Add("إغلاق النظام وإيقاف الخادم", null, delegate { ShutdownAndExit(); });

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = appIcon;
            _trayIcon.Text = "سند سيستم | Sanad System (" + port.ToString() + ")";
            _trayIcon.ContextMenuStrip = menu;
            _trayIcon.DoubleClick += delegate { Program.OpenAppWindow(_localUrl); };
            _trayIcon.Visible = true;

            SplashForm splash = new SplashForm();
            splash.Show();
            Application.DoEvents();

            if (!StartServerProcess(nodeExe, serverScript, staticDir))
            {
                splash.Close();
                splash.Dispose();
                ShutdownAndExit();
                return;
            }

            bool ready = false;
            for (int i = 0; i < 30; i++)
            {
                if (_serverProcess.HasExited)
                {
                    break;
                }
                if (Program.CheckHealth(_port))
                {
                    ready = true;
                    break;
                }
                Thread.Sleep(400);
                Application.DoEvents();
            }

            splash.Close();
            splash.Dispose();

            if (!ready)
            {
                MessageBox.Show(
                    "تعذر بدء خادم سند سيستم على المنفذ " + _port.ToString() + ".\nراجع سجل التشغيل في:\n" + _logPath,
                    "سند سيستم | Sanad System",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                ShutdownAndExit();
                return;
            }

            try
            {
                File.WriteAllText(_portFile, _port.ToString());
            }
            catch
            {
            }

            Program.OpenAppWindow(_localUrl);
            _trayIcon.ShowBalloonTip(
                3500,
                "سند سيستم | Sanad System",
                "النظام يعمل الآن على " + _localUrl + " (يمكنك إدارته من أيقونة شريط المهام).",
                ToolTipIcon.Info
            );
        }

        private bool StartServerProcess(string nodeExe, string serverScript, string staticDir)
        {
            try
            {
                string dbPath = Path.Combine(_dataDir, "sanad.sqlite");
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = nodeExe;
                psi.Arguments = "\"" + serverScript + "\"";
                psi.WorkingDirectory = _appDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                psi.StandardOutputEncoding = Encoding.UTF8;
                psi.StandardErrorEncoding = Encoding.UTF8;

                psi.EnvironmentVariables["PORT"] = _port.ToString();
                psi.EnvironmentVariables["HOST"] = "0.0.0.0";
                psi.EnvironmentVariables["LAW_OFFICE_DB_PATH"] = dbPath;
                psi.EnvironmentVariables["SANAD_STATIC_DIR"] = staticDir;
                psi.EnvironmentVariables["SANAD_TUNNEL_URL_FILE"] = _tunnelUrlFile;
                psi.EnvironmentVariables["LAW_OFFICE_SEED_DEMO"] = "0";

                _serverProcess = new Process();
                _serverProcess.StartInfo = psi;
                _serverProcess.EnableRaisingEvents = true;
                _serverProcess.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data);
                };
                _serverProcess.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data);
                };
                _serverProcess.Start();
                _serverProcess.BeginOutputReadLine();
                _serverProcess.BeginErrorReadLine();
                return true;
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "تعذر تشغيل محرك Node.js المرفق:\n" + ex.Message,
                    "سند سيستم | Sanad System",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return false;
            }
        }

        private void AppendLog(string line)
        {
            try
            {
                File.AppendAllText(_logPath, DateTime.Now.ToString("s") + " " + line + Environment.NewLine, Encoding.UTF8);
            }
            catch
            {
            }
        }

        private void OnCopyLanUrlClick(object sender, EventArgs e)
        {
            string lanIp = GetLocalIpv4Address();
            string url = "http://" + (string.IsNullOrEmpty(lanIp) ? "127.0.0.1" : lanIp) + ":" + _port.ToString();
            try
            {
                Clipboard.SetText(url);
            }
            catch
            {
            }
            _trayIcon.ShowBalloonTip(3500, "رابط الشبكة الداخلية", "تم نسخ الرابط:\n" + url, ToolTipIcon.Info);
        }

        private static string GetLocalIpv4Address()
        {
            try
            {
                NetworkInterface[] nics = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < nics.Length; i++)
                {
                    NetworkInterface nic = nics[i];
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    IPInterfaceProperties props = nic.GetIPProperties();
                    for (int j = 0; j < props.UnicastAddresses.Count; j++)
                    {
                        UnicastIPAddressInformation addr = props.UnicastAddresses[j];
                        if (addr.Address.AddressFamily == AddressFamily.InterNetwork)
                        {
                            string ip = addr.Address.ToString();
                            if (!ip.StartsWith("169.254.")) return ip;
                        }
                    }
                }
            }
            catch
            {
            }
            return "";
        }

        private void OnOpenDataDirClick(object sender, EventArgs e)
        {
            try
            {
                Process.Start("explorer.exe", _dataDir);
            }
            catch
            {
            }
        }

        private bool _downloadingTunnel = false;

        private void OnToggleTunnelClick(object sender, EventArgs e)
        {
            if (_downloadingTunnel)
            {
                _trayIcon.ShowBalloonTip(2500, "الرابط الأونلاين", "جارٍ تحميل أداة cloudflared، يرجى الانتظار...", ToolTipIcon.Info);
                return;
            }

            if (_tunnelProcess != null && !_tunnelProcess.HasExited)
            {
                StopTunnel();
                _trayIcon.ShowBalloonTip(2500, "الرابط الأونلاين", "تم إيقاف نفق الإنترنت الخارجي.", ToolTipIcon.Info);
                return;
            }

            string cfCmd = FindCloudflared();
            if (string.IsNullOrEmpty(cfCmd))
            {
                DialogResult answer = MessageBox.Show(
                    "أداة الاتصال الأونلاين (cloudflared) غير مثبتة حالياً على هذا الجهاز.\n\nهل تريد تحميلها تلقائياً الآن وفتح الرابط الأونلاين؟",
                    "الربط الأونلاين | Sanad System",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question,
                    MessageBoxDefaultButton.Button1,
                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                );
                if (answer == DialogResult.Yes)
                {
                    DownloadAndStartTunnel();
                }
                return;
            }

            StartTunnelWithCommand(cfCmd);
        }

        private void DownloadAndStartTunnel()
        {
            _downloadingTunnel = true;
            _tunnelMenuItem.Text = "جارٍ تحميل أداة الأونلاين (cloudflared)...";
            _trayIcon.ShowBalloonTip(3500, "الربط الأونلاين", "جارٍ تحميل أداة cloudflared تلقائياً (مرة واحدة فقط)...", ToolTipIcon.Info);

            Thread bg = new Thread(delegate()
            {
                string downloadedPath = "";
                string errMsg = "";
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768;
                    string binDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "SanadSystem",
                        "bin"
                    );
                    Directory.CreateDirectory(binDir);
                    string targetExe = Path.Combine(binDir, "cloudflared.exe");
                    string tempExe = targetExe + ".tmp";
                    if (File.Exists(tempExe)) File.Delete(tempExe);

                    string arch = Environment.Is64BitOperatingSystem ? "amd64" : "386";
                    string downloadUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-" + arch + ".exe";
                    using (WebClient client = new WebClient())
                    {
                        client.Headers.Add("User-Agent", "SanadSystemLauncher/1.0");
                        client.DownloadFile(downloadUrl, tempExe);
                    }
                    if (File.Exists(targetExe)) File.Delete(targetExe);
                    File.Move(tempExe, targetExe);
                    downloadedPath = targetExe;
                }
                catch (Exception ex)
                {
                    errMsg = ex.Message;
                }

                try
                {
                    if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                    {
                        _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                        {
                            _downloadingTunnel = false;
                            if (!string.IsNullOrEmpty(downloadedPath))
                            {
                                StartTunnelWithCommand(downloadedPath);
                            }
                            else
                            {
                                _tunnelMenuItem.Text = "تشغيل رابط أونلاين (Cloudflare Tunnel)";
                                MessageBox.Show(
                                    "تعذر تحميل أداة cloudflared تلقائياً:\n" + errMsg + "\n\nتأكد من اتصال الإنترنت ثم أعد المحاولة.",
                                    "الربط الأونلاين | Sanad System",
                                    MessageBoxButtons.OK,
                                    MessageBoxIcon.Warning,
                                    MessageBoxDefaultButton.Button1,
                                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                                );
                            }
                        });
                    }
                    else
                    {
                        _downloadingTunnel = false;
                    }
                }
                catch
                {
                    _downloadingTunnel = false;
                }
            });
            bg.IsBackground = true;
            bg.Start();
        }

        private void StartTunnelWithCommand(string cfCmd)
        {
            try
            {
                _tunnelUrl = "";
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = cfCmd;
                psi.Arguments = "tunnel --url " + _localUrl;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;

                _tunnelProcess = new Process();
                _tunnelProcess.StartInfo = psi;
                _tunnelProcess.OutputDataReceived += OnTunnelOutput;
                _tunnelProcess.ErrorDataReceived += OnTunnelOutput;
                _tunnelProcess.Start();
                _tunnelProcess.BeginOutputReadLine();
                _tunnelProcess.BeginErrorReadLine();

                _tunnelMenuItem.Text = "إيقاف الرابط الأونلاين (جارٍ الاتصال...)";
            }
            catch (Exception ex)
            {
                _tunnelMenuItem.Text = "تشغيل رابط أونلاين (Cloudflare Tunnel)";
                MessageBox.Show("تعذر تشغيل cloudflared:\n" + ex.Message, "سند سيستم", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void OnTunnelOutput(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            Match m = Regex.Match(e.Data, @"https://[a-zA-Z0-9\-]+\.trycloudflare\.com");
            if (m.Success && string.IsNullOrEmpty(_tunnelUrl))
            {
                _tunnelUrl = m.Value;
                try { File.WriteAllText(_tunnelUrlFile, _tunnelUrl, Encoding.UTF8); } catch { }
                _trayIcon.ShowBalloonTip(5000, "الرابط الأونلاين جاهز", "تم نسخ الرابط:\n" + _tunnelUrl, ToolTipIcon.Info);
                try
                {
                    if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                    {
                        _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                        {
                            try { Clipboard.SetText(_tunnelUrl); } catch { }
                            _tunnelMenuItem.Text = "إيقاف الرابط الأونلاين (" + _tunnelUrl + ")";
                            _copyTunnelUrlMenuItem.Visible = true;
                            DialogResult openNow = MessageBox.Show(
                                "تم تشغيل الرابط الأونلاين بنجاح وتم نسخه تلقائياً للحافظة:\n\n" +
                                _tunnelUrl +
                                "\n\nيمكنك إرساله الآن للموبايل أو لأي جهاز للوصول للنظام.\nهل تريد فتح الرابط الأونلاين في المتصفح الآن؟",
                                "الرابط الأونلاين جاهز | Sanad System",
                                MessageBoxButtons.YesNo,
                                MessageBoxIcon.Information,
                                MessageBoxDefaultButton.Button1,
                                MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                            );
                            if (openNow == DialogResult.Yes)
                            {
                                Program.OpenInDefaultBrowser(_tunnelUrl);
                            }
                        });
                    }
                }
                catch
                {
                }
            }
        }

        private string FindCloudflared()
        {
            string local = Path.Combine(_appDir, "cloudflared.exe");
            if (File.Exists(local)) return local;

            string runtimeLocal = Path.Combine(_appDir, "runtime", "cloudflared.exe");
            if (File.Exists(runtimeLocal)) return runtimeLocal;

            string appDataBin = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SanadSystem",
                "bin",
                "cloudflared.exe"
            );
            if (File.Exists(appDataBin)) return appDataBin;

            string wingetLink = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Microsoft",
                "WinGet",
                "Links",
                "cloudflared.exe"
            );
            if (File.Exists(wingetLink)) return wingetLink;

            string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "cloudflared", "cloudflared.exe");
            if (File.Exists(pf)) return pf;

            string pf86 = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "cloudflared", "cloudflared.exe");
            if (File.Exists(pf86)) return pf86;

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] dirs = pathEnv.Split(';');
            for (int i = 0; i < dirs.Length; i++)
            {
                if (string.IsNullOrEmpty(dirs[i])) continue;
                try
                {
                    string candidate = Path.Combine(dirs[i].Trim(), "cloudflared.exe");
                    if (File.Exists(candidate)) return candidate;
                }
                catch
                {
                }
            }
            return null;
        }

        private void StopTunnel()
        {
            try
            {
                if (_tunnelProcess != null && !_tunnelProcess.HasExited)
                {
                    _tunnelProcess.Kill();
                }
            }
            catch
            {
            }
            _tunnelProcess = null;
            _tunnelUrl = "";
            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
            _tunnelMenuItem.Text = "تشغيل رابط أونلاين (Cloudflare Tunnel)";
            if (_copyTunnelUrlMenuItem != null) _copyTunnelUrlMenuItem.Visible = false;
        }

        private void ShutdownAndExit()
        {
            if (_exiting) return;
            _exiting = true;

            StopTunnel();
            try
            {
                if (_serverProcess != null && !_serverProcess.HasExited)
                {
                    _serverProcess.Kill();
                }
            }
            catch
            {
            }

            try
            {
                if (File.Exists(_portFile)) File.Delete(_portFile);
            }
            catch
            {
            }

            _trayIcon.Visible = false;
            _trayIcon.Dispose();
            if (_uiMarshaller != null)
            {
                try { _uiMarshaller.Dispose(); } catch { }
            }
            ExitThread();
        }
    }
}
