// Replay Copilot.exe: unpacks the coach on first start, runs it, and sits by the clock with Open and Quit.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Replay Copilot")]
[assembly: AssemblyProduct("Replay Copilot")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Coach
{
    static readonly string Port = Environment.GetEnvironmentVariable("COACH_PORT") ?? "8713";
    static readonly string Url = "http://127.0.0.1:" + Port;

    static string Ask(string path, bool post)
    {
        try
        {
            var r = (HttpWebRequest)WebRequest.Create(Url + path);
            r.Proxy = null; r.Timeout = 2000;
            if (post) { r.Method = "POST"; r.Headers["X-App"] = "1"; r.ContentLength = 0; }
            using (var a = r.GetResponse()) using (var s = new StreamReader(a.GetResponseStream())) return s.ReadToEnd();
        }
        catch (WebException) { return null; }
    }

    // This mark must never change: every version finds the others by it.
    static bool Running() { var a = Ask("/api/status", false); return a != null && a.Contains("6Mans Coach"); }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string kind, string title);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);

    // The app's own window: Edge, which comes with Windows, without tabs or an address bar. Without Edge it's a normal browser tab.
    static void Open()
    {
        var open = FindWindow("Chrome_WidgetWin_1", "Replay Copilot");
        if (open != IntPtr.Zero) { if (IsIconic(open)) ShowWindow(open, 9); SetForegroundWindow(open); return; }
        var edge = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe", "", null) as string;
        if (edge != null && File.Exists(edge)) try { Process.Start(new ProcessStartInfo(edge, "--app=" + Url + "/?window") { UseShellExecute = false }); return; } catch (Exception) { }
        try { Process.Start(new ProcessStartInfo(Url + "/?window") { UseShellExecute = true }); } catch (Exception) { MessageBox.Show("Open " + Url + " in your browser.", "Replay Copilot"); } }

    // Each version unpacks to its own folder, so an update never mixes with the old files.
    static string Unpack()
    {
        var me = Assembly.GetExecutingAssembly();
        string version;
        using (var s = new StreamReader(me.GetManifestResourceStream("version"))) version = s.ReadToEnd().Trim();
        var home = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Path.GetTempPath(), "Replay Copilot", "App");
        var ready = Path.Combine(home, version);
        if (!Whole(ready))
        {
            var half = Path.Combine(home, version + "-" + Process.GetCurrentProcess().Id);
            using (var z = new ZipArchive(me.GetManifestResourceStream("app.zip"))) z.ExtractToDirectory(half);
            if (Directory.Exists(ready)) Remove(ready);
            if (Directory.Exists(ready)) ready = half; else Directory.Move(half, ready);
        }
        foreach (var old in Directory.GetDirectories(home)) if (old != ready) Remove(old);
        // Versions before January 2, 2027 unpacked here. coach.py moves the settings out of the same folder.
        var before = Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(home)), "6Mans Coach", "app");
        if (Directory.Exists(before)) { foreach (var old in Directory.GetDirectories(before)) Remove(old); try { Directory.Delete(before); } catch (Exception) { } }
        return ready;
    }

    static bool Whole(string at) { return File.Exists(Path.Combine(at, "pythonw.exe")) && File.Exists(Path.Combine(at, "helper", "coach.py")) && File.Exists(Path.Combine(at, "static", "helper.html")); }

    // Renaming comes first because Windows refuses it while a copy runs from there, so a running app never loses its files.
    static void Remove(string at)
    {
        try { var gone = at + ".old"; if (!at.EndsWith(".old")) Directory.Move(at, gone); else gone = at; Directory.Delete(gone, true); } catch (Exception) { }
    }

    [STAThread]
    static void Main(string[] args)
    {
        var quiet = Array.IndexOf(args, "--no-browser") >= 0;
        bool first;
        using (var one = new Mutex(true, "6MansCoach-" + Port, out first))
        {
            if (!first || Running()) { if (!quiet) Open(); return; }
            Process p;
            try
            {
                var at = Unpack();
                p = Process.Start(new ProcessStartInfo(Path.Combine(at, "pythonw.exe"), "\"" + Path.Combine(at, "helper", "coach.py") + "\" --no-browser") { UseShellExecute = false, WorkingDirectory = at });
            }
            catch (Exception e) { MessageBox.Show("Replay Copilot couldn't start.\n\n" + e.Message, "Replay Copilot", MessageBoxButtons.OK, MessageBoxIcon.Error); return; }
            for (var i = 0; i < 60 && !p.HasExited && !Running(); i++) Thread.Sleep(250);
            if (p.HasExited || !Running())
            {
                if (!p.HasExited) p.Kill();
                MessageBox.Show("Replay Copilot couldn't start. Another program may be using port " + Port + ".", "Replay Copilot", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            using (var icon = new NotifyIcon())
            {
                var menu = new ContextMenuStrip();
                menu.Items.Add("Open", null, delegate { Open(); });
                menu.Items.Add("Quit", null, delegate { Ask("/api/quit", true); });
                icon.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                icon.Text = "Replay Copilot";
                icon.ContextMenuStrip = menu;
                icon.DoubleClick += delegate { Open(); };
                icon.Visible = true;
                // Quit works from here or from the page: either way the coach stops, and this follows.
                var watch = new System.Windows.Forms.Timer { Interval = 500 };
                watch.Tick += delegate { if (p.HasExited) Application.Exit(); };
                watch.Start();
                if (!quiet) Open();
                Application.Run();
                icon.Visible = false;
                if (!p.HasExited) p.Kill();
            }
        }
    }
}
