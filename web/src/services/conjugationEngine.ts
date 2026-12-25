import type { CustomGameSession } from "../features/game/gameHelpers";
import type { GamePair } from "../types";

export type WordCategory = "verb" | "i-adj" | "na-adj" | "noun";
export type VerbGroup = 1 | 2 | 3;

export interface ConjugationSample {
  id: string;
  word: string;
  reading: string;
  meaningVi: string;
  category: WordCategory;
  verbGroup?: VerbGroup;
  level: string;
  note?: string;
}

export interface ConjugatedForm {
  key: string;
  name: string;
  jpName: string;
  level: string;
  stem: string;
  ending: string;
  full: string;
  reading: string;
  meaningVi: string;
  ruleShort: string;
}

export interface VerbRuleRow {
  key: string;
  name: string;
  jpName: string;
  level: string;
  group1: string;
  group2: string;
  group3: string;
  usage: string;
}

// Godan (Group 1) kana row conversion tables
const GODAN_I: Record<string, string> = { う: "い", く: "き", ぐ: "ぎ", す: "し", つ: "ち", ぬ: "に", ぶ: "び", む: "み", る: "り" };
const GODAN_A: Record<string, string> = { う: "わ", く: "か", ぐ: "が", す: "さ", つ: "た", ぬ: "な", ぶ: "ば", む: "ま", る: "ら" };
const GODAN_E: Record<string, string> = { う: "え", く: "け", ぐ: "げ", す: "せ", つ: "て", ぬ: "ね", ぶ: "べ", む: "め", る: "れ" };
const GODAN_O: Record<string, string> = { う: "お", く: "こ", ぐ: "ご", す: "そ", つ: "と", ぬ: "の", ぶ: "ぼ", む: "も", る: "ろ" };

function godanTeSuffix(end: string, isIku: boolean): { te: string; ta: string } {
  if (isIku) return { te: "って", ta: "った" };
  if (end === "う" || end === "つ" || end === "る") return { te: "って", ta: "った" };
  if (end === "む" || end === "ぶ" || end === "ぬ") return { te: "んで", ta: "んだ" };
  if (end === "く") return { te: "いて", ta: "いた" };
  if (end === "ぐ") return { te: "いで", ta: "いだ" };
  return { te: "して", ta: "した" };
}

