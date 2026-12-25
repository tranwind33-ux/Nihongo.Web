using System.Text;
using Nihongo.Api.Contracts;

namespace Nihongo.Api.Infrastructure;

public sealed record VocabLexiconEntry(
    string Id,
    string Word,
    string Reading,
    string Level,
    int Rank,
    string MeaningVi,
    string HanViet);

internal sealed record SurfaceReadingEntry(
    string Surface,
    string Reading,
    VocabLexiconEntry BaseEntry,
    int Priority);

/// <summary>
/// Fast, deterministic dictionary-backed Japanese Furigana annotator and attached-compound resolver.
/// Built directly from authentic SQL Server/OpenJLPT vocabulary entries (~7,800 words + verb/i-adj inflections).
/// </summary>
public sealed class JapaneseTextAnnotator
{
    private readonly Dictionary<string, SurfaceReadingEntry> _surfaceMap;
    private readonly int _maxWordLen;

    public static JapaneseTextAnnotator Empty { get; } = new(new Dictionary<string, SurfaceReadingEntry>(StringComparer.Ordinal), 1);

    private JapaneseTextAnnotator(Dictionary<string, SurfaceReadingEntry> surfaceMap, int maxWordLen)
    {
        _surfaceMap = surfaceMap;
        _maxWordLen = Math.Max(1, Math.Min(12, maxWordLen));
    }

    public static JapaneseTextAnnotator Build(IEnumerable<VocabLexiconEntry> entries)
    {
        var map = new Dictionary<string, SurfaceReadingEntry>(18000, StringComparer.Ordinal);
        var maxLen = 1;

        // Sort so lower JLPT rank (N5 -> N1) wins for exact dictionary entries
        var ordered = entries
            .Where(e => !string.IsNullOrWhiteSpace(e.Word) && !string.IsNullOrWhiteSpace(e.Reading) && ContainsKanji(e.Word))
            .OrderBy(e => e.Rank)
            .ThenBy(e => e.Word.Length)
            .ThenBy(e => e.Id, StringComparer.Ordinal)
            .ToList();

        void AddSurface(string surface, string reading, VocabLexiconEntry baseEntry, int priority)
        {
            if (string.IsNullOrEmpty(surface) || string.IsNullOrEmpty(reading) || !ContainsKanji(surface)) return;
            if (surface.Length > 12) return;
            if (map.TryGetValue(surface, out var existing))
            {
                if (priority < existing.Priority || (priority == existing.Priority && baseEntry.Rank < existing.BaseEntry.Rank))
                    map[surface] = new(surface, reading, baseEntry, priority);
                return;
            }
            map[surface] = new(surface, reading, baseEntry, priority);
            if (surface.Length > maxLen) maxLen = surface.Length;
        }

        // Priority 0: Exact dictionary forms
        foreach (var e in ordered)
            AddSurface(e.Word, e.Reading, e, 0);

        // Priority 1: Deterministic inflected forms for verbs & i-adjectives
        foreach (var e in ordered)
            RegisterInflections(e, AddSurface);

        return new JapaneseTextAnnotator(map, maxLen);
    }

