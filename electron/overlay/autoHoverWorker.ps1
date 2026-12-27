# Poe2Learner Auto-Hover helper (ToS-safe, no memory reading, no DLL injection).
# Checks whether the Path of Exile window is active and the cursor is inside it,
# and only when requested sends a single standard Ctrl+C keypress so the user
# does not need to press it manually while hovering an item.

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class Poe2HoverNative {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X, Y; }

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  const int KEYEVENTF_KEYUP = 0x0002;
  const byte VK_CONTROL = 0x11;
  const byte VK_C = 0x43;
  const int VK_LBUTTON = 0x01;
  const int VK_RBUTTON = 0x02;
  const int VK_SHIFT = 0x10;
  const int VK_MENU = 0x12;

  public static string CheckPoEState() {
    IntPtr hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero) return "NOT_POE";

    StringBuilder sb = new StringBuilder(256);
    GetWindowText(hwnd, sb, 256);
    string title = sb.ToString();
    if (title.IndexOf("Path of Exile", StringComparison.OrdinalIgnoreCase) < 0) return "NOT_POE";

    if ((GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0 ||
        (GetAsyncKeyState(VK_RBUTTON) & 0x8000) != 0 ||
        (GetAsyncKeyState(VK_SHIFT) & 0x8000) != 0 ||
        (GetAsyncKeyState(VK_MENU) & 0x8000) != 0 ||
        (GetAsyncKeyState(VK_CONTROL) & 0x8000) != 0) {
      return "BUSY";
    }

    RECT rect;
    POINT pt;
    if (GetWindowRect(hwnd, out rect) && GetCursorPos(out pt)) {
      if (pt.X < rect.Left || pt.X > rect.Right || pt.Y < rect.Top || pt.Y > rect.Bottom) {
        return "NOT_POE";
      }
    }

    return "READY_TO_COPY";
  }

  public static string TryCopyIfPoE() {
    string state = CheckPoEState();
    if (state != "READY_TO_COPY") return state;

    keybd_event(VK_CONTROL, 0, 0, UIntPtr.Zero);
    keybd_event(VK_C, 0, 0, UIntPtr.Zero);
    keybd_event(VK_C, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    return "SENT";
  }
}
"@

[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -eq "QUIT") { break }
  if ($line -eq "IS_POE") {
    try {
      [Console]::Out.WriteLine([Poe2HoverNative]::CheckPoEState())
    } catch {
      [Console]::Out.WriteLine("ERROR")
    }
    [Console]::Out.Flush()
  }
  if ($line -eq "CHECK") {
    try {
      [Console]::Out.WriteLine([Poe2HoverNative]::TryCopyIfPoE())
    } catch {
      [Console]::Out.WriteLine("ERROR")
    }
    [Console]::Out.Flush()
  }
}
