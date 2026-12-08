import type { Page } from '@playwright/test';

/** WCAG 2.x relative luminance contrast ratio for two sRGB triples (0-255). */
export function ratio(a: number[], b: number[]) {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

export type Finding = {
  text: string;
  tag: string;
  fg: string;
  bg: string;
  ratio: number;
  need: number;
  size: number;
};

/**
 * Measures the rendered foreground and effective background of every visible text
 * element on the current page. Disabled controls are exempt (WCAG 1.4.3 inactive
 * components). Large text is >= 24px, or >= 18.66px and bold.
 */
export async function auditText(page: Page) {
  const raw = await page.evaluate(() => {
    const parse = (value: string) => {
      const m = value.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1]!
        .split(/[ ,/]+/)
        .filter(Boolean)
        .map(Number);
      return { rgb: p.slice(0, 3), a: p[3] ?? 1 };
    };
    const background = (el: Element) => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0.99) return c.rgb;
      }
      return [255, 255, 255];
    };
    const out: {
      text: string;
      tag: string;
      fg: number[];
      bg: number[];
      size: number;
      weight: number;
    }[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const seen = new Set<Element>();
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      if (!el || seen.has(el) || !t.textContent?.trim()) continue;
      seen.add(el);
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (el.closest('[disabled], fieldset:disabled, option, script, style'))
        continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const fg = parse(style.color);
      if (!fg) continue;
      out.push({
        text: t.textContent.trim().slice(0, 40),
        tag: el.tagName.toLowerCase(),
        fg: fg.rgb,
        bg: background(el),
        size: parseFloat(style.fontSize),
        weight: Number(style.fontWeight),
      });
    }
    return out;
  });
  const all: Finding[] = raw.map((r) => {
    const large = r.size >= 24 || (r.size >= 18.66 && r.weight >= 700);
    return {
      text: r.text,
      tag: r.tag,
      fg: r.fg.join(','),
      bg: r.bg.join(','),
      ratio: Math.round(ratio(r.fg, r.bg) * 100) / 100,
      need: large ? 3 : 4.5,
      size: r.size,
    };
  });
  return {
    measured: all.length,
    lowest: Math.min(...all.map((f) => f.ratio)),
    findings: all.filter((f) => f.ratio < f.need),
  };
}

/** Focus ring (WCAG 2.4.11/1.4.11): outline colour against the page background. */
export async function focusRing(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)!;
    el.focus();
    const style = getComputedStyle(el);
    const m = style.outlineColor.match(/rgba?\(([^)]+)\)/)!;
    const outline = m[1]!
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number)
      .slice(0, 3);
    const bg = getComputedStyle(document.body.parentElement!).backgroundColor;
    const b = bg
      .match(/rgba?\(([^)]+)\)/)![1]!
      .split(/[ ,/]+/)
      .map(Number);
    return {
      outline,
      bg: b.slice(0, 3),
      width: parseFloat(style.outlineWidth),
    };
  }, selector);
}