    /// <summary>Annotates a Japanese sentence into aligned Kanji-only ruby segments.</summary>
    public IReadOnlyList<RubySegmentDto> Annotate(string? text, string? priorityWord = null, string? priorityReading = null)
    {
        if (string.IsNullOrEmpty(text)) return [];
        if (!ContainsKanji(text)) return [new(text)];

        var hasPriority = !string.IsNullOrEmpty(priorityWord)
            && !string.IsNullOrEmpty(priorityReading)
            && priorityWord != priorityReading
            && ContainsKanji(priorityWord);

        var segments = new List<RubySegmentDto>(16);
        var plainBuf = new StringBuilder();

        void FlushPlain()
        {
            if (plainBuf.Length > 0)
            {
                segments.Add(new(plainBuf.ToString()));
                plainBuf.Clear();
            }
        }

        var i = 0;
        while (i < text.Length)
        {
            // 1) Exact priority target word (e.g., the Kanji compound itself inside its own example sentence)
            if (hasPriority
                && i + priorityWord!.Length <= text.Length
                && text.AsSpan(i, priorityWord.Length).SequenceEqual(priorityWord.AsSpan()))
            {
                FlushPlain();
                AppendAlignedWord(segments, priorityWord, priorityReading!);
                i += priorityWord.Length;
                continue;
            }

            // Skip non-kanji characters quickly unless they start a known prefix (e.g. お元気, ご飯)
            var ch = text[i];
            if (!IsKanjiChar(ch) && ch is not ('お' or 'ご' or '御'))
            {
                plainBuf.Append(ch);
                i++;
                continue;
            }

            // 2) Longest-match dictionary lookup
            SurfaceReadingEntry? matched = null;
            var maxTry = Math.Min(_maxWordLen, text.Length - i);
            for (var len = maxTry; len >= 1; len--)
            {
                // Avoid attaching single-kanji noun readings inside an unmatched multi-kanji run
                if (len == 1 && IsKanjiChar(ch) && i + 1 < text.Length && IsKanjiChar(text[i + 1]))
                    continue;
                if (len == 1 && IsKanjiChar(ch) && i > 0 && IsKanjiChar(text[i - 1]))
                    continue;

                var slice = text.Substring(i, len);
                if (_surfaceMap.TryGetValue(slice, out var hit))
                {
                    matched = hit;
                    break;
                }
            }

            if (matched is not null)
            {
                FlushPlain();
                AppendAlignedWord(segments, matched.Surface, matched.Reading);
                i += matched.Surface.Length;
            }
            else
            {
                plainBuf.Append(ch);
                i++;
            }
        }

        FlushPlain();
        return segments;
    }

    /// <summary>
    /// Finds vocabulary words/compounds in the database that are directly attached to the hovered Kanji
    /// inside the given text context at <paramref name="charIndex"/> (longest &amp; most specific match first).
    /// </summary>
    public IReadOnlyList<KanjiCompoundResponse> FindContextCompounds(string character, string? text, int charIndex, int maxResults = 3)
    {
        if (string.IsNullOrEmpty(character) || string.IsNullOrWhiteSpace(text)) return [];

        // Clamp / locate index if caller didn't pass an exact UTF-16 index
        var idx = charIndex;
        if (idx < 0 || idx >= text.Length || text.Substring(idx, Math.Min(character.Length, text.Length - idx)) != character)
        {
            idx = text.IndexOf(character, StringComparison.Ordinal);
            if (idx < 0) return [];
        }

        var hits = new List<(int SpanLen, int Priority, int Rank, VocabLexiconEntry Entry)>();
        var seenWords = new HashSet<string>(StringComparer.Ordinal);

        var minStart = Math.Max(0, idx - _maxWordLen + 1);
        var maxEnd = Math.Min(text.Length, idx + _maxWordLen);

        for (var start = minStart; start <= idx; start++)
        {
            for (var end = maxEnd; end > idx; end--)
            {
                var len = end - start;
                if (len > _maxWordLen) continue;
                var slice = text.Substring(start, len);
                if (!_surfaceMap.TryGetValue(slice, out var surf)) continue;
                // Only include entries whose base word actually contains the hovered Kanji
                if (!surf.BaseEntry.Word.Contains(character, StringComparison.Ordinal)) continue;
                hits.Add((len, surf.Priority, surf.BaseEntry.Rank, surf.BaseEntry));
            }
        }

        hits.Sort((a, b) =>
        {
            // Longest attached span covering the hovered Kanji wins first (e.g. 日本語 over 日本 or 日)
            var c = b.SpanLen.CompareTo(a.SpanLen);
            if (c != 0) return c;
            // Exact dictionary match beats inflected match of the same length
            c = a.Priority.CompareTo(b.Priority);
            if (c != 0) return c;
            // Multi-char compound beats single-char entry
            c = b.Entry.Word.Length.CompareTo(a.Entry.Word.Length);
            if (c != 0) return c;
            return a.Rank.CompareTo(b.Rank);
        });

        var result = new List<KanjiCompoundResponse>(maxResults);
        foreach (var h in hits)
        {
            if (!seenWords.Add(h.Entry.Word)) continue;
            result.Add(new(h.Entry.Id, h.Entry.Word, h.Entry.Reading, h.Entry.HanViet, h.Entry.MeaningVi, h.Entry.Level));
            if (result.Count >= maxResults) break;
        }
        return result;
    }

    public static bool ContainsKanji(string s)
    {
        foreach (var ch in s)
            if (IsKanjiChar(ch)) return true;
        return false;
    }

    public static bool IsKanjiChar(char ch) =>
        (ch >= '\u4E00' && ch <= '\u9FFF') || (ch >= '\u3400' && ch <= '\u4DBF');

