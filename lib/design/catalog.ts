export const PROCESSES = ["fdm", "resin", "laser"] as const;
export type Process = (typeof PROCESSES)[number];

export type TemplateId =
  | "gopro_mount"
  | "hook"
  | "knob"
  | "bracket"
  | "clip"
  | "enclosure"
  | "adapter"
  | "mini_figure"
  | "nameplate"
  | "coaster"
  | "sign"
  | "profile_tag"
  | "scene";

export type ContextScene =
  | "handlebar"
  | "door"
  | "coaster"
  | "knob"
  | "wall"
  | "desk"
  | "tabletop"
  | "pipes"
  | "panel"
  | "shelf";

export type TemplateMeta = {
  id: TemplateId;
  title: string;
  naturalProcess: Process;
  primaryParam: string;
  primaryLabel: string;
  context: ContextScene | null;
  defaults: Record<string, string | number>;
};

export const CATALOG: Record<TemplateId, TemplateMeta> = {
  gopro_mount: {
    id: "gopro_mount",
    title: "GoPro handlebar mount",
    naturalProcess: "fdm",
    primaryParam: "bar_diameter_mm",
    primaryLabel: "Bar diameter",
    context: "handlebar",
    defaults: { bar_diameter_mm: 31.8, plate_width_mm: 36, arm_height_mm: 18 },
  },
  hook: {
    id: "hook",
    title: "Wall hook",
    naturalProcess: "fdm",
    primaryParam: "length_mm",
    primaryLabel: "Length",
    context: "wall",
    defaults: { length_mm: 48 },
  },
  knob: {
    id: "knob",
    title: "Control knob",
    naturalProcess: "fdm",
    primaryParam: "diameter_mm",
    primaryLabel: "Diameter",
    context: "knob",
    defaults: { diameter_mm: 28, height_mm: 20, shaft_mm: 6 },
  },
  bracket: {
    id: "bracket",
    title: "Angle bracket",
    naturalProcess: "fdm",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: "wall",
    defaults: { width_mm: 40, depth_mm: 36, height_mm: 40 },
  },
  clip: {
    id: "clip",
    title: "Cable clip",
    naturalProcess: "fdm",
    primaryParam: "width_mm",
    primaryLabel: "Opening",
    context: "panel",
    defaults: { width_mm: 12 },
  },
  enclosure: {
    id: "enclosure",
    title: "Project enclosure",
    naturalProcess: "fdm",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: "desk",
    defaults: { width_mm: 80, depth_mm: 60, height_mm: 30 },
  },
  adapter: {
    id: "adapter",
    title: "Step adapter",
    naturalProcess: "fdm",
    primaryParam: "outer_mm",
    primaryLabel: "Outer diameter",
    context: "pipes",
    defaults: { outer_mm: 28, inner_mm: 16, length_mm: 30 },
  },
  mini_figure: {
    id: "mini_figure",
    title: "Tabletop miniature",
    naturalProcess: "resin",
    primaryParam: "height_mm",
    primaryLabel: "Height",
    context: "tabletop",
    defaults: { height_mm: 28 },
  },
  nameplate: {
    id: "nameplate",
    title: "Nameplate",
    naturalProcess: "laser",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: "door",
    defaults: { width_mm: 160, height_mm: 46, text: "Layerline", finish: "plain" },
  },
  coaster: {
    id: "coaster",
    title: "Coaster",
    naturalProcess: "laser",
    primaryParam: "diameter_mm",
    primaryLabel: "Diameter",
    context: "coaster",
    defaults: { diameter_mm: 95, text: "", finish: "plain" },
  },
  sign: {
    id: "sign",
    title: "Sign",
    naturalProcess: "laser",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: "door",
    defaults: { width_mm: 220, height_mm: 80, text: "Layerline", finish: "plain" },
  },
  profile_tag: {
    id: "profile_tag",
    title: "Flat profile tag",
    naturalProcess: "laser",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: "desk",
    defaults: { width_mm: 90, height_mm: 32, text: "Layerline", finish: "plain" },
  },
  scene: {
    id: "scene",
    title: "Custom design",
    naturalProcess: "fdm",
    primaryParam: "width_mm",
    primaryLabel: "Width",
    context: null,
    defaults: { width_mm: 80, scale: 1, text: "" },
  },
};

export function isTemplateId(value: string): value is TemplateId {
  return value in CATALOG;
}

export const PLATE_TEMPLATES = new Set<TemplateId>(["nameplate", "coaster", "sign", "profile_tag"]);
