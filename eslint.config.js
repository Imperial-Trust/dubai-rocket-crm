import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import jsxA11y from "eslint-plugin-jsx-a11y";
import iconButtonLabel from "./eslint-rules/icon-button-label.js";

// The full jsx-a11y recommended set reports as warnings (existing debt); the rules below are errors.
const a11yWarnings = Object.fromEntries(Object.keys(jsxA11y.flatConfigs.recommended.rules).map((r) => [r, "warn"]));

export default tseslint.config(
  { ignores: ["dist", ".claude"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
      "jsx-a11y": jsxA11y,
      local: { rules: { "icon-button-label": iconButtonLabel } },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // Existing debt: reported as warnings so new code is nudged without blocking CI.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
      "@typescript-eslint/no-empty-object-type": "warn",
      "@typescript-eslint/no-require-imports": "warn",
      "no-useless-escape": "warn",
      "prefer-const": "warn",
      ...a11yWarnings,
      // Every button, link and control needs a name a screen reader can announce: visible text or
      // aria-label. Icon-only buttons are the usual offenders. Button and SelectTrigger are our components.
      "jsx-a11y/control-has-associated-label": [
        "error",
        {
          labelAttributes: ["aria-label", "aria-labelledby", "title"],
          controlComponents: ["Button", "SelectTrigger", "DropdownMenuTrigger"],
          ignoreElements: ["audio", "canvas", "embed", "input", "textarea", "tr", "video", "th", "td", "li", "select", "option"],
          ignoreRoles: ["grid", "listbox", "menu", "menubar", "radiogroup", "row", "tablist", "toolbar", "tree", "treegrid", "group", "list", "region", "status", "dialog", "presentation", "none", "option", "tabpanel"],
          depth: 4,
        },
      ],
      "local/icon-button-label": "error",
      "jsx-a11y/alt-text": "error",
      "jsx-a11y/anchor-has-content": "error",
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-role": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/no-redundant-roles": "error",
    },
  },
);