    private static bool IsKanaChar(char ch) =>
        (ch >= '\u3040' && ch <= '\u309F') || (ch >= '\u30A0' && ch <= '\u30FF') || ch == 'ー';

    /// <summary>Splits a single matched word/reading into clean Kanji-only ruby segments (stripping matching okurigana).</summary>
    private static void AppendAlignedWord(List<RubySegmentDto> target, string word, string reading)
    {
        if (string.IsNullOrEmpty(reading) || word == reading || !ContainsKanji(word))
        {
            target.Add(new(word));
            return;
        }

        // Trim shared kana prefix (e.g. お元気 / おげんき -> お + 元気[げんき])
        var wStart = 0;
        var rStart = 0;
        while (wStart < word.Length && rStart < reading.Length && !IsKanjiChar(word[wStart]) && word[wStart] == reading[rStart])
        {
            wStart++;
            rStart++;
        }
        if (wStart > 0) target.Add(new(word[..wStart]));

        // Trim shared kana suffix (e.g. 難しい / むずかしい -> 難[むずか] + しい)
        var wEnd = word.Length;
        var rEnd = reading.Length;
        while (wEnd > wStart && rEnd > rStart && !IsKanjiChar(word[wEnd - 1]) && word[wEnd - 1] == reading[rEnd - 1])
        {
            wEnd--;
            rEnd--;
        }

        var coreWord = word[wStart..wEnd];
        var coreReading = reading[rStart..rEnd];

        if (coreWord.Length > 0)
        {
            if (ContainsKanji(coreWord) && coreReading.Length > 0 && coreWord != coreReading)
            {
                // If coreWord has an internal kana bridge (e.g., 売り場 / うりば, 買い物 / かいもの), split cleanly
                if (!TrySplitInternalKana(target, coreWord, coreReading))
                    target.Add(new(coreWord, coreReading));
            }
            else
            {
                target.Add(new(coreWord));
            }
        }

        if (wEnd < word.Length) target.Add(new(word[wEnd..]));
    }

    private static bool TrySplitInternalKana(List<RubySegmentDto> target, string word, string reading)
    {
        // Fast check: handle 1 internal kana run (covers 売り場, 食べ物, 引っ越す, 買い物, 申し込み...)
        var firstKana = -1;
        for (var i = 0; i < word.Length; i++)
        {
            if (IsKanaChar(word[i])) { firstKana = i; break; }
        }
        if (firstKana <= 0) return false;

        var kanaEnd = firstKana;
        while (kanaEnd < word.Length && IsKanaChar(word[kanaEnd])) kanaEnd++;
        if (kanaEnd >= word.Length) return false;

        // Only handle simple single-bridge cases cleanly
        for (var j = kanaEnd; j < word.Length; j++)
            if (IsKanaChar(word[j])) return false;

        var leftKanji = word[..firstKana];
        var midKana = word[firstKana..kanaEnd];
        var rightKanji = word[kanaEnd..];

        var matchIdx = reading.IndexOf(midKana, 1, StringComparison.Ordinal);
        if (matchIdx <= 0 || matchIdx + midKana.Length >= reading.Length) return false;

        // Ensure unique unambiguous match
        if (reading.IndexOf(midKana, matchIdx + 1, StringComparison.Ordinal) >= 0) return false;

        target.Add(new(leftKanji, reading[..matchIdx]));
        target.Add(new(midKana));
        target.Add(new(rightKanji, reading[(matchIdx + midKana.Length)..]));
        return true;
    }

