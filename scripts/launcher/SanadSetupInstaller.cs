using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SanadSetupInstaller
{
    internal static class InstallerProgram
    {
        public const string AppDisplayName = "سند سيستم | Sanad System";
        public const string AppShortcutName = "سند سيستم";
        public const string UninstallShortcutName = "إلغاء تثبيت سند سيستم";
        public const string PublisherName = "م. عبدالله علي محمد";
        public const string AppVersion = "1.0.0";
        public const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\SanadSystem";

        public static string DefaultInstallDir
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SanadSystem"
                );
            }
        }

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool uninstallMode = false;
            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    if (string.Equals(args[i], "/uninstall", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(args[i], "--uninstall", StringComparison.OrdinalIgnoreCase))
                    {
                        uninstallMode = true;
                        break;
                    }
                }
            }

            if (uninstallMode)
            {
                RunUninstall();
                return;
            }

            Application.Run(new SetupWizardForm());
        }

        public static void StopRunningInstances(string installDir)
        {
            string normalizedTarget = Path.GetFullPath(installDir).TrimEnd('\\') + "\\";
            string[] names = new string[] { "SanadSystem", "node", "cloudflared" };
            for (int n = 0; n < names.Length; n++)
            {
                try
                {
                    Process[] procs = Process.GetProcessesByName(names[n]);
                    for (int i = 0; i < procs.Length; i++)
                    {
                        try
                        {
                            string exePath = procs[i].MainModule != null ? procs[i].MainModule.FileName : "";
                            if (!string.IsNullOrEmpty(exePath) &&
                                exePath.StartsWith(normalizedTarget, StringComparison.OrdinalIgnoreCase))
                            {
                                procs[i].Kill();
                                procs[i].WaitForExit(3000);
                            }
                        }
                        catch { }
                        finally
                        {
                            try { procs[i].Dispose(); } catch { }
                        }
                    }
                }
                catch { }
            }
        }

        public static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string arguments, string description, string iconLocation)
        {
            string parent = Path.GetDirectoryName(shortcutPath);
            if (!string.IsNullOrEmpty(parent))
            {
                Directory.CreateDirectory(parent);
            }

            string tempLink = Path.Combine(Path.GetTempPath(), "sanad_lnk_" + Guid.NewGuid().ToString("N") + ".lnk");
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null) return;
                object shell = Activator.CreateInstance(shellType);
                object shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { tempLink });
                Type scType = shortcut.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
                if (!string.IsNullOrEmpty(workingDir))
                    scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                if (!string.IsNullOrEmpty(arguments))
                    scType.InvokeMember("Arguments", BindingFlags.SetProperty, null, shortcut, new object[] { arguments });
                if (!string.IsNullOrEmpty(description))
                    scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
                if (!string.IsNullOrEmpty(iconLocation))
                    scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { iconLocation });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);

                if (File.Exists(shortcutPath))
                {
                    File.Delete(shortcutPath);
                }
                File.Move(tempLink, shortcutPath);
            }
            finally
            {
                try { if (File.Exists(tempLink)) File.Delete(tempLink); } catch { }
            }
        }

        private static void RunUninstall()
        {
            string installDir = DefaultInstallDir;
            DialogResult confirm = MessageBox.Show(
                "هل أنت متأكد من إلغاء تثبيت برنامج سند سيستم (Sanad System)؟",
                "إلغاء التثبيت | " + AppDisplayName,
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2,
                MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
            );
            if (confirm != DialogResult.Yes) return;

            DialogResult dataChoice = MessageBox.Show(
                "هل تريد الاحتفاظ ببيانات المكتب وقاعدة البيانات والنسخ الاحتياطية (مجلد data)؟\n\n" +
                "• اختر (نعم / Yes) للاحتفاظ بجميع القضايا والملفات.\n" +
                "• اختر (لا / No) لحذف مجلد البيانات نهائياً.",
                "حماية بيانات المكتب",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information,
                MessageBoxDefaultButton.Button1,
                MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
            );
            bool keepData = (dataChoice == DialogResult.Yes);

            StopRunningInstances(installDir);

            try
            {
                string desktopShortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppShortcutName + ".lnk");
                if (File.Exists(desktopShortcut)) File.Delete(desktopShortcut);
            }
            catch { }

            try
            {
                string startMenuFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), AppShortcutName);
                if (Directory.Exists(startMenuFolder)) Directory.Delete(startMenuFolder, true);
            }
            catch { }

            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(UninstallRegKey, false);
            }
            catch { }

            if (Directory.Exists(installDir))
            {
                string[] dirsToDelete = new string[] { "app", "runtime", "bin" };
                for (int i = 0; i < dirsToDelete.Length; i++)
                {
                    try
                    {
                        string p = Path.Combine(installDir, dirsToDelete[i]);
                        if (Directory.Exists(p)) Directory.Delete(p, true);
                    }
                    catch { }
                }

                string[] filesToDelete = new string[]
                {
                    "SanadSystem.exe",
                    "cloudflared.exe",
                    "اقرأني - تعليمات التشغيل.txt"
                };
                for (int i = 0; i < filesToDelete.Length; i++)
                {
                    try
                    {
                        string p = Path.Combine(installDir, filesToDelete[i]);
                        if (File.Exists(p)) File.Delete(p);
                    }
                    catch { }
                }

                if (!keepData)
                {
                    try
                    {
                        string dataDir = Path.Combine(installDir, "data");
                        if (Directory.Exists(dataDir)) Directory.Delete(dataDir, true);
                    }
                    catch { }
                }

                string selfExe = Application.ExecutablePath;
                if (selfExe.StartsWith(Path.GetFullPath(installDir), StringComparison.OrdinalIgnoreCase))
                {
                    try
                    {
                        string cmdArgs = keepData
                            ? string.Format("/c ping 127.0.0.1 -n 3 >nul & del /f /q \"{0}\"", selfExe)
                            : string.Format("/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \"{0}\"", installDir);
                        ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", cmdArgs);
                        psi.WindowStyle = ProcessWindowStyle.Hidden;
                        psi.CreateNoWindow = true;
                        psi.UseShellExecute = false;
                        Process.Start(psi);
                    }
                    catch { }
                }
            }

            MessageBox.Show(
                keepData
                    ? "تم إلغاء تثبيت البرنامج بنجاح مع الاحتفاظ الكامل ببيانات المكتب في:\n" + Path.Combine(installDir, "data")
                    : "تم إلغاء تثبيت البرنامج وحذف ملفاته بنجاح.",
                AppDisplayName,
                MessageBoxButtons.OK,
                MessageBoxIcon.Information,
                MessageBoxDefaultButton.Button1,
                MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
            );
        }
    }

    internal sealed class ScalesLogoPanel : Panel
    {
        public ScalesLogoPanel()
        {
            DoubleBuffered = true;
            Size = new Size(76, 76);
            BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Color navy = Color.FromArgb(11, 25, 44);
            Color gold = Color.FromArgb(197, 155, 67);
            Color goldBright = Color.FromArgb(228, 189, 98);

            int r = 18;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(2, 2, r, r, 180, 90);
            path.AddArc(Width - r - 3, 2, r, r, 270, 90);
            path.AddArc(Width - r - 3, Height - r - 3, r, r, 0, 90);
            path.AddArc(2, Height - r - 3, r, r, 90, 90);
            path.CloseFigure();

            using (SolidBrush bg = new SolidBrush(navy))
            {
                g.FillPath(bg, path);
            }
            using (Pen border = new Pen(gold, 2.5f))
            {
                g.DrawPath(border, path);
            }
            using (Pen pen = new Pen(goldBright, 2.8f))
            using (SolidBrush brush = new SolidBrush(goldBright))
            {
                float cx = Width / 2f;
                g.DrawLine(pen, cx, 18, cx, 55);
                g.DrawLine(pen, cx - 16, 56, cx + 16, 56);
                g.DrawLine(pen, cx - 20, 27, cx + 20, 27);
                g.DrawLine(pen, cx - 20, 27, cx - 25, 41);
                g.DrawLine(pen, cx - 20, 27, cx - 15, 41);
                g.DrawArc(pen, cx - 26, 38, 12, 8, 0, 180);
                g.DrawLine(pen, cx + 20, 27, cx + 15, 41);
                g.DrawLine(pen, cx + 20, 27, cx + 25, 41);
                g.DrawArc(pen, cx + 14, 38, 12, 8, 0, 180);
                g.FillEllipse(brush, cx - 4, 13, 8, 8);
            }
        }
    }

    internal sealed class SetupWizardForm : Form
    {
        private readonly Color _navyDark = Color.FromArgb(11, 25, 44);
        private readonly Color _navyMid = Color.FromArgb(18, 41, 70);
        private readonly Color _gold = Color.FromArgb(197, 155, 67);
        private readonly Color _textLight = Color.FromArgb(241, 245, 249);
        private readonly Color _textMuted = Color.FromArgb(174, 191, 214);

        private readonly string _installDir;
        private readonly Label _statusLabel;
        private readonly ProgressBar _progressBar;
        private readonly Button _installBtn;
        private readonly Button _cancelBtn;
        private readonly Button _openFolderBtn;
        private readonly CheckBox _launchAfterCheck;
        private readonly CheckBox _desktopShortcutCheck;
        private readonly Panel _featuresPanel;

        private bool _installing = false;
        private bool _completed = false;

        public SetupWizardForm()
        {
            _installDir = InstallerProgram.DefaultInstallDir;

            Text = "معالج تثبيت " + InstallerProgram.AppDisplayName;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(560, 460);
            BackColor = _navyDark;
            RightToLeft = RightToLeft.Yes;
            RightToLeftLayout = true;

            try
            {
                Icon selfIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (selfIcon != null) Icon = selfIcon;
            }
            catch { }

            Panel goldTop = new Panel();
            goldTop.Dock = DockStyle.Top;
            goldTop.Height = 4;
            goldTop.BackColor = _gold;
            Controls.Add(goldTop);

            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 112;
            header.BackColor = _navyMid;
            header.Padding = new Padding(22, 16, 22, 12);

            ScalesLogoPanel logo = new ScalesLogoPanel();
            logo.Location = new Point(22, 18);
            header.Controls.Add(logo);

            Label titleLbl = new Label();
            titleLbl.Text = "سند سيستم | Sanad System";
            titleLbl.Font = new Font("Segoe UI", 17f, FontStyle.Bold);
            titleLbl.ForeColor = Color.White;
            titleLbl.AutoSize = false;
            titleLbl.Bounds = new Rectangle(112, 20, 420, 34);
            titleLbl.TextAlign = ContentAlignment.MiddleLeft;
            header.Controls.Add(titleLbl);

            Label subLbl = new Label();
            subLbl.Text = "نظام إدارة مكاتب المحاماة والأرشفة الإلكترونية • الإصدار التجاري " + InstallerProgram.AppVersion;
            subLbl.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            subLbl.ForeColor = _gold;
            subLbl.AutoSize = false;
            subLbl.Bounds = new Rectangle(112, 54, 420, 24);
            subLbl.TextAlign = ContentAlignment.MiddleLeft;
            header.Controls.Add(subLbl);

            Label devLbl = new Label();
            devLbl.Text = "تطوير وبرمجة: " + InstallerProgram.PublisherName;
            devLbl.Font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
            devLbl.ForeColor = _textMuted;
            devLbl.AutoSize = false;
            devLbl.Bounds = new Rectangle(112, 78, 420, 20);
            devLbl.TextAlign = ContentAlignment.MiddleLeft;
            header.Controls.Add(devLbl);

            Controls.Add(header);

            _featuresPanel = new Panel();
            _featuresPanel.Bounds = new Rectangle(24, 130, 512, 136);
            _featuresPanel.BackColor = Color.FromArgb(16, 35, 59);
            _featuresPanel.BorderStyle = BorderStyle.FixedSingle;

            Label featTitle = new Label();
            featTitle.Text = "سيتم تثبيت البرنامج مباشرة وتجهيزه للعمل الاحترافي:";
            featTitle.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            featTitle.ForeColor = _gold;
            featTitle.Bounds = new Rectangle(14, 12, 480, 24);
            _featuresPanel.Controls.Add(featTitle);

            Label featBody = new Label();
            featBody.Text =
                "✓ تثبيت تلقائي سريع دون الحاجة لصلاحيات المدير (بدون UAC).\r\n" +
                "✓ إنشاء أيقونة «سند سيستم» مباشرة على سطح المكتب وقائمة ابدأ.\r\n" +
                "✓ تسجيل البرنامج في قائمة التطبيقات لإلغاء التثبيت الآمن عند الحاجة.\r\n" +
                "✓ الحفاظ الكامل على قاعدة البيانات والنسخ الاحتياطية عند التحديث.\r\n" +
                "مسار التثبيت: " + _installDir;
            featBody.Font = new Font("Segoe UI", 9.2f, FontStyle.Regular);
            featBody.ForeColor = _textLight;
            featBody.Bounds = new Rectangle(14, 40, 480, 88);
            _featuresPanel.Controls.Add(featBody);
            Controls.Add(_featuresPanel);

            _desktopShortcutCheck = new CheckBox();
            _desktopShortcutCheck.Text = "إنشاء اختصار «سند سيستم» مباشرة على سطح المكتب (Desktop)";
            _desktopShortcutCheck.Checked = true;
            _desktopShortcutCheck.ForeColor = _textLight;
            _desktopShortcutCheck.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            _desktopShortcutCheck.Bounds = new Rectangle(24, 278, 512, 26);
            Controls.Add(_desktopShortcutCheck);

            _launchAfterCheck = new CheckBox();
            _launchAfterCheck.Text = "تشغيل سند سيستم تلقائياً فور انتهاء التثبيت";
            _launchAfterCheck.Checked = true;
            _launchAfterCheck.ForeColor = _textLight;
            _launchAfterCheck.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            _launchAfterCheck.Bounds = new Rectangle(24, 306, 512, 26);
            Controls.Add(_launchAfterCheck);

            _statusLabel = new Label();
            _statusLabel.Text = "جاهز للتثبيت. اضغط «تثبيت الآن» للبدء.";
            _statusLabel.ForeColor = _textMuted;
            _statusLabel.Font = new Font("Segoe UI", 9.2f, FontStyle.Bold);
            _statusLabel.Bounds = new Rectangle(24, 342, 512, 24);
            Controls.Add(_statusLabel);

            _progressBar = new ProgressBar();
            _progressBar.Bounds = new Rectangle(24, 368, 512, 20);
            _progressBar.Minimum = 0;
            _progressBar.Maximum = 100;
            _progressBar.Value = 0;
            _progressBar.Style = ProgressBarStyle.Continuous;
            Controls.Add(_progressBar);

            _installBtn = new Button();
            _installBtn.Text = "تثبيت الآن";
            _installBtn.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            _installBtn.BackColor = _gold;
            _installBtn.ForeColor = Color.FromArgb(11, 25, 44);
            _installBtn.FlatStyle = FlatStyle.Flat;
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Bounds = new Rectangle(24, 404, 150, 38);
            _installBtn.Cursor = Cursors.Hand;
            _installBtn.Click += OnInstallClick;
            Controls.Add(_installBtn);

            _openFolderBtn = new Button();
            _openFolderBtn.Text = "فتح مجلد التثبيت";
            _openFolderBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            _openFolderBtn.BackColor = _navyMid;
            _openFolderBtn.ForeColor = _textLight;
            _openFolderBtn.FlatStyle = FlatStyle.Flat;
            _openFolderBtn.FlatAppearance.BorderColor = Color.FromArgb(58, 86, 122);
            _openFolderBtn.Bounds = new Rectangle(186, 404, 145, 38);
            _openFolderBtn.Visible = false;
            _openFolderBtn.Click += delegate
            {
                try { Process.Start("explorer.exe", _installDir); } catch { }
            };
            Controls.Add(_openFolderBtn);

            _cancelBtn = new Button();
            _cancelBtn.Text = "إلغاء";
            _cancelBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            _cancelBtn.BackColor = Color.FromArgb(24, 44, 70);
            _cancelBtn.ForeColor = _textLight;
            _cancelBtn.FlatStyle = FlatStyle.Flat;
            _cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(58, 86, 122);
            _cancelBtn.Bounds = new Rectangle(416, 404, 120, 38);
            _cancelBtn.Click += delegate
            {
                if (_installing) return;
                Close();
            };
            Controls.Add(_cancelBtn);
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            if (_completed)
            {
                if (_launchAfterCheck.Checked)
                {
                    LaunchInstalledApp();
                }
                Close();
                return;
            }
            if (_installing) return;

            _installing = true;
            _installBtn.Enabled = false;
            _cancelBtn.Enabled = false;
            _desktopShortcutCheck.Enabled = false;
            _launchAfterCheck.Enabled = false;

            bool createDesktop = _desktopShortcutCheck.Checked;
            Thread worker = new Thread(delegate() { PerformInstall(createDesktop); });
            worker.IsBackground = true;
            worker.Start();
        }

        private void SetProgress(int pct, string text)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    if (pct >= 0 && pct <= 100) _progressBar.Value = pct;
                    _statusLabel.Text = text;
                });
            }
            catch { }
        }

        private void PerformInstall(bool createDesktopShortcut)
        {
            string tempZip = Path.Combine(Path.GetTempPath(), "SanadPayload_" + Guid.NewGuid().ToString("N") + ".zip");
            try
            {
                SetProgress(5, "جارٍ إغلاق أي نسخة تعمل حالياً...");
                InstallerProgram.StopRunningInstances(_installDir);
                Directory.CreateDirectory(_installDir);
                Directory.CreateDirectory(Path.Combine(_installDir, "data"));

                SetProgress(18, "جارٍ استخراج حزمة برنامج سند سيستم...");
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream resStream = asm.GetManifestResourceStream("SanadPayload.zip"))
                {
                    if (resStream == null)
                    {
                        throw new InvalidOperationException("حزمة التثبيت المدمجة (SanadPayload.zip) غير موجودة داخل المثبّت.");
                    }
                    using (FileStream fs = File.Create(tempZip))
                    {
                        resStream.CopyTo(fs);
                    }
                }

                SetProgress(35, "جارٍ نسخ الملفات مع الحفاظ الكامل على قاعدة البيانات...");
                using (ZipArchive archive = ZipFile.OpenRead(tempZip))
                {
                    int total = archive.Entries.Count;
                    int done = 0;
                    string installRoot = Path.GetFullPath(_installDir).TrimEnd('\\') + "\\";

                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        done++;
                        string entryName = entry.FullName.Replace('/', '\\');

                        // Never overwrite existing client data directory during upgrade
                        if (entryName.StartsWith("data\\", StringComparison.OrdinalIgnoreCase))
                        {
                            string dataTarget = Path.GetFullPath(Path.Combine(_installDir, entryName));
                            if (entry.Name.Length == 0)
                            {
                                Directory.CreateDirectory(dataTarget);
                            }
                            else if (!File.Exists(dataTarget))
                            {
                                string dp = Path.GetDirectoryName(dataTarget);
                                if (!string.IsNullOrEmpty(dp)) Directory.CreateDirectory(dp);
                                entry.ExtractToFile(dataTarget, false);
                            }
                            continue;
                        }

                        string targetPath = Path.GetFullPath(Path.Combine(_installDir, entryName));
                        if (!targetPath.StartsWith(installRoot, StringComparison.OrdinalIgnoreCase))
                        {
                            continue;
                        }

                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(targetPath);
                        }
                        else
                        {
                            string parentDir = Path.GetDirectoryName(targetPath);
                            if (!string.IsNullOrEmpty(parentDir)) Directory.CreateDirectory(parentDir);
                            entry.ExtractToFile(targetPath, true);
                        }

                        if (done % 5 == 0 || done == total)
                        {
                            int pct = 35 + (int)((done * 48.0) / Math.Max(total, 1));
                            SetProgress(pct, string.Format("جارٍ تثبيت الملفات ({0} / {1})...", done, total));
                        }
                    }
                }

                SetProgress(86, "جارٍ نسخ أداة إلغاء التثبيت...");
                string uninstallExe = Path.Combine(_installDir, "Uninstall.exe");
                try
                {
                    File.Copy(Application.ExecutablePath, uninstallExe, true);
                }
                catch { }

                SetProgress(92, "جارٍ إنشاء اختصارات سطح المكتب وقائمة ابدأ...");
                string appExe = Path.Combine(_installDir, "SanadSystem.exe");

                if (createDesktopShortcut)
                {
                    string desktopLnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                        InstallerProgram.AppShortcutName + ".lnk"
                    );
                    InstallerProgram.CreateShortcut(
                        desktopLnk,
                        appExe,
                        _installDir,
                        "",
                        "تشغيل نظام سند سيستم لإدارة مكاتب المحاماة والأرشفة الإلكترونية",
                        appExe + ",0"
                    );
                }

                string startMenuDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    InstallerProgram.AppShortcutName
                );
                Directory.CreateDirectory(startMenuDir);
                InstallerProgram.CreateShortcut(
                    Path.Combine(startMenuDir, InstallerProgram.AppShortcutName + ".lnk"),
                    appExe,
                    _installDir,
                    "",
                    "تشغيل نظام سند سيستم",
                    appExe + ",0"
                );
                InstallerProgram.CreateShortcut(
                    Path.Combine(startMenuDir, InstallerProgram.UninstallShortcutName + ".lnk"),
                    uninstallExe,
                    _installDir,
                    "/uninstall",
                    "إلغاء تثبيت برنامج سند سيستم",
                    uninstallExe + ",0"
                );

                SetProgress(96, "جارٍ تسجيل البرنامج في إضافة/إزالة البرامج...");
                try
                {
                    using (RegistryKey key = Registry.CurrentUser.CreateSubKey(InstallerProgram.UninstallRegKey))
                    {
                        if (key != null)
                        {
                            key.SetValue("DisplayName", InstallerProgram.AppDisplayName);
                            key.SetValue("DisplayVersion", InstallerProgram.AppVersion);
                            key.SetValue("Publisher", InstallerProgram.PublisherName);
                            key.SetValue("InstallLocation", _installDir);
                            key.SetValue("DisplayIcon", appExe + ",0");
                            key.SetValue("UninstallString", "\"" + uninstallExe + "\" /uninstall");
                            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                        }
                    }
                }
                catch { }

                SetProgress(100, "✅ اكتمل تثبيت سند سيستم بنجاح وتمت إضافة الأيقونة على سطح المكتب!");

                BeginInvoke((MethodInvoker)delegate
                {
                    _installing = false;
                    _completed = true;
                    _installBtn.Text = _launchAfterCheck.Checked ? "تشغيل وإنهاء" : "إنهاء";
                    _installBtn.Enabled = true;
                    _openFolderBtn.Visible = true;
                    _cancelBtn.Text = "إغلاق";
                    _cancelBtn.Enabled = true;
                    _launchAfterCheck.Enabled = true;
                });
            }
            catch (Exception ex)
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    _installing = false;
                    _statusLabel.Text = "تعذر إكمال التثبيت.";
                    _installBtn.Enabled = true;
                    _cancelBtn.Enabled = true;
                    _desktopShortcutCheck.Enabled = true;
                    _launchAfterCheck.Enabled = true;
                    MessageBox.Show(
                        "حدث خطأ أثناء تثبيت برنامج سند سيستم:\n" + ex.Message,
                        "خطأ في التثبيت | " + InstallerProgram.AppDisplayName,
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error,
                        MessageBoxDefaultButton.Button1,
                        MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign
                    );
                });
            }
            finally
            {
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
            }
        }

        private void LaunchInstalledApp()
        {
            try
            {
                string appExe = Path.Combine(_installDir, "SanadSystem.exe");
                if (File.Exists(appExe))
                {
                    ProcessStartInfo psi = new ProcessStartInfo(appExe);
                    psi.WorkingDirectory = _installDir;
                    psi.UseShellExecute = true;
                    Process.Start(psi);
                }
            }
            catch { }
        }
    }
}
