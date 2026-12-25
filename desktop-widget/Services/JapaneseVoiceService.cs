using System.Runtime.InteropServices;

namespace Nihongo.DailyWidget.Services;

/// <summary>Native Windows SAPI Japanese pronunciation service (zero external packages).</summary>
public sealed class JapaneseVoiceService : IDisposable
{
    private const int SvsFlagsAsync = 1;
    private const int SvsfPurgeBeforeSpeak = 2;
    private object? _voice;
    private bool _probed;

    public bool Speak(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return false;
        try
        {
            if (!_probed) InitVoice();
            if (_voice is null) return false;
            dynamic v = _voice;
            v.Speak(text.Trim(), SvsFlagsAsync | SvsfPurgeBeforeSpeak);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private void InitVoice()
    {
        _probed = true;
        object? voiceObj = null;
        object? tokens = null;
        try
        {
            var type = Type.GetTypeFromProgID("SAPI.SpVoice");
            if (type is null) return;
            voiceObj = Activator.CreateInstance(type);
            if (voiceObj is null) return;
            dynamic voice = voiceObj;
            tokens = voice.GetVoices();
            dynamic list = tokens;
            var count = (int)list.Count;
            for (var i = 0; i < count; i++)
            {
                object? token = null;
                try
                {
                    token = list.Item(i);
                    dynamic cand = token;
                    string langs = cand.GetAttribute("Language");
                    if (langs.Split(';', ',').Any(s => s.Trim().Equals("411", StringComparison.OrdinalIgnoreCase)))
                    {
                        voice.Voice = cand;
                        voice.Volume = 100;
                        voice.Rate = 0;
                        _voice = voiceObj;
                        voiceObj = null;
                        return;
                    }
                }
                finally { Release(token); }
            }
        }
        catch { }
        finally
        {
            Release(tokens);
            Release(voiceObj);
        }
    }

    public void Dispose()
    {
        Release(_voice);
        _voice = null;
    }

    private static void Release(object? comObj)
    {
        if (comObj is not null && Marshal.IsComObject(comObj))
            Marshal.FinalReleaseComObject(comObj);
    }
}
