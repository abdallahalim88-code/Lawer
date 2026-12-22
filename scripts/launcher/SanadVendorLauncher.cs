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

namespace SanadVendorLauncher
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
            try { AssignProcessToJobObject(_handle, process.Handle); } catch { }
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

        private static void EnsureSigningKey(string nodeExe, string dataDir, out string privateKeyFile, out string publicKey)
        {
            privateKeyFile = Path.Combine(dataDir, ".signing-key.pem");
            string publicKeyFile = Path.Combine(dataDir, ".signing-public.pem");
            publicKey = "";
            try
            {
                if (File.Exists(privateKeyFile) && File.Exists(publicKeyFile))
                {
                    publicKey = File.ReadAllText(publicKeyFile, Encoding.UTF8).Trim();
                    if (publicKey.IndexOf("BEGIN PUBLIC KEY") >= 0) return;
                }
                string script =
                    "const c=require('node:crypto'),f=require('node:fs');" +
                    "const k=c.generateKeyPairSync('ed25519',{privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});" +
                    "f.writeFileSync(process.argv[1],k.privateKey,{mode:0o600});" +
                    "f.writeFileSync(process.argv[2],k.publicKey,{mode:0o600});";
                Process.Start(new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "-e \"" + script.Replace("\"", "\\\"") + "\" \"" +
                        privateKeyFile.Replace("\\", "\\\\") + "\" \"" +
                        publicKeyFile.Replace("\\", "\\\\") + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                }).WaitForExit();
                if (File.Exists(publicKeyFile))
                {
                    publicKey = File.ReadAllText(publicKeyFile, Encoding.UTF8).Trim();
                }
            }
            catch { }
        }

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool createdNew = false;
            using (Mutex mutex = new Mutex(true, "Local\\SanadVendorStudio_SingleInstance_Mutex", out createdNew))
            {
                string appDir = AppDomain.CurrentDomain.BaseDirectory;
                string dataDir = ResolveDataDir(appDir);
                string portFile = Path.Combine(dataDir, ".active-port");

                if (!createdNew)
                {
                    int existingPort = ReadActivePort(portFile, 3099);
                    OpenAppWindow("http://127.0.0.1:" + existingPort.ToString());
                    return;
                }

                try { if (File.Exists(portFile)) File.Delete(portFile); } catch { }

                string nodeExe = Path.Combine(appDir, "runtime", "node.exe");
                if (!File.Exists(nodeExe)) nodeExe = "node";

                string serverScript = Path.Combine(appDir, "app", "vendor-server.mjs");
                if (!File.Exists(serverScript))
                {
                    MessageBox.Show(
                        "لم يتم العثور على خادم لوحة المطور:\n" + serverScript,
                        "Sanad Vendor Studio",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                int port = 3099;
                while (!IsPortAvailable(port) && port < 3120) port++;
                if (!IsPortAvailable(port)) port = FindFreePort();

                VendorContext context = new VendorContext(appDir, dataDir, portFile, nodeExe, serverScript, port);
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
                    "SanadVendorStudio",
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
                    int parsed;
                    if (int.TryParse(File.ReadAllText(portFile).Trim(), out parsed) && parsed > 0 && parsed <= 65535)
                        return parsed;
                }
            }
            catch { }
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
                    if (active[i].Port == port) return false;
                }
            }
            catch { }
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Any, port);
                listener.ExclusiveAddressUse = true;
                listener.Start();
                return true;
            }
            catch { return false; }
            finally
            {
                if (listener != null) { try { listener.Stop(); } catch { } }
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
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port.ToString() + "/api/vendor/health");
                req.Timeout = 800;
                req.Method = "GET";
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch { return false; }
        }

        internal static void OpenAppWindow(string url)
        {
            try
            {
                string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
                string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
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
                    if (File.Exists(candidates[i]))
                    {
                        Process.Start(new ProcessStartInfo(candidates[i], "--app=" + url) { UseShellExecute = false });
                        return;
                    }
                }
            }
            catch { }
            OpenInBrowser(url);
        }

        internal static void OpenInBrowser(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch { }
        }
    }

    internal sealed class VendorContext : ApplicationContext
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
        private readonly ToolStripMenuItem _copyTunnelItem;
        private bool _exiting = false;

        public bool StartupSucceeded { get; private set; }

        public VendorContext(string appDir, string dataDir, string portFile, string nodeExe, string serverScript, int port)
        {
            StartupSucceeded = false;
            _appDir = appDir;
            _dataDir = dataDir;
            _portFile = portFile;
            _tunnelUrlFile = Path.Combine(dataDir, ".tunnel-url");
            _port = port;
            _localUrl = "http://127.0.0.1:" + port.ToString();
            _logPath = Path.Combine(dataDir, "vendor.log");

            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }

            _uiMarshaller = new Control();
            _uiMarshaller.CreateControl();

            Icon appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Shield;
            _tunnelMenuItem = new ToolStripMenuItem("تشغيل رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)");
            _tunnelMenuItem.Click += OnToggleTunnelClick;

            _copyTunnelItem = new ToolStripMenuItem("نسخ رابط الموبايل الأونلاين الحالي");
            _copyTunnelItem.Visible = false;
            _copyTunnelItem.Click += delegate
            {
                string currentUrl;
                lock (_tunnelLock) { currentUrl = _tunnelUrl; }
                if (!string.IsNullOrEmpty(currentUrl))
                {
                    try { Clipboard.SetText(currentUrl); } catch { }
                    _trayIcon.ShowBalloonTip(3000, "Sanad Vendor Studio", "تم نسخ الرابط:\n" + currentUrl, ToolTipIcon.Info);
                }
            };

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.RightToLeft = RightToLeft.Yes;
            menu.Items.Add("فتح لوحة المطور (Sanad Vendor Studio)", null, delegate { Program.OpenAppWindow(_localUrl); });
            menu.Items.Add("فتح في المتصفح العادي", null, delegate { Program.OpenInBrowser(_localUrl); });
            menu.Items.Add("نسخ رابط الشبكة للموبايل (LAN)", null, OnCopyLanUrlClick);
            menu.Items.Add(_tunnelMenuItem);
            menu.Items.Add(_copyTunnelItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("فتح مجلد بيانات المشتركين", null, delegate { try { Process.Start("explorer.exe", _dataDir); } catch { } });
            menu.Items.Add("إغلاق لوحة المطور وإيقاف الخادم", null, delegate { ShutdownAndExit(); });

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = appIcon;
            _trayIcon.Text = "Sanad Vendor Studio (" + port.ToString() + ")";
            _trayIcon.ContextMenuStrip = menu;
            _trayIcon.DoubleClick += delegate { Program.OpenAppWindow(_localUrl); };
            _trayIcon.Visible = true;

            if (!StartServer(nodeExe, serverScript))
            {
                CleanupBeforeExit();
                return;
            }

            bool ready = false;
            for (int i = 0; i < 35; i++)
            {
                if (_serverProcess == null || _serverProcess.HasExited) break;
                if (Program.CheckHealth(_port)) { ready = true; break; }
                Thread.Sleep(350);
                Application.DoEvents();
            }

            if (!ready)
            {
                MessageBox.Show(
                    "تعذر بدء لوحة المطور. راجع:\n" + _logPath,
                    "Sanad Vendor Studio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error,
                    MessageBoxDefaultButton.Button1,
                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                );
                CleanupBeforeExit();
                return;
            }

            try { File.WriteAllText(_portFile, _port.ToString()); } catch { }

            SystemEvents.SessionEnding += OnSessionEnding;
            Application.ApplicationExit += OnApplicationExit;

            StartupSucceeded = true;
            Program.OpenAppWindow(_localUrl);
            _trayIcon.ShowBalloonTip(3500, "Sanad Vendor Studio", "لوحة المطور تعمل الآن على " + _localUrl, ToolTipIcon.Info);
        }

        private void OnSessionEnding(object sender, SessionEndingEventArgs e)
        {
            CleanupBeforeExit();
        }

        private void OnApplicationExit(object sender, EventArgs e)
        {
            CleanupBeforeExit();
        }

        private string DetectProjectRoot()
        {
            string env = Environment.GetEnvironmentVariable("SANAD_PROJECT_ROOT");
            if (!string.IsNullOrEmpty(env) && File.Exists(Path.Combine(env, "shared", "system-defaults.ts")))
                return env;

            DirectoryInfo dir = new DirectoryInfo(_appDir);
            for (int i = 0; i < 4 && dir != null; i++)
            {
                if (File.Exists(Path.Combine(dir.FullName, "shared", "system-defaults.ts")))
                    return dir.FullName;
                dir = dir.Parent;
            }
            return "";
        }

        private bool StartServer(string nodeExe, string serverScript)
        {
            try
            {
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
                psi.EnvironmentVariables["VENDOR_PORT"] = _port.ToString();
                psi.EnvironmentVariables["VENDOR_HOST"] = "0.0.0.0";
                psi.EnvironmentVariables["SANAD_VENDOR_DB_PATH"] = Path.Combine(_dataDir, "vendor-studio.sqlite");
                psi.EnvironmentVariables["VENDOR_TUNNEL_URL_FILE"] = _tunnelUrlFile;
                psi.EnvironmentVariables["SANAD_VENDOR_PASS"] = EnsureSecretFile(_dataDir, ".vendor-pass");
                string signingKeyFile;
                string publicKey;
                EnsureSigningKey(nodeExe, _dataDir, out signingKeyFile, out publicKey);
                psi.EnvironmentVariables["LAW_OFFICE_SIGNING_KEY_FILE"] = signingKeyFile;
                if (!string.IsNullOrEmpty(publicKey))
                {
                    psi.EnvironmentVariables["LAW_OFFICE_PUBLIC_KEY"] = publicKey;
                }
                string projRoot = DetectProjectRoot();
                if (!string.IsNullOrEmpty(projRoot))
                {
                    psi.EnvironmentVariables["SANAD_PROJECT_ROOT"] = projRoot;
                }

                _serverProcess = new Process();
                _serverProcess.StartInfo = psi;
                _serverProcess.EnableRaisingEvents = true;
                _serverProcess.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data); };
                _serverProcess.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data); };
                _serverProcess.Exited += OnServerExited;
                _serverProcess.Start();
                _job.AddProcess(_serverProcess);
                _serverProcess.BeginOutputReadLine();
                _serverProcess.BeginErrorReadLine();
                return true;
            }
            catch (Exception ex)
            {
                MessageBox.Show("تعذر تشغيل Node.js:\n" + ex.Message, "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        }

        private void OnServerExited(object sender, EventArgs e)
        {
            if (_exiting || !StartupSucceeded) return;
            AppendLog("[ERR] Vendor server exited unexpectedly.");
            try
            {
                if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                {
                    _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                    {
                        if (_exiting) return;
                        MessageBox.Show(
                            "توقف خادم لوحة المطور بشكل غير متوقع.\nراجع السجل في:\n" + _logPath,
                            "Sanad Vendor Studio",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Warning,
                            MessageBoxDefaultButton.Button1,
                            MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                        );
                        ShutdownAndExit();
                    });
                }
            }
            catch { }
        }

        private void AppendLog(string line)
        {
            lock (_logLock)
            {
                try { File.AppendAllText(_logPath, DateTime.Now.ToString("s") + " " + line + Environment.NewLine, Encoding.UTF8); }
                catch { }
            }
        }

        private void OnCopyLanUrlClick(object sender, EventArgs e)
        {
            string lanIp = GetLocalIpv4();
            string url = "http://" + (string.IsNullOrEmpty(lanIp) ? "127.0.0.1" : lanIp) + ":" + _port.ToString();
            try { Clipboard.SetText(url); } catch { }
            _trayIcon.ShowBalloonTip(3500, "رابط الشبكة للموبايل", "تم نسخ الرابط:\n" + url, ToolTipIcon.Info);
        }

        private static string GetLocalIpv4()
        {
            try
            {
                foreach (NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.OperationalStatus != OperationalStatus.Up || nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    foreach (UnicastIPAddressInformation addr in nic.GetIPProperties().UnicastAddresses)
                    {
                        if (addr.Address.AddressFamily == AddressFamily.InterNetwork && !addr.Address.ToString().StartsWith("169.254."))
                            return addr.Address.ToString();
                    }
                }
            }
            catch { }
            return "";
        }

        private void OnToggleTunnelClick(object sender, EventArgs e)
        {
            if (_tunnelProcess != null && !_tunnelProcess.HasExited)
            {
                StopTunnel();
                _trayIcon.ShowBalloonTip(2500, "Sanad Vendor Studio", "تم إيقاف رابط الموبايل الأونلاين.", ToolTipIcon.Info);
                return;
            }

            string cf = FindCloudflared();
            if (string.IsNullOrEmpty(cf))
            {
                MessageBox.Show("لم يتم العثور على cloudflared.exe بجوار اللوحة أو على الجهاز.", "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            try
            {
                lock (_tunnelLock)
                {
                    _tunnelUrl = "";
                }
                ProcessStartInfo psi = new ProcessStartInfo(cf, "tunnel --url " + _localUrl)
                {
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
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
                _tunnelMenuItem.Text = "إيقاف رابط الموبايل (جارٍ الاتصال...)";
            }
            catch (Exception ex)
            {
                MessageBox.Show("تعذر تشغيل cloudflared:\n" + ex.Message, "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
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
                        lock (_tunnelLock) { _tunnelUrl = ""; }
                        try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
                        _tunnelMenuItem.Text = "تشغيل رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)";
                        _copyTunnelItem.Visible = false;
                    });
                }
            }
            catch { }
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
                        req.UserAgent = "SanadVendor-TunnelCheck/1.0";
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
                        _tunnelMenuItem.Text = "إيقاف رابط الموبايل (جارٍ التفعيل...)";
                        _copyTunnelItem.Visible = true;
                        _trayIcon.ShowBalloonTip(4000, "Sanad Vendor Studio", "جارٍ التحقق من تفعيل DNS للرابط الأونلاين...", ToolTipIcon.Info);
                    });
                }
            }
            catch { }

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
                            _tunnelMenuItem.Text = "إيقاف رابط الموبايل (" + foundUrl + ")";
                            _copyTunnelItem.Visible = true;

                            if (ready)
                            {
                                _trayIcon.ShowBalloonTip(4000, "Sanad Vendor Studio", "رابط الموبايل جاهز ويعمل وتم نسخه:\n" + foundUrl, ToolTipIcon.Info);
                                MessageBox.Show(
                                    "رابط التحكم في لوحة المطور من الموبايل جاهز ويعمل وتم نسخه:\n\n" + foundUrl +
                                    "\n\nافتحه على هاتفك وأدخل اسم المستخدم (owner) وكلمة المرور لإدارة التراخيص والمشتركين عن بُعد.",
                                    "Sanad Vendor Studio",
                                    MessageBoxButtons.OK,
                                    MessageBoxIcon.Information,
                                    MessageBoxDefaultButton.Button1,
                                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                                );
                            }
                            else
                            {
                                _trayIcon.ShowBalloonTip(6000, "Sanad Vendor Studio", "تم إنشاء الرابط وقد يستغرق DNS لحظات:\n" + foundUrl, ToolTipIcon.Warning);
                                MessageBox.Show(
                                    "تم إنشاء رابط الموبايل ونسخه:\n\n" + foundUrl +
                                    "\n\nلكن شبكة الإنترنت الحالية لم تتعرف على الرابط بعد (قد يستغرق انتشار DNS دقيقة إضافية).\n" +
                                    "جرّب فتحه من بيانات الهاتف (4G/5G) أو بعد لحظات.",
                                    "Sanad Vendor Studio",
                                    MessageBoxButtons.OK,
                                    MessageBoxIcon.Warning,
                                    MessageBoxDefaultButton.Button1,
                                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                                );
                            }
                        });
                    }
                }
                catch { }
            });
        }

        private string FindCloudflared()
        {
            string local = Path.Combine(_appDir, "cloudflared.exe");
            if (File.Exists(local)) return local;

            string runtimeLocal = Path.Combine(_appDir, "runtime", "cloudflared.exe");
            if (File.Exists(runtimeLocal)) return runtimeLocal;

            string sibling = Path.GetFullPath(Path.Combine(_appDir, "..", "SanadSystem-Client", "cloudflared.exe"));
            if (File.Exists(sibling)) return sibling;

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
                catch { }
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
            catch { }
            try { proc.Dispose(); } catch { }
        }

        private void StopTunnel()
        {
            Process proc = _tunnelProcess;
            _tunnelProcess = null;
            KillAndDisposeProcess(proc);
            lock (_tunnelLock) { _tunnelUrl = ""; }
            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
            if (_tunnelMenuItem != null) _tunnelMenuItem.Text = "تشغيل رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)";
            if (_copyTunnelItem != null) _copyTunnelItem.Visible = false;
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

            try { if (File.Exists(_portFile)) File.Delete(_portFile); } catch { }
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
