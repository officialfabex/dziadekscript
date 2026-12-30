// DziadekScript 1.0: sam język, bez wyglądu strony
window.DziadekScript = window.DziadekScript || {};

// strona podaje trzy rzeczy: wypisz tekst, zapytaj użytkownika, wyczyść output
DziadekScript["1.0"] = function (print, ask, clear) {
  let currentRun = 0;   // numer uruchomienia, pozwala przerwać poprzednie
  let timer;
  let variables = new Map();

  const TERM = /\s*(-?\d+(?:[.,]\d+)?|["„”“'][^"„”“']*["”“']|[\p{L}_][\p{L}\p{N}_]*)\s*/uy;
  const OPERATOR = /([+\-*\/])/y;

  // Dzieli działanie na części, np. "x + 1" -> ["x", "+", "1"]. Zwraca null, gdy to nie działanie.
  function split(source) {
    const parts = [];
    let position = 0;
    while (true) {
      TERM.lastIndex = position;
      const term = TERM.exec(source);
      if (!term) return null;
      parts.push(term[1]);
      position = TERM.lastIndex;
      if (position === source.length) return parts;
      OPERATOR.lastIndex = position;
      const operator = OPERATOR.exec(source);
      if (!operator) return null;
      parts.push(operator[1]);
      position = OPERATOR.lastIndex;
    }
  }

  function single(term) {
    if (/^["„”“']/.test(term)) return term.slice(1, -1);
    if (/^-?\d/.test(term)) return Number(term.replace(",", "."));
    if (variables.has(term)) return variables.get(term);
    throw new Error("nie ma zmiennej \"" + term + "\"");
  }

  function calculate(a, operator, b) {
    if (operator === "+" && (typeof a === "string" || typeof b === "string")) return String(a) + b;
    if (typeof a !== "number" || typeof b !== "number") throw new Error("z tekstem działa tylko +");
    if (operator === "/" && b === 0) throw new Error("nie można dzielić przez 0");
    const result = operator === "+" ? a + b : operator === "-" ? a - b : operator === "*" ? a * b : a / b;
    return Number(result.toFixed(10));
  }

  // Liczy to, co w nawiasie lub po "=". Najpierw * i /, potem + i -
  function value(source) {
    source = source.trim();
    const random = source.match(/^hazard\s*\(([^,]+),([^,]+)\)$/);
    if (random) {
      const from = value(random[1]), to = value(random[2]);
      if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) {
        throw new Error("hazard potrzebuje dwóch liczb całkowitych, od mniejszej do większej");
      }
      return from + Math.floor(Math.random() * (to - from + 1));
    }
    if (/^dziadek_pyta\s*\(/.test(source)) throw new Error("dziadek_pyta używaj tak: zmiennum x = dziadek_pyta(\"pytanie\")");
    const parts = split(source);
    if (!parts) {
      if (/^["„”“'].*["”“']$/.test(source)) return source.slice(1, -1);
      throw new Error("nie rozumiem wartości \"" + source + "\"");
    }
    const sum = [single(parts[0])];
    for (let i = 1; i < parts.length; i += 2) {
      const next = single(parts[i + 1]);
      if (parts[i] === "*" || parts[i] === "/") sum.push(calculate(sum.pop(), parts[i], next));
      else sum.push(parts[i], next);
    }
    let result = sum[0];
    for (let i = 1; i < sum.length; i += 2) result = calculate(result, sum[i], sum[i + 1]);
    return result;
  }

  // Warunek, np. "wiek > 10"
  function check(condition) {
    const match = condition.match(/^(.+?)\s*(>=|<=|==|!=|>|<|=)\s*(.+)$/);
    if (!match) throw new Error("warunek potrzebuje > < lub =");
    const [, left, operator, right] = match;
    const a = value(left), b = value(right);
    if (operator === "=" || operator === "==") return a === b;
    if (operator === "!=") return a !== b;
    if (typeof a !== "number" || typeof b !== "number") throw new Error("> i < działają tylko na liczbach");
    return operator === ">" ? a > b : operator === "<" ? a < b : operator === ">=" ? a >= b : a <= b;
  }

  // Tu dodajesz nowe komendy: wzór + co ma robić
  const commands = [
    {
      pattern: /^zmiennum\s+([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(.+?)\s*;?$/u,
      run: (name, source) => {
        const question = source.match(/^dziadek_pyta\s*\((.*)\)$/);
        if (question) return ask(value(question[1])).then(answer => { variables.set(name, answer); });
        if (/^(hazard|dziadek_pyta)\s*\(/.test(source)) { variables.set(name, value(source)); return; }
        // zwykłe słowa bez cudzysłowu to tekst
        const parts = split(source);
        const words = !parts
          ? !/^["„”“']/.test(source)
          : parts.filter((_, i) => i % 2 === 0).every(t => /^[\p{L}_]/u.test(t) && !variables.has(t));
        variables.set(name, words ? source : value(source));
      }
    },
    {
      pattern: /^przem[óo]w\s*\((.*)\)\s*;?$/,
      run: (source) => print(value(source))
    },
    {
      pattern: /^czekaj\s*\((.*)\)\s*;?$/,
      run: (source) => {
        const seconds = value(source);
        if (typeof seconds !== "number" || seconds < 0) throw new Error("czekaj() potrzebuje liczby sekund (0 lub więcej)");
        return new Promise(done => { timer = setTimeout(done, seconds * 1000); });
      }
    }
  ];

  function fail(line, message) {
    const error = new Error(message);
    error.line = line;
    throw error;
  }

  // Zamienia kod na listę kroków. Pętla ma w środku własną listę.
  function parse(source) {
    const program = [];
    const open = []; // otwarte pętle
    source.split("\n").forEach((raw, i) => {
      const line = raw.trim();
      const number = i + 1;
      if (line === "" || line.startsWith("//") || line.startsWith("#")) return;
      const top = open[open.length - 1];
      const body = top ? top.other || top.body : program;

      if (/^nie_lubi\s*;?$/.test(line)) {
        if (!top || !top.condition) fail(number, "nie_lubi może być tylko w środku jeżeli");
        if (top.other) fail(number, "w jednym jeżeli może być tylko jedno nie_lubi");
        top.other = [];
        return;
      }

      const condition = line.match(/^je[żz]eli\s+(.+?)\s*;?$/);
      if (condition) {
        if (condition[1] === "koniec") {
          const last = open.pop();
          if (!last) fail(number, "nie ma warunku do zakończenia");
          if (!last.condition) fail(number, "najpierw zakończ pętlę: chomik " + last.name + " koniec");
        } else {
          const step = { line: number, condition: condition[1], body: [] };
          body.push(step);
          open.push(step);
        }
        return;
      }

      const loop = line.match(/^chomik\s+([\p{L}\p{N}_]+)\s+([\p{L}\p{N}_]+)\s*;?$/u);
      if (loop) {
        const [, name, times] = loop;
        if (times === "koniec") {
          const last = open.pop();
          if (!last) fail(number, "nie ma pętli \"" + name + "\" do zakończenia");
          if (last.condition) fail(number, "najpierw zakończ warunek: jeżeli koniec");
          if (last.name !== name) fail(number, "najpierw zakończ pętlę: chomik " + last.name + " koniec");
        } else {
          const step = { line: number, name, times, body: [] };
          body.push(step);
          open.push(step);
        }
        return;
      }

      const command = commands.find(c => c.pattern.test(line));
      if (!command) fail(number, "nie rozumiem \"" + line + "\"");
      const args = line.match(command.pattern).slice(1);
      body.push({ line: number, run: () => command.run(...args) });
    });

    if (open.length) {
      const last = open[open.length - 1];
      fail(last.line, "brakuje \"" + (last.condition ? "jeżeli koniec" : "chomik " + last.name + " koniec") + "\"");
    }
    return program;
  }

  async function execute(steps, myRun) {
    for (const step of steps) {
      if (myRun !== currentRun) return;
      try {
        if (!step.body) {
          await step.run();
          continue;
        }
        if (step.condition) {
          await execute(check(step.condition) ? step.body : step.other || [], myRun);
          continue;
        }
        const times = value(step.times);
        if (!Number.isInteger(times) || times < 0 || times > 10000) {
          throw new Error("pętla potrzebuje liczby całkowitej od 0 do 10000");
        }
        for (let n = 0; n < times; n++) {
          await execute(step.body, myRun);
          // krótka przerwa, żeby przycisk Stop działał
          await new Promise(done => { timer = setTimeout(done, 0); });
          if (myRun !== currentRun) return;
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
  }

  async function run(source) {
    stop();
    const myRun = currentRun;
    clear();
    variables = new Map();
    try {
      await execute(parse(source), myRun);
    } catch (error) {
      if (myRun === currentRun) print("Błąd w linii " + error.line + ": " + error.message, true);
    }
  }

  return { run, stop };
};
