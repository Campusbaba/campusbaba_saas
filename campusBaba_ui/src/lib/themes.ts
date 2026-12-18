/** The eight selectable UI themes. Colours here are only for the picker swatches; the real tokens live in globals.css. */
export interface AppTheme {
  id: string;
  name: string;
  description: string;
  dark: boolean;
  /** [primary, sidebar, background] for the swatch */
  swatch: [string, string, string];
}

export const APP_THEMES: AppTheme[] = [
  { id: "indigo", name: "Indigo", description: "Calm and professional (default)", dark: false, swatch: ["#4f46e5", "#161a3a", "#f7f8fc"] },
  { id: "ocean", name: "Ocean", description: "Bright, light sidebar", dark: false, swatch: ["#0284c7", "#ffffff", "#f6f9fc"] },
  { id: "emerald", name: "Emerald", description: "Fresh green, forest sidebar", dark: false, swatch: ["#059669", "#11281f", "#f7faf9"] },
  { id: "violet", name: "Violet", description: "Modern purple, light sidebar", dark: false, swatch: ["#7c3aed", "#fdfcff", "#f8f7fc"] },
  { id: "sunset", name: "Sunset", description: "Warm orange, espresso sidebar", dark: false, swatch: ["#ea580c", "#2a1d15", "#fbf9f7"] },
  { id: "rose", name: "Rose", description: "Soft rose, light sidebar", dark: false, swatch: ["#e11d48", "#fffcfc", "#fcf8f8"] },
  { id: "midnight", name: "Midnight", description: "Dark blue, easy on the eyes", dark: true, swatch: ["#60a5fa", "#0b1020", "#111729"] },
  { id: "graphite", name: "Graphite", description: "Neutral dark with teal", dark: true, swatch: ["#2dd4bf", "#141414", "#1c1c1c"] },
];

export const THEME_IDS = APP_THEMES.map((t) => t.id);
export const DEFAULT_THEME = "indigo";
export const isDarkTheme = (id?: string) => !!APP_THEMES.find((t) => t.id === id)?.dark;
