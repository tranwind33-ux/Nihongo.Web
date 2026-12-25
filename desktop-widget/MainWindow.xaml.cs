using System.Diagnostics;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Nihongo.DailyWidget.Models;
using Nihongo.DailyWidget.Services;

namespace Nihongo.DailyWidget;

public partial class MainWindow : Window
{
    private enum ActiveTab { Kanji, Vocab, Quiz }

    private readonly DailyDataService _dataService = new();
    private readonly JapaneseVoiceService _voice = new();

    private DailyWidgetPrefs _prefs = new();
    private DailyDeck? _deck;
    private ActiveTab _tab = ActiveTab.Kanji;
    private int _kanjiIdx;
    private int _vocabIdx;
    private bool _revealedCurrent;
    private bool _suppressEvents;

    // Quiz state
    private List<DailyQuizQuestion> _quiz = [];
    private int _quizIdx;
    private int _quizCorrect;
    private bool _quizAnswered;
    private int _quizRunCount;

    public MainWindow()
    {
        InitializeComponent();
    }

    private void Window_Loaded(object sender, RoutedEventArgs e)
    {
        _prefs = _dataService.LoadPrefs();
        _suppressEvents = true;

        Topmost = _prefs.Topmost;
        SelectLevelCombo(_prefs.Level);
        AutoStartCheck.IsChecked = StartupHelper.IsAutoStartEnabled();
        ApplyWindowMode(_prefs.CompactMode);
        PositionWindow();
        UpdatePinVisual();
        UpdateHideButtonVisual();

        _suppressEvents = false;
        LoadDeckAsync();
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        _prefs.WindowLeft = Left;
        _prefs.WindowTop = Top;
        _dataService.SavePrefs(_prefs);
        _voice.Dispose();
    }

    private void PositionWindow()
    {
        var work = SystemParameters.WorkArea;
        if (_prefs.WindowLeft is { } lx && _prefs.WindowTop is { } ty
            && lx >= work.Left - 80 && lx <= work.Right - 120
            && ty >= work.Top && ty <= work.Bottom - 60)
        {
            Left = lx;
            Top = ty;
        }
        else
        {
            Left = Math.Max(work.Left + 16, work.Right - Width - 22);
            Top = Math.Max(work.Top + 20, work.Bottom - Height - 22);
        }
    }

    private async void LoadDeckAsync()
    {
        StudyPanel.Visibility = Visibility.Collapsed;
        QuizPanel.Visibility = Visibility.Collapsed;
        StatusPanel.Visibility = Visibility.Visible;
        StatusTitle.Text = $"Đang tải 10 Kanji & 10 Từ vựng ({_prefs.Level})…";
        StatusDetail.Text = "Kết nối SQL Server NihongoDb";

        try
        {
            var level = _prefs.Level;
            var offset = _prefs.BatchOffset;
            var loaded = await Task.Run(() => _dataService.LoadDailyDeck(level, offset, _prefs));
            _deck = loaded;
            _kanjiIdx = 0;
            _vocabIdx = 0;
            _revealedCurrent = !_prefs.HideMeaningMode;

            StatusPanel.Visibility = Visibility.Collapsed;
            RenderAll();
        }
        catch (Exception ex)
        {
            StatusPanel.Visibility = Visibility.Visible;
            StatusTitle.Text = "Chưa kết nối được SQL Server NihongoDb";
            StatusDetail.Text = ex.Message;
        }
    }

