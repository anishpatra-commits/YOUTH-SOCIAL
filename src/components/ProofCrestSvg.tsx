import React, { useId, useMemo } from 'react';
import { Award } from 'lucide-react';

interface ProofCrestSvgProps {
  svgMarkup?: string;
  title: string;
  isParentVerified?: boolean;
  className?: string;
  iconClassName?: string;
}

const SAFE_SVG_TAGS = new Set([
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'g',
  'circle',
  'ellipse',
  'rect',
  'polygon',
  'polyline',
  'path',
  'line',
]);

const REACT_TAG_NAME: Record<string, string> = {
  defs: 'defs',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  g: 'g',
  circle: 'circle',
  ellipse: 'ellipse',
  rect: 'rect',
  polygon: 'polygon',
  polyline: 'polyline',
  path: 'path',
  line: 'line',
};

const ATTR_TO_REACT_PROP: Record<string, string> = {
  id: 'id',
  gradientunits: 'gradientUnits',
  spreadmethod: 'spreadMethod',
  cx: 'cx',
  cy: 'cy',
  fx: 'fx',
  fy: 'fy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  width: 'width',
  height: 'height',
  d: 'd',
  points: 'points',
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  opacity: 'opacity',
  'fill-opacity': 'fillOpacity',
  'stroke-opacity': 'strokeOpacity',
  offset: 'offset',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  transform: 'transform',
};

function sanitizeClientAttr(attrLower: string, rawVal: string, scopePrefix: string): string | null {
  const val = rawVal.trim();
  if (!val || val.length > 1500) return null;
  const lower = val.toLowerCase();
  if (
    lower.includes('javascript:') ||
    lower.includes('vbscript:') ||
    lower.includes('data:') ||
    lower.includes('http:') ||
    lower.includes('https:')
  ) {
    return null;
  }

  if (attrLower === 'id') {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(val)) return null;
    return `${scopePrefix}_${val}`;
  }

  if (attrLower === 'fill' || attrLower === 'stroke' || attrLower === 'stop-color') {
    const urlMatch = /^url\(#([a-zA-Z][a-zA-Z0-9_-]{0,40})\)$/.exec(val);
    if (urlMatch) {
      return `url(#${scopePrefix}_${urlMatch[1]})`;
    }
    if (
      val === 'none' ||
      val === 'currentColor' ||
      /^#[0-9a-fA-F]{3,8}$/.test(val) ||
      /^[a-zA-Z]{3,20}$/.test(val) ||
      /^rgba?\(\s*[0-9.,%\s]+\)$/.test(val)
    ) {
      return val;
    }
    return null;
  }

  if (attrLower === 'd') {
    return /^[a-zA-Z0-9.,+\-\s]+$/.test(val) ? val : null;
  }
  if (attrLower === 'points') {
    return /^[0-9.,+\-\s]+$/.test(val) ? val : null;
  }
  if (attrLower === 'transform') {
    return /^(?:(?:translate|rotate|scale|skewX|skewY)\([0-9.,+\-\s]+\)\s*)+$/.test(val) ? val : null;
  }
  if (attrLower === 'gradientunits') {
    return val === 'userSpaceOnUse' || val === 'objectBoundingBox' ? val : null;
  }
  if (attrLower === 'spreadmethod') {
    return val === 'pad' || val === 'reflect' || val === 'repeat' ? val : null;
  }
  if (attrLower === 'stroke-linecap') {
    return val === 'butt' || val === 'round' || val === 'square' ? val : null;
  }
  if (attrLower === 'stroke-linejoin') {
    return val === 'miter' || val === 'round' || val === 'bevel' ? val : null;
  }
  return /^[0-9.%+\-\s,]+$/.test(val) ? val : null;
}

function renderSafeSvgElement(
  el: Element,
  key: string,
  scopePrefix: string
): React.ReactNode {
  const tagLower = el.tagName.toLowerCase();
  if (!SAFE_SVG_TAGS.has(tagLower)) return null;

  const reactTag = REACT_TAG_NAME[tagLower];
  const props: Record<string, string> = { key };

  for (const attr of Array.from(el.attributes)) {
    const attrLower = attr.name.toLowerCase();
    const reactProp = ATTR_TO_REACT_PROP[attrLower];
    if (!reactProp) continue;
    const safeVal = sanitizeClientAttr(attrLower, attr.value, scopePrefix);
    if (safeVal !== null) {
      props[reactProp] = safeVal;
    }
  }

  const children = Array.from(el.children)
    .map((child, idx) => renderSafeSvgElement(child, `${key}_${idx}`, scopePrefix))
    .filter(Boolean);

  return React.createElement(reactTag, props, children.length > 0 ? children : undefined);
}

export function ProofCrestSvg({
  svgMarkup,
  title,
  isParentVerified = false,
  className = 'w-14 h-14 rounded-[14px] border border-white/15 bg-[#070C1A] shrink-0 overflow-hidden',
  iconClassName = 'w-6 h-6',
}: ProofCrestSvgProps) {
  const rawId = useId();
  const scopePrefix = useMemo(() => `crest_${rawId.replace(/[^a-zA-Z0-9]/g, '')}`, [rawId]);

  const parsedChildren = useMemo(() => {
    if (!svgMarkup || !svgMarkup.trim().startsWith('<svg')) return null;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() !== 'svg') return null;
      if (root.querySelector('parsererror')) return null;

      const nodes = Array.from(root.children)
        .map((child, idx) => renderSafeSvgElement(child, `n_${idx}`, scopePrefix))
        .filter(Boolean);

      return nodes.length > 0 ? nodes : null;
    } catch {
      return null;
    }
  }, [svgMarkup, scopePrefix]);

  if (!parsedChildren) {
    return (
      <div
        className={`${className} flex items-center justify-center`}
        aria-label={`Milestone badge for ${title}`}
      >
        <Award
          className={`${iconClassName} ${isParentVerified ? 'text-amber-400' : 'text-sky-400'}`}
        />
      </div>
    );
  }

  return (
    <div className={className}>
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={`Custom geometric crest for ${title}`}
        className="w-full h-full block"
      >
        {parsedChildren}
      </svg>
    </div>
  );
}