    private static void RegisterInflections(
        VocabLexiconEntry entry,
        Action<string, string, VocabLexiconEntry, int> add)
    {
        var w = entry.Word;
        var r = entry.Reading;
        if (w.Length < 2 || r.Length < 2) return;
        var last = w[^1];
        if (!IsKanaChar(last) || r[^1] != last) return;

        // Special irregular verb 来る
        if (w == "来る" && r == "くる")
        {
            add("来て", "きて", entry, 1);
            add("来た", "きた", entry, 1);
            add("来ま", "きま", entry, 1);
            add("来な", "こな", entry, 1);
            add("来ら", "こら", entry, 1);
            return;
        }

        // i-adjectives (e.g. 安い -> 安く, 安かっ, 安さ)
        if (last == 'い')
        {
            var ws = w[..^1];
            var rs = r[..^1];
            if (ContainsKanji(ws) && rs.Length > 0)
            {
                add(ws + "く", rs + "く", entry, 1);
                add(ws + "かっ", rs + "かっ", entry, 1);
                add(ws + "さ", rs + "さ", entry, 1);
            }
            return;
        }

        // Common verb endings (Godan + Ichidan stems)
        var wStem = w[..^1];
        var rStem = r[..^1];
        if (!ContainsKanji(wStem) || rStem.Length == 0) return;

        switch (last)
        {
            case 'う':
                add(wStem + "い", rStem + "い", entry, 1);
                add(wStem + "わ", rStem + "わ", entry, 1);
                add(wStem + "え", rStem + "え", entry, 1);
                add(wStem + "お", rStem + "お", entry, 1);
                add(wStem + "って", rStem + "って", entry, 1);
                add(wStem + "った", rStem + "った", entry, 1);
                break;
            case 'く':
                add(wStem + "き", rStem + "き", entry, 1);
                add(wStem + "か", rStem + "か", entry, 1);
                add(wStem + "け", rStem + "け", entry, 1);
                add(wStem + "こ", rStem + "こ", entry, 1);
                if (w is "行く" or "いく")
                {
                    add(wStem + "って", rStem + "って", entry, 1);
                    add(wStem + "った", rStem + "った", entry, 1);
                }
                else
                {
                    add(wStem + "いて", rStem + "いて", entry, 1);
                    add(wStem + "いた", rStem + "いた", entry, 1);
                }
                break;
            case 'ぐ':
                add(wStem + "ぎ", rStem + "ぎ", entry, 1);
                add(wStem + "が", rStem + "が", entry, 1);
                add(wStem + "げ", rStem + "げ", entry, 1);
                add(wStem + "いで", rStem + "いで", entry, 1);
                add(wStem + "いだ", rStem + "いだ", entry, 1);
                break;
            case 'す':
                add(wStem + "し", rStem + "し", entry, 1);
                add(wStem + "さ", rStem + "さ", entry, 1);
                add(wStem + "せ", rStem + "せ", entry, 1);
                add(wStem + "そ", rStem + "そ", entry, 1);
                break;
            case 'つ':
                add(wStem + "ち", rStem + "ち", entry, 1);
                add(wStem + "た", rStem + "た", entry, 1);
                add(wStem + "て", rStem + "て", entry, 1);
                add(wStem + "って", rStem + "って", entry, 1);
                add(wStem + "った", rStem + "った", entry, 1);
                break;
            case 'ぬ':
            case 'ぶ':
            case 'む':
                var iChar = last == 'ぬ' ? 'に' : last == 'ぶ' ? 'び' : 'み';
                var aChar = last == 'ぬ' ? 'な' : last == 'ぶ' ? 'ば' : 'ま';
                var eChar = last == 'ぬ' ? 'ね' : last == 'ぶ' ? 'べ' : 'め';
                add(wStem + iChar, rStem + iChar, entry, 1);
                add(wStem + aChar, rStem + aChar, entry, 1);
                add(wStem + eChar, rStem + eChar, entry, 1);
                add(wStem + "んで", rStem + "んで", entry, 1);
                add(wStem + "んだ", rStem + "んだ", entry, 1);
                break;
            case 'る':
                // Ichidan stem (e.g. 食べる -> 食べて, 食べた, 食べま, 食べな; 見る -> 見て, 見た)
                if (IsIchidanCandidate(r))
                {
                    add(wStem + "て", rStem + "て", entry, 1);
                    add(wStem + "た", rStem + "た", entry, 1);
                    add(wStem + "ま", rStem + "ま", entry, 1);
                    add(wStem + "な", rStem + "な", entry, 1);
                    add(wStem + "ら", rStem + "ら", entry, 1);
                    add(wStem + "よ", rStem + "よ", entry, 1);
                }
                // Godan -ru forms (e.g. 入る -> 入り, 入って, 入った; 帰る -> 帰り, 帰って)
                add(wStem + "り", rStem + "り", entry, 2);
                add(wStem + "ら", rStem + "ら", entry, 2);
                add(wStem + "れ", rStem + "れ", entry, 2);
                add(wStem + "って", rStem + "って", entry, 2);
                add(wStem + "った", rStem + "った", entry, 2);
                break;
        }
    }

    private static bool IsIchidanCandidate(string reading)
    {
        if (reading.Length < 2) return false;
        var prev = reading[^2];
        return "いきしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ".Contains(prev);
    }
}