    private void RenderAll()
    {
        if (_deck is null) return;

        var todayStr = DateTime.Now.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        DateSubtitleText.Text = _deck.BatchOffset > 0
            ? $"Hôm nay ({todayStr}) · Bộ #{_deck.BatchOffset + 1} · {_deck.Level}"
            : $"Hôm nay ({todayStr}) · 10 Kanji & 10 Từ vựng · {_deck.Level}";
        StreakText.Text = $"🔥 {_prefs.StreakDays} ngày";

        var kDone = _deck.Kanji.Count(k => k.Remembered);
        var vDone = _deck.Vocabulary.Count(v => v.Remembered);
        var total = _deck.Kanji.Count + _deck.Vocabulary.Count;
        var done = kDone + vDone;

        if (total > 0 && done >= total)
        {
            var streak = _dataService.RecordDailyGoalCompleted(_prefs);
            StreakText.Text = $"🔥 {streak} ngày";
            DailyGoalText.Text = "🎉 Hoàn thành mục tiêu 10 Kanji + 10 Từ vựng hôm nay!";
            DailyGoalText.Foreground = (Brush)FindResource("GreenBrush");
            DailyProgressFill.Background = (Brush)FindResource("GreenBrush");
        }
        else
        {
            DailyGoalText.Text = $"Kanji hôm nay: {kDone}/{_deck.Kanji.Count} · Từ vựng: {vDone}/{_deck.Vocabulary.Count}";
            DailyGoalText.Foreground = (Brush)FindResource("SecondaryBrush");
            DailyProgressFill.Background = (Brush)FindResource("CoralBrush");
        }
        DailyPctText.Text = $"{done}/{total}";
        DailyProgressFill.Width = total > 0 ? Math.Max(0, (Width - 78) * done / total) : 0;

        // Tab styles
        StyleTabButton(TabKanjiBtn, _tab == ActiveTab.Kanji, $"Kanji ({kDone}/{_deck.Kanji.Count})");
        StyleTabButton(TabVocabBtn, _tab == ActiveTab.Vocab, $"Từ vựng ({vDone}/{_deck.Vocabulary.Count})");
        StyleTabButton(TabQuizBtn, _tab == ActiveTab.Quiz, "⚡ Kiểm tra (10)");

        if (_tab == ActiveTab.Quiz)
        {
            StudyPanel.Visibility = Visibility.Collapsed;
            QuizPanel.Visibility = Visibility.Visible;
            RenderQuiz();
        }
        else
        {
            QuizPanel.Visibility = Visibility.Collapsed;
            StudyPanel.Visibility = Visibility.Visible;
            RenderStudyCard();
        }
        RenderMiniBar();
    }