export const CONJUGATION_SAMPLES: ConjugationSample[] = [
  // Verb Group 1 (Godan — all 9 endings + 2 key exceptions)
  { id: "v-kau", word: "買う", reading: "かう", meaningVi: "Mua", category: "verb", verbGroup: 1, level: "N5", note: "Đuôi う → ない dùng わ (買わない)" },
  { id: "v-kaku", word: "書く", reading: "かく", meaningVi: "Viết", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-oyogu", word: "泳ぐ", reading: "およぐ", meaningVi: "Bơi", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-hanasu", word: "話す", reading: "はなす", meaningVi: "Nói chuyện", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-matsu", word: "待つ", reading: "まつ", meaningVi: "Chờ đợi", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-shinu", word: "死ぬ", reading: "しぬ", meaningVi: "Chết", category: "verb", verbGroup: 1, level: "N5", note: "Động từ duy nhất đuôi ぬ" },
  { id: "v-asobu", word: "遊ぶ", reading: "あそぶ", meaningVi: "Chơi", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-nomu", word: "飲む", reading: "のみ".replace("み", "む"), meaningVi: "Uống", category: "verb", verbGroup: 1, level: "N5" },
  { id: "v-kaeru", word: "帰る", reading: "かえる", meaningVi: "Về nhà", category: "verb", verbGroup: 1, level: "N5", note: "Đuôi -eru nhưng là Nhóm I (ngoại lệ)" },
  { id: "v-iku", word: "行く", reading: "いく", meaningVi: "Đi", category: "verb", verbGroup: 1, level: "N5", note: "Ngoại lệ thể て/た: 行って・行った" },
  { id: "v-aru", word: "ある", reading: "ある", meaningVi: "Có (đồ vật)", category: "verb", verbGroup: 1, level: "N5", note: "Ngoại lệ thể ない: ない (không phải あらない)" },

  // Verb Group 2 (Ichidan)
  { id: "v-taberu", word: "食べる", reading: "たべる", meaningVi: "Ăn", category: "verb", verbGroup: 2, level: "N5" },
  { id: "v-miru", word: "見る", reading: "みる", meaningVi: "Xem, nhìn", category: "verb", verbGroup: 2, level: "N5", note: "Động từ -iru Nhóm II" },
  { id: "v-okiru", word: "起きる", reading: "おきる", meaningVi: "Thức dậy", category: "verb", verbGroup: 2, level: "N5", note: "Nhóm II đặc biệt (cùng nhóm với 借りる・いる)" },
  { id: "v-oshieru", word: "教える", reading: "おしえる", meaningVi: "Dạy, chỉ bảo", category: "verb", verbGroup: 2, level: "N5" },

  // Verb Group 3 (Irregular)
  { id: "v-suru", word: "する", reading: "する", meaningVi: "Làm", category: "verb", verbGroup: 3, level: "N5", note: "Bất quy tắc Nhóm III" },
  { id: "v-benkyou", word: "勉強する", reading: "べんきょうする", meaningVi: "Học tập", category: "verb", verbGroup: 3, level: "N5", note: "Danh từ + する (chia giống する)" },
  { id: "v-kuru", word: "来る", reading: "くる", meaningVi: "Đến", category: "verb", verbGroup: 3, level: "N5", note: "Đổi cách đọc 来: く / き / こ theo từng thể!" },

  // い-Adjectives
  { id: "ia-takai", word: "高い", reading: "たかい", meaningVi: "Cao; đắt", category: "i-adj", level: "N5" },
  { id: "ia-ii", word: "いい", reading: "いい", meaningVi: "Tốt, đẹp", category: "i-adj", level: "N5", note: "Ngoại lệ: tất cả thể biến đổi đều chia từ よい" },
  { id: "ia-oishii", word: "美味しい", reading: "おいしい", meaningVi: "Ngon", category: "i-adj", level: "N5" },

  // な-Adjectives
  { id: "na-shizuka", word: "静か", reading: "しずか", meaningVi: "Yên tĩnh", category: "na-adj", level: "N5" },
  { id: "na-kirei", word: "きれい", reading: "きれい", meaningVi: "Đẹp; sạch sẽ", category: "na-adj", level: "N5", note: "Kết thúc bằng い nhưng là Tính từ đuôi な!" },
  { id: "na-yuumei", word: "有名", reading: "ゆうめい", meaningVi: "Nổi tiếng", category: "na-adj", level: "N5" },

  // Nouns
  { id: "n-gakusei", word: "学生", reading: "がくせい", meaningVi: "Học sinh, sinh viên", category: "noun", level: "N5" },
  { id: "n-ame", word: "雨", reading: "あめ", meaningVi: "Mưa", category: "noun", level: "N5" },
];

export function conjugateSample(sample: ConjugationSample): ConjugatedForm[] {
  if (sample.category === "verb") return conjugateVerb(sample);
  if (sample.category === "i-adj") return conjugateIAdj(sample);
  if (sample.category === "na-adj") return conjugateNaAdj(sample);
  return conjugateNoun(sample);
}

function conjugateVerb(v: ConjugationSample): ConjugatedForm[] {
  const group = v.verbGroup ?? 1;

  // Group 3: する / N+する / 来る
  if (group === 3) {
    if (v.word.endsWith("する")) {
      const stem = v.word.slice(0, -2);
      const rStem = v.reading.slice(0, -2);
      const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string): ConjugatedForm => ({
        key, name, jpName, level, stem, ending: end, full: stem + end, reading: rStem + end, meaningVi, ruleShort,
      });
      return [
        mk("dict", "Thể từ điển", "辞書形", "N5", "する", `${v.meaningVi} (nguyên mẫu)`, "Giữ nguyên する"),
        mk("masu", "Thể lịch sự", "ます形", "N5", "します", `${v.meaningVi} (lịch sự)`, "する → します"),
        mk("nai", "Phủ định ngắn", "ない形", "N5", "しない", `Không ${v.meaningVi.toLowerCase()}`, "する → しない"),
        mk("te", "Thể て", "て形", "N5", "して", `Nối câu / hãy ${v.meaningVi.toLowerCase()}`, "する → して"),
        mk("ta", "Quá khứ ngắn", "た形", "N5", "した", `Đã ${v.meaningVi.toLowerCase()}`, "する → した"),
        mk("tai", "Mong muốn", "たい形", "N5", "したい", `Muốn ${v.meaningVi.toLowerCase()}`, "します bỏ ます + たい"),
        mk("potential", "Thể khả năng", "可能形", "N4", "できる", `Có thể ${v.meaningVi.toLowerCase()}`, "する → できる (đặc biệt)"),
        mk("volitional", "Thể ý chí", "意向形", "N4", "しよう", `Hãy cùng / định ${v.meaningVi.toLowerCase()}`, "する → しよう"),
        mk("ba", "Điều kiện ば", "条件形", "N4", "すれば", `Nếu ${v.meaningVi.toLowerCase()}`, "する → すれば"),
        mk("tara", "Điều kiện たら", "たら形", "N4", "したら", `Nếu / sau khi ${v.meaningVi.toLowerCase()}`, "した + ら"),
        mk("imperative", "Thể mệnh lệnh", "命令形", "N4", "しろ", `${v.meaningVi} đi! (mệnh lệnh)`, "する → しろ / せよ"),
        mk("prohibitive", "Thể cấm chỉ", "禁止形", "N4", "するな", `Cấm / đừng ${v.meaningVi.toLowerCase()}!`, "辞書形 + な"),
        mk("passive", "Thể bị động", "受身形", "N4", "される", `Bị / được ${v.meaningVi.toLowerCase()}`, "する → される"),
        mk("causative", "Thể sai khiến", "使役形", "N4", "させる", `Bắt / cho phép ${v.meaningVi.toLowerCase()}`, "する → させる"),
        mk("causativePassive", "Bị động sai khiến", "使役受身形", "N3", "させられる", `Bị bắt phải ${v.meaningVi.toLowerCase()}`, "する → させられる"),
      ];
    }

    // 来る (くる)
    const stem = v.word.slice(0, -1); // 来
    const mkKuru = (key: string, name: string, jpName: string, level: string, end: string, reading: string, meaningVi: string, ruleShort: string): ConjugatedForm => ({
      key, name, jpName, level, stem, ending: end, full: stem + end, reading, meaningVi, ruleShort,
    });
    return [
      mkKuru("dict", "Thể từ điển", "辞書形", "N5", "る", "くる", "Đến (nguyên mẫu)", "来る đọc là くる"),
      mkKuru("masu", "Thể lịch sự", "ます形", "N5", "ます", "きます", "Đến (lịch sự)", "来る → 来ます (きます)"),
      mkKuru("nai", "Phủ định ngắn", "ない形", "N5", "ない", "こない", "Không đến", "来る → 来ない (こない)"),
      mkKuru("te", "Thể て", "て形", "N5", "て", "きて", "Đến rồi / hãy đến", "来る → 来て (きて)"),
      mkKuru("ta", "Quá khứ ngắn", "た形", "N5", "た", "きた", "Đã đến", "来る → 来た (きた)"),
      mkKuru("tai", "Mong muốn", "たい形", "N5", "たい", "きたい", "Muốn đến", "来ます bỏ ます + たい"),
      mkKuru("potential", "Thể khả năng", "可能形", "N4", "られる", "こられる", "Có thể đến", "来る → 来られる (こられる)"),
      mkKuru("volitional", "Thể ý chí", "意向形", "N4", "よう", "こよう", "Định đến / cùng đến", "来る → 来よう (こよう)"),
      mkKuru("ba", "Điều kiện ば", "条件形", "N4", "れば", "くれば", "Nếu đến", "来る → 来れば (くれば)"),
      mkKuru("tara", "Điều kiện たら", "たら形", "N4", "たら", "きたら", "Nếu / khi đến", "来た + ら (きたら)"),
      mkKuru("imperative", "Thể mệnh lệnh", "命令形", "N4", "い", "こい", "Đến đây! (mệnh lệnh)", "来る → 来い (こい)"),
      mkKuru("prohibitive", "Thể cấm chỉ", "禁止形", "N4", "るな", "くるな", "Đừng đến! (cấm chỉ)", "辞書形 + な (くるな)"),
      mkKuru("passive", "Thể bị động", "受身形", "N4", "られる", "こられる", "Bị đến (làm phiền)", "来る → 来られる (こられる)"),
      mkKuru("causative", "Thể sai khiến", "使役形", "N4", "させる", "こさせる", "Bảo / cho đến", "来る → 来させる (こさせる)"),
      mkKuru("causativePassive", "Bị động sai khiến", "使役受身形", "N3", "させられる", "こさせられる", "Bị bắt phải đến", "来る → 来させられる"),
    ];
  }

  // Group 2 (Ichidan — drop る)
  if (group === 2) {
    const stem = v.word.slice(0, -1);
    const rStem = v.reading.slice(0, -1);
    const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string): ConjugatedForm => ({
      key, name, jpName, level, stem, ending: end, full: stem + end, reading: rStem + end, meaningVi, ruleShort,
    });
    return [
      mk("dict", "Thể từ điển", "辞書形", "N5", "る", `${v.meaningVi} (nguyên mẫu)`, "Giữ nguyên đuôi る"),
      mk("masu", "Thể lịch sự", "ます形", "N5", "ます", `${v.meaningVi} (lịch sự)`, "Bỏ る + ます"),
      mk("nai", "Phủ định ngắn", "ない形", "N5", "ない", `Không ${v.meaningVi.toLowerCase()}`, "Bỏ る + ない"),
      mk("te", "Thể て", "て形", "N5", "て", `Nối câu / hãy ${v.meaningVi.toLowerCase()}`, "Bỏ る + て"),
      mk("ta", "Quá khứ ngắn", "た形", "N5", "た", `Đã ${v.meaningVi.toLowerCase()}`, "Bỏ る + た"),
      mk("tai", "Mong muốn", "たい形", "N5", "たい", `Muốn ${v.meaningVi.toLowerCase()}`, "Bỏ る + たい"),
      mk("potential", "Thể khả năng", "可能形", "N4", "られる", `Có thể ${v.meaningVi.toLowerCase()}`, "Bỏ る + られる"),
      mk("volitional", "Thể ý chí", "意向形", "N4", "よう", `Hãy cùng / định ${v.meaningVi.toLowerCase()}`, "Bỏ る + よう"),
      mk("ba", "Điều kiện ば", "条件形", "N4", "れば", `Nếu ${v.meaningVi.toLowerCase()}`, "Bỏ る + れば"),
      mk("tara", "Điều kiện たら", "たら形", "N4", "たら", `Nếu / sau khi ${v.meaningVi.toLowerCase()}`, "Bỏ る + たら"),
      mk("imperative", "Thể mệnh lệnh", "命令形", "N4", "ろ", `${v.meaningVi} đi! (mệnh lệnh)`, "Bỏ る + ろ"),
      mk("prohibitive", "Thể cấm chỉ", "禁止形", "N4", "るな", `Đừng ${v.meaningVi.toLowerCase()}!`, "辞書形 + な"),
      mk("passive", "Thể bị động", "受身形", "N4", "られる", `Bị / được ${v.meaningVi.toLowerCase()}`, "Bỏ る + られる"),
      mk("causative", "Thể sai khiến", "使役形", "N4", "させる", `Bắt / cho phép ${v.meaningVi.toLowerCase()}`, "Bỏ る + させる"),
      mk("causativePassive", "Bị động sai khiến", "使役受身形", "N3", "させられる", `Bị bắt phải ${v.meaningVi.toLowerCase()}`, "Bỏ る + させられる"),
    ];
  }

  // Group 1 (Godan)
  const last = v.word.slice(-1);
  const stem = v.word.slice(0, -1);
  const rStem = v.reading.slice(0, -1);
  const isIku = v.word === "行く" || v.reading === "いく";
  const isAru = v.word === "ある";

  const iCh = GODAN_I[last] ?? last;
  const aCh = GODAN_A[last] ?? last;
  const eCh = GODAN_E[last] ?? last;
  const oCh = GODAN_O[last] ?? last;
  const { te, ta } = godanTeSuffix(last, isIku);
  const causPassEnd = last === "す" ? `${aCh}せられる` : `${aCh}せられる / ${aCh}される`;
  const causPassRead = last === "す" ? `${rStem}${aCh}せられる` : `${rStem}${aCh}される`;

  const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string, customStem = stem, customReading = rStem + end): ConjugatedForm => ({
    key, name, jpName, level, stem: customStem, ending: end, full: customStem + end, reading: customReading, meaningVi, ruleShort,
  });

  return [
    mk("dict", "Thể từ điển", "辞書形", "N5", last, `${v.meaningVi} (nguyên mẫu)`, `Đuôi hàng う (${last})`),
    mk("masu", "Thể lịch sự", "ます形", "N5", `${iCh}ます`, `${v.meaningVi} (lịch sự)`, `${last} → ${iCh} + ます`),
    isAru
      ? mk("nai", "Phủ định ngắn", "ない形", "N5", "ない", "Không có", "Ngoại lệ: ある → ない", "", "ない")
      : mk("nai", "Phủ định ngắn", "ない形", "N5", `${aCh}ない`, `Không ${v.meaningVi.toLowerCase()}`, last === "う" ? "う → わ + ない" : `${last} → ${aCh} + ない`),
    mk("te", "Thể て", "て形", "N5", te, `Nối câu / hãy ${v.meaningVi.toLowerCase()}`, isIku ? "Ngoại lệ: 行く → 行って" : `${last} → ${te}`),
    mk("ta", "Quá khứ ngắn", "た形", "N5", ta, `Đã ${v.meaningVi.toLowerCase()}`, isIku ? "Ngoại lệ: 行く → 行った" : `${last} → ${ta}`),
    mk("tai", "Mong muốn", "たい形", "N5", `${iCh}たい`, `Muốn ${v.meaningVi.toLowerCase()}`, `${last} → ${iCh} + たい`),
    mk("potential", "Thể khả năng", "可能形", "N4", `${eCh}る`, `Có thể ${v.meaningVi.toLowerCase()}`, `${last} → ${eCh} + る`),
    mk("volitional", "Thể ý chí", "意向形", "N4", `${oCh}う`, `Hãy cùng / định ${v.meaningVi.toLowerCase()}`, `${last} → ${oCh} + う`),
    mk("ba", "Điều kiện ば", "条件形", "N4", `${eCh}ば`, `Nếu ${v.meaningVi.toLowerCase()}`, `${last} → ${eCh} + ば`),
    mk("tara", "Điều kiện たら", "たら形", "N4", `${ta}ら`, `Nếu / sau khi ${v.meaningVi.toLowerCase()}`, `た形 + ら`),
    mk("imperative", "Thể mệnh lệnh", "命令形", "N4", eCh, `${v.meaningVi} đi! (mệnh lệnh)`, `${last} → ${eCh}`),
    mk("prohibitive", "Thể cấm chỉ", "禁止形", "N4", `${last}な`, `Đừng ${v.meaningVi.toLowerCase()}!`, "辞書形 + な"),
    mk("passive", "Thể bị động", "受身形", "N4", `${aCh}れる`, `Bị / được ${v.meaningVi.toLowerCase()}`, `${last} → ${aCh} + れる`),
    mk("causative", "Thể sai khiến", "使役形", "N4", `${aCh}せる`, `Bắt / cho phép ${v.meaningVi.toLowerCase()}`, `${last} → ${aCh} + せる`),
    mk("causativePassive", "Bị động sai khiến", "使役受身形", "N3", causPassEnd, `Bị bắt phải ${v.meaningVi.toLowerCase()}`, last === "す" ? "Đuôi す không rút gọn: させられる" : `${last} → ${aCh}せられる (rút gọn ${aCh}される)`, stem, causPassRead),
  ];
}

