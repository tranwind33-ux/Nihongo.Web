using System.Diagnostics;
using System.IO;

namespace Nihongo.DailyWidget.Services;

/// <summary>Manages optional Windows Startup shortcut inside the user's Startup folder.</summary>
public static class StartupHelper
{
    private const string ShortcutFileName = "Nihongo Daily 10.lnk";

    private static string StartupShortcutPath =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), ShortcutFileName);

    public static bool IsAutoStartEnabled() => File.Exists(StartupShortcutPath);

    public static void SetAutoStart(bool enabled)
    {
        var linkPath = StartupShortcutPath;
        if (!enabled)
        {
            if (File.Exists(linkPath)) File.Delete(linkPath);
            return;
        }

        var exePath = Environment.ProcessPath;
        if (string.IsNullOrWhiteSpace(exePath) || !File.Exists(exePath)) return;
        CreateShortcut(linkPath, exePath, Path.GetDirectoryName(exePath) ?? "");
    }

    private static void CreateShortcut(string linkPath, string targetExe, string workingDir)
    {
        try
        {
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType is null) return;
            dynamic shell = Activator.CreateInstance(shellType)!;
            dynamic shortcut = shell.CreateShortcut(linkPath);
            shortcut.TargetPath = targetExe;
            shortcut.WorkingDirectory = workingDir;
            shortcut.IconLocation = targetExe + ",0";
            shortcut.Description = "Luyện 10 Kanji & 10 Từ vựng tiếng Nhật mỗi ngày trên Desktop";
            shortcut.Save();
        }
        catch (Exception ex)
        {
            Debug.WriteLine($"[StartupHelper] {ex.Message}");
        }
    }
}
