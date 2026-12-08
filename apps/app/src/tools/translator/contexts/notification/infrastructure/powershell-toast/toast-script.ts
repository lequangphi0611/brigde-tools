/**
 * Script PowerShell cố định (ADR-0016): không chứa dữ liệu. XML toast tới qua stdin dạng base64(UTF-8)
 * (stdin của PowerShell 5.1 đọc theo code page OEM nên không gửi thẳng tiếng Việt/Nhật).
 */
export const TOAST_SCRIPT = `$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$b64 = [Console]::In.ReadToEnd().Trim()
$xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64))
$doc = New-Object Windows.Data.Xml.Dom.XmlDocument
$doc.LoadXml($xml)
$toast = New-Object Windows.UI.Notifications.ToastNotification $doc
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($toast)
`;

/** Giá trị của `-EncodedCommand`: base64 của UTF-16LE. */
export function encodedToastScript(): string {
  return Buffer.from(TOAST_SCRIPT, "utf16le").toString("base64");
}