function conjugateIAdj(a: ConjugationSample): ConjugatedForm[] {
  const isIi = a.word === "いい";
  const stem = isIi ? "よ" : a.word.slice(0, -1);
  const rStem = isIi ? "よ" : a.reading.slice(0, -1);

  const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string, useOrig = false): ConjugatedForm => {
    const s = useOrig ? a.word.slice(0, -1) : stem;
    const rs = useOrig ? a.reading.slice(0, -1) : rStem;
    return { key, name, jpName, level, stem: s, ending: end, full: s + end, reading: rs + end, meaningVi, ruleShort };
  };

  return [
    mk("present", "Hiện tại khẳng định", "現在肯定", "N5", "い", `${a.meaningVi}`, "Giữ nguyên đuôi い (+ です lịch sự)", isIi),
    mk("negative", "Hiện tại phủ định", "現在否定", "N5", "くない", `Không ${a.meaningVi.toLowerCase()}`, isIi ? "いい → よくない" : "Bỏ い + くない"),
    mk("past", "Quá khứ khẳng định", "過去肯定", "N5", "かった", `Đã ${a.meaningVi.toLowerCase()}`, isIi ? "いい → よかった" : "Bỏ い + かった"),
    mk("pastNeg", "Quá khứ phủ định", "過去否定", "N5", "くなかった", `Đã không ${a.meaningVi.toLowerCase()}`, isIi ? "いい → よくなかった" : "Bỏ い + くなかった"),
    mk("te", "Thể nối て", "て形", "N5", "くて", `${a.meaningVi} và / vì ${a.meaningVi.toLowerCase()}`, "Bỏ い + くて"),
    mk("adverb", "Trạng từ (phó từ)", "副詞化", "N5", "く", `Một cách ${a.meaningVi.toLowerCase()} (+ V)`, "Bỏ い + く"),
    mk("ba", "Điều kiện ば", "条件形", "N4", "ければ", `Nếu ${a.meaningVi.toLowerCase()}`, "Bỏ い + ければ"),
    mk("tara", "Điều kiện たら", "たら形", "N4", "かったら", `Nếu ${a.meaningVi.toLowerCase()} thì`, "Bỏ い + かったら"),
    mk("naru", "Biến đổi (trở nên)", "〜くなる", "N5", "くなる", `Trở nên ${a.meaningVi.toLowerCase()}`, "Bỏ い + くなる"),
    mk("nounify", "Danh từ hóa", "名詞化", "N4", "さ", `Độ / sự ${a.meaningVi.toLowerCase()}`, "Bỏ い + さ"),
  ];
}

