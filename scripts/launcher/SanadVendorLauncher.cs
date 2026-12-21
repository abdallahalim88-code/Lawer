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

namespace SanadVendorLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool createdNew = false;
            using (Mutex mutex = new Mutex(true, "Local\\SanadVendorStudio_SingleInstance_Mutex", out createdNew))
            {
                string appDir = AppDomain.CurrentDomain.BaseDirectory;
                string dataDir = Path.Combine(appDir, "data");
                Directory.CreateDirectory(dataDir);
                string portFile = Path.Combine(dataDir, ".active-port");

                if (!createdNew)
                {
                    int existingPort = ReadActivePort(portFile, 3099);
                    OpenAppWindow("http://127.0.0.1:" + existingPort.ToString());
                    return;
                }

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

                Application.Run(new VendorContext(appDir, dataDir, portFile, nodeExe, serverScript, port));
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
                    Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"),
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

        private Process _serverProcess;
        private Process _tunnelProcess;
        private string _tunnelUrl = "";
        private readonly Control _uiMarshaller;
        private readonly NotifyIcon _trayIcon;
        private readonly ToolStripMenuItem _tunnelMenuItem;
        private readonly ToolStripMenuItem _copyTunnelItem;
        private bool _exiting = false;

        public VendorContext(string appDir, string dataDir, string portFile, string nodeExe, string serverScript, int port)
        {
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
                if (!string.IsNullOrEmpty(_tunnelUrl))
                {
                    try { Clipboard.SetText(_tunnelUrl); } catch { }
                    _trayIcon.ShowBalloonTip(3000, "Sanad Vendor Studio", "تم نسخ الرابط:\n" + _tunnelUrl, ToolTipIcon.Info);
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
                ShutdownAndExit();
                return;
            }

            bool ready = false;
            for (int i = 0; i < 30; i++)
            {
                if (_serverProcess.HasExited) break;
                if (Program.CheckHealth(_port)) { ready = true; break; }
                Thread.Sleep(350);
                Application.DoEvents();
            }

            if (!ready)
            {
                MessageBox.Show("تعذر بدء لوحة المطور. راجع:\n" + _logPath, "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
                ShutdownAndExit();
                return;
            }

            try { File.WriteAllText(_portFile, _port.ToString()); } catch { }
            Program.OpenAppWindow(_localUrl);
            _trayIcon.ShowBalloonTip(3500, "Sanad Vendor Studio", "لوحة المطور تعمل الآن على " + _localUrl, ToolTipIcon.Info);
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
                string projRoot = DetectProjectRoot();
                if (!string.IsNullOrEmpty(projRoot))
                {
                    psi.EnvironmentVariables["SANAD_PROJECT_ROOT"] = projRoot;
                }

                _serverProcess = new Process();
                _serverProcess.StartInfo = psi;
                _serverProcess.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data); };
                _serverProcess.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data); };
                _serverProcess.Start();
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

        private void AppendLog(string line)
        {
            try { File.AppendAllText(_logPath, DateTime.Now.ToString("s") + " " + line + Environment.NewLine, Encoding.UTF8); }
            catch { }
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
                MessageBox.Show("لم يتم العثور على cloudflared.exe بجوار اللوحة.", "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            try
            {
                _tunnelUrl = "";
                ProcessStartInfo psi = new ProcessStartInfo(cf, "tunnel --url " + _localUrl)
                {
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                _tunnelProcess = new Process();
                _tunnelProcess.StartInfo = psi;
                _tunnelProcess.OutputDataReceived += OnTunnelOutput;
                _tunnelProcess.ErrorDataReceived += OnTunnelOutput;
                _tunnelProcess.Start();
                _tunnelProcess.BeginOutputReadLine();
                _tunnelProcess.BeginErrorReadLine();
                _tunnelMenuItem.Text = "إيقاف رابط الموبايل (جارٍ الاتصال...)";
            }
            catch (Exception ex)
            {
                MessageBox.Show("تعذر تشغيل cloudflared:\n" + ex.Message, "Sanad Vendor Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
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
                if (_uiMarshaller != null && _uiMarshaller.IsHandleCreated)
                {
                    _uiMarshaller.BeginInvoke((MethodInvoker)delegate
                    {
                        try { Clipboard.SetText(_tunnelUrl); } catch { }
                        _tunnelMenuItem.Text = "إيقاف رابط الموبايل (" + _tunnelUrl + ")";
                        _copyTunnelItem.Visible = true;
                        MessageBox.Show(
                            "رابط التحكم في لوحة المطور من الموبايل جاهز وتم نسخه:\n\n" + _tunnelUrl +
                            "\n\nافتحه على هاتفك وأدخل اسم المستخدم (owner) وكلمة المرور لإدارة التراخيص والمشتركين عن بُعد.",
                            "Sanad Vendor Studio",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information,
                            MessageBoxDefaultButton.Button1,
                            MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                        );
                    });
                }
            }
        }

        private string FindCloudflared()
        {
            string local = Path.Combine(_appDir, "cloudflared.exe");
            if (File.Exists(local)) return local;
            string sibling = Path.GetFullPath(Path.Combine(_appDir, "..", "SanadSystem-Client", "cloudflared.exe"));
            if (File.Exists(sibling)) return sibling;
            return null;
        }

        private void StopTunnel()
        {
            try { if (_tunnelProcess != null && !_tunnelProcess.HasExited) _tunnelProcess.Kill(); } catch { }
            _tunnelProcess = null;
            _tunnelUrl = "";
            try { if (File.Exists(_tunnelUrlFile)) File.Delete(_tunnelUrlFile); } catch { }
            _tunnelMenuItem.Text = "تشغيل رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)";
            if (_copyTunnelItem != null) _copyTunnelItem.Visible = false;
        }

        private void ShutdownAndExit()
        {
            if (_exiting) return;
            _exiting = true;
            StopTunnel();
            try { if (_serverProcess != null && !_serverProcess.HasExited) _serverProcess.Kill(); } catch { }
            try { if (File.Exists(_portFile)) File.Delete(_portFile); } catch { }
            _trayIcon.Visible = false;
            _trayIcon.Dispose();
            try { if (_uiMarshaller != null) _uiMarshaller.Dispose(); } catch { }
            ExitThread();
        }
    }
}