    private void RenderStudyCard()
    {
        if (_deck is null) return;
        StudyScrollViewer.ScrollToTop();
        var isKanji = _tab == ActiveTab.Kanji;
        KanjiDetailPanel.Visibility = isKanji ? Visibility.Visible : Visibility.Collapsed;
        VocabDetailPanel.Visibility = isKanji ? Visibility.Collapsed : Visibility.Visible;

        RenderStepDots();

        var showAnswer = !_prefs.HideMeaningMode || _revealedCurrent;

        if (isKanji && _deck.Kanji.Count > 0)
        {
            _kanjiIdx = Math.Clamp(_kanjiIdx, 0, _deck.Kanji.Count - 1);
            var k = _deck.Kanji[_kanjiIdx];
            KanjiCharText.Text = k.Character;
            KanjiHanVietText.Text = showAnswer ? k.HanViet : "••• (bấm Space)";
            KanjiMetaText.Text = $"{k.Level} · {k.Strokes} nét{(string.IsNullOrWhiteSpace(k.Radical) ? "" : $" · Bộ {k.Radical}")}";
            KanjiMeaningText.Text = showAnswer ? k.MeaningVi : "Nhấn vào ô này hoặc phím Space để hiện nghĩa";
            KanjiOnText.Text = showAnswer ? (string.IsNullOrWhiteSpace(k.Onyomi) ? "—" : k.Onyomi) : "•••";
            KanjiKunText.Text = showAnswer ? (string.IsNullOrWhiteSpace(k.Kunyomi) ? "—" : k.Kunyomi) : "•••";
            StyleRememberPill(KanjiRememberBtn, k.Remembered);

            KanjiCompoundsList.Children.Clear();
            if (k.Compounds.Count == 0)
            {
                KanjiCompoundsList.Children.Add(new TextBlock
                {
                    Text = "Chưa có từ ghép mẫu cho chữ này.",
                    FontSize = 12,
                    Foreground = (Brush)FindResource("MutedBrush"),
                });
            }
            else
            {
                foreach (var c in k.Compounds)
                {
                    var rowBorder = new Border
                    {
                        Background = (Brush)FindResource("SurfaceTintBrush"),
                        BorderBrush = (Brush)FindResource("LineBrush"),
                        BorderThickness = new Thickness(1),
                        CornerRadius = new CornerRadius(10),
                        Padding = new Thickness(9, 5, 8, 5),
                        Margin = new Thickness(0, 0, 0, 5),
                    };
                    var grid = new Grid();
                    grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                    grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                    var left = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 10, 0) };
                    left.Children.Add(new TextBlock
                    {
                        Text = c.Word,
                        FontFamily = new FontFamily("Yu Gothic UI, Meiryo"),
                        FontSize = 17,
                        FontWeight = FontWeights.Bold,
                        Foreground = (Brush)FindResource("TextBrush"),
                    });
                    if (!string.IsNullOrWhiteSpace(c.Reading))
                    {
                        left.Children.Add(new TextBlock
                        {
                            Text = showAnswer ? c.Reading : "•••",
                            FontFamily = new FontFamily("Yu Gothic UI, Meiryo"),
                            FontSize = 11,
                            Foreground = (Brush)FindResource("MutedBrush"),
                        });
                    }
                    Grid.SetColumn(left, 0);

                    var mid = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
                    if (!string.IsNullOrWhiteSpace(c.HanViet))
                    {
                        mid.Children.Add(new TextBlock
                        {
                            Text = showAnswer ? c.HanViet.ToUpperInvariant() : "•••",
                            FontSize = 10.5,
                            FontWeight = FontWeights.Bold,
                            Foreground = (Brush)FindResource("CoralTextBrush"),
                        });
                    }
                    mid.Children.Add(new TextBlock
                    {
                        Text = showAnswer ? c.MeaningVi : "—",
                        FontSize = 12.5,
                        FontWeight = FontWeights.SemiBold,
                        Foreground = (Brush)FindResource("TextBrush"),
                        TextWrapping = TextWrapping.Wrap,
                    });
                    Grid.SetColumn(mid, 1);

                    var speakBtn = new Button
                    {
                        Style = (Style)FindResource("IconBtn"),
                        Content = "🔊",
                        Width = 30,
                        Height = 30,
                        ToolTip = $"Nghe {c.Word}",
                    };
                    var speakText = string.IsNullOrWhiteSpace(c.Reading) ? c.Word : c.Reading;
                    speakBtn.Click += (_, _) => _voice.Speak(speakText);
                    Grid.SetColumn(speakBtn, 2);

                    grid.Children.Add(left);
                    grid.Children.Add(mid);
                    grid.Children.Add(speakBtn);
                    rowBorder.Child = grid;
                    KanjiCompoundsList.Children.Add(rowBorder);
                }
            }