function conjugateNaAdj(a: ConjugationSample): ConjugatedForm[] {
  const s = a.word;
  const rs = a.reading;
  const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string): ConjugatedForm => ({
    key, name, jpName, level, stem: s, ending: end, full: s + end, reading: rs + end, meaningVi, ruleShort,
  });
  return [
    mk("polite", "Lịch sự khẳng định", "丁寧肯定", "N5", "です", `${a.meaningVi} (lịch sự)`, "Aな + です"),
    mk("politeNeg", "Lịch sự phủ định", "丁寧否定", "N5", "じゃないです", `Không ${a.meaningVi.toLowerCase()}`, "Aな + じゃないです / ではありません"),
    mk("politePast", "Quá khứ lịch sự", "丁寧過去", "N5", "でした", `Đã ${a.meaningVi.toLowerCase()}`, "Aな + でした"),
    mk("politePastNeg", "Quá khứ phủ định", "丁寧過去否定", "N5", "じゃなかったです", `Đã không ${a.meaningVi.toLowerCase()}`, "Aな + じゃなかったです"),
    mk("plain", "Thể ngắn khẳng định", "普通形", "N5", "だ", `${a.meaningVi} (thân mật)`, "Aな + だ"),
    mk("plainNeg", "Thể ngắn phủ định", "普通否定", "N5", "じゃない", `Không ${a.meaningVi.toLowerCase()}`, "Aな + じゃない / ではない"),
    mk("modify", "Bổ nghĩa danh từ", "名詞修飾", "N5", "な + N", `Danh từ ${a.meaningVi.toLowerCase()}`, "Aな + な + Danh từ"),
    mk("te", "Thể nối で", "て形", "N5", "で", `${a.meaningVi} và…`, "Aな + で"),
    mk("adverb", "Trạng từ / Trở nên", "副詞・変化", "N5", "に / になる", `Một cách / trở nên ${a.meaningVi.toLowerCase()}`, "Aな + に (+ V / なる)"),
    mk("cond", "Điều kiện なら", "条件形", "N4", "なら", `Nếu ${a.meaningVi.toLowerCase()}`, "Aな + なら / であれば"),
  ];
}

