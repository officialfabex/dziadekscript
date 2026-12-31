// DziadekScript 1.1: sam język, bez wyglądu strony
window.DziadekScript = window.DziadekScript || {};

// Muzyka, Ekran i klawiatura są w tym pliku, a strona (index.html) to tylko baza.

// lista muzyki, używana też przez podpowiedzi w edytorze
(() => {
  // Radio: muzyka z folderu sounds w repozytorium na GitHubie
  // Gdy REPO jest puste, na adresie *.github.io repozytorium wykrywa się samo.
  const REPO = "officialfabex/dziadekscript";

  function repository() {
    if (REPO) return REPO;
    const user = location.hostname.match(/^([^.]+)\.github\.io$/i)?.[1];
    if (!user) return null;
    return user + "/" + (location.pathname.split("/").filter((part, i, all) => part && (i < all.length - 1 || !part.includes(".")))[0] || location.hostname);
  }

  // Lista awaryjna pozwala odtwarzać znane pliki od razu, bez czekania na GitHub API.
  // Dzięki temu pierwsze radio_włącz() nie traci aktywacji kliknięcia przez opóźnienie sieci.
  const SOUNDS = [
    "Bee Hunter - Apoplexy.mp3",
    "Buckshot Roulette  - 70K.mp3",
    "Buckshot Roulette - Monochrome LCD.mp3",
    "MaelouX - Nuke Powder.mp3",
    "Батько наш - Бандера - ROMAX & Макс Міщенко.mp3"
  ];
  const soundUrl = name => "https://raw.githubusercontent.com/" + repository() + "/main/sounds/" + encodeURIComponent(name);
  const builtIn = () => SOUNDS.map(name => ({ name, url: soundUrl(name) }));

  let soundList; // zapamiętujemy tylko poprawnie pobraną listę
  async function sounds() {
    if (soundList) return soundList;
    const repo = repository();
    if (!repo) return builtIn();
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch("https://api.github.com/repos/" + repo + "/contents/sounds", { cache: "no-cache" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const files = await response.json();
        if (!Array.isArray(files)) throw new Error("nieprawidłowa lista plików");
        const remote = files
          .filter(file => file.type === "file" && /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(file.name))
          .map(file => ({ name: file.name, url: soundUrl(file.name) }));
        soundList = [...builtIn(), ...remote.filter(file => !SOUNDS.includes(file.name))];
        return soundList;
      } catch {
        if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 350));
      }
    }
    return builtIn();
  }

  DziadekScript.sounds = sounds;
})();

