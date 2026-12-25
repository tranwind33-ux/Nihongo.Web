import { AudioButton } from "../../../components/AudioButton";
import { FuriganaWord } from "../../../components/FuriganaWord";
import type { ConjugatedForm, ConjugationSample, ConjugationTopicMeta, VerbGroup } from "../../../services/conjugationEngine";

interface LiveStemTreeProps {
  sample: ConjugationSample;
  forms: ConjugatedForm[];
  highlightKey?: string;
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
}

const GODAN_VOWELS: Record<string, [string, string, string, string, string]> = {
  う: ["わ", "い", "う", "え", "お"],
  く: ["か", "き", "く", "け", "こ"],
  ぐ: ["が", "ぎ", "ぐ", "げ", "ご"],
  す: ["さ", "し", "す", "せ", "そ"],
  つ: ["た", "ち", "つ", "て", "と"],
  ぬ: ["な", "に", "ぬ", "ね", "の"],
  ぶ: ["ば", "び", "ぶ", "べ", "ぼ"],
  む: ["ま", "み", "む", "め", "も"],
  る: ["ら", "り", "る", "れ", "ろ"],
};

/**
 * Dynamic horizontal branching tree showing how the selected word's stem splits into
 * its conjugated forms (5-vowel Godan spine, Drop-る Ichidan fan, 3-reading 来る tree, or Adj/Noun quadrant).
 */
