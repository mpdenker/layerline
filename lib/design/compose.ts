import type { Process } from "./catalog";
import type { ParseResult } from "./parse";
import { readProgram, rewriteLabels, type Part, type Program } from "./program";

type Kind = "emblem" | "shelf_emblem" | "keychain" | "stand" | "creature" | "plaque" | "ornament" | "prop" | "shelf";

export function composePrompt(prompt: string, override: Process | null): ParseResult {
  const text = prompt.trim();
  const lower = text.toLowerCase();
  const lettering = extractLettering(text);
  const kind = classify(lower);
  const natural = naturalProcess(kind, lower);
  const process = override ?? natural;
  const built = build(kind, lower, lettering || fallbackWords(text));
  const disclaimer = trademarkDisclaimer(text, built.text);
  const title = built.title;
  const lead = built.lead;
  const note = built.note;
  return pack({
    title,
    process,
    natural,
    override,
    what: built.what,
    lead,
    disclaimer,
    context: built.context,
    kind,
    text: built.text,
    program: built.program,
    note,
    width: built.width,
    lower,
  });
}

export function tweakScene(params: Record<string, string | number>, message: string): Record<string, string | number> {
  const next = { ...params };
  const currentScale = Number(next.scale);
  const scale = Number.isFinite(currentScale) && currentScale > 0 ? currentScale : 1;
  if (/\bbigger|larger|wider|taller\b/i.test(message)) next.scale = round(scale * 1.15);
  else if (/\bsmaller|shorter|narrower|thinner\b/i.test(message)) next.scale = round(Math.max(0.4, scale * 0.85));
  const mm = message.match(/(\d+(?:\.\d+)?)\s*mm/i);
  if (mm) next.fit_mm = Number(mm[1]);
  const say = message.match(/\b(?:say|says|reading|text)\s+["“]?(.+?)["”]?\s*$/i);
  const quoted = message.match(/["“]([^"”]+)["”]/);
  const nextText = cleanName((say?.[1] || quoted?.[1] || "").trim());
  if (nextText) {
    const previous = String(next.text ?? "");
    next.text = nextText;
    const program = rewriteLabels(readProgram(next.program), nextText);
    next.program = JSON.stringify(program);
    if (typeof next.lead === "string" && previous) {
      next.lead = next.lead.split(previous).join(nextText).split(previous.toUpperCase()).join(nextText.toUpperCase());
    }
  }
  return next;
}

export function extractLettering(prompt: string): string {
  const quoted = prompt.match(/["“]([^"”]{1,40})["”]/);
  if (quoted) return cleanName(quoted[1] ?? "");
  const called = prompt.match(/\b(?:called|named)\s+([A-Za-z0-9][^.\n]{0,48}?)(?=\s+(?:on|with|for|in|that|please)\b|[.,]|$)/i);
  if (called) return cleanName(called[1] ?? "");
  const name = prompt.match(/\b(?:my name(?: is)?|name is|named)\s+([A-Za-z][A-Za-z' -]{0,28})/i);
  if (name) return cleanName(name[1] ?? "");
  const nameOf = prompt.match(/\bname\s+([A-Za-z][A-Za-z' -]{0,24})/i);
  if (nameOf) return cleanName(nameOf[1] ?? "");
  const forThe = prompt.match(/\bfor the\s+([A-Za-z0-9][^.\n]{1,42}?)(?=\s+(?:on|with|in|that|please)\b|[.,]|$)/i);
  if (forThe) return cleanName(forThe[1] ?? "");
  return "";
}

export function trademarkDisclaimer(prompt: string, lettering: string): string {
  const lower = `${prompt} ${lettering}`.toLowerCase();
  const logoish = /logo|emblem|crest|badge|mascot/.test(lower);
  const team = /team|nfl|nba|mlb|nhl|premier league|mascot|franchise/.test(lower);
  const famous = /\b(detroit lions|green bay packers|dallas cowboys|new york yankees|manchester united|nike|adidas|apple|starbucks|disney|pokemon|hello kitty)\b/i.test(lower);
  if (logoish && (team || famous)) {
    const name = lettering || "that club";
    return `I can't reproduce the ${name} trademark, so this is an original shield, lettering, and motif — not the official logo.`;
  }
  return "";
}

function classify(lower: string): Kind {
  if (/keychain|key chain|keyring|key ring|zipper pull|bag tag/.test(lower)) return "keychain";
  if (/phone stand|tablet stand|phone holder|phone cradle|book stand|headphone stand/.test(lower) || (/stand/.test(lower) && /rocket|phone|tablet/.test(lower))) {
    return "stand";
  }
  if (/logo|emblem|crest|badge|monogram/.test(lower)) {
    return /shelf|stand|plaque|desk/.test(lower) ? "shelf_emblem" : "emblem";
  }
  if (/(sign|plaque|nameplate)/.test(lower) && /(shelf|stand|logo|3d|raised)/.test(lower)) return "shelf_emblem";
  if (/dragon|dinosaur|unicorn|griffin|robot|figurine|sculpture|statue|cosplay/.test(lower)) {
    return /sword|shield|helmet|mask|pauldron|armor|cosplay/.test(lower) && !/figurine|dragon|statue/.test(lower) ? "prop" : "creature";
  }
  if (/\bshelf\b/.test(lower)) return "shelf";
  if (/sword|helmet|mask|pauldron|armor/.test(lower)) return "prop";
  if (/heart|star|moon|house|tree|cat|kitten|dog|puppy|car|boat|crown|skull|ghost|flower|vase|rocket|whale|mushroom/.test(lower)) return "ornament";
  if (/sign|plaque|nameplate|door/.test(lower)) return "plaque";
  return "plaque";
}

function naturalProcess(kind: Kind, lower: string): Process {
  if (kind === "creature" || /figurine|miniature|sculpture|statue/.test(lower)) return "resin";
  if (kind === "plaque" && /laser|engrave|acrylic|plywood|walnut|birch/.test(lower) && !/3d|raised|stand/.test(lower)) return "laser";
  return "fdm";
}

function build(kind: Kind, lower: string, lettering: string): Built {
  if (kind === "keychain") return keychain(lower, lettering);
  if (kind === "stand") return stand(lower);
  if (kind === "emblem" || kind === "shelf_emblem") return emblem(lower, lettering, kind === "shelf_emblem");
  if (kind === "creature") return creature(lower, lettering);
  if (kind === "prop") return prop(lower);
  if (kind === "shelf") return shelfBoard();
  if (kind === "ornament") return ornament(lower, lettering);
  return plaque(lettering);
}

type Built = { title: string; lead: string; text: string; program: Program; context: string; note: string; what: string; width: number };

function emblem(lower: string, lettering: string, shelf: boolean): Built {
  const motif = motifFor(lower);
  const team = /team|nfl|nba|mlb|nhl|mascot|franchise/.test(lower);
  const lines = lettering ? emblemLines(lettering, team) : [motif === "coffee" ? "BREW" : "MARK"];
  const text = lines.join(" ");
  const w = 78;
  const h = 96;
  const parts: Part[] = [
    { op: "extrude", shape: "shield", w, h, depth: 3.4, at: [0, 0, 1.7] },
    { op: "extrude", shape: "shield", w: w - 12, h: h - 14, depth: 1.15, at: [0, 1, 4.15] },
    ...motifParts(motif, 0, 16, 5.2),
    { op: "text", text: lines[0] ?? "MARK", fontSize: lines[0] && lines[0].length > 8 ? 10 : 14, depth: 2.2, at: [0, -8, 6.4], maxWidth: 54, role: "label", font: "display" },
  ];
  if (lines[1]) {
    parts.push({ op: "text", text: lines[1], fontSize: 8, depth: 1.6, at: [0, -24, 6.1], maxWidth: 50, role: "sub", font: "display" });
  }
  if (shelf) {
    parts.push({ op: "box", size: [54, 12, 20], at: [0, -h / 2 + 4, 14] });
    parts.push({ op: "extrude", shape: "roundrect", w: 16, h: 22, r: 3, depth: 3.4, at: [0, h / 2 + 8, 1.7], hole: "keyhole", holeAt: [0, 2], holeR: 3 });
  }
  const name = lettering || "your mark";
  const where = shelf ? " It stands on a base, with a keyhole tab so it can sit on a shelf or hang." : "";
  return {
    title: shelf ? `${name} shelf emblem` : `${name} emblem`,
    lead: `I'll print an original ${name} emblem: a shield, ${motifPhrase(motif)}, and raised “${text}” lettering.${where}`,
    text: lettering || lines[0] || "MARK",
    program: { v: 1, stand: true, parts },
    context: shelf ? "shelf" : "desk",
    note: "The shield is a solid plaque with raised type. The base is part of the same mesh.",
    what: "This emblem",
    width: w,
  };
}

function keychain(lower: string, lettering: string): Built {
  const name = (lettering || "NAME").toUpperCase();
  const shield = /logo|emblem|crest|shield/.test(lower);
  const w = 64;
  const h = shield ? 28 : 22;
  const depth = 2.8;
  const holeAt: [number, number] = [-w / 2 + 9, 0];
  const parts: Part[] = [
    {
      op: "extrude",
      shape: shield ? "shield" : "roundrect",
      w,
      h,
      r: 6,
      depth,
      at: [4, 0, depth / 2],
      hole: "ring",
      holeAt: [holeAt[0] - 4, holeAt[1]],
      holeR: 2.7,
    },
    { op: "text", text: name, fontSize: name.length > 8 ? 8 : 11, depth: 1.8, at: [10, 0, depth + 0.9], maxWidth: 38, role: "label", font: "display" },
    { op: "tube", r: 5.4, inner: 3.5, h: 2.2, at: [holeAt[0] - 6.2, 0, 1.2] },
  ];
  return {
    title: `${titleCase(name)} keychain`,
    lead: `I'll print a keychain that reads “${titleCase(name)}”: a ${shield ? "shield" : "rounded"} tag, raised lettering, and a ring through the hole.`,
    text: titleCase(name),
    program: { v: 1, stand: true, parts },
    context: "desk",
    note: "The hole is a real cutout. The ring is a separate loop captured in the same file.",
    what: "This keychain",
    width: w + 12,
  };
}

function stand(lower: string): Built {
  const rocket = /rocket|spaceship|ship/.test(lower);
  const parts: Part[] = rocket ? rocketStand() : plainStand();
  const title = rocket ? "Rocket phone stand" : "Phone stand";
  const lead = rocket
    ? "I'll print a phone stand shaped like a rocket: nose cone, fins, a window, and a slot the phone leans into."
    : "I'll print a phone stand with a base, a leaning back, and a front lip.";
  return {
    title,
    lead,
    text: rocket ? "ROCKET" : "STAND",
    program: { v: 1, stand: false, parts },
    context: "desk",
    note: "The cradle is sized for a phone leaning back. Fins and the nose are solid, so they print without supports on the base.",
    what: title,
    width: 78,
  };
}

function creature(lower: string, lettering: string): Built {
  const which = /dragon/.test(lower)
    ? "dragon"
    : /robot|mech|droid/.test(lower)
      ? "robot"
      : /cat|kitten/.test(lower)
        ? "cat"
        : /dog|puppy|wolf/.test(lower)
          ? "dog"
          : /unicorn/.test(lower)
            ? "unicorn"
            : "dragon";
  const parts = which === "robot" ? robotParts() : which === "cat" ? catParts() : which === "dog" ? dogParts() : which === "unicorn" ? unicornParts() : dragonParts();
  const label = which === "dragon" ? "dragon" : which;
  const name = lettering ? ` “${lettering}”` : "";
  const detail =
    which === "dragon"
      ? "wings, horns, a snout, and a tail"
      : which === "robot"
        ? "a boxy body, antenna, and arms"
        : which === "unicorn"
          ? "a horn, mane, and four legs"
          : "a head, body, and tail";
  return {
    title: `${titleCase(label)} figurine`,
    lead: `I'll model a small ${label} figurine${name} — ${detail} — standing on a round base.`,
    text: lettering || label,
    program: { v: 1, stand: false, parts },
    context: "tabletop",
    note: "Posed upright for resin. Supports, if the wings need them, are a shop-floor step and are not in the file.",
    what: `This ${label}`,
    width: 70,
  };
}

function prop(lower: string): Built {
  const sword = /sword|blade|dagger/.test(lower);
  const parts = sword ? swordParts() : helmetParts();
  const title = sword ? "Cosplay sword" : "Cosplay helmet";
  return {
    title,
    lead: sword
      ? "I'll print a short cosplay sword: blade, crossguard, grip, and pommel. It is a prop, not a tool."
      : "I'll print a simple cosplay helmet: a dome, a visor bar, and a neck ring.",
    text: sword ? "SWORD" : "HELM",
    program: { v: 1, stand: false, parts },
    context: "desk",
    note: "Walls are at least 2 mm. This is a costume prop, hollow where a head or a grip needs the space.",
    what: title,
    width: sword ? 28 : 70,
  };
}

function shelfBoard(): Built {
  const parts: Part[] = [
    { op: "box", size: [110, 36, 6], at: [0, 0, 3] },
    { op: "box", size: [8, 28, 22], at: [-40, 6, 11] },
    { op: "box", size: [22, 6, 8], at: [-40, -8, 4] },
    { op: "box", size: [8, 28, 22], at: [40, 6, 11] },
    { op: "box", size: [22, 6, 8], at: [40, -8, 4] },
    { op: "extrude", shape: "roundrect", w: 14, h: 18, r: 2, depth: 4, at: [0, 14, 8], hole: "keyhole", holeAt: [0, 1], holeR: 2.6 },
  ];
  return {
    title: "Shelf",
    lead: "I'll print a small shelf: a plank, two brackets, and a keyhole hanger on the back plate.",
    text: "SHELF",
    program: { v: 1, stand: false, parts },
    context: "shelf",
    note: "The plank is 6 mm thick. The brackets are part of the same piece.",
    what: "This shelf",
    width: 110,
  };
}

function ornament(lower: string, lettering: string): Built {
  const which = /heart/.test(lower)
    ? "heart"
    : /star/.test(lower)
      ? "star"
      : /moon/.test(lower)
        ? "moon"
        : /house|home/.test(lower)
          ? "house"
          : /tree/.test(lower)
            ? "tree"
            : /cat|kitten/.test(lower)
              ? "cat"
              : /dog|puppy/.test(lower)
                ? "dog"
                : /car|truck/.test(lower)
                  ? "car"
                  : /boat|ship/.test(lower)
                    ? "boat"
                    : /crown/.test(lower)
                      ? "crown"
                      : /skull/.test(lower)
                        ? "skull"
                        : /ghost/.test(lower)
                          ? "ghost"
                          : /flower|rose/.test(lower)
                            ? "flower"
                            : /vase/.test(lower)
                              ? "vase"
                              : /rocket/.test(lower)
                                ? "rocket"
                                : /whale/.test(lower)
                                  ? "whale"
                                  : /mushroom/.test(lower)
                                    ? "mushroom"
                                    : "token";
  const parts = ornamentParts(which, lettering);
  const title = `${titleCase(which)} ornament`;
  return {
    title,
    lead: `I'll print a ${which} ornament${lettering ? ` marked “${lettering}”` : ""}, with a small base so it sits on a shelf.`,
    text: lettering || which,
    program: { v: 1, stand: false, parts },
    context: "shelf",
    note: "Decorative solid. Fine for PLA; ask for resin if you want it smaller and sharper.",
    what: `This ${which}`,
    width: 50,
  };
}

function plaque(lettering: string): Built {
  const text = (lettering || "HELLO").toUpperCase();
  const w = Math.max(64, Math.min(120, 18 + text.length * 8));
  const parts: Part[] = [
    { op: "extrude", shape: "roundrect", w, h: 36, r: 4, depth: 3, at: [0, 0, 1.5] },
    { op: "text", text, fontSize: 11, depth: 1.2, at: [0, 0, 3.6], maxWidth: w * 0.8, role: "label", font: "display" },
    { op: "box", size: [w * 0.62, 10, 16], at: [0, -22, 10] },
  ];
  return {
    title: `${titleCase(text)} plaque`,
    lead: `I'll print a small plaque that reads “${titleCase(text)}”, with raised letters and a foot so it stands up.`,
    text: titleCase(text),
    program: { v: 1, stand: true, parts },
    context: "desk",
    note: "Raised letters are about 1.2 mm tall.",
    what: "This plaque",
    width: w,
  };
}

function pack(input: {
  title: string;
  process: Process;
  natural: Process;
  override: Process | null;
  what: string;
  lead: string;
  disclaimer: string;
  context: string;
  kind: Kind;
  text: string;
  program: Program;
  note: string;
  width: number;
  lower: string;
}): ParseResult {
  const materialHint = input.process === "fdm" ? "pla" : input.process === "resin" ? "resin-basic" : /acrylic|plexi/.test(input.lower) ? "acrylic" : "birch";
  return {
    templateId: "scene",
    process: input.process,
    processReason: reason(input.process, input.natural, input.override, input.what),
    params: {
      program: JSON.stringify(input.program),
      title: input.title,
      lead: input.lead,
      disclaimer: input.disclaimer,
      text: input.text,
      kind: input.kind,
      context: input.context,
      scale: 1,
      width_mm: input.width,
      note: input.note,
    },
    materialHint,
    generic: true,
    title: input.title,
  };
}

function reason(process: Process, natural: Process, override: Process | null, what: string): string {
  if (override && override !== natural) {
    if (process === "laser") return `You asked for laser, so this ${what.toLowerCase()} is priced as a flat cut.`;
    if (process === "resin") return `You switched this to resin, so the same form is priced as a fine-detail print.`;
    return `You switched this to FDM, so it is priced as a PLA part.`;
  }
  if (process === "resin") return `${what} wants the small features of a miniature, so resin is the right process.`;
  if (process === "laser") return `${what} is a flat plate, so it goes to the laser.`;
  return `${what} is a solid shape with printable thickness, so FDM in PLA is the right process.`;
}

function motifFor(lower: string): string {
  if (/coffee|cafe|brew|espresso|latte|bean/.test(lower)) return "coffee";
  if (/lion|tiger|leopard|panther/.test(lower)) return "lion";
  if (/eagle|hawk|bird/.test(lower)) return "wing";
  if (/heart|love/.test(lower)) return "heart";
  if (/bolt|lightning|thunder/.test(lower)) return "bolt";
  if (/mountain|peak/.test(lower)) return "mountain";
  if (/anchor|nautical|ship/.test(lower)) return "anchor";
  if (/flower|rose/.test(lower)) return "flower";
  if (/star|nova|space|galaxy|astro/.test(lower)) return "star";
  return "monogram";
}

function motifPhrase(motif: string): string {
  if (motif === "coffee") return "a coffee cup";
  if (motif === "lion") return "a stylized mane and face";
  if (motif === "wing") return "a wing";
  if (motif === "heart") return "a heart";
  if (motif === "bolt") return "a lightning bolt";
  if (motif === "mountain") return "a pair of peaks";
  if (motif === "anchor") return "an anchor";
  if (motif === "flower") return "a flower";
  if (motif === "star") return "a star";
  return "a star monogram";
}

function motifParts(motif: string, x: number, y: number, z: number): Part[] {
  if (motif === "coffee") {
    return [
      { op: "cyl", r: 8, h: 1.3, at: [x, y - 1, z + 0.7] },
      { op: "cyl", r: 5.2, h: 3.4, at: [x, y + 0.4, z + 2.2] },
      { op: "tube", r: 3.3, inner: 1.9, h: 1.6, at: [x + 7.2, y + 0.4, z + 2.2], arc: [-75, 75] },
      { op: "sphere", r: 0.9, at: [x - 1.2, y + 0.4, z + 5.2], segments: 8 },
      { op: "sphere", r: 0.7, at: [x + 1, y + 0.4, z + 6.4], segments: 8 },
      { op: "extrude", shape: "star", w: 10, h: 10, depth: 1.5, at: [x - 16, y + 12, z + 0.8] },
    ];
  }
  if (motif === "lion") {
    return [
      { op: "extrude", shape: "star", w: 28, h: 28, depth: 1.8, at: [x, y, z + 0.9] },
      { op: "sphere", r: 5.6, at: [x, y, z + 3.8], segments: 14 },
      { op: "sphere", r: 1, at: [x - 2, y + 1.2, z + 6.6], segments: 8 },
      { op: "sphere", r: 1, at: [x + 2, y + 1.2, z + 6.6], segments: 8 },
      { op: "cone", r: 1.6, h: 4, at: [x, y - 1, z + 5.6], rot: [78, 0, 0] },
      { op: "cone", r: 1.1, h: 3.6, at: [x - 2.4, y + 4.4, z + 5.8], rot: [-20, 0, 16] },
      { op: "cone", r: 1.1, h: 3.6, at: [x + 2.4, y + 4.4, z + 5.8], rot: [-20, 0, -16] },
    ];
  }
  if (motif === "heart") return [{ op: "extrude", shape: "heart", w: 22, h: 20, depth: 2.2, at: [x, y, z + 1.1] }];
  if (motif === "bolt") return [{ op: "extrude", shape: "bolt", w: 16, h: 28, depth: 2, at: [x, y, z + 1] }];
  if (motif === "wing") return [{ op: "extrude", shape: "wing", w: 28, h: 18, depth: 1.8, at: [x, y, z + 0.9] }];
  if (motif === "mountain") {
    return [
      { op: "cone", r: 10, h: 16, at: [x - 4, y - 2, z + 8] },
      { op: "cone", r: 7, h: 12, at: [x + 6, y - 2, z + 6] },
    ];
  }
  if (motif === "anchor") {
    return [
      { op: "cyl", r: 1.4, h: 18, at: [x, y, z + 9] },
      { op: "tube", r: 8, inner: 5.5, h: 2, at: [x, y - 6, z + 2], arc: [200, 520] },
      { op: "tube", r: 4, inner: 2.2, h: 1.8, at: [x, y + 8, z + 16] },
    ];
  }
  if (motif === "flower") {
    return [
      { op: "cyl", r: 1.2, h: 14, at: [x, y - 6, z + 7] },
      { op: "sphere", r: 3.2, at: [x, y + 4, z + 4], segments: 10 },
      ...[0, 72, 144, 216, 288].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return { op: "sphere" as const, r: 3.4, at: [x + Math.cos(a) * 6, y + 4 + Math.sin(a) * 6, z + 3] as [number, number, number], segments: 8 };
      }),
    ];
  }
  return [{ op: "extrude", shape: "star", w: 22, h: 22, depth: 2, at: [x, y, z + 1] }];
}

function emblemLines(lettering: string, team: boolean): string[] {
  const name = lettering.trim();
  if (!name) return ["MARK"];
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && team) {
    const nick = parts[parts.length - 1] ?? name;
    const city = parts.slice(0, -1).join(" ");
    return [nick.toUpperCase(), city.toUpperCase()];
  }
  if (parts.length >= 2) return [parts[0]!.toUpperCase(), parts.slice(1).join(" ").toUpperCase()];
  return [name.toUpperCase()];
}

function rocketStand(): Part[] {
  return [
    { op: "box", size: [76, 58, 5], at: [0, 0, 2.5] },
    { op: "box", size: [62, 7, 14], at: [0, -20, 11] },
    { op: "box", size: [58, 4, 46], at: [0, -6, 30], rot: [16, 0, 0] },
    { op: "cyl", r: 12, h: 58, at: [0, 16, 40] },
    { op: "cone", r: 12, h: 24, at: [0, 16, 78] },
    { op: "sphere", r: 4.2, at: [0, 5.2, 52], segments: 12 },
    { op: "box", size: [3, 24, 26], at: [0, 32, 20] },
    { op: "box", size: [26, 3.2, 22], at: [-20, 16, 18] },
    { op: "box", size: [26, 3.2, 22], at: [20, 16, 18] },
    { op: "cone", r: 5, h: 12, at: [0, 16, 8], rot: [180, 0, 0] },
    { op: "cone", r: 2.4, h: 8, at: [-4, 16, 6], rot: [180, 0, 12] },
    { op: "cone", r: 2.4, h: 8, at: [4, 16, 6], rot: [180, 0, -12] },
  ];
}

function plainStand(): Part[] {
  return [
    { op: "box", size: [80, 70, 5], at: [0, 0, 2.5] },
    { op: "box", size: [70, 5, 16], at: [0, -24, 12] },
    { op: "box", size: [68, 4, 70], at: [0, 6, 36], rot: [22, 0, 0] },
    { op: "box", size: [6, 8, 40], at: [-32, -4, 24] },
    { op: "box", size: [6, 8, 40], at: [32, -4, 24] },
  ];
}

function dragonParts(): Part[] {
  const parts: Part[] = [{ op: "cyl", r: 18, h: 3.2, at: [0, 0, 1.6] }];
  const balls: Array<[number, number, number, number]> = [
    [-14, 0, 12, 7],
    [-4, 0, 13, 8.4],
    [6, 0, 13.5, 8],
    [14, 1, 16, 6.2],
    [20, 2, 22, 5.2],
    [25, 3, 28, 6.4],
  ];
  for (const [x, y, z, r] of balls) parts.push({ op: "sphere", r, at: [x, y, z], segments: 12 });
  parts.push({ op: "cone", r: 3.3, h: 11, at: [32, 4, 28], rot: [8, 78, 0] });
  parts.push({ op: "cone", r: 1.5, h: 9, at: [23, 5.2, 36], rot: [12, -18, 0] });
  parts.push({ op: "cone", r: 1.5, h: 9, at: [23, 1.2, 36], rot: [-12, -18, 0] });
  parts.push({ op: "sphere", r: 1.1, at: [28, 6.4, 30], segments: 8 });
  parts.push({ op: "sphere", r: 1.1, at: [28, 0.4, 30], segments: 8 });
  parts.push({ op: "box", size: [30, 4, 18], at: [2, 20, 22], rot: [42, -8, 6] });
  parts.push({ op: "box", size: [16, 3, 12], at: [8, 30, 30], rot: [50, -6, 4] });
  parts.push({ op: "box", size: [30, 4, 18], at: [2, -16, 20], rot: [-42, -8, -6] });
  parts.push({ op: "box", size: [16, 3, 12], at: [8, -26, 28], rot: [-50, -6, -4] });
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    parts.push({ op: "sphere", r: 5.6 - t * 4, at: [-18 - t * 24, Math.sin(t * 2) * 3, 11 - t * 3], segments: 10 });
  }
  parts.push({ op: "cone", r: 2.2, h: 8, at: [-44, 2, 7], rot: [0, -80, 20] });
  for (let i = 0; i < 5; i++) parts.push({ op: "cone", r: 1.3, h: 6, at: [-10 + i * 5, 0, 21] });
  for (const x of [-6, 8]) {
    for (const y of [-5, 5]) parts.push({ op: "cyl", r: 2.1, h: 9, at: [x, y, 5.5] });
  }
  return parts;
}

function robotParts(): Part[] {
  return [
    { op: "cyl", r: 16, h: 3, at: [0, 0, 1.5] },
    { op: "box", size: [22, 16, 24], at: [0, 0, 16] },
    { op: "box", size: [16, 14, 12], at: [0, 0, 34] },
    { op: "cyl", r: 1.1, h: 8, at: [0, 0, 44] },
    { op: "sphere", r: 2.2, at: [0, 0, 49], segments: 10 },
    { op: "box", size: [6, 6, 16], at: [-16, 0, 20] },
    { op: "box", size: [6, 6, 16], at: [16, 0, 20] },
    { op: "sphere", r: 1.4, at: [-4, -7.2, 36], segments: 8 },
    { op: "sphere", r: 1.4, at: [4, -7.2, 36], segments: 8 },
    { op: "box", size: [8, 3, 3], at: [0, -8, 31] },
  ];
}

function catParts(): Part[] {
  return [
    { op: "cyl", r: 14, h: 3, at: [0, 0, 1.5] },
    { op: "sphere", r: 8, at: [0, 0, 10], segments: 14 },
    { op: "sphere", r: 6.5, at: [0, -2, 20], segments: 14 },
    { op: "cone", r: 2.2, h: 6, at: [-3.2, -2, 26] },
    { op: "cone", r: 2.2, h: 6, at: [3.2, -2, 26] },
    { op: "sphere", r: 0.8, at: [-2, -6, 21], segments: 8 },
    { op: "sphere", r: 0.8, at: [2, -6, 21], segments: 8 },
    { op: "cone", r: 0.8, h: 2.4, at: [0, -7.2, 18], rot: [90, 0, 0] },
    { op: "tube", r: 6, inner: 4.4, h: 2, at: [8, 2, 12], arc: [20, 200] },
  ];
}

function dogParts(): Part[] {
  return [
    { op: "cyl", r: 14, h: 3, at: [0, 0, 1.5] },
    { op: "sphere", r: 8, at: [-2, 0, 10], segments: 14 },
    { op: "sphere", r: 6, at: [6, -2, 16], segments: 14 },
    { op: "sphere", r: 2.4, at: [4, -5, 12], segments: 8 },
    { op: "sphere", r: 2.4, at: [8, -5, 12], segments: 8 },
    { op: "cone", r: 1.6, h: 5, at: [6, -6, 18], rot: [80, 0, 0] },
    { op: "cyl", r: 1.6, h: 8, at: [-4, -4, 6] },
    { op: "cyl", r: 1.6, h: 8, at: [2, -4, 6] },
    { op: "cyl", r: 1.6, h: 8, at: [-4, 4, 6] },
    { op: "cyl", r: 1.6, h: 8, at: [2, 4, 6] },
  ];
}

function unicornParts(): Part[] {
  return [
    { op: "cyl", r: 14, h: 3, at: [0, 0, 1.5] },
    { op: "sphere", r: 7, at: [-2, 0, 12], segments: 12 },
    { op: "sphere", r: 4.5, at: [8, 0, 16], segments: 12 },
    { op: "cone", r: 1.3, h: 12, at: [8, 0, 26] },
    { op: "box", size: [2, 10, 8], at: [-2, 0, 18] },
    { op: "cyl", r: 1.5, h: 10, at: [-4, -3, 6] },
    { op: "cyl", r: 1.5, h: 10, at: [3, -3, 6] },
    { op: "cyl", r: 1.5, h: 10, at: [-4, 3, 6] },
    { op: "cyl", r: 1.5, h: 10, at: [3, 3, 6] },
  ];
}

function swordParts(): Part[] {
  return [
    { op: "box", size: [8, 3, 4], at: [0, 0, 2] },
    { op: "cyl", r: 3.2, h: 28, at: [0, 0, 16] },
    { op: "box", size: [28, 5, 4], at: [0, 0, 32] },
    { op: "box", size: [7, 2.4, 70], at: [0, 0, 68] },
    { op: "cone", r: 3.6, h: 12, at: [0, 0, 112] },
    { op: "sphere", r: 4, at: [0, 0, 4], segments: 12 },
  ];
}

function helmetParts(): Part[] {
  return [
    { op: "sphere", r: 28, at: [0, 0, 32], segments: 16 },
    { op: "box", size: [36, 8, 10], at: [0, -18, 28] },
    { op: "cyl", r: 22, h: 10, at: [0, 0, 10] },
    { op: "box", size: [8, 16, 18], at: [-24, 0, 24] },
    { op: "box", size: [8, 16, 18], at: [24, 0, 24] },
  ];
}

function ornamentParts(which: string, lettering: string): Part[] {
  const base: Part = { op: "cyl", r: 16, h: 3, at: [0, 0, 1.5] };
  const label: Part[] = lettering
    ? [{ op: "text", text: lettering.toUpperCase().slice(0, 10), fontSize: 5, depth: 0.9, at: [0, -12, 3.2], maxWidth: 26, role: "label", font: "text" }]
    : [];
  if (which === "heart") return [base, { op: "extrude", shape: "heart", w: 28, h: 26, depth: 6, at: [0, 2, 8] }, ...label];
  if (which === "star") return [base, { op: "extrude", shape: "star", w: 30, h: 30, depth: 5, at: [0, 2, 7] }, ...label];
  if (which === "moon") return [base, { op: "extrude", shape: "crescent", w: 28, h: 28, depth: 5, at: [0, 2, 7] }, ...label];
  if (which === "house") {
    return [base, { op: "box", size: [24, 18, 16], at: [0, 0, 12] }, { op: "cone", r: 16, h: 12, at: [0, 0, 24] }, { op: "box", size: [6, 2, 8], at: [0, -9, 8] }, ...label];
  }
  if (which === "tree") {
    return [base, { op: "cyl", r: 2.4, h: 10, at: [0, 0, 8] }, { op: "cone", r: 12, h: 14, at: [0, 0, 18] }, { op: "cone", r: 9, h: 12, at: [0, 0, 28] }, ...label];
  }
  if (which === "cat") return catParts();
  if (which === "dog") return dogParts();
  if (which === "car") {
    return [base, { op: "box", size: [32, 16, 8], at: [0, 0, 8] }, { op: "box", size: [16, 14, 8], at: [0, 0, 15] }, { op: "cyl", r: 4, h: 3, at: [-9, 0, 4], axis: "y" }, { op: "cyl", r: 4, h: 3, at: [9, 0, 4], axis: "y" }];
  }
  if (which === "boat") {
    return [base, { op: "box", size: [34, 12, 6], at: [0, 0, 7] }, { op: "cone", r: 8, h: 16, at: [6, 0, 16], rot: [0, 90, 0] }, { op: "cyl", r: 1, h: 16, at: [-4, 0, 16] }];
  }
  if (which === "crown") {
    return [base, { op: "tube", r: 12, inner: 9, h: 8, at: [0, 0, 10] }, { op: "cone", r: 2, h: 7, at: [0, -10, 16] }, { op: "cone", r: 2, h: 7, at: [9, -4, 16] }, { op: "cone", r: 2, h: 7, at: [-9, -4, 16] }];
  }
  if (which === "skull") {
    return [base, { op: "sphere", r: 10, at: [0, 0, 16], segments: 14 }, { op: "sphere", r: 2.2, at: [-3, -6, 18], segments: 8 }, { op: "sphere", r: 2.2, at: [3, -6, 18], segments: 8 }, { op: "box", size: [6, 3, 3], at: [0, -9, 12] }];
  }
  if (which === "ghost") return [base, { op: "sphere", r: 10, at: [0, 0, 16], segments: 14 }, { op: "cone", r: 10, h: 16, at: [0, 0, 10], rot: [180, 0, 0] }, { op: "sphere", r: 1.4, at: [-3, -6, 18], segments: 8 }, { op: "sphere", r: 1.4, at: [3, -6, 18], segments: 8 }];
  if (which === "flower") return [base, ...motifParts("flower", 0, 2, 6)];
  if (which === "vase") return [base, { op: "cone", r: 10, h: 16, at: [0, 0, 12] }, { op: "cyl", r: 5, h: 10, at: [0, 0, 22] }, { op: "cyl", r: 6.5, h: 2, at: [0, 0, 28] }];
  if (which === "rocket") {
    return [base, { op: "cyl", r: 7, h: 28, at: [0, 0, 18] }, { op: "cone", r: 7, h: 14, at: [0, 0, 38] }, { op: "box", size: [2, 12, 12], at: [0, 8, 12] }, { op: "box", size: [14, 2, 10], at: [0, 0, 12] }];
  }
  if (which === "whale") {
    return [base, { op: "sphere", r: 10, at: [-2, 0, 12], segments: 12 }, { op: "cone", r: 6, h: 14, at: [10, 0, 12], rot: [0, 90, 0] }, { op: "box", size: [8, 2, 6], at: [-4, 0, 20] }];
  }
  if (which === "mushroom") return [base, { op: "cyl", r: 4, h: 14, at: [0, 0, 10] }, { op: "sphere", r: 12, at: [0, 0, 20], segments: 14 }];
  return [base, { op: "extrude", shape: "roundrect", w: 28, h: 16, r: 3, depth: 4, at: [0, 0, 6] }, ...label];
}

function fallbackWords(prompt: string): string {
  const stop = new Set(["a", "an", "the", "for", "my", "me", "with", "on", "of", "and", "to", "please", "make", "print", "design", "want", "i", "it", "something", "thing"]);
  const words = prompt
    .replace(/[^A-Za-z0-9' ]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !stop.has(word.toLowerCase()));
  return words.slice(0, 3).join(" ").slice(0, 22);
}

function cleanName(value: string): string {
  return value
    .replace(/[.。]+$/g, "")
    .replace(/\b(please|thanks|thank you)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
