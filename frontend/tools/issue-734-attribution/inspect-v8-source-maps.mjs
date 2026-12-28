#!/usr/bin/env node
/**
 * Inspect the V8 CPUProfile source coordinates against the currently served
 * Vite module/source map. This consumes existing trace files; it does not
 * launch a browser or collect another profile.
 *
 * Usage:
 *   node tools/issue-734-attribution/inspect-v8-source-maps.mjs --input /path/to/c3
 *
 * Historical limitation: c3 did not preserve the served module bytes or its
 * source map. A source-map fetch now can establish the current mapping and
 * compare sourcesContent with the checkout, but cannot alone prove that the
 * fetched module was byte-identical to the module loaded during c3.
 */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GREATEST_LOWER_BOUND,
  originalPositionFor,
  sourceContentFor,
  TraceMap,
} from '@jridgewell/trace-mapping';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(scriptDirectory, '../..');
const targetSourcePath = resolve(frontendRoot, 'src/composables/forest/useTreeLayout.ts');

function optionValue(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new TypeError(name + ' requires a value.');
  }
  return value;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sourceMappingReference(source) {
  const matches = [...source.matchAll(/[#@]\\s*sourceMappingURL=([^\\s*]+)/gu)];
  return matches.at(-1)?.[1] ?? null;
}

function decodeDataUri(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new TypeError('Source-map data URI has no comma separator.');
  const metadata = uri.slice(0, comma);
  const payload = uri.slice(comma + 1);
  return metadata.endsWith(';base64')
    ? Buffer.from(payload, 'base64').toString('utf8')
    : decodeURIComponent(payload);
}

async function loadSourceMap(reference, moduleUrl) {
  if (reference.startsWith('data:')) {
    return {
      url: null,
      map: JSON.parse(decodeDataUri(reference)),
    };
  }
  const mapUrl = new URL(reference, moduleUrl);
  const response = await fetch(mapUrl);
  if (!response.ok) {
    throw new Error('source map request failed: HTTP ' + response.status + ' ' + mapUrl.href);
  }
  return {
    url: mapUrl.href,
    map: await response.json(),
  };
}

function collectUseTreeLayoutFrames(events) {
  const frames = new Map();
  for (const event of events) {
    if (!isRecord(event) || event.name !== 'ProfileChunk') continue;
    const args = isRecord(event.args) ? event.args : {};
    const data = isRecord(args.data) ? args.data : args;
    const profile = isRecord(data.cpuProfile) ? data.cpuProfile : null;
    if (profile === null) continue;
    for (const node of asArray(profile.nodes)) {
      if (!isRecord(node) || !isRecord(node.callFrame)) continue;
      const frame = node.callFrame;
      const url = typeof frame.url === 'string' ? frame.url : '';
      if (!url.includes('/src/composables/forest/useTreeLayout.ts')) continue;
      const lineNumber = typeof frame.lineNumber === 'number' ? frame.lineNumber : null;
      const columnNumber = typeof frame.columnNumber === 'number' ? frame.columnNumber : null;
      const scriptId = typeof frame.scriptId === 'string' ? frame.scriptId : null;
      if (lineNumber === null || columnNumber === null) continue;
      const key = JSON.stringify([url, scriptId, lineNumber, columnNumber]);
      const existing = frames.get(key);
      if (existing !== undefined) {
        existing.sampledNodeDefinitions += 1;
      } else {
        frames.set(key, {
          url,
          scriptId,
          functionName: typeof frame.functionName === 'string' ? frame.functionName : '(anonymous)',
          lineNumberZeroBased: lineNumber,
          columnNumberZeroBased: columnNumber,
          sampledNodeDefinitions: 1,
        });
      }
    }
  }
  return [...frames.values()];
}

async function inspectModule(moduleUrl, frames, workspaceSource) {
  const evidence = {
    moduleUrl,
    sourceMapUrl: null,
    moduleFetchStatus: 'not-attempted',
    sourceMapStatus: 'not-attempted',
    sourceMapSources: [],
    mappedFrames: [],
    failure: null,
  };
  try {
    const moduleResponse = await fetch(moduleUrl);
    evidence.moduleFetchStatus = 'fetched';
    if (!moduleResponse.ok) {
      throw new Error('Vite module request failed: HTTP ' + moduleResponse.status);
    }
    const moduleSource = await moduleResponse.text();
    evidence.moduleSha256 = sha256(moduleSource);
    const reference = sourceMappingReference(moduleSource);
    if (reference === null) {
      evidence.sourceMapStatus = 'unavailable';
      evidence.failure = 'served module has no sourceMappingURL comment';
      return evidence;
    }

    const loaded = await loadSourceMap(reference, moduleUrl);
    evidence.sourceMapUrl = loaded.url;
    if (!isRecord(loaded.map) || loaded.map.version !== 3 ||
        !Array.isArray(loaded.map.sources) || typeof loaded.map.mappings !== 'string') {
      throw new TypeError('served source map is not a version-3 source map.');
    }
    evidence.sourceMapStatus = 'loaded';
    const traceMap = new TraceMap(loaded.map, loaded.url ?? moduleUrl);
    evidence.sourceMapSources = traceMap.sources;

    for (const frame of frames) {
      const original = originalPositionFor(traceMap, {
        line: frame.lineNumberZeroBased + 1,
        column: frame.columnNumberZeroBased,
        bias: GREATEST_LOWER_BOUND,
      });
      const mapped = {
        ...frame,
        originalSource: original.source,
        originalLine: original.line,
        originalColumn: original.column,
        originalName: original.name,
        originalLineText: null,
        sourceContentSha256: null,
        sourceContentMatchesWorkspace: null,
      };
      if (original.source !== null && original.line !== null) {
        try {
          const sourceContent = sourceContentFor(traceMap, original.source);
          if (typeof sourceContent === 'string') {
            mapped.sourceContentSha256 = sha256(sourceContent);
            mapped.originalLineText = sourceContent.split(/\\r?\\n/u)[original.line - 1] ?? null;
            if (original.source.replaceAll('\\\\', '/').includes(
              'src/composables/forest/useTreeLayout.ts',
            )) {
              mapped.sourceContentMatchesWorkspace = sourceContent === workspaceSource;
            }
          }
        } catch {
          // A map without sourcesContent remains useful for coordinate lookup.
        }
      }
      evidence.mappedFrames.push(mapped);
    }
  } catch (error) {
    evidence.failure = error instanceof Error ? error.message : String(error);
    if (evidence.sourceMapStatus === 'not-attempted') {
      evidence.sourceMapStatus = 'failed';
    }
  }
  return evidence;
}

async function main() {
  const inputValue = optionValue('--input');
  if (inputValue === null) {
    process.stderr.write(
      'Usage: node tools/issue-734-attribution/inspect-v8-source-maps.mjs --input /path/to/c3\\n',
    );
    process.exitCode = 2;
    return;
  }
  const inputRoot = resolve(inputValue);
  const workspaceSource = await readFile(targetSourcePath, 'utf8');
  const filenames = (await readdir(inputRoot))
    .filter(name => name.startsWith('tree-expand-collapse-') &&
      name.endsWith('.json') && !name.endsWith('.isolation.json'))
    .sort();
  const captures = [];

  for (const filename of filenames) {
    const tracePath = resolve(inputRoot, filename);
    const trace = JSON.parse(await readFile(tracePath, 'utf8'));
    const events = Array.isArray(trace)
      ? trace
      : isRecord(trace) && Array.isArray(trace.traceEvents)
        ? trace.traceEvents
        : [];
    const frames = collectUseTreeLayoutFrames(events);
    if (frames.length === 0) continue;

    const sidecarPath = tracePath.replace(/\\.json$/u, '.isolation.json');
    let appOrigin = null;
    try {
      const sidecar = JSON.parse(await readFile(sidecarPath, 'utf8'));
      appOrigin = isRecord(sidecar) && typeof sidecar.appOrigin === 'string'
        ? sidecar.appOrigin
        : null;
    } catch {
      // The exact module URL in a V8 frame is still sufficient when absolute.
    }

    const moduleGroups = new Map();
    for (const frame of frames) {
      let moduleUrl;
      try {
        moduleUrl = new URL(frame.url, appOrigin ?? undefined).href;
      } catch {
        continue;
      }
      const group = moduleGroups.get(moduleUrl) ?? [];
      group.push(frame);
      moduleGroups.set(moduleUrl, group);
    }

    const modules = [];
    for (const [moduleUrl, moduleFrames] of moduleGroups) {
      modules.push(await inspectModule(moduleUrl, moduleFrames, workspaceSource));
    }
    captures.push({ capture: filename, frames, modules });
  }

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    inputRoot,
    sourceFile: 'src/composables/forest/useTreeLayout.ts',
    workspaceSourceSha256: sha256(workspaceSource),
    captures,
    limitations: [
      'V8 CPUProfile CallFrame lineNumber and columnNumber are zero-based generated-script coordinates; source-map lookup converts only the line to the source-map API one-based convention.',
      'This command reads the current Vite-served module and source map. c3 did not preserve those bytes or their hashes, so this audit alone cannot prove historical identity with the module loaded during the captures.',
      'A sourcesContent match verifies the fetched map against the current checkout file, not against an unrecorded past server state.',
    ],
  };
  const outputPath = resolve(inputRoot, 'issue-744-v8-source-map-audit.json');
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\\n', 'utf8');

  const mappedCount = captures.reduce((total, capture) =>
    total + capture.modules.reduce((subtotal, module) =>
      subtotal + module.mappedFrames.filter(frame => frame.originalSource !== null).length, 0), 0);
  const matchingCount = captures.reduce((total, capture) =>
    total + capture.modules.reduce((subtotal, module) =>
      subtotal + module.mappedFrames.filter(frame => frame.sourceContentMatchesWorkspace === true).length, 0), 0);
  process.stdout.write(
    '[perf:#744:source-map] captures=' + captures.length +
    '; mapped frames=' + mappedCount +
    '; source-content matches=' + matchingCount +
    '; wrote ' + outputPath + '\\n',
  );
  for (const capture of captures) {
    for (const module of capture.modules) {
      process.stdout.write(
        '  ' + capture.capture + ': ' + module.moduleUrl +
        '; sourceMap=' + module.sourceMapStatus +
        '; ' + module.mappedFrames.length + ' frame coordinates' +
        (module.failure === null ? '' : '; ' + module.failure) + '\\n',
      );
      for (const frame of module.mappedFrames) {
        process.stdout.write(
          '    scriptId=' + String(frame.scriptId) +
          ' generated=' + frame.lineNumberZeroBased + ':' + frame.columnNumberZeroBased +
          ' → ' + String(frame.originalSource) + ':' +
          String(frame.originalLine) + ':' + String(frame.originalColumn) +
          '; workspace-source-match=' + String(frame.sourceContentMatchesWorkspace) +
          '; ' + String(frame.originalLineText ?? '') + '\\n',
        );
      }
    }
  }
}

await main().catch(error => {
  process.stderr.write(
    '[perf:#744:source-map] failed: ' +
    (error instanceof Error ? error.stack ?? error.message : String(error)) + '\\n',
  );
  process.exitCode = 1;
});
