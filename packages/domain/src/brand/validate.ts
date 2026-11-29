import { ZERO_INVENTION_RULE } from '../agents/prompt';
import { BRAND_LIMITS, LANGUAGES, NETWORK_FORMATS, NETWORKS, OBJECTIVES } from './catalog';
import type { BrandKit, BrandKitIssue, IssueCode, IssuePath, NetworkId } from './types';

const WEB_ADDRESS = /^(https?):\/\/([^/?#\s@]+)([/?#]\S*)?$/i;
const DOMAIN_WITH_PORT = /^([a-z0-9-]+(?:\.[a-z0-9-]+)+|localhost)(?::(\d+))?$/i;

export function urlKey(url: string): string {
  return url
    .trim()
    .replace(
      WEB_ADDRESS,
      (_, scheme: string, authority: string, suffix?: string) =>
        scheme.toLowerCase() +
        '://' +
        authority.replace(/^[^:]+/, (host) => host.toLowerCase()) +
        (suffix ?? ''),
    );
}

function isWebAddress(value: string): boolean {
  const authority = WEB_ADDRESS.exec(value)?.[2];
  if (!authority) return false;
  const domain = DOMAIN_WITH_PORT.exec(authority);
  if (!domain) return false;
  const port = domain[2];
  return port === undefined || (Number(port) >= 1 && Number(port) <= 65535);
}

const STANDARD_HANDLE = /^[A-Za-z0-9_.]+$/;
const HANDLE_CHARACTERS: Readonly<Record<NetworkId, RegExp>> = {
  instagram: STANDARD_HANDLE,
  tiktok: STANDARD_HANDLE,
  youtube: STANDARD_HANDLE,
  linkedin: /^[A-Za-z0-9_.-]+$/,
  x: /^[A-Za-z0-9_]+$/,
};

type Report = (code: IssueCode, reason: string) => void;

function checkLength(value: string, max: number, report: Report): void {
  if (value.length > max) report('too_long', 'máximo ' + max + ' caracteres.');
}

function checkCount(count: number, max: number, report: Report): void {
  if (count > max) report('too_many', 'máximo ' + max + ' elementos.');
}

function checkDuplicate(key: string, seen: Set<string>, report: Report): void {
  if (seen.has(key)) report('duplicate', 'repetido.');
  seen.add(key);
}

function checkRule(value: string, report: Report): void {
  if (value.includes(ZERO_INVENTION_RULE)) {
    report('contains_zero_invention_rule', 'contiene la regla de cero invenciones.');
  }
}

function checkTrimmedText(value: string, max: number, report: Report): void {
  checkLength(value, max, report);
  checkRule(value, report);
}

interface ListRules {
  readonly maxItems: number;
  readonly maxLength?: number;
  readonly catalog?: {
    readonly ids: readonly string[];
    readonly code: IssueCode;
    readonly reason: string;
  };
}

const LIMITS = BRAND_LIMITS;

export function validateBrandKit(kit: BrandKit): readonly BrandKitIssue[] {
  const issues: BrandKitIssue[] = [];
  const at =
    (path: IssuePath, name: string): Report =>
    (code, reason) => {
      issues.push({ path, code, message: name + ': ' + reason });
    };

  function checkList(
    items: readonly string[],
    path: IssuePath,
    name: string,
    itemName: string,
    { maxItems, maxLength, catalog }: ListRules,
  ): void {
    const trimmed = items.map((item) => item.trim());
    checkCount(trimmed.filter(Boolean).length, maxItems, at(path, name));
    const seen = new Set<string>();
    trimmed.forEach((value, index) => {
      if (!value) return;
      const report = at([...path, index], itemName + ' ' + (index + 1));
      if (maxLength !== undefined) checkLength(value, maxLength, report);
      // FR-007 compares repeats case-insensitively. Catalog membership still requires the exact ID.
      checkDuplicate(value.toLowerCase(), seen, report);
      if (catalog && !catalog.ids.includes(value)) report(catalog.code, catalog.reason);
      checkRule(value, report);
    });
  }

  checkTrimmedText(kit.niche.trim(), LIMITS.niche, at(['niche'], 'Nicho'));
  checkTrimmedText(kit.audience.trim(), LIMITS.audience, at(['audience'], 'Audiencia'));
  checkTrimmedText(
    kit.voice.description.trim(),
    LIMITS.voiceDescription,
    at(['voice', 'description'], 'Voz y tono: descripción'),
  );
  const exampleRules = { maxItems: LIMITS.examples, maxLength: LIMITS.example };
  checkList(
    kit.voice.doExamples,
    ['voice', 'doExamples'],
    'Ejemplos «sí»',
    'Ejemplo «sí»',
    exampleRules,
  );
  checkList(
    kit.voice.dontExamples,
    ['voice', 'dontExamples'],
    'Ejemplos «no»',
    'Ejemplo «no»',
    exampleRules,
  );
  checkList(kit.pillars, ['pillars'], 'Pilares de contenido', 'Pilar', {
    maxItems: LIMITS.pillars,
    maxLength: LIMITS.pillar,
  });
  checkList(kit.ctas, ['ctas'], 'CTAs', 'CTA', { maxItems: LIMITS.ctas, maxLength: LIMITS.cta });
  checkList(kit.bannedWords, ['bannedWords'], 'Palabras prohibidas', 'Palabra prohibida', {
    maxItems: LIMITS.bannedWords,
    maxLength: LIMITS.bannedWord,
  });

  const links = kit.links.map(({ url, label }) => ({ url: url.trim(), label: label.trim() }));
  checkCount(
    links.filter(({ url, label }) => url || label).length,
    LIMITS.links,
    at(['links'], 'Links'),
  );
  const seenUrls = new Set<string>();
  links.forEach(({ url, label }, index) => {
    if (!url && !label) return;
    const name = 'Link ' + (index + 1);
    const report = at(['links', index, 'url'], name);
    checkLength(url, LIMITS.linkUrl, report);
    if (url) checkDuplicate(urlKey(url), seenUrls, report);
    if (!isWebAddress(url)) {
      report(
        'invalid_url',
        'la dirección debe empezar por http:// o https:// e incluir un dominio válido.',
      );
    }
    checkRule(url, report);
    checkTrimmedText(label, LIMITS.linkLabel, at(['links', index, 'label'], name + ', etiqueta'));
  });

  checkList(kit.languages, ['languages'], 'Idiomas', 'Idioma', {
    maxItems: LIMITS.languages,
    catalog: {
      ids: LANGUAGES.map(({ id }) => id),
      code: 'unknown_language',
      reason: 'fuera del catálogo de idiomas.',
    },
  });

  for (const { id, name, handleMax } of NETWORKS) {
    const { handle, objective, frequency, formats } = kit.networks[id];
    const path = ['networks', id];
    const trimmedHandle = handle.trim();
    const username = trimmedHandle.replace(/^@/, '');
    const reportHandle = at([...path, 'handle'], name + ': handle');
    if (
      trimmedHandle &&
      (username.length > handleMax ||
        !HANDLE_CHARACTERS[id].test(username) ||
        !/[A-Za-z0-9]/.test(username))
    ) {
      reportHandle(
        'invalid_handle',
        'usa de 1 a ' +
          handleMax +
          ' caracteres permitidos, con al menos una letra sin acento o un dígito.',
      );
    }
    checkRule(trimmedHandle, reportHandle);

    if (objective !== null) {
      const value = objective.trim();
      const report = at([...path, 'objective'], name + ': objetivo');
      if (!OBJECTIVES.some(({ id }) => id === value))
        report('unknown_objective', 'fuera del catálogo de objetivos.');
      checkRule(value, report);
    }

    const { frequencyMin, frequencyMax } = LIMITS;
    if (
      frequency !== null &&
      (!Number.isInteger(frequency) || frequency < frequencyMin || frequency > frequencyMax)
    ) {
      at([...path, 'frequency'], name + ': frecuencia')(
        'invalid_frequency',
        'debe ser un entero entre ' + frequencyMin + ' y ' + frequencyMax + '.',
      );
    }

    const ids = NETWORK_FORMATS[id];
    checkList(formats, [...path, 'formats'], name + ': formatos preferidos', name + ': formato', {
      maxItems: ids.length,
      catalog: { ids, code: 'format_not_in_network', reason: 'no está disponible en esta red.' },
    });
  }
  return issues;
}

export function bannedWordWarnings(
  kit: BrandKit,
): readonly { readonly path: IssuePath; readonly word: string }[] {
  const terms: { word: string; pattern: RegExp }[] = [];
  const seen = new Set<string>();
  for (const raw of kit.bannedWords) {
    const word = raw.trim();
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    const literal = word.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
    const boundary = '[\\p{L}\\p{N}_]';
    terms.push({
      word,
      pattern: new RegExp('(?<!' + boundary + ')' + literal + '(?!' + boundary + ')', 'iu'),
    });
  }

  const warnings: { path: IssuePath; word: string }[] = [];
  const fields = [
    { path: ['voice', 'doExamples'], items: kit.voice.doExamples },
    { path: ['pillars'], items: kit.pillars },
    { path: ['ctas'], items: kit.ctas },
  ];
  for (const { items, path } of fields) {
    items.forEach((value, index) => {
      for (const { word, pattern } of terms) {
        if (pattern.test(value)) warnings.push({ path: [...path, index], word });
      }
    });
  }
  return warnings;
}
