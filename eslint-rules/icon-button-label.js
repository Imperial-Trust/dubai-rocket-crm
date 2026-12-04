/**
 * Flags buttons and links whose only content is icon components (for example <Phone />)
 * and that have no aria-label, aria-labelledby or title. jsx-a11y cannot see inside
 * components, so it treats any child component as a possible label and misses these.
 */
const CONTROLS = new Set(["button", "Button", "a", "Link", "NavLink", "DropdownMenuTrigger", "PopoverTrigger", "DialogTrigger", "TooltipTrigger"]);
const LABEL_ATTRS = new Set(["aria-label", "aria-labelledby", "title"]);

const nameOf = (node) => (node.name.type === "JSXIdentifier" ? node.name.name : node.name.type === "JSXMemberExpression" ? node.name.property.name : "");
const isIconElement = (child) =>
  child.type === "JSXElement" &&
  child.openingElement.selfClosing &&
  /^[A-Z]/.test(nameOf(child.openingElement)) &&
  !CONTROLS.has(nameOf(child.openingElement));
const meaningful = (children) => children.filter((c) => !(c.type === "JSXText" && c.value.trim() === ""));

export default {
  meta: {
    type: "problem",
    docs: { description: "Icon-only buttons and links need an accessible name" },
    schema: [],
    messages: { missing: "Icon-only {{name}} needs an aria-label (or visible text) so screen readers can announce it." },
  },
  create(context) {
    return {
      JSXElement(node) {
        const opening = node.openingElement;
        const name = nameOf(opening);
        if (!CONTROLS.has(name)) return;
        const attrs = opening.attributes;
        // <Button asChild aria-label="..."><a>…</a></Button>: the label is passed down to the inner element.
        const parent = node.parent && node.parent.type === "JSXElement" ? node.parent.openingElement : null;
        if (parent && CONTROLS.has(nameOf(parent)) && parent.attributes.some((a) => a.type === "JSXAttribute" && LABEL_ATTRS.has(a.name.name))) return;
        if (attrs.some((a) => a.type === "JSXSpreadAttribute")) return;
        if (attrs.some((a) => a.type === "JSXAttribute" && LABEL_ATTRS.has(a.name.name))) return;
        const kids = meaningful(node.children);
        if (kids.length === 0) return;
        // A control that wraps another control (asChild) is checked through the inner one.
        if (kids.length === 1 && kids[0].type === "JSXElement" && CONTROLS.has(nameOf(kids[0].openingElement))) return;
        if (kids.every(isIconElement)) context.report({ node: opening, messageId: "missing", data: { name } });
      },
    };
  },
};
