using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SanadSystemLauncher
{
    internal sealed class ChildJobObject : IDisposable
    {
        private IntPtr _handle = IntPtr.Zero;

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll")]
        private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        private const int JobObjectExtendedLimitInformation = 9;
        private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

        public ChildJobObject()
        {
            try
            {
                _handle = CreateJobObject(IntPtr.Zero, null);
                if (_handle != IntPtr.Zero)
                {
                    JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                    int size = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
                    IntPtr ptr = Marshal.AllocHGlobal(size);
                    try
                    {
                        Marshal.StructureToPtr(info, ptr, false);
                        SetInformationJobObject(_handle, JobObjectExtendedLimitInformation, ptr, (uint)size);
                    }
                    finally
                    {
                        Marshal.FreeHGlobal(ptr);
                    }
                }
            }
            catch
            {
                _handle = IntPtr.Zero;
            }
        }

        public void AddProcess(Process process)
        {
            if (_handle == IntPtr.Zero || process == null) return;
            try
            {
                AssignProcessToJobObject(_handle, process.Handle);
            }
            catch
            {
            }
        }

        public void Dispose()
        {
            if (_handle != IntPtr.Zero)
            {
                try { CloseHandle(_handle); } catch { }
                _handle = IntPtr.Zero;
            }
        }
    }

    internal static class Program
    {
        private static string GenerateRandomSecret()
        {
            byte[] bytes = new byte[32];
            using (System.Security.Cryptography.RandomNumberGenerator rng =
                System.Security.Cryptography.RandomNumberGenerator.Create())
            {
                rng.GetBytes(bytes);
            }
            return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }

        private static string EnsureSecretFile(string dataDir, string fileName)
        {
            string secretFile = Path.Combine(dataDir, fileName);
            try
            {
                if (File.Exists(secretFile))
                {
                    string existing = File.ReadAllText(secretFile).Trim();
                    if (existing.Length >= 32) return existing;
                }
                string secret = GenerateRandomSecret();
                File.WriteAllText(secretFile, secret, Encoding.UTF8);
                File.SetAttributes(secretFile, FileAttributes.Hidden);
                return secret;
            }
            catch
            {
                return GenerateRandomSecret();
            }
        }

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

                try { if (File.Exists(portFile)) File.Delete(portFile); } catch { }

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

                LauncherContext context = new LauncherContext(appDir, dataDir, portFile, nodeExe, serverScript, staticDir, port);
                if (context.StartupSucceeded)
                {
                    Application.Run(context);
                }
                else
                {
                    context.DisposeResources();
                }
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
            TcpListener listener = new TcpListener(IPAddress.Any, 0);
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

        private readonly ChildJobObject _job = new ChildJobObject();
        private readonly object _tunnelLock = new object();
        private readonly object _logLock = new object();

        private Process _serverProcess;
        private Process _tunnelProcess;
        private string _tunnelUrl = "";
        private readonly Control _uiMarshaller;
        private readonly NotifyIcon _trayIcon;
        private readonly ToolStripMenuItem _tunnelMenuItem;
        private readonly ToolStripMenuItem _copyTunnelUrlMenuItem;
        private bool _exiting = false;
        private bool _downloadingTunnel = false;

        public bool StartupSucceeded { get; private set; }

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
            StartupSucceeded = false;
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
                string currentUrl;
                lock (_tunnelLock) { currentUrl = _tunnelUrl; }
                if (!string.IsNullOrEmpty(currentUrl))
                {
                    try { Clipboard.SetText(currentUrl); } catch { }
                    _trayIcon.ShowBalloonTip(3000, "الرابط الأونلاين", "تم نسخ الرابط:\n" + currentUrl, ToolTipIcon.Info);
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
                CleanupBeforeExit();
                return;
            }

            bool ready = false;
            for (int i = 0; i < 35; i++)
            {
                if (_serverProcess == null || _serverProcess.HasExited)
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
                    MessageBoxIcon.Error,
                    MessageBoxDefaultButton.Button1,
                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                );
                CleanupBeforeExit();
                return;
            }

            try
            {
                File.WriteAllText(_portFile, _port.ToString());
            }
            catch
            {
            }

            SystemEvents.SessionEnding += OnSessionEnding;
            Application.ApplicationExit += OnApplicationExit;

            StartupSucceeded = true;
            Program.OpenAppWindow(_localUrl);
            _trayIcon.ShowBalloonTip(
                3500,
                "سند سيستم | Sanad System",
                "النظام يعمل الآن على " + _localUrl + " (يمكنك إدارته من أيقونة شريط المهام).",
                ToolTipIcon.Info
            );
        }

        private void OnSessionEnding(object sender, SessionEndingEventArgs e)
        {
            CleanupBeforeExit();
        }

        private void OnApplicationExit(object sender, EventArgs e)
        {
            CleanupBeforeExit();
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
                psi.EnvironmentVariables["LAW_OFFICE_ADMIN_PASS"] = EnsureSecretFile(_dataDir, ".admin-pass");
                psi.EnvironmentVariables["LAW_OFFICE_DEMO_USER_PASS"] = EnsureSecretFile(_dataDir, ".demo-user-pass");
                psi.EnvironmentVariables["LAW_OFFICE_MAINT_PASS"] = EnsureSecretFile(_dataDir, ".maint-pass");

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
                _serverProcess.Exited += OnServerExited;
                _serverProcess.Start();
                _job.AddProcess(_serverProcess);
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

        private void OnServerExited(object sender, EventArgs e)
        {
            if (_exiting || !StartupSucceeded) return;
            AppendLog("[ERR] Server process exited unexpectedly.");
            try
            {
                if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                {
                    _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                    {
                        if (_exiting) return;
                        MessageBox.Show(
                            "توقف خادم سند سيستم بشكل غير متوقع.\nراجع السجل في:\n" + _logPath,
                            "سند سيستم | Sanad System",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Warning,
                            MessageBoxDefaultButton.Button1,
                            MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                        );
                        ShutdownAndExit();
                    });
                }
            }
            catch
            {
            }
        }

        private void AppendLog(string line)
        {
            lock (_logLock)
            {
                try
                {
                    File.AppendAllText(_logPath, DateTime.Now.ToString("s") + " " + line + Environment.NewLine, Encoding.UTF8);
                }
                catch
                {
                }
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
                    if (!_exiting && _uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                    {
                        _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                        {
                            _downloadingTunnel = false;
                            if (_exiting) return;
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
                lock (_tunnelLock)
                {
                    _tunnelUrl = "";
                }
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = cfCmd;
                psi.Arguments = "tunnel --url " + _localUrl;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;

                _tunnelProcess = new Process();
                _tunnelProcess.StartInfo = psi;
                _tunnelProcess.EnableRaisingEvents = true;
                _tunnelProcess.OutputDataReceived += OnTunnelOutput;
                _tunnelProcess.ErrorDataReceived += OnTunnelOutput;
                _tunnelProcess.Exited += OnTunnelExited;
                _tunnelProcess.Start();
                _job.AddProcess(_tunnelProcess);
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

        private void OnTunnelExited(object sender, EventArgs e)
        {
            if (_exiting) return;
            try
            {
                if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                {
                    _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                    {
                        if (_exiting) return;
                        lock (_tunnelLock)
                        {
                            _tunnelUrl = "";
                        }
                        try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
                        _tunnelMenuItem.Text = "تشغيل رابط أونلاين (Cloudflare Tunnel)";
                        _copyTunnelUrlMenuItem.Visible = false;
                    });
                }
            }
            catch
            {
            }
        }

        private bool WaitForTunnelReady(string url, int timeoutSeconds)
        {
            string host = "";
            try
            {
                host = new Uri(url).Host;
            }
            catch
            {
                return false;
            }

            try
            {
                // Ensure TLS 1.2 is enabled on .NET Framework for HTTPS probes to Cloudflare
                ServicePointManager.SecurityProtocol = ServicePointManager.SecurityProtocol | (SecurityProtocolType)3072;
            }
            catch
            {
            }

            DateTime deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
            while (DateTime.UtcNow < deadline)
            {
                if (_exiting) return false;
                lock (_tunnelLock)
                {
                    if (_tunnelUrl != url) return false;
                }

                bool dnsOk = false;
                try
                {
                    IPAddress[] addrs = Dns.GetHostAddresses(host);
                    dnsOk = addrs != null && addrs.Length > 0;
                }
                catch
                {
                    dnsOk = false;
                }

                if (dnsOk)
                {
                    HttpWebResponse resp = null;
                    try
                    {
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                        req.Method = "GET";
                        req.Timeout = 4000;
                        req.ReadWriteTimeout = 4000;
                        req.AllowAutoRedirect = false;
                        req.KeepAlive = false;
                        req.UserAgent = "SanadSystem-TunnelCheck/1.0";
                        resp = (HttpWebResponse)req.GetResponse();
                        int code = (int)resp.StatusCode;
                        if (code >= 200 && code < 500)
                        {
                            return true;
                        }
                    }
                    catch (WebException wex)
                    {
                        HttpWebResponse errResp = wex.Response as HttpWebResponse;
                        if (errResp != null)
                        {
                            int code = (int)errResp.StatusCode;
                            errResp.Close();
                            if (code >= 200 && code < 500)
                            {
                                return true;
                            }
                        }
                    }
                    catch
                    {
                    }
                    finally
                    {
                        if (resp != null)
                        {
                            try { resp.Close(); } catch { }
                        }
                    }
                }

                Thread.Sleep(1500);
            }

            return false;
        }

        private void OnTunnelOutput(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            Match m = Regex.Match(e.Data, @"https://(?!api\.)[a-zA-Z0-9\-]+\.trycloudflare\.com");
            if (!m.Success) return;

            string foundUrl = "";
            lock (_tunnelLock)
            {
                if (string.IsNullOrEmpty(_tunnelUrl))
                {
                    _tunnelUrl = m.Value;
                    foundUrl = _tunnelUrl;
                }
            }
            if (string.IsNullOrEmpty(foundUrl)) return;

            try { File.WriteAllText(_tunnelUrlFile, foundUrl, Encoding.UTF8); } catch { }
            try
            {
                if (!_exiting && _uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                {
                    _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                    {
                        if (_exiting) return;
                        lock (_tunnelLock) { if (_tunnelUrl != foundUrl) return; }
                        try { Clipboard.SetText(foundUrl); } catch { }
                        _tunnelMenuItem.Text = "إيقاف الرابط الأونلاين (جارٍ التفعيل...)";
                        _copyTunnelUrlMenuItem.Visible = true;
                        _trayIcon.ShowBalloonTip(4000, "جارٍ تجهيز الرابط الأونلاين", "تم إنشاء الرابط ويتم التحقق من تفعيل DNS قبل فتحه...", ToolTipIcon.Info);
                    });
                }
            }
            catch
            {
            }

            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ready = WaitForTunnelReady(foundUrl, 35);
                if (_exiting) return;
                lock (_tunnelLock) { if (_tunnelUrl != foundUrl) return; }

                try
                {
                    if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                    {
                        _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                        {
                            if (_exiting) return;
                            lock (_tunnelLock) { if (_tunnelUrl != foundUrl) return; }
                            try { Clipboard.SetText(foundUrl); } catch { }
                            _tunnelMenuItem.Text = "إيقاف الرابط الأونلاين (" + foundUrl + ")";
                            _copyTunnelUrlMenuItem.Visible = true;

                            if (ready)
                            {
                                _trayIcon.ShowBalloonTip(5000, "الرابط الأونلاين جاهز ويعمل", "تم التحقق من عمل الرابط ونسخه:\n" + foundUrl, ToolTipIcon.Info);
                                DialogResult openNow = MessageBox.Show(
                                    "تم تفعيل الرابط الأونلاين والتحقق من عمله بنجاح، وتم نسخه تلقائياً للحافظة:\n\n" +
                                    foundUrl +
                                    "\n\nيمكنك إرساله الآن للموبايل أو لأي جهاز للوصول للنظام.\nهل تريد فتح الرابط الأونلاين في المتصفح الآن؟",
                                    "الرابط الأونلاين جاهز | Sanad System",
                                    MessageBoxButtons.YesNo,
                                    MessageBoxIcon.Information,
                                    MessageBoxDefaultButton.Button1,
                                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                                );
                                if (openNow == DialogResult.Yes)
                                {
                                    Program.OpenInDefaultBrowser(foundUrl);
                                }
                            }
                            else
                            {
                                _trayIcon.ShowBalloonTip(6000, "تم إنشاء الرابط الأونلاين", "قد يستغرق انتشار DNS لحظات إضافية:\n" + foundUrl, ToolTipIcon.Warning);
                                DialogResult openNow = MessageBox.Show(
                                    "تم إنشاء الرابط الأونلاين ونسخه للحافظة:\n\n" +
                                    foundUrl +
                                    "\n\nلكن شبكة الإنترنت الحالية لم تتعرف على الرابط بعد (انتشار DNS قد يستغرق دقيقة إضافية).\n" +
                                    "• جرّب فتحه على الموبايل عبر بيانات الهاتف (4G/5G).\n" +
                                    "• أو اضغط Reload في المتصفح بعد قليل.\n\n" +
                                    "هل تريد محاولة فتحه في المتصفح الآن؟",
                                    "الرابط الأونلاين قيد التفعيل | Sanad System",
                                    MessageBoxButtons.YesNo,
                                    MessageBoxIcon.Warning,
                                    MessageBoxDefaultButton.Button2,
                                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                                );
                                if (openNow == DialogResult.Yes)
                                {
                                    Program.OpenInDefaultBrowser(foundUrl);
                                }
                            }
                        });
                    }
                }
                catch
                {
                }
            });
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

        private static void KillAndDisposeProcess(Process proc)
        {
            if (proc == null) return;
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill();
                    proc.WaitForExit(3000);
                }
            }
            catch
            {
            }
            try { proc.Dispose(); } catch { }
        }

        private void StopTunnel()
        {
            Process proc = _tunnelProcess;
            _tunnelProcess = null;
            KillAndDisposeProcess(proc);
            lock (_tunnelLock)
            {
                _tunnelUrl = "";
            }
            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
            if (_tunnelMenuItem != null) _tunnelMenuItem.Text = "تشغيل رابط أونلاين (Cloudflare Tunnel)";
            if (_copyTunnelUrlMenuItem != null) _copyTunnelUrlMenuItem.Visible = false;
        }

        private void CleanupBeforeExit()
        {
            if (_exiting) return;
            _exiting = true;

            try { SystemEvents.SessionEnding -= OnSessionEnding; } catch { }
            try { Application.ApplicationExit -= OnApplicationExit; } catch { }

            StopTunnel();
            Process srv = _serverProcess;
            _serverProcess = null;
            KillAndDisposeProcess(srv);

            try
            {
                if (File.Exists(_portFile)) File.Delete(_portFile);
            }
            catch
            {
            }

            _job.Dispose();

            if (_trayIcon != null)
            {
                try { _trayIcon.Visible = false; } catch { }
                try { _trayIcon.Dispose(); } catch { }
            }
            if (_uiMarshaller != null)
            {
                try { _uiMarshaller.Dispose(); } catch { }
            }
        }

        public void DisposeResources()
        {
            CleanupBeforeExit();
        }

        private void ShutdownAndExit()
        {
            CleanupBeforeExit();
            ExitThread();
        }
    }
}