export function LiveStemTree({ sample, forms, highlightKey, showFurigana, onKanjiClick }: LiveStemTreeProps) {
  const byKey = Object.fromEntries(forms.map((f) => [f.key, f]));

  // 1) VERB GROUP 1 (GODAN): 5-Vowel Spine Tree (あ · い · う · え · お)
  if (sample.category === "verb" && sample.verbGroup === 1) {
    const last = sample.word.slice(-1);
    const stem = sample.word.slice(0, -1);
    const [a, i, u, e, o] = GODAN_VOWELS[last] ?? ["あ", "い", "う", "え", "お"];
    const rows = [
      {
        vowel: "あ",
        kana: a,
        tone: "coral",
        keys: ["nai", "passive", "causative"],
        items: [
          { key: "nai", label: "ない (phủ định)", word: byKey.nai?.full, reading: byKey.nai?.reading },
          { key: "passive", label: "れる (bị động)", word: byKey.passive?.full, reading: byKey.passive?.reading },
          { key: "causative", label: "せる (sai khiến)", word: byKey.causative?.full, reading: byKey.causative?.reading },
        ],
      },
      {
        vowel: "い",
        kana: i,
        tone: "blue",
        keys: ["masu", "tai"],
        items: [
          { key: "masu", label: "ます (lịch sự)", word: byKey.masu?.full, reading: byKey.masu?.reading },
          { key: "tai", label: "たい (muốn)", word: byKey.tai?.full, reading: byKey.tai?.reading },
        ],
      },
      {
        vowel: "う",
        kana: u,
        tone: "green",
        keys: ["dict", "prohibitive", "te", "ta"],
        items: [
          { key: "dict", label: "辞書形 (gốc)", word: byKey.dict?.full, reading: byKey.dict?.reading },
          { key: "prohibitive", label: "な (cấm chỉ)", word: byKey.prohibitive?.full, reading: byKey.prohibitive?.reading },
          { key: "te", label: "て形 (nối)", word: byKey.te?.full, reading: byKey.te?.reading },
          { key: "ta", label: "た形 (quá khứ)", word: byKey.ta?.full, reading: byKey.ta?.reading },
        ],
      },
      {
        vowel: "え",
        kana: e,
        tone: "purple",
        keys: ["potential", "ba", "imperative"],
        items: [
          { key: "potential", label: "る (khả năng)", word: byKey.potential?.full, reading: byKey.potential?.reading },
          { key: "ba", label: "ば (nếu)", word: byKey.ba?.full, reading: byKey.ba?.reading },
          { key: "imperative", label: "命令 (ra lệnh)", word: byKey.imperative?.full, reading: byKey.imperative?.reading },
        ],
      },
      {
        vowel: "お",
        kana: o,
        tone: "warn",
        keys: ["volitional"],
        items: [
          { key: "volitional", label: "う (ý chí / rủ rê)", word: byKey.volitional?.full, reading: byKey.volitional?.reading },
        ],
      },
    ];

    return (
      <div className="card tree-card">
        <div className="tree-card-head">
          <div>
            <span className="eyebrow">Sơ đồ trục 5 nguyên âm · Nhóm I (Godan)</span>
            <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
              Mọi thể của <strong className="jp">{sample.word}</strong> đều xoay quanh việc đổi đuôi <strong className="jp" style={{ color: "var(--accent-text)" }}>{last}</strong> sang 5 hàng <strong>あ・い・う・え・お</strong>
            </div>
          </div>
          {sample.note && <span className="badge badge-warn">💡 {sample.note}</span>}
        </div>

        <div className="stem-tree">
          <div className="stem-tree-root">
            <span className="badge badge-danger" style={{ fontSize: 10.5 }}>Thân từ</span>
            <div className="jp" style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.2 }}>
              {stem || sample.word}
              {stem && <span style={{ color: "var(--accent-text)", opacity: 0.45 }}>{last}</span>}
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{sample.meaningVi}</div>
          </div>

          <div className="stem-tree-branches">
            {rows.map((r) => {
              const isFocused = highlightKey ? r.keys.includes(highlightKey) : false;
              return (
                <div key={r.vowel} className={`stem-branch ${isFocused ? "is-focused" : ""}`}>
                  <div className={`stem-vowel-node tone-chip--${r.tone}`}>
                    <span className="jp" style={{ fontSize: 16, fontWeight: 800 }}>{r.kana}</span>
                    <span style={{ fontSize: 10, opacity: 0.85 }}>hàng {r.vowel}</span>
                  </div>
                  <span className="stem-arrow" aria-hidden="true">→</span>
                  <div className="stem-leaves">
                    {r.items.map((it) => (
                      <div key={it.key} className={`stem-leaf ${highlightKey === it.key ? "is-target" : ""}`}>
                        <div style={{ minWidth: 0 }}>
                          <div className="stem-leaf-label">{it.label}</div>
                          <div className="jp stem-leaf-word">
                            <FuriganaWord
                              word={it.word || ""}
                              reading={it.reading || ""}
                              showFurigana={showFurigana}
                              onKanjiClick={onKanjiClick}
                              uniformHeight={false}
                            />
                          </div>
                        </div>
                        {it.reading && <AudioButton text={it.reading} ariaLabel={`Nghe ${it.word}`} />}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 2) VERB GROUP 2 (ICHIDAN): 1-Step Drop-る Fan Tree
  if (sample.category === "verb" && sample.verbGroup === 2) {
    const stem = sample.word.slice(0, -1);
    const groups = [
      { label: "Cơ bản N5", tone: "blue", keys: ["masu", "nai", "te", "ta", "tai"] },
      { label: "Mở rộng N4", tone: "purple", keys: ["potential", "volitional", "ba", "imperative"] },
      { label: "Bị động & Sai khiến", tone: "coral", keys: ["passive", "causative", "causativePassive"] },
    ];
    return (
      <div className="card tree-card">
        <div className="tree-card-head">
          <div>
            <span className="eyebrow">Sơ đồ rẽ nhánh 1 bước · Nhóm II (Ichidan)</span>
            <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
              Chỉ cần <strong>bỏ る</strong> giữ nguyên thân <strong className="jp" style={{ color: "var(--info)" }}>{stem}</strong> rồi ghép trực tiếp mọi đuôi!
            </div>
          </div>
          {sample.note && <span className="badge badge-warn">💡 {sample.note}</span>}
        </div>

        <div className="stem-tree">
          <div className="stem-tree-root">
            <span className="badge badge-info" style={{ fontSize: 10.5 }}>Bỏ る</span>
            <div className="jp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>
              {stem}<span style={{ textDecoration: "line-through", color: "var(--accent)", opacity: 0.55 }}>る</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{sample.meaningVi}</div>
          </div>

          <div className="stem-tree-branches">
            {groups.map((g) => (
              <div key={g.label} className={`stem-branch ${highlightKey && g.keys.includes(highlightKey) ? "is-focused" : ""}`}>
                <div className={`stem-vowel-node tone-chip--${g.tone}`} style={{ minWidth: 96 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800 }}>{g.label}</span>
                </div>
                <span className="stem-arrow" aria-hidden="true">→</span>
                <div className="stem-leaves">
                  {g.keys.map((k) => {
                    const f = byKey[k];
                    if (!f) return null;
                    return (
                      <div key={k} className={`stem-leaf ${highlightKey === k ? "is-target" : ""}`}>
                        <div>
                          <div className="stem-leaf-label">{f.name}</div>
                          <div className="jp stem-leaf-word">
                            <span>{f.stem}</span>
                            <span style={{ color: "var(--accent-text)" }}>{f.ending}</span>
                          </div>
                        </div>
                        <AudioButton text={f.reading} ariaLabel={`Nghe ${f.full}`} />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 3) VERB GROUP 3 (IRREGULAR: 来る 3-Reading Tree / する Tree)
  if (sample.category === "verb" && sample.verbGroup === 3) {
    const isKuru = sample.word === "来る";
    const branches = isKuru
      ? [
          { head: "く (ku)", tone: "green", keys: ["dict", "ba", "prohibitive"] },
          { head: "き (ki)", tone: "blue", keys: ["masu", "te", "ta", "tai", "tara"] },
          { head: "こ (ko)", tone: "coral", keys: ["nai", "potential", "volitional", "imperative", "causative"] },
        ]
      : [
          { head: "し (shi)", tone: "blue", keys: ["masu", "nai", "te", "ta", "volitional", "imperative"] },
          { head: "さ (sa)", tone: "coral", keys: ["passive", "causative", "causativePassive"] },
          { head: "Đặc biệt", tone: "purple", keys: ["potential", "ba", "prohibitive"] },
        ];

    return (
      <div className="card tree-card">
        <div className="tree-card-head">
          <div>
            <span className="eyebrow">
              {isKuru ? "Sơ đồ 3 nhánh biến âm chữ 来 (く / き / こ)" : `Sơ đồ chia bất quy tắc · ${sample.word} (Nhóm III)`}
            </span>
            <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
              {isKuru
                ? "Chữ 来 giữ nguyên Kanji nhưng đổi 3 cách đọc く・き・こ tùy theo thể — nhìn cây này sẽ không bao giờ đọc nhầm!"
                : "Động từ する (và mọi Danh từ + する) chia theo 3 gốc し・さ và dạng khả năng đặc biệt できる."}
            </div>
          </div>
        </div>

        <div className="stem-tree">
          <div className="stem-tree-root">
            <span className="badge badge-warn" style={{ fontSize: 10.5 }}>Nhóm III</span>
            <div className="jp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>{sample.word}</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{sample.reading} · {sample.meaningVi}</div>
          </div>

          <div className="stem-tree-branches">
            {branches.map((b) => (
              <div key={b.head} className={`stem-branch ${highlightKey && b.keys.includes(highlightKey) ? "is-focused" : ""}`}>
                <div className={`stem-vowel-node tone-chip--${b.tone}`} style={{ minWidth: 86 }}>
                  <span className="jp" style={{ fontSize: 13.5, fontWeight: 800 }}>{b.head}</span>
                </div>
                <span className="stem-arrow" aria-hidden="true">→</span>
                <div className="stem-leaves">
                  {b.keys.map((k) => {
                    const f = byKey[k];
                    if (!f) return null;
                    return (
                      <div key={k} className={`stem-leaf ${highlightKey === k ? "is-target" : ""}`}>
                        <div>
                          <div className="stem-leaf-label">{f.name}</div>
                          <div className="jp stem-leaf-word">
                            <FuriganaWord
                              word={f.full}
                              reading={f.reading}
                              showFurigana={showFurigana}
                              onKanjiClick={onKanjiClick}
                              uniformHeight={false}
                            />
                          </div>
                        </div>
                        <AudioButton text={f.reading} ariaLabel={`Nghe ${f.full}`} />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 4) ADJECTIVES & NOUNS: 3-Branch Polarity / Tense / Connector Tree
  const isIAdj = sample.category === "i-adj";
  const isNaAdj = sample.category === "na-adj";
  const adjBranches = isIAdj
    ? [
        { head: "Hiện tại", tone: "blue", keys: ["present", "negative"] },
        { head: "Quá khứ", tone: "coral", keys: ["past", "pastNeg"] },
        { head: "Nối & Biến đổi", tone: "green", keys: ["te", "adverb", "ba", "naru"] },
      ]
    : [
        { head: "Lịch sự (です)", tone: "blue", keys: ["polite", "politeNeg", "politePast", "politePastNeg"] },
        { head: "Thể ngắn (だ)", tone: "coral", keys: ["plain", ...(isNaAdj ? ["plainNeg"] : [])] },
        { head: "Ghép câu", tone: "green", keys: ["modify", "te", ...(isNaAdj ? ["adverb", "cond"] : ["cond"])] },
      ];

  return (
    <div className="card tree-card">
      <div className="tree-card-head">
        <div>
          <span className="eyebrow">
            Sơ đồ chia thể · {isIAdj ? "Tính từ đuôi い" : isNaAdj ? "Tính từ đuôi な" : "Danh từ"}
          </span>
          <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
            {sample.word === "いい"
              ? "Ngoại lệ quan trọng: いい chỉ dùng ở hiện tại khẳng định — mọi nhánh còn lại đều đổi thành よい!"
              : isIAdj
                ? `Bỏ đuôi い của ${sample.word} rồi rẽ sang 3 nhánh: Hiện tại · Quá khứ · Nối câu.`
                : `${sample.word} giữ nguyên gốc và gắn đuôi です / だ / で / ${isNaAdj ? "な + N" : "の + N"}.`}
          </div>
        </div>
        {sample.note && <span className="badge badge-warn">💡 {sample.note}</span>}
      </div>

      <div className="stem-tree">
        <div className="stem-tree-root">
          <span className="badge badge-info" style={{ fontSize: 10.5 }}>
            {isIAdj ? "A-い" : isNaAdj ? "A-な" : "Danh từ"}
          </span>
          <div className="jp" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>
            {sample.word === "いい" ? <>い→<span style={{ color: "var(--accent-text)" }}>よ</span></> : sample.word}
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{sample.meaningVi}</div>
        </div>

        <div className="stem-tree-branches">
          {adjBranches.map((b) => (
            <div key={b.head} className="stem-branch">
              <div className={`stem-vowel-node tone-chip--${b.tone}`} style={{ minWidth: 102 }}>
                <span style={{ fontSize: 11.5, fontWeight: 800 }}>{b.head}</span>
              </div>
              <span className="stem-arrow" aria-hidden="true">→</span>
              <div className="stem-leaves">
                {b.keys.map((k) => {
                  const f = byKey[k];
                  if (!f) return null;
                  return (
                    <div key={k} className="stem-leaf">
                      <div>
                        <div className="stem-leaf-label">{f.name}</div>
                        <div className="jp stem-leaf-word">
                          <span>{f.stem}</span>
                          <span style={{ color: "var(--accent-text)" }}>{f.ending}</span>
                        </div>
                      </div>
                      <AudioButton text={f.reading} ariaLabel={`Nghe ${f.full}`} />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Top-down visual decision flowchart tree for classifying ANY Japanese verb into Group I, II, or III.
 */
export function VerbGroupDecisionTree() {
  return (
    <div className="card tree-card">
      <div className="tree-card-head">
        <div>
          <span className="eyebrow">Sơ đồ cây quyết định · Cách nhận biết 3 nhóm động từ trong 5 giây</span>
          <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
            Đi từ trên xuống theo từng nhánh câu hỏi để phân nhóm chính xác 100% trước khi chia thể.
          </div>
        </div>
      </div>

      <div className="decision-tree">
        {/* Level 0: Root Question */}
        <div className="dtree-root">
          <span className="jp" style={{ fontWeight: 800, fontSize: 15 }}>Động từ thể từ điển (辞書形)</span>
          <span style={{ fontSize: 11.5, opacity: 0.8 }}>Kiểm tra chữ cuối cùng của động từ</span>
        </div>

        <div className="dtree-vline" aria-hidden="true" />

        {/* Level 1: 3 Primary Branches */}
        <div className="dtree-row-3">
          {/* Branch 1: Group 3 */}
          <div className="dtree-col">
            <div className="dtree-cond">Là する hoặc 来る?</div>
            <div className="dtree-vline-sm" aria-hidden="true" />
            <div className="dtree-leaf tone-chip--purple">
              <div style={{ fontWeight: 800, fontSize: 13.5 }}>NHÓM III (Bất quy tắc)</div>
              <div className="jp" style={{ fontSize: 13, marginTop: 3 }}>する · 勉強する · 来る (くる)</div>
              <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2 }}>Chỉ có 2 gốc — học thuộc riêng</div>
            </div>
          </div>

          {/* Branch 2: Non-ru -> Group 1 */}
          <div className="dtree-col">
            <div className="dtree-cond">Đuôi KHÔNG phải る?</div>
            <div className="dtree-vline-sm" aria-hidden="true" />
            <div className="dtree-leaf tone-chip--coral">
              <div style={{ fontWeight: 800, fontSize: 13.5 }}>NHÓM I (Godan)</div>
              <div className="jp" style={{ fontSize: 13, marginTop: 3 }}>う・く・ぐ・す・つ・ぬ・ぶ・む</div>
              <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2 }}>Ví dụ: 買う, 書く, 飲む, 話す</div>
            </div>
          </div>

          {/* Branch 3: Ends in る -> Sub-split */}
          <div className="dtree-col">
            <div className="dtree-cond">Đuôi kết thúc bằng る?</div>
            <div className="dtree-vline-sm" aria-hidden="true" />
            <div className="dtree-sub-split">
              <div className="dtree-sub-col">
                <div className="dtree-cond dtree-cond--sm">Trước る là a/u/o</div>
                <div className="dtree-vline-sm" aria-hidden="true" />
                <div className="dtree-leaf tone-chip--coral">
                  <div style={{ fontWeight: 800, fontSize: 12.5 }}>NHÓM I</div>
                  <div className="jp" style={{ fontSize: 12 }}>作る · 分かる · 乗る</div>
                </div>
              </div>
              <div className="dtree-sub-col">
                <div className="dtree-cond dtree-cond--sm">Trước る là i / e</div>
                <div className="dtree-vline-sm" aria-hidden="true" />
                <div className="dtree-leaf tone-chip--blue">
                  <div style={{ fontWeight: 800, fontSize: 12.5 }}>NHÓM II (Ichidan)</div>
                  <div className="jp" style={{ fontSize: 12 }}>食べる · 見る · 起きる</div>
                  <div className="dtree-warn-pill">⚠ Trừ 8 từ ngoại lệ bên dưới → Nhóm I</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Visual 5-branch + exception tree for Group 1 て-form / た-form conjugation.
 */
export function TeFormBranchTree() {
  const branches = [
    {
      endings: "う · つ · る",
      result: "って / った",
      tone: "coral",
      tip: "Mẹo đọc nhanh: “u - tsu - ru → tte”",
      samples: [
        { base: "買う", te: "買って", read: "かって" },
        { base: "待つ", te: "待って", read: "まって" },
        { base: "帰る", te: "帰って", read: "かえって" },
      ],
    },
    {
      endings: "む · ぶ · ぬ",
      result: "んで / んだ",
      tone: "purple",
      tip: "Mẹo đọc nhanh: “mu - bu - nu → nde”",
      samples: [
        { base: "飲む", te: "飲んで", read: "のんで" },
        { base: "遊ぶ", te: "遊んで", read: "あそんで" },
        { base: "死ぬ", te: "死んで", read: "しんで" },
      ],
    },
    {
      endings: "く",
      result: "いて / いた",
      tone: "blue",
      tip: "⚠ Ngoại lệ duy nhất: 行く → 行って / 行った",
      samples: [
        { base: "書く", te: "書いて", read: "かいて" },
        { base: "行く*", te: "行って", read: "いって" },
      ],
    },
    {
      endings: "ぐ",
      result: "いで / いだ",
      tone: "green",
      tip: "Có dấu ten-ten (゛) nên て cũng thành で",
      samples: [
        { base: "泳ぐ", te: "泳いで", read: "およいで" },
        { base: "急ぐ", te: "急いで", read: "いそいで" },
      ],
    },
    {
      endings: "す",
      result: "して / した",
      tone: "warn",
      tip: "Đổi す thành し rồi gắn て/た",
      samples: [
        { base: "話す", te: "話して", read: "はなして" },
        { base: "出す", te: "出して", read: "だして" },
      ],
    },
  ];

  return (
    <div className="card tree-card">
      <div className="tree-card-head">
        <div>
          <span className="eyebrow">Cây phân nhánh chia thể て / た · Nhóm I (5 nhánh + 1 ngoại lệ)</span>
          <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
            Học thuộc 5 nhánh này là chia chuẩn ngay cả <strong>て形</strong>, <strong>た形</strong> và <strong>たら形</strong>!
          </div>
        </div>
      </div>

      <div className="stem-tree">
        <div className="stem-tree-root">
          <span className="badge badge-danger" style={{ fontSize: 10.5 }}>Nhóm I</span>
          <div className="jp" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.2 }}>て · た</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Nhìn đuôi cuối</div>
        </div>

        <div className="stem-tree-branches">
          {branches.map((b) => (
            <div key={b.endings} className="stem-branch">
              <div className={`stem-vowel-node tone-chip--${b.tone}`} style={{ minWidth: 96 }}>
                <span className="jp" style={{ fontSize: 14, fontWeight: 800 }}>{b.endings}</span>
              </div>
              <span className="stem-arrow" aria-hidden="true">→</span>
              <div className={`stem-vowel-node tone-chip--${b.tone}`} style={{ minWidth: 92, background: "var(--surface)" }}>
                <span className="jp" style={{ fontSize: 13.5, fontWeight: 800 }}>{b.result}</span>
              </div>
              <div className="stem-leaves" style={{ flex: 1 }}>
                {b.samples.map((s) => (
                  <div key={s.base} className="stem-leaf">
                    <div className="jp" style={{ fontSize: 13.5, fontWeight: 700 }}>
                      <span style={{ color: "var(--muted)" }}>{s.base}</span> →{" "}
                      <span style={{ color: "var(--accent-text)" }}>{s.te}</span>
                    </div>
                    <AudioButton text={s.read} ariaLabel={`Nghe ${s.te}`} />
                  </div>
                ))}
                <span style={{ fontSize: 11.5, color: "var(--muted)", alignSelf: "center" }}>{b.tip}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Dedicated 3-Group branching rule tree for a SINGLE selected verb form (e.g. ない形, ます形, 可能形, 受身形).
 * Automatically highlights the branch matching `activeGroup` when the user tests a sample word from the dropdown.
 */
export function FormRuleTree({
  topic,
  activeGroup,
}: {
  topic: ConjugationTopicMeta;
  activeGroup?: VerbGroup;
}) {
  if (!topic.branches || topic.branches.length === 0) return null;

  return (
    <div className="card tree-card">
      <div className="tree-card-head">
        <div>
          <span className="eyebrow">Sơ đồ cây quy tắc chia · {topic.name} ({topic.jpName})</span>
          <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
            {topic.shortDesc}
          </div>
        </div>
        <span className="badge badge-info">{topic.level}</span>
      </div>

      <div className="stem-tree">
        <div className="stem-tree-root">
          <span className="badge badge-danger" style={{ fontSize: 10.5 }}>{topic.level}</span>
          <div className="jp" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25 }}>{topic.jpName}</div>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{topic.name}</div>
        </div>

        <div className="stem-tree-branches">
          {topic.branches.map((b) => {
            const isMatched = activeGroup !== undefined && b.matchGroup === activeGroup;
            return (
              <div key={b.groupTag} className={`stem-branch ${isMatched ? "is-focused" : ""}`}>
                <div className={`stem-vowel-node tone-chip--${b.tone}`} style={{ minWidth: 118 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800 }}>{b.groupTag}</span>
                </div>
                <span className="stem-arrow" aria-hidden="true">→</span>
                <div style={{ flex: 1, minWidth: "min(220px, 100%)", display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="jp" style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>
                    {b.rule}
                    {b.note && (
                      <span className="badge badge-warn" style={{ marginLeft: 8, fontSize: 10.5 }}>
                        {b.note}
                      </span>
                    )}
                  </div>
                  <div className="stem-leaves">
                    {b.examples.map((ex) => (
                      <div key={ex.base} className="stem-leaf">
                        <div className="jp" style={{ fontSize: 13.5, fontWeight: 700 }}>
                          <span style={{ color: "var(--muted)" }}>{ex.base}</span> →{" "}
                          <span style={{ color: "var(--accent-text)" }}>{ex.result}</span>
                        </div>
                        <AudioButton text={ex.reading} ariaLabel={`Nghe ${ex.result}`} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
