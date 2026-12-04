import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import tseslint from "typescript-eslint";
import rule from "../../eslint-rules/icon-button-label.js";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  // typescript-eslint's parser type differs slightly from ESLint's own; it works at runtime.
  languageOptions: { parser: tseslint.parser as never, parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("icon-button-label", rule, {
  valid: [
    { code: `<Button aria-label="Call"><Phone /></Button>` },
    { code: `<Button><Phone /> Call</Button>` },
    { code: `<button>{label}</button>` },
    { code: `<Button asChild aria-label="Call"><a href="tel:1"><Phone /></a></Button>` },
    { code: `<Button {...props}><Phone /></Button>` },
  ],
  invalid: [
    { code: `<Button onClick={f}><Phone /></Button>`, errors: [{ messageId: "missing" }] },
    { code: `<button><X className="h-3 w-3" /></button>`, errors: [{ messageId: "missing" }] },
    { code: `<a href="/x"><Mail /></a>`, errors: [{ messageId: "missing" }] },
  ],
});