            PrevBtn.IsEnabled = _kanjiIdx > 0;
            NextBtn.Content = _kanjiIdx < _deck.Kanji.Count - 1 ? "Tiếp →" : "Sang Từ vựng →";
        }
        else if (!isKanji && _deck.Vocabulary.Count > 0)
        {
            _vocabIdx = Math.Clamp(_vocabIdx, 0, _deck.Vocabulary.Count - 1);
            var v = _deck.Vocabulary[_vocabIdx];
            VocabLevelText.Text = v.Level;
            VocabHvBadge.Visibility = string.IsNullOrWhiteSpace(v.HanViet) ? Visibility.Collapsed : Visibility.Visible;
            VocabHanVietText.Text = showAnswer ? v.HanViet.ToUpperInvariant() : "•••";
            VocabReadingText.Text = v.Reading != v.Word ? (showAnswer ? v.Reading : "•••") : "";
            VocabReadingText.Visibility = v.Reading != v.Word ? Visibility.Visible : Visibility.Collapsed;
            VocabWordText.Text = v.Word;
            VocabRomajiText.Text = showAnswer ? v.Romaji : "";
            VocabMeaningText.Text = showAnswer ? v.MeaningVi : "Nhấn vào ô này hoặc phím Space để hiện nghĩa";
            VocabMeaningEnText.Text = showAnswer && !string.IsNullOrWhiteSpace(v.MeaningEn) ? $"Anh: {v.MeaningEn}" : "";
            VocabMeaningEnText.Visibility = VocabMeaningEnText.Text.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
            StyleRememberPill(VocabRememberBtn, v.Remembered);

            if (!string.IsNullOrWhiteSpace(v.ExampleJa))
            {
                VocabExampleBox.Visibility = Visibility.Visible;
                VocabExampleJaText.Text = v.ExampleJa;
                VocabExampleSubText.Text = showAnswer ? v.ExampleVi : "•••";
            }
            else
            {
                VocabExampleBox.Visibility = Visibility.Collapsed;
            }

            PrevBtn.IsEnabled = _vocabIdx > 0;
            NextBtn.Content = _vocabIdx < _deck.Vocabulary.Count - 1 ? "Tiếp →" : "⚡ Kiểm tra 10 câu →";
        }
    }

    private void RenderStepDots()
    {
        if (_deck is null) return;
        StepDotsGrid.Children.Clear();
        var isKanji = _tab == ActiveTab.Kanji;
        var count = isKanji ? _deck.Kanji.Count : _deck.Vocabulary.Count;
        var active = isKanji ? _kanjiIdx : _vocabIdx;

        for (var i = 0; i < count; i++)
        {
            var idx = i;
            var rem = isKanji ? _deck.Kanji[i].Remembered : _deck.Vocabulary[i].Remembered;
            var isCur = i == active;

            var btn = new Button
            {
                Content = (i + 1).ToString(CultureInfo.InvariantCulture),
                Height = 28,
                Margin = new Thickness(2, 0, 2, 0),
                FontSize = 11.5,
                FontWeight = FontWeights.Bold,
                Cursor = Cursors.Hand,
                Background = isCur
                    ? (Brush)FindResource("CoralBrush")
                    : rem ? (Brush)FindResource("GreenSoftBrush") : (Brush)FindResource("PageBrush"),
                Foreground = isCur
                    ? Brushes.White
                    : rem ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("SecondaryBrush"),
                BorderBrush = isCur
                    ? (Brush)FindResource("CoralBrush")
                    : rem ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("LineBrush"),
                BorderThickness = new Thickness(1),
                Style = (Style)FindResource("PillBtn"),
                Padding = new Thickness(0),
            };
            btn.Click += (_, _) =>
            {
                if (isKanji) _kanjiIdx = idx;
                else _vocabIdx = idx;
                _revealedCurrent = !_prefs.HideMeaningMode;
                RenderStudyCard();
                RenderMiniBar();
            };
            StepDotsGrid.Children.Add(btn);
        }
    }

    private void RenderMiniBar()
    {
        if (_deck is null) return;
        if (_tab == ActiveTab.Vocab && _deck.Vocabulary.Count > 0)
        {
            var v = _deck.Vocabulary[Math.Clamp(_vocabIdx, 0, _deck.Vocabulary.Count - 1)];
            MiniWordText.Text = v.Word;
            MiniReadingText.Text = !string.IsNullOrWhiteSpace(v.Reading) && v.Reading != v.Word ? v.Reading : v.HanViet;
            MiniMeaningText.Text = $"{v.MeaningVi} · Từ {_vocabIdx + 1}/{_deck.Vocabulary.Count}";
            MiniRememberBtn.Content = v.Remembered ? "✓" : "☆";
            MiniRememberBtn.Foreground = v.Remembered ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("SecondaryBrush");
        }
        else if (_deck.Kanji.Count > 0)
        {
            var k = _deck.Kanji[Math.Clamp(_kanjiIdx, 0, _deck.Kanji.Count - 1)];
            MiniWordText.Text = k.Character;
            MiniReadingText.Text = k.HanViet;
            MiniMeaningText.Text = $"{k.MeaningVi} · Kanji {_kanjiIdx + 1}/{_deck.Kanji.Count}";
            MiniRememberBtn.Content = k.Remembered ? "✓" : "☆";
            MiniRememberBtn.Foreground = k.Remembered ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("SecondaryBrush");
        }
    }

    private void StartQuiz()
    {
        if (_deck is null) return;
        _quiz = DailyDataService.BuildDailyQuiz(_deck, _quizRunCount++);
        _quizIdx = 0;
        _quizCorrect = 0;
        _quizAnswered = false;
        RenderQuiz();
    }

    private void RenderQuiz()
    {
        if (_quiz.Count == 0)
        {
            StartQuiz();
            return;
        }

        if (_quizIdx >= _quiz.Count)
        {
            QuizActivePanel.Visibility = Visibility.Collapsed;
            QuizNextBtn.Visibility = Visibility.Collapsed;
            QuizDonePanel.Visibility = Visibility.Visible;
            QuizHeaderText.Text = "Tổng kết kiểm tra hôm nay";
            QuizScoreText.Text = $"Đúng: {_quizCorrect}/{_quiz.Count}";
            QuizDoneTitle.Text = _quizCorrect == _quiz.Count
                ? $"Xuất sắc tuyệt đối {_quizCorrect}/{_quiz.Count}!"
                : $"Hoàn thành {_quizCorrect}/{_quiz.Count}!";
            if (_quizCorrect * 100 >= _quiz.Count * 70)
            {
                var streak = _dataService.RecordDailyGoalCompleted(_prefs);
                StreakText.Text = $"🔥 {streak} ngày";
                QuizDoneSub.Text = $"Tuyệt vời! Chuỗi luyện tập đạt {streak} ngày liên tiếp.";
            }
            else
            {
                QuizDoneSub.Text = "Cố thêm chút nữa — đạt từ 70% để ghi nhận chuỗi ngày học nhé!";
            }
            return;
        }

        QuizDonePanel.Visibility = Visibility.Collapsed;
        QuizActivePanel.Visibility = Visibility.Visible;

        var q = _quiz[_quizIdx];
        QuizHeaderText.Text = $"Câu {_quizIdx + 1}/{_quiz.Count} · {q.Kind}";
        QuizScoreText.Text = $"Đúng: {_quizCorrect}";
        QuizKindText.Text = q.Kind.ToUpperInvariant();
        QuizPromptText.Text = q.PromptMain;
        QuizPromptText.FontSize = q.PromptMain.Length <= 2 ? 44 : 30;
        QuizSubText.Text = q.PromptSub;
        QuizFeedbackText.Text = "";
        QuizNextBtn.Visibility = Visibility.Collapsed;

        QuizOptionsPanel.Children.Clear();
        for (var i = 0; i < q.Options.Count; i++)
        {
            var opt = q.Options[i];
            var btn = new Button
            {
                Style = (Style)FindResource("PillBtn"),
                MinHeight = 42,
                Margin = new Thickness(0, 0, 0, 8),
                HorizontalContentAlignment = HorizontalAlignment.Left,
                Padding = new Thickness(14, 0, 14, 0),
                Content = $"{i + 1}.  {opt}",
                Tag = opt,
            };
            btn.Click += (_, _) => HandleQuizAnswer(opt);
            QuizOptionsPanel.Children.Add(btn);
        }
    }

    private void HandleQuizAnswer(string picked)
    {
        if (_quizAnswered || _quizIdx >= _quiz.Count) return;
        _quizAnswered = true;
        var q = _quiz[_quizIdx];
        var isRight = string.Equals(picked, q.CorrectAnswer, StringComparison.Ordinal);
        if (isRight) _quizCorrect++;

        foreach (var child in QuizOptionsPanel.Children)
        {
            if (child is not Button b || b.Tag is not string val) continue;
            b.IsEnabled = false;
            if (string.Equals(val, q.CorrectAnswer, StringComparison.Ordinal))
            {
                b.Background = (Brush)FindResource("GreenSoftBrush");
                b.BorderBrush = (Brush)FindResource("GreenBrush");
                b.Foreground = (Brush)FindResource("GreenBrush");
                b.Opacity = 1;
            }
            else if (string.Equals(val, picked, StringComparison.Ordinal))
            {
                b.Background = (Brush)FindResource("CoralSoftBrush");
                b.BorderBrush = (Brush)FindResource("CoralBrush");
                b.Foreground = (Brush)FindResource("CoralTextBrush");
                b.Opacity = 1;
            }
        }

        QuizFeedbackText.Text = isRight ? "✓ Chính xác!" : $"✗ Đáp án đúng: {q.CorrectAnswer}";
        QuizFeedbackText.Foreground = isRight ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("CoralTextBrush");
        QuizScoreText.Text = $"Đúng: {_quizCorrect}";
        QuizNextBtn.Content = _quizIdx + 1 < _quiz.Count ? "Câu tiếp theo →" : "Xem tổng kết →";
        QuizNextBtn.Visibility = Visibility.Visible;
        _voice.Speak(q.SpeakText);
    }

    private void StyleTabButton(Button btn, bool active, string text)
    {
        btn.Content = text;
        btn.Background = active ? (Brush)FindResource("CoralSoftBrush") : (Brush)FindResource("SurfaceBrush");
        btn.BorderBrush = active ? (Brush)FindResource("CoralBrush") : (Brush)FindResource("LineBrush");
        btn.Foreground = active ? (Brush)FindResource("CoralTextBrush") : (Brush)FindResource("SecondaryBrush");
    }

    private void StyleRememberPill(Button btn, bool remembered)
    {
        btn.Content = remembered ? "✓ Đã nhớ" : "☆ Đánh dấu nhớ";
        btn.Background = remembered ? (Brush)FindResource("GreenSoftBrush") : (Brush)FindResource("SurfaceBrush");
        btn.BorderBrush = remembered ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("LineBrush");
        btn.Foreground = remembered ? (Brush)FindResource("GreenBrush") : (Brush)FindResource("TextBrush");
    }

    private void SelectLevelCombo(string level)
    {
        foreach (var item in LevelCombo.Items)
        {
            if (item is ComboBoxItem cbi && string.Equals(cbi.Content?.ToString(), level, StringComparison.OrdinalIgnoreCase))
            {
                LevelCombo.SelectedItem = cbi;
                return;
            }
        }
        LevelCombo.SelectedIndex = 0;
    }

    private void ApplyWindowMode(bool compact)
    {
        _prefs.CompactMode = compact;
        CompactView.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
        FullView.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
        Height = compact ? 86 : 712;
        Width = 484;
    }

    private void UpdatePinVisual()
    {
        PinBtn.Background = Topmost ? (Brush)FindResource("CoralSoftBrush") : (Brush)FindResource("SurfaceBrush");
        PinBtn.BorderBrush = Topmost ? (Brush)FindResource("CoralBrush") : (Brush)FindResource("LineBrush");
        PinBtn.ToolTip = Topmost ? "Đang ghim trên cùng (bấm để bỏ ghim)" : "Ghim cửa sổ luôn trên cùng";
    }

    private void UpdateHideButtonVisual()
    {
        HideModeBtn.Content = _prefs.HideMeaningMode ? "👁 Đang ẩn nghĩa (Space)" : "👁 Ẩn nghĩa để tự dò";
        HideModeBtn.Background = _prefs.HideMeaningMode ? (Brush)FindResource("YellowSoftBrush") : (Brush)FindResource("SurfaceBrush");
        HideModeBtn.BorderBrush = _prefs.HideMeaningMode ? (Brush)FindResource("YellowBrush") : (Brush)FindResource("LineBrush");
    }

    // ==================== EVENT HANDLERS ====================
    private void Header_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton == MouseButton.Left && e.OriginalSource is not Button)
            DragMove();
    }

    private void LevelCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressEvents) return;
        if (LevelCombo.SelectedItem is ComboBoxItem cbi && cbi.Content is string lv)
        {
            _prefs.Level = lv;
            _prefs.BatchOffset = 0;
            _dataService.SavePrefs(_prefs);
            _quiz.Clear();
            LoadDeckAsync();
        }
    }

    private void PinBtn_Click(object sender, RoutedEventArgs e)
    {
        Topmost = !Topmost;
        _prefs.Topmost = Topmost;
        _dataService.SavePrefs(_prefs);
        UpdatePinVisual();
    }

    private void ToggleCompact_Click(object sender, RoutedEventArgs e)
    {
        ApplyWindowMode(!_prefs.CompactMode);
        _dataService.SavePrefs(_prefs);
    }

    private void MinimizeBtn_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
    private void CloseBtn_Click(object sender, RoutedEventArgs e) => Close();
    private void RetryBtn_Click(object sender, RoutedEventArgs e) => LoadDeckAsync();

    private void TabKanji_Click(object sender, RoutedEventArgs e)
    {
        _tab = ActiveTab.Kanji;
        _revealedCurrent = !_prefs.HideMeaningMode;
        RenderAll();
    }

    private void TabVocab_Click(object sender, RoutedEventArgs e)
    {
        _tab = ActiveTab.Vocab;
        _revealedCurrent = !_prefs.HideMeaningMode;
        RenderAll();
    }

    private void TabQuiz_Click(object sender, RoutedEventArgs e)
    {
        _tab = ActiveTab.Quiz;
        StartQuiz();
        RenderAll();
    }

    private void PrevBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_deck is null) return;
        if (_tab == ActiveTab.Vocab && _vocabIdx > 0) _vocabIdx--;
        else if (_tab == ActiveTab.Kanji && _kanjiIdx > 0) _kanjiIdx--;
        _revealedCurrent = !_prefs.HideMeaningMode;
        RenderStudyCard();
        RenderMiniBar();
    }

    private void NextBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_deck is null) return;
        if (_tab == ActiveTab.Kanji)
        {
            if (_kanjiIdx + 1 < _deck.Kanji.Count) _kanjiIdx++;
            else if (!_prefs.CompactMode) { _tab = ActiveTab.Vocab; _vocabIdx = 0; }
            else _kanjiIdx = 0;
        }
        else if (_tab == ActiveTab.Vocab)
        {
            if (_vocabIdx + 1 < _deck.Vocabulary.Count) _vocabIdx++;
            else if (!_prefs.CompactMode) { _tab = ActiveTab.Quiz; StartQuiz(); }
            else _vocabIdx = 0;
        }
        _revealedCurrent = !_prefs.HideMeaningMode;
        RenderAll();
    }

    private void SpeakBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_deck is null) return;
        if (_tab == ActiveTab.Vocab && _deck.Vocabulary.Count > 0)
        {
            var v = _deck.Vocabulary[Math.Clamp(_vocabIdx, 0, _deck.Vocabulary.Count - 1)];
            _voice.Speak(string.IsNullOrWhiteSpace(v.Reading) ? v.Word : v.Reading);
        }
        else if (_deck.Kanji.Count > 0)
        {
            var k = _deck.Kanji[Math.Clamp(_kanjiIdx, 0, _deck.Kanji.Count - 1)];
            var text = k.Compounds.FirstOrDefault()?.Reading
                ?? (!string.IsNullOrWhiteSpace(k.Kunyomi) ? k.Kunyomi.Split('·')[0].Trim()
                : !string.IsNullOrWhiteSpace(k.Onyomi) ? k.Onyomi.Split('·')[0].Trim() : k.Character);
            _voice.Speak(text);
        }
    }

    private void SpeakExampleBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_deck is null || _deck.Vocabulary.Count == 0) return;
        var v = _deck.Vocabulary[Math.Clamp(_vocabIdx, 0, _deck.Vocabulary.Count - 1)];
        if (!string.IsNullOrWhiteSpace(v.ExampleJa)) _voice.Speak(v.ExampleJa);
    }

    private void RememberBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_deck is null) return;
        try
        {
            if (_tab == ActiveTab.Vocab && _deck.Vocabulary.Count > 0)
            {
                var i = Math.Clamp(_vocabIdx, 0, _deck.Vocabulary.Count - 1);
                var now = _dataService.ToggleVocabRemembered(_deck.Vocabulary[i].Id);
                _deck.Vocabulary[i] = _deck.Vocabulary[i] with { Remembered = now };
            }
            else if (_deck.Kanji.Count > 0)
            {
                var i = Math.Clamp(_kanjiIdx, 0, _deck.Kanji.Count - 1);
                var now = _dataService.ToggleKanjiRemembered(_deck.Kanji[i].Character);
                _deck.Kanji[i] = _deck.Kanji[i] with { Remembered = now };
            }
            RenderAll();
        }
        catch (Exception ex)
        {
            MessageBox.Show($"Không lưu được tiến độ vào SQL Server: {ex.Message}", "Nihongo Daily 10", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private void ToggleHideMode_Click(object sender, RoutedEventArgs e)
    {
        _prefs.HideMeaningMode = !_prefs.HideMeaningMode;
        _revealedCurrent = !_prefs.HideMeaningMode;
        _dataService.SavePrefs(_prefs);
        UpdateHideButtonVisual();
        RenderStudyCard();
    }

    private void RevealToggle_Click(object sender, MouseButtonEventArgs e)
    {
        if (!_prefs.HideMeaningMode) return;
        _revealedCurrent = !_revealedCurrent;
        RenderStudyCard();
    }

    private void QuizSpeakBtn_Click(object sender, RoutedEventArgs e)
    {
        if (_quizIdx < _quiz.Count) _voice.Speak(_quiz[_quizIdx].SpeakText);
    }

    private void QuizNextBtn_Click(object sender, RoutedEventArgs e)
    {
        _quizIdx++;
        _quizAnswered = false;
        RenderQuiz();
    }

    private void QuizRestartBtn_Click(object sender, RoutedEventArgs e) => StartQuiz();

    private void NewBatchBtn_Click(object sender, RoutedEventArgs e)
    {
        _prefs.BatchOffset++;
        _dataService.SavePrefs(_prefs);
        _quiz.Clear();
        LoadDeckAsync();
    }

    private void AutoStartCheck_Changed(object sender, RoutedEventArgs e)
    {
        if (_suppressEvents) return;
        StartupHelper.SetAutoStart(AutoStartCheck.IsChecked == true);
    }

    private void OpenWebBtn_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Process.Start(new ProcessStartInfo("http://localhost:5178") { UseShellExecute = true });
        }
        catch { }
    }

    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (_tab == ActiveTab.Quiz)
        {
            if (!_quizAnswered && _quizIdx < _quiz.Count)
            {
                var idx = e.Key switch
                {
                    Key.D1 or Key.NumPad1 => 0,
                    Key.D2 or Key.NumPad2 => 1,
                    Key.D3 or Key.NumPad3 => 2,
                    Key.D4 or Key.NumPad4 => 3,
                    _ => -1,
                };
                if (idx >= 0 && idx < _quiz[_quizIdx].Options.Count)
                {
                    HandleQuizAnswer(_quiz[_quizIdx].Options[idx]);
                    e.Handled = true;
                }
            }
            else if (_quizAnswered && (e.Key == Key.Enter || e.Key == Key.Space || e.Key == Key.Right))
            {
                QuizNextBtn_Click(sender, e);
                e.Handled = true;
            }
            if (e.Key == Key.R && _quizIdx < _quiz.Count)
            {
                _voice.Speak(_quiz[_quizIdx].SpeakText);
                e.Handled = true;
            }
            return;
        }

        switch (e.Key)
        {
            case Key.Left:
                PrevBtn_Click(sender, e);
                e.Handled = true;
                break;
            case Key.Right:
                NextBtn_Click(sender, e);
                e.Handled = true;
                break;
            case Key.Space:
                if (_prefs.HideMeaningMode)
                {
                    _revealedCurrent = !_revealedCurrent;
                    RenderStudyCard();
                }
                else
                {
                    ToggleHideMode_Click(sender, e);
                }
                e.Handled = true;
                break;
            case Key.R:
                SpeakBtn_Click(sender, e);
                e.Handled = true;
                break;
            case Key.M:
                RememberBtn_Click(sender, e);
                e.Handled = true;
                break;
        }
    }
}
