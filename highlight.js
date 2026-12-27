/* Minimal syntax highlighter (no dependencies) for C and the languages that look like it, and Python.
 * highlight(source, link, ext) returns one HTML string per source line, so spans never
 * cross a line (needed for multi-line comments). link(name, before, after) gives the name
 * of the piece of code that a word opens, or null. */
(function () {
  const KEYWORDS = new Set(("if else for while do switch case default break continue return goto " +
    "sizeof typeof static inline extern const volatile register struct union enum typedef " +
    "likely unlikely fn pub let mut impl trait match unsafe where use self").split(" "));
  const MORE = new Set(("class interface object extends implements import package new this super null true false try catch finally throw throws " +
    "public private protected internal final abstract override open sealed data inner companion synchronized native transient instanceof is in as " +
    "fun val var when by lateinit suspend def elif except lambda pass raise with yield async await and or not None True False from " +
    "func type map chan defer range export function const namespace using template typename virtual explicit friend operator delete nullptr constexpr noexcept").split(" "));
  const TYPES = new Set(("void char short int long unsigned signed bool float double " +
    "size_t ssize_t loff_t pgoff_t gfp_t boolean byte String Int Long Boolean Unit Any u8 u16 u32 u64 s8 s16 s32 s64 __le16 __le32 __le64 __be16 __be32").split(" "));

  const token = (py) => new RegExp([
    py ? '("""[\\s\\S]*?""")' : "(\\/\\*[\\s\\S]*?\\*\\/)", // 1 block comment
    py ? "(#[^\\n]*)" : "(\\/\\/[^\\n]*)",       // 2 line comment
    "(\"(?:\\\\.|[^\"\\\\\\n])*\")",       // 3 string
    "('(?:\\\\.|[^'\\\\\\n])')",           // 4 char
    "(^[ \\t]*#[ \\t]*\\w+)",              // 5 preprocessor word
    "(\\b(?:0[xX][0-9a-fA-F]+|\\d+)[uUlL]*\\b)", // 6 number
    "([A-Za-z_]\\w*)",                     // 7 identifier
  ].join("|"), "gm");

  const TOKEN = token(false), TOKEN_PY = token(true);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function classify(m, src, end, c) {
    if (m[1] || m[2]) return "com";
    if (m[3] || m[4]) return "str";
    if (m[5]) return "pp";
    if (m[6]) return "num";
    const id = m[7];
    if (KEYWORDS.has(id) || (!c && MORE.has(id))) return "kw";
    if (TYPES.has(id)) return "type";
    if (/^[A-Z][A-Z0-9_]{2,}$/.test(id)) return "mac";
    if (/^\s*\(/.test(src.slice(end, end + 8))) return "fn";
    return null;
  }

  window.highlight = function (src, link, ext) {
    const lines = [""], re = ext === "py" ? TOKEN_PY : TOKEN, c = /^[chS]$/.test(ext) && !/^\s*(class|namespace)\s+\w[^;]*\{/m.test(src);
    const push = (text, cls) => {
      text.split("\n").forEach((part, i) => {
        if (i > 0) lines.push("");
        if (part) lines[lines.length - 1] += cls ? `<span class="tk-${cls}">${esc(part)}</span>` : esc(part);
      });
    };
    let last = 0, m, seen = ""; // the code just before a word, without comments and strings
    re.lastIndex = 0;
    while ((m = re.exec(src))) {
      if (m.index > last) push(src.slice(last, m.index), null);
      seen = (seen + src.slice(last, m.index)).slice(-60);
      const end = re.lastIndex, to = m[7] && link ? link(m[7], seen, src.slice(end, end + 8)) : null;
      if (to) lines[lines.length - 1] += `<span class="ref" role="link" tabindex="0" data-ref="${to}">${m[7]}</span>`;
      else push(m[0], classify(m, src, end, c));
      seen += m[1] || m[2] || m[3] ? " " : m[0];
      last = end;
    }
    if (last < src.length) push(src.slice(last), null);
    return lines;
  };
})();