function conjugateNoun(n: ConjugationSample): ConjugatedForm[] {
  const s = n.word;
  const rs = n.reading;
  const mk = (key: string, name: string, jpName: string, level: string, end: string, meaningVi: string, ruleShort: string): ConjugatedForm => ({
    key, name, jpName, level, stem: s, ending: end, full: s + end, reading: rs + end, meaningVi, ruleShort,
  });
  return [
    mk("polite", "Lịch sự khẳng định", "丁寧肯定", "N5", "です", `Là ${n.meaningVi.toLowerCase()}`, "N + です"),
    mk("politeNeg", "Lịch sự phủ định", "丁寧否定", "N5", "じゃないです", `Không phải ${n.meaningVi.toLowerCase()}`, "N + じゃないです / ではありません"),
    mk("politePast", "Quá khứ lịch sự", "丁寧過去", "N5", "でした", `Đã là ${n.meaningVi.toLowerCase()}`, "N + でした"),
    mk("politePastNeg", "Quá khứ phủ định", "丁寧過去否定", "N5", "じゃなかったです", `Đã không phải ${n.meaningVi.toLowerCase()}`, "N + じゃなかったです"),
    mk("plain", "Thể ngắn khẳng định", "普通形", "N5", "だ", `Là ${n.meaningVi.toLowerCase()} (ngắn)`, "N + だ / だった"),
    mk("te", "Thể nối で", "て形", "N5", "で", `Là ${n.meaningVi.toLowerCase()} và…`, "N + で"),
    mk("modify", "Bổ nghĩa danh từ", "名詞修飾", "N5", "の + N", `… của ${n.meaningVi.toLowerCase()}`, "N1 + の + N2"),
    mk("cond", "Điều kiện & Biến đổi", "条件・変化", "N4", "なら / になる", `Nếu là / trở thành ${n.meaningVi.toLowerCase()}`, "N + なら / になる"),
  ];
}

export const VERB_RULE_MATRIX: VerbRuleRow[] = [
  { key: "masu", name: "Thể lịch sự", jpName: "ます形", level: "N5", group1: "Hàng う → い + ます", group2: "Bỏ る + ます", group3: "します / 来ます (きます)", usage: "Giao tiếp lịch sự" },
  { key: "nai", name: "Phủ định ngắn", jpName: "ない形", level: "N5", group1: "Hàng う → あ + ない (う→わ, ある→ない)", group2: "Bỏ る + ない", group3: "しない / 来ない (こない)", usage: "Phủ định, 〜ないでください" },
  { key: "te", name: "Thể て", jpName: "て形", level: "N5", group1: "うつる→って · むぶぬ→んで · く→いて · ぐ→いで · す→して", group2: "Bỏ る + て", group3: "して / 来て (きて)", usage: "Nối câu, 〜てください, 〜ている" },
  { key: "ta", name: "Quá khứ ngắn", jpName: "た形", level: "N5", group1: "Như thể て (て→た, で→だ)", group2: "Bỏ る + た", group3: "した / 来た (きた)", usage: "Quá khứ, 〜たことがある, 〜たり" },
  { key: "tai", name: "Mong muốn", jpName: "たい形", level: "N5", group1: "Thân ます + たい", group2: "Bỏ る + たい", group3: "したい / 来たい (きたい)", usage: "Diễn tả ước muốn bản thân" },
  { key: "potential", name: "Khả năng", jpName: "可能形", level: "N4", group1: "Hàng う → え + る", group2: "Bỏ る + られる", group3: "できる / 来られる (こられる)", usage: "Có thể làm gì" },
  { key: "volitional", name: "Ý chí / Rủ rê", jpName: "意向形", level: "N4", group1: "Hàng う → お + う", group2: "Bỏ る + よう", group3: "しよう / 来よう (こよう)", usage: "Rủ rê, 〜と思う (dự định)" },
  { key: "ba", name: "Điều kiện ば", jpName: "条件形", level: "N4", group1: "Hàng う → え + ば", group2: "Bỏ る + れば", group3: "すれば / 来れば (くれば)", usage: "Điều kiện giả định chung" },
  { key: "imperative", name: "Mệnh lệnh", jpName: "命令形", level: "N4", group1: "Hàng う → え", group2: "Bỏ る + ろ", group3: "しろ / 来い (こい)", usage: "Ra lệnh mạnh, biển báo, cổ vũ" },
  { key: "prohibitive", name: "Cấm chỉ", jpName: "禁止形", level: "N4", group1: "辞書形 + な", group2: "辞書形 + な", group3: "するな / 来るな (くるな)", usage: "Cấm đoán trực tiếp" },
  { key: "passive", name: "Bị động", jpName: "受身形", level: "N4", group1: "Hàng う → あ + れる", group2: "Bỏ る + られる", group3: "される / 来られる (こられる)", usage: "Bị / được tác động" },
  { key: "causative", name: "Sai khiến", jpName: "使役形", level: "N4", group1: "Hàng う → あ + せる", group2: "Bỏ る + させる", group3: "させる / 来させる (こさせる)", usage: "Bắt buộc hoặc cho phép ai làm" },
  { key: "causativePassive", name: "Bị động sai khiến", jpName: "使役受身", level: "N3", group1: "Hàng う → あ + せられる (rút gọn される trừ す)", group2: "Bỏ る + させられる", group3: "させられる / 来させられる", usage: "Bị bắt phải làm gì (không tự nguyện)" },
];

export const TRICKY_GROUP1_RU_VERBS = [
  { word: "帰る", reading: "かえる", meaning: "Về nhà", te: "帰って" },
  { word: "走る", reading: "はしる", meaning: "Chạy", te: "走って" },
  { word: "入る", reading: "はいる", meaning: "Đi vào", te: "入って" },
  { word: "切る", reading: "きる", meaning: "Cắt", te: "切って" },
  { word: "知る", reading: "しる", meaning: "Biết", te: "知って" },
  { word: "要る", reading: "いる", meaning: "Cần", te: "要って" },
  { word: "しゃべる", reading: "しゃべる", meaning: "Tán gẫu", te: "しゃべって" },
  { word: "滑る", reading: "すべる", meaning: "Trượt", te: "滑って" },
];

/** Builds a Dojo Game session directly from the active word's conjugated forms (or across sample words). */
export function buildConjugationGameSession(sample: ConjugationSample, forms: ConjugatedForm[]): CustomGameSession {
  const pairs: GamePair[] = forms
    .filter((f) => f.key !== "dict" && f.key !== "present")
    .map((f) => ({
      id: `conj:${sample.id}:${f.key}`,
      prompt: f.full.split(" / ")[0],
      hint: f.reading,
      answer: `${f.name} (${f.jpName})`,
      answerSub: f.meaningVi,
      acceptedInputs: [f.full.split(" / ")[0], f.reading],
      primaryInput: f.reading,
    }));

  return {
    title: `Chia thể · ${sample.word} (${sample.meaningVi})`,
    badge: "活用",
    topic: "vocabulary",
    level: sample.level,
    pairs,
  };
}

export type ConjugationTopicCategory = "verb" | "adj-noun" | "foundation";