// strona podaje: wypisz tekst, zapytaj użytkownika, wyczyść output, element Konsoli
DziadekScript["1.1"] = function (print, ask, clear, getOutput) {
  const sounds = DziadekScript.sounds;

  const playingSounds = new Map(); // nazwa pliku -> odtwarzacz
  let radioRun = 0;

  // nazwa może być z końcówką (.mp3) albo bez
  const sameSound = (file, name) => file === name || file.replace(/\.[^.]+$/, "") === name;

  const radio = {
    async on(name) {
      const myRun = radioRun;
      // Najpierw szukamy w lokalnej liście — bez await, żeby play() nadal był
      // bezpośrednio związany z kliknięciem Uruchom.
      let file = builtIn().find(f => sameSound(f.name, name));
      if (!file) file = (await sounds()).find(f => sameSound(f.name, name));
      if (!file) throw new Error("w folderze sounds nie ma \"" + name + "\"");
      if (myRun !== radioRun || playingSounds.has(file.name)) return;
      const audio = new Audio(file.url);
      audio.loop = true;
      playingSounds.set(file.name, audio);
      try {
        await audio.play();
      } catch {
        if (playingSounds.get(file.name) !== audio) return; // ktoś już wyłączył
        playingSounds.delete(file.name);
        throw new Error("nie mogę odtworzyć \"" + name + "\"");
      }
    },
    off(name) {
      for (const [file, audio] of playingSounds) {
        if (!sameSound(file, name)) continue;
        audio.pause();
        playingSounds.delete(file);
      }
    },
    stop() {
      radioRun++;
      playingSounds.forEach(audio => audio.pause());
      playingSounds.clear();
    }
  };

  // Ekran 1280x720: osobny panel nad Konsolą
  const panel = document.createElement("div");
  panel.id = "ekran";
  panel.hidden = true;
  panel.innerHTML = '<h2>Ekran</h2><canvas id="tv" width="1280" height="720"></canvas>';
  const screen = panel.querySelector("canvas");
  const pen = screen.getContext("2d");
  // klawiatura: dla każdego wciśniętego klawisza pamiętamy wszystkie jego nazwy
  const held = new Map();
  const used = new Set(); // o te klawisze pytał program, więc przeglądarka ma ich nie obsługiwać
  const SPECIAL = {
    Escape: "esc", Tab: "tab", CapsLock: "caps", Enter: "enter", " ": "spacja", Backspace: "backspace",
    Delete: "del", Insert: "insert", Home: "home", End: "end", PageUp: "page_up", PageDown: "page_down",
    PrintScreen: "print_screen", ScrollLock: "scroll_lock", Pause: "pause", ContextMenu: "menu",
    ArrowLeft: "lewo", ArrowRight: "prawo", ArrowUp: "góra", ArrowDown: "dół"
  };
  const MODIFIERS = {
    ControlLeft: ["ctrl_lewy", "ctrl"], ControlRight: ["ctrl_prawy", "ctrl"],
    AltLeft: ["alt_lewy", "alt"], AltRight: ["alt_prawy", "alt"],
    ShiftLeft: ["shift_lewy", "shift"], ShiftRight: ["shift_prawy", "shift"],
    MetaLeft: ["super_lewy", "super_key"], MetaRight: ["super_prawy", "super_key"],
    OSLeft: ["super_lewy", "super_key"], OSRight: ["super_prawy", "super_key"]
  };
  const NUMPAD = { Add: ["+_num"], Subtract: ["-_num"], Multiply: ["*_num"], Divide: ["/_num"],
    Decimal: [",_num", "._num"], Comma: [",_num"], Equal: ["=_num"], Enter: ["enter_num"] };
  const ALIASES = { escape: "esc", capslock: "caps", delete: "del", win: "super_key", super: "super_key",
    cmd: "super_key", win_lewy: "super_lewy", win_prawy: "super_prawy", num_lock: "num" };
  // wszystkie nazwy dłuższe niż jeden znak
  const KNOWN = new Set([
    ...Object.values(SPECIAL), ...Object.values(MODIFIERS).flat(), ...Object.values(NUMPAD).flat(), "num",
    ...Array.from({ length: 10 }, (_, i) => i + "_num"),
    ...Array.from({ length: 24 }, (_, i) => "f" + (i + 1))
  ]);

  function keyNames(e) {
    const code = e.code || "";
    if (MODIFIERS[code]) return MODIFIERS[code];
    if (code === "NumLock") return ["num"];
    if (code.startsWith("Numpad")) {
      const rest = code.slice(6);
      return /^\d$/.test(rest) ? [rest + "_num"] : NUMPAD[rest] || [];
    }
    const names = [SPECIAL[e.key] || e.key.toLowerCase()];
    // Shift + 1 to jednocześnie "!" i "1"
    const digit = code.match(/^Digit(\d)$/);
    if (digit && digit[1] !== e.key) names.push(digit[1]);
    return names;
  }

  // zwraca true, gdy program korzysta z któregoś z tych klawiszy
  const wanted = names => names.some(name => used.has(name));

  window.addEventListener("keydown", e => {
    if (panel.hidden || e.target.matches?.("textarea, input")) return;
    // prawy Alt (AltGr) w Windows udaje też lewy Ctrl
    if (e.key === "AltGraph") held.delete("ControlLeft");
    const names = keyNames(e);
    held.set(e.code || e.key, names);
    if (wanted(names)) e.preventDefault();
  });
  window.addEventListener("keyup", e => {
    const id = e.code || e.key;
    // Windows wysyła dla Print Screen tylko puszczenie klawisza
    if (e.key === "PrintScreen" && !held.has(id) && !panel.hidden) {
      held.set(id, ["print_screen"]);
      setTimeout(() => held.delete(id), 100);
      return;
    }
    if (!panel.hidden && wanted(keyNames(e))) e.preventDefault();
    held.delete(id);
    // po skrótach z Win / Cmd przeglądarka gubi puszczenie innych klawiszy
    if (e.key === "Meta") held.clear();
  });
  window.addEventListener("blur", () => held.clear());

  function pressed(name) {
    const key = ALIASES[name] || (name === " " ? "spacja" : name);
    if (key.length !== 1 && !KNOWN.has(key)) throw new Error("nie znam klawisza \"" + name + "\"");
    used.add(key);
    return [...held.values()].some(names => names.includes(key));
  }

  const tv = {
    show(on) {
      if (on) {
        // w edytorze wstawia się przed nagłówkiem Konsoli
        getOutput().previousElementSibling.before(panel);
        document.activeElement?.blur();
      }
      panel.hidden = !on;
    },
    pressed,
    draw(objects, background) {
      pen.fillStyle = background;
      pen.fillRect(0, 0, 1280, 720);
      for (const o of objects.values()) {
        pen.fillStyle = o.kolor;
        const x = 640 + o.x, y = 360 - o.y; // 0, 0 na środku, y rośnie w górę
        if (o.shape === "prostokąt") pen.fillRect(x - o.szer / 2, y - o.wys / 2, o.szer, o.wys);
        else if (o.shape === "kształt") {
          pen.beginPath();
          o.points.forEach(([px, py], n) => pen[n ? "lineTo" : "moveTo"](640 + px, 360 - py));
          if (o.points.length === 2) { // dwa rogi to linia
            pen.strokeStyle = o.kolor;
            pen.lineWidth = 4;
            pen.stroke();
          } else {
            pen.closePath();
            pen.fill();
          }
        }
        else if (o.shape === "koło") {
          pen.beginPath();
          pen.arc(x, y, Math.abs(o.r), 0, 2 * Math.PI);
          pen.fill();
        } else {
          pen.font = "40px monospace";
          pen.textAlign = "center";
          pen.textBaseline = "middle";
          pen.fillText(o.tekst, x, y);
        }
      }
    }
  };

  let currentRun = 0;   // numer uruchomienia, pozwala przerwać poprzednie
  let timer;
  let raf, nextFrame = 0, lastYield = 0;
  let variables = new Map();

  // obiekty na Ekranie
  let objects = new Map();
  let background = "#fff";
  let waits = 0; // ile razy program czekał (klatka, czekaj)

  const COLORS = { czerwony: "#e33", zielony: "#3b3", niebieski: "#39f", "żółty": "#fd0", "biały": "#fff", czarny: "#000",
    "różowy": "#f7b", "pomarańczowy": "#f80", fioletowy: "#95f", szary: "#888", "brązowy": "#853" };
  const FIELDS = { "prostokąt": ["x", "y", "szer", "wys", "kolor"], "koło": ["x", "y", "r", "kolor"], napis: ["x", "y", "tekst", "kolor"] };
  const small = text => String(text).toLowerCase();

  // Ekran rysujemy raz na klatkę przeglądarki, a nie po każdej zmianie obiektu
let dirty = false;
let lastDraw = 0;
const redraw = () => {
  if (dirty) return;
  dirty = true;

  const draw = now => {
    const delay = 1000 / 60 - (now - lastDraw);

    if (delay > 1) {
      setTimeout(() => requestAnimationFrame(draw), delay);
      return;
    }

    dirty = false;
    lastDraw = now;
    tv.draw(objects, background);
  };

  requestAnimationFrame(draw);
};

  function color(name) {
    const found = COLORS[small(name)] || (/^#[0-9a-f]{3,6}$/i.test(name) ? name : null);
    if (!found) throw new Error("nie znam koloru \"" + name + "\"");
    return found;
  }

  function object(name) {
    const found = objects.get(name);
    if (!found) throw new Error("nie ma obiektu \"" + name + "\"");
    return found;
  }

  // dzieli "a, hazard(1, 5), \"x, y\"" po przecinkach, które nie są w nawiasie ani w tekście
  function args(source) {
    const list = [""];
    let level = 0, quoted = false;
    for (const c of source) {
      if (c === '"') quoted = !quoted;
      if (!quoted && c === "(") level++;
      if (!quoted && c === ")") level--;
      if (c === "," && !quoted && level === 0) list.push("");
      else list[list.length - 1] += c;
    }
    return list.map(a => a.trim());
  }

  function setField(item, field, v) {
    if (field === "kolor") item.kolor = color(v);
    else if (field === "tekst") item.tekst = String(v);
    else {
      if (typeof v !== "number") throw new Error(field + " musi być liczbą");
      item[field] = v;
    }
  }

  // kształt z rogów: x i y to środek, x1, y1, x2, y2... to kolejne rogi
  function polygon(numbers, kolor) {
    const item = { shape: "kształt", kolor, points: [] };
    for (const axis of ["x", "y"]) {
      const i = axis === "x" ? 0 : 1;
      const middle = () => item.points.reduce((sum, p) => sum + p[i], 0) / item.points.length;
      Object.defineProperty(item, axis, {
        get: middle,
        set: v => { const move = v - middle(); item.points.forEach(p => { p[i] = Number((p[i] + move).toFixed(6)); }); }
      });
    }
    setCorners(item, numbers);
    return item;
  }

  function setCorners(item, numbers) {
    if (numbers.length < 4 || numbers.length % 2 || !numbers.every(n => typeof n === "number" && Number.isFinite(n))) {
      throw new Error("rogi to pary liczb x, y (co najmniej 2 rogi)");
    }
    // usuwa stare pola x1, y1... gdy zmienia się liczba rogów
    item.points.forEach((_, n) => { delete item["x" + (n + 1)]; delete item["y" + (n + 1)]; });
    item.points = [];
    for (let n = 0; n < numbers.length; n += 2) item.points.push([numbers[n], numbers[n + 1]]);
    item.points.forEach((point, n) => ["x", "y"].forEach((axis, i) => {
      Object.defineProperty(item, axis + (n + 1), { configurable: true, get: () => point[i], set: v => { point[i] = v; } });
    }));
  }

  function box(o) {
    // x i y to środek obiektu
    if (o.shape === "kształt") {
      const xs = o.points.map(p => p[0]), ys = o.points.map(p => p[1]);
      const left = Math.min(...xs), bottom = Math.min(...ys);
      return [left, bottom, Math.max(...xs) - left, Math.max(...ys) - bottom];
    }
    if (o.shape === "koło") return [o.x - o.r, o.y - o.r, 2 * o.r, 2 * o.r];
    if (o.shape === "napis") return [o.x - o.tekst.length * 12, o.y - 20, o.tekst.length * 24, 40];
    return [o.x - o.szer / 2, o.y - o.wys / 2, o.szer, o.wys];
  }

  function touching(a, b) {
    const [ax, ay, aw, ah] = box(object(a)), [bx, by, bw, bh] = box(object(b));
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by ? 1 : 0;
  }

  const TOKEN = /\s*(?:(\d+(?:[.,]\d+)?)|("[^"]*"|'[^']*'|[„“”][^"„“”]*["“”])|([\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}\p{N}]+)?)|([+\-*\/(),]))\s*/uy;

  // funkcje, których można używać w działaniach; kąty są w stopniach
  const FUNCTIONS = {
    sin: [1, a => Number(Math.sin(number(a) * Math.PI / 180).toFixed(10))],
    cos: [1, a => Number(Math.cos(number(a) * Math.PI / 180).toFixed(10))],
    pierwiastek: [1, a => {
      if (number(a) < 0) throw new Error("nie ma pierwiastka z liczby ujemnej");
      return Math.sqrt(a);
    }],
    hazard: [2, (from, to) => {
      if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) {
        throw new Error("hazard potrzebuje dwóch liczb całkowitych, od mniejszej do większej");
      }
      return from + Math.floor(Math.random() * (to - from + 1));
    }],
    klawisz: [1, name => tv.pressed(small(name)) ? 1 : 0],
    dotyka: [2, (a, b) => touching(a, b)]
  };

  function number(v) {
    if (typeof v !== "number") throw new Error("tu potrzebna jest liczba");
    return v;
  }

  // Czyta działanie. Zwraca null, gdy to nie działanie, a inaczej funkcję, która je liczy.
  function compile(source) {
    const tokens = [];
    let position = 0;
    const calls = []; // dla każdego otwartego nawiasu: czy to nawias funkcji
    while (position < source.length) {
      TOKEN.lastIndex = position;
      const m = TOKEN.exec(source);
      if (!m) return null;
      // w nawiasie funkcji przecinek rozdziela wartości: hazard(1,6)
      if (m[1]?.includes(",") && calls[calls.length - 1]) {
        m[1] = m[1].split(",")[0];
        TOKEN.lastIndex = source.indexOf(",", position);
      }
      if (m[4] === "(") calls.push(Boolean(tokens[tokens.length - 1]?.name));
      if (m[4] === ")") calls.pop();
      tokens.push({ number: m[1], text: m[2], name: m[3], sign: m[4] });
      position = TOKEN.lastIndex;
    }
    let at = 0, plainWords = true; // plainWords: same słowa i znaki działań
    const eat = sign => tokens[at]?.sign === sign && ++at > 0;
    const chain = (next, signs) => () => {
      let left = next();
      while (left && signs.includes(tokens[at]?.sign)) {
        const sign = tokens[at++].sign, a = left, b = next();
        left = b && (() => calculate(a(), sign, b()));
      }
      return left;
    };
    const factor = () => {
      if (eat("-")) {
        plainWords = false;
        const a = factor();
        return a && (() => -number(a()));
      }
      if (eat("(")) {
        plainWords = false;
        const inside = sum();
        return inside && eat(")") ? inside : null;
      }
      const token = tokens[at++];
      if (!token || token.sign) return null;
      if (token.number) { plainWords = false; const n = Number(token.number.replace(",", ".")); return () => n; }
      if (token.text) { plainWords = false; return () => token.text.slice(1, -1); }
      if (!eat("(")) {
        if (variables.has(token.name) || objects.has(token.name.split(".")[0]) && token.name.includes(".")) plainWords = false;
        return () => single(token.name);
      }
      plainWords = false;
      const fn = FUNCTIONS[token.name];
      if (!fn) return null;
      const list = [];
      do {
        // dotyka(a, b) dostaje nazwy obiektów, a nie ich wartości
        const name = tokens[at]?.name;
        const arg = token.name === "dotyka" ? name && (at++, () => name) : sum();
        if (!arg) return null;
        list.push(arg);
      } while (eat(","));
      if (!eat(")") || list.length !== fn[0]) return null;
      return () => fn[1](...list.map(a => a()));
    };
    const product = chain(factor, ["*", "/"]);
    const sum = chain(product, ["+", "-"]);
    const run = sum();
    return run && at === tokens.length ? { run, plainWords } : null;
  }

  function single(term) {
    if (variables.has(term)) return variables.get(term);
    if (term.includes(".")) {
      const [name, field] = term.split(".");
      const item = object(name);
      if (field in item) return item[field];
      throw new Error(name + " nie ma pola " + field);
    }
    throw new Error("nie ma zmiennej \"" + term + "\"");
  }

  function calculate(a, operator, b) {
    if (operator === "+" && (typeof a === "string" || typeof b === "string")) return String(a) + b;
    if (typeof a !== "number" || typeof b !== "number") throw new Error("z tekstem działa tylko +");
    if (operator === "/" && b === 0) throw new Error("nie można dzielić przez 0");
    const result = operator === "+" ? a + b : operator === "-" ? a - b : operator === "*" ? a * b : a / b;
    return Number(result.toFixed(10));
  }

  const formulas = new Map();

  // Liczy to, co w nawiasie lub po "="
  function value(source) {
    source = source.trim();
    if (/^dziadek_pyta\s*\(/.test(source)) throw new Error("dziadek_pyta używaj tak: zmiennum x = dziadek_pyta(\"pytanie\")");
    // działanie czytamy tylko raz, potem bierzemy z pamięci
    let formula = formulas.get(source);
    if (formula === undefined) {
      formula = compile(source);
      if (formulas.size < 20000) formulas.set(source, formula);
    }
    if (formula) return formula.run();
    if (/^["„”“'].*["”“']$/.test(source)) return source.slice(1, -1);
    throw new Error("nie rozumiem wartości \"" + source + "\"");
  }

  // Warunek, np. "wiek > 10"
  function check(condition) {
    // znaki w cudzysłowie, np. klawisz("="), nie są porównaniem
    const masked = condition.replace(/"[^"]*"|'[^']*'|„[^”“"]*[”“"]/g, t => "_".repeat(t.length));
    const match = masked.match(/^(.+?)(>=|<=|==|!=|>|<|=)(.+)$/);
    if (!match) return value(condition) === 1; // np. jeżeli klawisz("lewo")
    const operator = match[2];
    const a = value(condition.slice(0, match[1].length));
    const b = value(condition.slice(match[1].length + operator.length));
    if (operator === "=" || operator === "==") return a === b;
    if (operator === "!=") return a !== b;
    if (typeof a !== "number" || typeof b !== "number") throw new Error("> i < działają tylko na liczbach");
    return operator === ">" ? a > b : operator === "<" ? a < b : operator === ">=" ? a >= b : a <= b;
  }

  // Tu dodajesz nowe komendy: wzór + co ma robić
  const commands = [
    {
      pattern: /^stwórz\s+([\p{L}_][\p{L}\p{N}_]*)\s*=\s*kształt\s*\((.*)\)$/u,
      run: (name, source) => {
        const list = args(source).map(value);
        const kolor = list.length % 2 ? color(list.pop()) : "#000";
        objects.set(name, polygon(list, kolor));
        redraw();
      }
    },
    {
      pattern: /^rogi\s*\((.*)\)$/,
      run: source => {
        const [name, ...list] = args(source);
        const item = object(name);
        if (item.shape !== "kształt") throw new Error("rogi() działa tylko na kształt");
        setCorners(item, list.map(value));
        redraw();
      }
    },
    {
      pattern: /^na_wierzch\s*\(\s*([\p{L}_][\p{L}\p{N}_]*)\s*\)$/u,
      run: name => {
        const item = object(name);
        objects.delete(name);
        objects.set(name, item);
        redraw();
      }
    },
    { pattern: /^włącz[_ ]tv\s*(?:\(\s*\))?\s*;?$/, run: () => { tv.show(true); redraw(); } },
    { pattern: /^wyłącz[_ ]tv\s*(?:\(\s*\))?\s*;?$/, run: () => tv.show(false) },
    {
      pattern: /^stwórz\s+([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(prostokąt|koło|napis)\s*\((.*)\)\s*;?$/u,
      run: (name, kind, source) => {
        const shape = kind, fields = FIELDS[shape], list = args(source);
        if (list.length < fields.length - 1 || list.length > fields.length) {
          throw new Error(kind + " potrzebuje: " + fields.join(", ") + " (kolor można pominąć)");
        }
        const item = { shape, kolor: "#000" };
        list.forEach((a, i) => setField(item, fields[i], value(a)));
        objects.set(name, item);
        redraw();
      }
    },
    {
      pattern: /^([\p{L}_][\p{L}\p{N}_]*)\.(x\d*|y\d*|szer|wys|r|tekst|kolor)\s*=\s*(.+?)\s*;?$/u,
      run: (name, field, source) => {
        if (small(name) === "tło" && field === "kolor") background = color(value(source));
        else {
          const item = object(name);
          if (/^[xy]\d+$/.test(field) && !(field in item)) throw new Error(name + " nie ma pola " + field);
          setField(item, field, value(source));
        }
        redraw();
      }
    },
    { pattern: /^usuń\s*\(\s*([\p{L}\p{N}_]+)\s*\)\s*;?$/u, run: name => { object(name); objects.delete(name); redraw(); } },
    { pattern: /^tło\s*\((.*)\)\s*;?$/, run: source => { background = color(value(source)); redraw(); } },
    {
      pattern: /^idź\s*\((.*)\)\s*;?$/,
      run: source => {
        const list = args(source);
        if (list.length < 3 || list.length > 4) throw new Error("idź potrzebuje: nazwa, x, y (i ewentualnie sekundy)");
        const item = object(list[0]);
        const [x, y, seconds = 0] = list.slice(1).map(value);
        if (![x, y, seconds].every(n => typeof n === "number") || seconds < 0) throw new Error("idź potrzebuje liczb");
        const fromX = item.x, fromY = item.y, start = Date.now();
        const move = part => { item.x = fromX + (x - fromX) * part; item.y = fromY + (y - fromY) * part; redraw(); };
        if (seconds === 0) return move(1);
        waits++;
        return new Promise(done => {
          const step = () => {
            const part = Math.min(1, (Date.now() - start) / (seconds * 1000));
            move(part);
            if (part < 1) timer = setTimeout(step, 16);
            else done();
          };
          step();
        });
      }
    },
    { pattern: /^klatka\s*(?:\(\s*\))?\s*;?$/, run: () => { waits++; return frame(); } },
    { pattern: /^radio_włącz\s*\((.*)\)$/, run: source => radio.on(String(value(source))) },
    { pattern: /^radio_wyłącz\s*\((.*)\)$/, run: source => source.trim() ? radio.off(String(value(source))) : radio.stop() },
    {
      pattern: /^odkurz\s*(?:\(\s*\))?\s*;?$/,
      run: () => clear() // czyści output
    },
    {
      pattern: /^zmiennum\s+([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(.+?)\s*;?$/u,
      run: (name, source) => {
        const question = source.match(/^dziadek_pyta\s*\((.*)\)$/);
        if (question) return ask(value(question[1])).then(answer => { variables.set(name, answer); });
        const formula = compile(source);
        // zwykłe słowa bez cudzysłowu to tekst
        const words = formula ? formula.plainWords
          : !/^(["„”“'(]|(hazard|sin|cos|pierwiastek|klawisz|dotyka)\s*\()/.test(source);
        variables.set(name, words ? source : value(source));
      }
    },
    {
      pattern: /^przemów\s*\((.*)\)\s*;?$/,
      run: (source) => print(value(source))
    },
    {
      pattern: /^czekaj\s*\((.*)\)\s*;?$/,
      run: (source) => {
        const seconds = value(source);
        if (typeof seconds !== "number" || seconds < 0) throw new Error("czekaj() potrzebuje liczby sekund (0 lub więcej)");
        waits++;
        return new Promise(done => { timer = setTimeout(done, seconds * 1000); });
      }
    }
  ];

  function fail(line, message) {
    const error = new Error(message);
    error.line = line;
    throw error;
  }

  // jak zakończyć otwarty blok
  const ending = b => b.type === "if" ? "jeżeli koniec" : b.type === "while" ? "dopóki koniec"
    : b.type === "loop" ? "chomik " + b.name + " koniec" : "zjedz koniec";

  let recipes = new Map(); // to, co zostało "zjedzone"
  let depth = 0;
  let calls = 0;

  // Zamienia kod na listę kroków. Każdy blok ma w środku własną listę.
  function parse(source) {
    const program = [];
    const open = []; // otwarte bloki
    recipes = new Map();
    depth = 0;
    source.normalize("NFC").split("\n").forEach((raw, i) => {
      const line = raw.trim().replace(/\s*;$/, "");
      const number = i + 1;
      if (line === "" || line.startsWith("//") || line.startsWith("#")) return;
      const top = open[open.length - 1];
      const body = top ? top.other || top.body : program;
      const start = (step) => { step.line = number; step.body = []; open.push(step); };
      const close = type => {
        const last = open.pop();
        if (!last) fail(number, "nie ma czego kończyć");
        if (last.type !== type) fail(number, "najpierw wpisz: " + ending(last));
        return last;
      };
      let m;

      if (line === "nie_lubi") {
        if (!top || top.type !== "if") fail(number, "nie_lubi może być tylko w środku jeżeli");
        if (top.other) fail(number, "w jednym jeżeli może być tylko jedno nie_lubi");
        top.other = [];
      } else if ((m = line.match(/^jeżeli\s+(.+)$/))) {
        if (m[1] === "koniec") return close("if");
        const step = { type: "if", condition: m[1] };
        start(step); body.push(step);
      } else if ((m = line.match(/^dopóki\s+(.+)$/))) {
        if (m[1] === "koniec") return close("while");
        const step = { type: "while", condition: m[1] };
        start(step); body.push(step);
      } else if ((m = line.match(/^chomik\s+([\p{L}\p{N}_]+)\s+([\p{L}\p{N}_]+)$/u))) {
        const [, name, times] = m;
        if (times === "koniec") {
          const last = close("loop");
          if (last.name !== name) fail(number, "najpierw wpisz: " + ending(last));
          return;
        }
        const step = { type: "loop", name, times };
        start(step); body.push(step);
      } else if ((m = line.match(/^zjedz\s+([\p{L}\p{N}_]+)$/u))) {
        if (m[1] === "koniec") return close("recipe");
        if (top) fail(number, "zjedz nie może być w środku innego bloku");
        if (recipes.has(m[1])) fail(number, "\"" + m[1] + "\" jest już zjedzone");
        const step = { type: "recipe", name: m[1] };
        start(step); recipes.set(step.name, step);
      } else if ((m = line.match(/^wyrzygaj\s+([\p{L}\p{N}_]+)$/u))) {
        body.push({ type: "call", line: number, name: m[1] });
      } else {
        const command = commands.find(c => c.pattern.test(line));
        if (!command) fail(number, "nie rozumiem \"" + line + "\"");
        const args = line.match(command.pattern).slice(1);
        body.push({ line: number, run: () => command.run(...args) });
      }
    });

    if (open.length) {
      const last = open[open.length - 1];
      fail(last.line, "brakuje \"" + ending(last) + "\"");
    }
    return program;
  }

  // krótka przerwa, żeby przycisk Stop działał
  const channel = new MessageChannel();
  const pause = () => new Promise(done => {
    channel.port1.onmessage = () => { lastYield = performance.now(); done(); };
    channel.port2.postMessage(0);
  });
  // następna klatka, nie częściej niż 60 razy na sekundę (także na ekranach 120/144 Hz)
  const frame = () => new Promise(done => {
    const step = now => {
      if (now < nextFrame) {
        raf = requestAnimationFrame(step);
        return;
      }
      nextFrame = now + 1000 / 60;
      lastYield = performance.now();
      done();
    };
    raf = requestAnimationFrame(step);
  });

  async function execute(steps, myRun) {
    for (const step of steps) {
      if (myRun !== currentRun) return;
      try {
        if (step.run) {
          const result = step.run();
          if (result && typeof result.then === "function") await result;
        } else if (step.type === "if") {
          await execute(check(step.condition) ? step.body : step.other || [], myRun);
        } else if (step.type === "while") {
          let turns = 0, seen = waits;
          while (myRun === currentRun && check(step.condition)) {
            if (seen !== waits) { seen = waits; turns = 0; }
            if (++turns > 10000) throw new Error("dopóki kręci się ponad 10000 razy bez klatka ani czekaj");
            await execute(step.body, myRun);
            if (turns % 200 === 0) await pause();
          }
        } else if (step.type === "loop") {
          const times = value(step.times);
          if (!Number.isInteger(times) || times < 0 || times > 10000) {
            throw new Error("pętla potrzebuje liczby całkowitej od 0 do 10000");
          }
          for (let n = 0; n < times && myRun === currentRun; n++) {
            await execute(step.body, myRun);
            if (n % 200 === 199) await pause();
          }
        } else if (step.type === "call") {
          const recipe = recipes.get(step.name);
          if (!recipe) throw new Error("nie zjedzono \"" + step.name + "\"");
          if (depth >= 100) throw new Error("za dużo wyrzygaj w sobie nawzajem");
          depth++;
          if (performance.now() - lastYield > 100) await pause();
          await execute(recipe.body, myRun);
          depth--;
        }
      } catch (error) {
        error.line ??= step.line;
        throw error;
      }
    }
  }

  function stop() {
    currentRun++;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    radio.stop();
  }

  function hide() {
    used.clear();
    tv.show(false);
  }

  async function run(source) {
    stop();
    const myRun = currentRun;
    clear();
    variables = new Map();
    objects = new Map();
    background = "#fff";
    try {
      await execute(parse(source), myRun);
    } catch (error) {
      if (myRun === currentRun) print("Błąd w linii " + error.line + ": " + error.message, true);
    }
  }

  return { run, stop, hide };
};