export interface FormTreeBranch {
  groupTag: string;
  tone: "coral" | "blue" | "purple" | "green" | "warn";
  rule: string;
  examples: { base: string; result: string; reading: string }[];
  note?: string;
  matchGroup?: VerbGroup;
}

export interface ConjugationTopicMeta {
  id: string;
  category: ConjugationTopicCategory;
  name: string;
  jpName: string;
  level: string;
  shortDesc: string;
  preview: string;
  /** Matches `ConjugatedForm.key` for single-form verb detail view. */
  verbFormKey?: string;
  /** Dedicated word category when viewing adjective/noun forms. */
  wordCategory?: WordCategory;
  usagePatterns: string[];
  exceptions: string[];
  branches?: FormTreeBranch[];
}

/** Master catalog of all conjugation forms displayed on the Chia thể landing grid. */
export const CONJUGATION_TOPICS: ConjugationTopicMeta[] = [
  {
    id: "verb-groups",
    category: "foundation",
    name: "Phân 3 nhóm động từ",
    jpName: "動詞グループ",
    level: "N5",
    shortDesc: "Sơ đồ cây quyết định nhận biết Nhóm I, II, III trong 5 giây trước khi chia thể.",
    preview: "う・る → N-I / N-II / N-III",
    usagePatterns: ["Nền tảng bắt buộc trước khi chia toàn bộ 15 thể động từ"],
    exceptions: ["8 từ đuôi -いる/-える thuộc Nhóm I: 帰る, 走る, 入る, 切る, 知る, 要る, しゃべる, 滑る"],
  },
  {
    id: "masu",
    category: "verb",
    verbFormKey: "masu",
    name: "Thể lịch sự",
    jpName: "ます形",
    level: "N5",
    shortDesc: "Dạng lịch sự dùng trong giao tiếp hằng ngày, là gốc tạo thể たい và 〜ながら.",
    preview: "書く → 書きます",
    usagePatterns: ["〜ます / 〜ません / 〜ました", "Vます (bỏ ます) + たい (muốn)", "Vます (bỏ ます) + ながら (vừa… vừa…)"],
    exceptions: ["来る (くる) → 来ます (きます)", "する → します"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi đuôi hàng う → hàng い + ます",
        examples: [
          { base: "買う", result: "買います", reading: "かいます" },
          { base: "書く", result: "書きます", reading: "かきます" },
          { base: "飲む", result: "飲みます", reading: "のみます" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + ます",
        examples: [
          { base: "食べる", result: "食べます", reading: "たべます" },
          { base: "見る", result: "見ます", reading: "みます" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → します · 来る → 来ます (きます)",
        examples: [
          { base: "する", result: "します", reading: "します" },
          { base: "来る", result: "来ます", reading: "きます" },
        ],
      },
    ],
  },
  {
    id: "nai",
    category: "verb",
    verbFormKey: "nai",
    name: "Thể phủ định ngắn",
    jpName: "ない形",
    level: "N5",
    shortDesc: "Phủ định thân mật và gốc của hàng loạt mẫu quan trọng (〜ないで, 〜なければ).",
    preview: "書く → 書かない",
    usagePatterns: ["〜ないでください (xin đừng)", "〜なければならない (phải làm)", "〜なくてもいい (không cần)"],
    exceptions: ["Đuôi う → わ + ない (買う → 買わない)", "ある → ない (không phải あらない)", "来る → 来ない (こない)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng あ + ない (riêng う → わ)",
        note: "⚠ Ngoại lệ: ある → ない",
        examples: [
          { base: "書く", result: "書かない", reading: "かかない" },
          { base: "買う", result: "買わない", reading: "かわない" },
          { base: "ある*", result: "ない", reading: "ない" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + ない",
        examples: [
          { base: "食べる", result: "食べない", reading: "たべない" },
          { base: "起きる", result: "起きない", reading: "おきない" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → しない · 来る → 来ない (こない)",
        examples: [
          { base: "する", result: "しない", reading: "しない" },
          { base: "来る", result: "来ない", reading: "こない" },
        ],
      },
    ],
  },
  {
    id: "te",
    category: "verb",
    verbFormKey: "te",
    name: "Thể て (Nối & Yêu cầu)",
    jpName: "て形",
    level: "N5",
    shortDesc: "Thể đa năng nhất tiếng Nhật: nối hành động, yêu cầu, xin phép, đang diễn ra.",
    preview: "書く → 書いて",
    usagePatterns: ["〜てください (hãy làm)", "〜ている (đang / trạng thái)", "〜てもいい (được phép)", "〜てはいけない (cấm)"],
    exceptions: ["Ngoại lệ duy nhất ở Nhóm I: 行く → 行って (không phải 行いて)", "来る → 来て (きて)"],
  },
  {
    id: "ta",
    category: "verb",
    verbFormKey: "ta",
    name: "Thể quá khứ ngắn",
    jpName: "た形",
    level: "N5",
    shortDesc: "Chia giống hệt thể て (chỉ đổi て→た, で→だ), dùng nói quá khứ & kinh nghiệm.",
    preview: "書く → 書いた",
    usagePatterns: ["〜たことがある (đã từng)", "〜たり〜たりする (lúc thì… lúc thì…)", "〜たほうがいい (nên làm)"],
    exceptions: ["行く → 行った (giống 行って)", "来る → 来た (きた)"],
  },
  {
    id: "tai",
    category: "verb",
    verbFormKey: "tai",
    name: "Thể mong muốn",
    jpName: "たい形",
    level: "N5",
    shortDesc: "Diễn tả ước muốn của bản thân; sau khi chia xong biến đổi giống tính từ đuôi い.",
    preview: "書く → 書きたい",
    usagePatterns: ["Vたいです (muốn làm)", "Vたくない (không muốn)", "Vたかった (đã muốn)"],
    exceptions: ["Chia trực tiếp từ thân ます (bỏ ます + たい) cho cả 3 nhóm"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Hàng う → hàng い + たい",
        examples: [
          { base: "書く", result: "書きたい", reading: "かきたい" },
          { base: "飲む", result: "飲みたい", reading: "のみたい" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + たい",
        examples: [
          { base: "食べる", result: "食べたい", reading: "たべたい" },
          { base: "見る", result: "見たい", reading: "みたい" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → したい · 来る → 来たい (きたい)",
        examples: [
          { base: "勉強する", result: "勉強したい", reading: "べんきょうしたい" },
          { base: "来る", result: "来たい", reading: "きたい" },
        ],
      },
    ],
  },
  {
    id: "potential",
    category: "verb",
    verbFormKey: "potential",
    name: "Thể khả năng",
    jpName: "可能形",
    level: "N4",
    shortDesc: "Diễn tả năng lực hoặc hoàn cảnh cho phép làm gì (có thể…).",
    preview: "書く → 書ける",
    usagePatterns: ["N が V可能形 (tân ngữ hay chuyển を → が)", "V可能形 ようになる (trở nên có thể)"],
    exceptions: ["する → できる (hoàn toàn đặc biệt)", "来る → 来られる (こられる)", "Khẩu ngữ Nhóm II hay rút gọn られる → れる"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng え + る",
        examples: [
          { base: "書く", result: "書ける", reading: "かける" },
          { base: "話す", result: "話せる", reading: "はなせる" },
          { base: "泳ぐ", result: "泳げる", reading: "およげる" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + られる",
        examples: [
          { base: "食べる", result: "食べられる", reading: "たべられる" },
          { base: "見る", result: "見られる", reading: "みられる" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → できる · 来る → 来られる (こられる)",
        examples: [
          { base: "する", result: "できる", reading: "できる" },
          { base: "来る", result: "来られる", reading: "こられる" },
        ],
      },
    ],
  },
  {
    id: "volitional",
    category: "verb",
    verbFormKey: "volitional",
    name: "Thể ý chí / Rủ rê",
    jpName: "意向形",
    level: "N4",
    shortDesc: "Dạng ngắn của 〜ましょう: rủ rê thân mật hoặc diễn tả dự định cá nhân.",
    preview: "書く → 書こう",
    usagePatterns: ["V意向形 + と思っている (đang dự định làm)", "V意向形 + とする (cố gắng / sắp sửa)"],
    exceptions: ["する → しよう", "来る → 来よう (こよう)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng お + う",
        examples: [
          { base: "行く", result: "行こう", reading: "いこう" },
          { base: "飲む", result: "飲もう", reading: "のもう" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + よう",
        examples: [
          { base: "食べる", result: "食べよう", reading: "たべよう" },
          { base: "見る", result: "見よう", reading: "みよう" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → しよう · 来る → 来よう (こよう)",
        examples: [
          { base: "する", result: "しよう", reading: "しよう" },
          { base: "来る", result: "来よう", reading: "こよう" },
        ],
      },
    ],
  },
  {
    id: "ba",
    category: "verb",
    verbFormKey: "ba",
    name: "Điều kiện ば",
    jpName: "条件形",
    level: "N4",
    shortDesc: "Câu điều kiện giả định “nếu A thì B” — thường nhấn mạnh điều kiện cần thiết.",
    preview: "書く → 書けば",
    usagePatterns: ["Vば + いいですか (làm thế nào thì tốt?)", "〜ば〜ほど (càng… càng…)"],
    exceptions: ["来る → 来れば (くれば — giữ nguyên âm く!)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng え + ば",
        examples: [
          { base: "書く", result: "書けば", reading: "かけば" },
          { base: "買う", result: "買えば", reading: "かえば" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + れば",
        examples: [
          { base: "食べる", result: "食べれば", reading: "たべれば" },
          { base: "見る", result: "見れば", reading: "みれば" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → すれば · 来る → 来れば (くれば)",
        examples: [
          { base: "する", result: "すれば", reading: "すれば" },
          { base: "来る", result: "来れば", reading: "くれば" },
        ],
      },
    ],
  },
  {
    id: "tara",
    category: "verb",
    verbFormKey: "tara",
    name: "Điều kiện たら",
    jpName: "たら形",
    level: "N4",
    shortDesc: "Đơn giản và linh hoạt nhất trong các thể điều kiện: chỉ cần lấy た形 + ら.",
    preview: "書く → 書いたら",
    usagePatterns: ["Vたら (nếu / sau khi A xong thì B)", "Vたらどうですか (thử làm xem sao?)"],
    exceptions: ["Kế thừa toàn bộ quy tắc của た形 (行く → 行ったら, 来る → 来たら)"],
  },
  {
    id: "imperative",
    category: "verb",
    verbFormKey: "imperative",
    name: "Thể mệnh lệnh",
    jpName: "命令形",
    level: "N4",
    shortDesc: "Ra lệnh mạnh, dùng trên biển báo giao thông, khẩu hiệu hoặc cổ vũ thể thao.",
    preview: "書く → 書け",
    usagePatterns: ["Biển báo: 止まれ (Dừng lại)", "Cổ vũ: 頑張れ (Cố lên!)", "Trích dẫn: 〜と言った"],
    exceptions: ["する → しろ (văn viết: せよ)", "来る → 来い (こい)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi đuôi hàng う → hàng え (không thêm gì)",
        examples: [
          { base: "書く", result: "書け", reading: "かけ" },
          { base: "行く", result: "行け", reading: "いけ" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + ろ",
        examples: [
          { base: "食べる", result: "食べろ", reading: "たべろ" },
          { base: "見る", result: "見ろ", reading: "みろ" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → しろ · 来る → 来い (こい)",
        examples: [
          { base: "する", result: "しろ", reading: "しろ" },
          { base: "来る", result: "来い", reading: "こい" },
        ],
      },
    ],
  },
  {
    id: "prohibitive",
    category: "verb",
    verbFormKey: "prohibitive",
    name: "Thể cấm chỉ",
    jpName: "禁止形",
    level: "N4",
    shortDesc: "Cấm đoán trực tiếp (Đừng / Cấm làm!) — quy tắc dễ nhất: giữ nguyên thể từ điển + な.",
    preview: "書く → 書くな",
    usagePatterns: ["Biển báo: 入るな (Cấm vào)", "Trích dẫn: 触るなと言われた"],
    exceptions: ["Không có ngoại lệ! Áp dụng chung V辞書形 + な cho cả 3 nhóm"],
    branches: [
      {
        groupTag: "Cả 3 nhóm động từ",
        tone: "coral",
        rule: "Giữ nguyên Thể từ điển (辞書形) + な",
        examples: [
          { base: "行く (N-I)", result: "行くな", reading: "いくな" },
          { base: "食べる (N-II)", result: "食べるな", reading: "たべるな" },
          { base: "来る (N-III)", result: "来るな", reading: "くるな" },
        ],
      },
    ],
  },
  {
    id: "passive",
    category: "verb",
    verbFormKey: "passive",
    name: "Thể bị động",
    jpName: "受身形",
    level: "N4",
    shortDesc: "Diễn tả hành động bị / được tác động từ người khác (A は B に V受身).",
    preview: "書く → 書かれる",
    usagePatterns: ["A は B に V受身 (A bị/được B làm gì)", "Bị động làm phiền: 雨に降られた (bị mưa ướt)"],
    exceptions: ["Đuôi う → わ + れる (買う → 買われる)", "する → される", "来る → 来られる (こられる)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng あ + れる (riêng う → わ)",
        examples: [
          { base: "書く", result: "書かれる", reading: "かかれる" },
          { base: "買う", result: "買われる", reading: "かわれる" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + られる",
        examples: [
          { base: "食べる", result: "食べられる", reading: "たべられる" },
          { base: "見る", result: "見られる", reading: "みられる" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → される · 来る → 来られる (こられる)",
        examples: [
          { base: "する", result: "される", reading: "される" },
          { base: "来る", result: "来られる", reading: "こられる" },
        ],
      },
    ],
  },
  {
    id: "causative",
    category: "verb",
    verbFormKey: "causative",
    name: "Thể sai khiến",
    jpName: "使役形",
    level: "N4",
    shortDesc: "Diễn tả việc bắt buộc hoặc cho phép ai đó làm một hành động.",
    preview: "書く → 書かせる",
    usagePatterns: ["A は B に/を V使役 (bắt / cho phép B làm)", "V使役て + ください (xin hãy cho tôi phép làm)"],
    exceptions: ["Đuôi う → わ + せる (買う → 買わせる)", "する → させる", "来る → 来させる (こさせる)"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Đổi hàng う → hàng あ + せる (riêng う → わ)",
        examples: [
          { base: "書く", result: "書かせる", reading: "かかせる" },
          { base: "飲む", result: "飲ませる", reading: "のませる" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + させる",
        examples: [
          { base: "食べる", result: "食べさせる", reading: "たべさせる" },
          { base: "起きる", result: "起きさせる", reading: "おきさせる" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → させる · 来る → 来させる (こさせる)",
        examples: [
          { base: "勉強する", result: "勉強させる", reading: "べんきょうさせる" },
          { base: "来る", result: "来させる", reading: "こさせる" },
        ],
      },
    ],
  },
  {
    id: "causativePassive",
    category: "verb",
    verbFormKey: "causativePassive",
    name: "Bị động sai khiến",
    jpName: "使役受身形",
    level: "N3",
    shortDesc: "Diễn tả việc bị ai đó ép buộc phải làm (không tự nguyện) — trọng tâm JLPT N3.",
    preview: "書く → 書かせられる",
    usagePatterns: ["A は B に V使役受身 (A bị B bắt phải làm gì)", "Ví dụ: 上司に残業させられた (bị sếp bắt tăng ca)"],
    exceptions: ["Nhóm I trừ đuôi す có thể rút gọn せられる → される (書かされる, 飲まされる)", "Đuôi す KHÔNG rút gọn: 話させられる"],
    branches: [
      {
        groupTag: "Nhóm I (Godan)",
        tone: "coral",
        matchGroup: 1,
        rule: "Hàng う → あ + せられる (rút gọn される trừ đuôi す)",
        note: "⚠ 話す → 話させられる (không rút gọn)",
        examples: [
          { base: "書く", result: "書かされる", reading: "かかされる" },
          { base: "飲む", result: "飲まされる", reading: "のまされる" },
          { base: "話す*", result: "話させられる", reading: "はなさせられる" },
        ],
      },
      {
        groupTag: "Nhóm II (Ichidan)",
        tone: "blue",
        matchGroup: 2,
        rule: "Bỏ る + させられる (không rút gọn)",
        examples: [
          { base: "食べる", result: "食べさせられる", reading: "たべさせられる" },
        ],
      },
      {
        groupTag: "Nhóm III (Bất quy tắc)",
        tone: "purple",
        matchGroup: 3,
        rule: "する → させられる · 来る → 来させられる (こさせられる)",
        examples: [
          { base: "する", result: "させられる", reading: "させられる" },
          { base: "来る", result: "来させられる", reading: "こさせられる" },
        ],
      },
    ],
  },
  {
    id: "i-adj",
    category: "adj-noun",
    wordCategory: "i-adj",
    name: "Chia Tính từ đuôi い",
    jpName: "い形容詞",
    level: "N5–N4",
    shortDesc: "Trọn bộ 10 thể (hiện tại, phủ định, quá khứ, nối くて, phó từ く, điều kiện ければ).",
    preview: "高い → 高くない · 高かった",
    usagePatterns: ["Aい bỏ い + くない / かった / くなかった", "Aい bỏ い + くて (nối) / く (phó từ) / くなる (trở nên)"],
    exceptions: ["Ngoại lệ いい: giữ nguyên いい ở hiện tại, mọi thể biến đổi đều chia từ よい (よくない, よかった, よくて)"],
  },
  {
    id: "na-adj",
    category: "adj-noun",
    wordCategory: "na-adj",
    name: "Chia Tính từ đuôi な",
    jpName: "な形容詞",
    level: "N5–N4",
    shortDesc: "Trọn bộ 10 thể lịch sự & thể ngắn, bổ nghĩa danh từ bằng な và nối câu bằng で.",
    preview: "静か → 静かなN · 静かで",
    usagePatterns: ["Aな + です / じゃないです / でした", "Aな + な + Danh từ", "Aな + に (phó từ / になる)"],
    exceptions: ["Từ đuôi い nhưng là Tính từ な: きれい (đẹp), 嫌い (ghét), 有名 (nổi tiếng)"],
  },
  {
    id: "noun",
    category: "adj-noun",
    wordCategory: "noun",
    name: "Chia Danh từ",
    jpName: "名詞",
    level: "N5–N4",
    shortDesc: "Trọn bộ 8 thể lịch sự & thể ngắn, nối danh từ bằng の và nối vế câu bằng で.",
    preview: "学生 → 学生です · 学生だった",
    usagePatterns: ["N + です / じゃない / でした / じゃなかった", "N1 + の + N2", "N + なら (nếu là) / になる (trở thành)"],
    exceptions: ["Chia giống hệt Tính từ な, chỉ khác khi bổ nghĩa danh từ dùng の thay vì な"],
  },
];
