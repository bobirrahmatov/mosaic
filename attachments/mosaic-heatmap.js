(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MosaicHeatmapModel = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var limits = Object.freeze({ rows: 5000, section: 160, capability: 240, item: 500, info: 4000, app: 80, apps: 64, legacy: 4000, id: 128 });
  var waves = Object.freeze([
    Object.freeze({ key: 'w1', label: 'Wave 1', subtitle: 'FoP (PI-22)' }),
    Object.freeze({ key: 'w2', label: 'Wave 2', subtitle: 'VP (PI-23)' }),
    Object.freeze({ key: 'w3', label: 'Wave 3+', subtitle: 'PI-24' })
  ]);
  var statuses = Object.freeze([
    Object.freeze({ code: '', label: 'Not in scope' }),
    Object.freeze({ code: 'X', label: 'Confirmed' }),
    Object.freeze({ code: 'LIVE', label: 'Live / delivered' }),
    Object.freeze({ code: 'DEP', label: 'PI22 Scope' }),
    Object.freeze({ code: '?', label: 'Parked for Day 1' }),
    Object.freeze({ code: 'P2', label: 'Parked for Day 2' })
  ]);
  var codes = new Set(statuses.map(function (status) { return status.code; }));
  var legacyFields = ['dac1', 'dac2', 'nf', 'ctss', 'tmf'];
  var dateFields = ['startDate', 'endDate'];
  var rowKeys = new Set(['id', 'l1', 'l2', 'l3', 'apps', 'info', 'w1', 'w2', 'w3'].concat(dateFields, legacyFields));

  function invalid(message) {
    var error = new Error(message);
    error.name = 'HeatmapValidationError';
    throw error;
  }

  function record(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(label + ' must be an object.');
    var prototype = Object.getPrototypeOf(value);
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) invalid(label + ' must be a plain object.');
  }

  function text(value, label, maximum, required) {
    if (value === undefined && !required) return '';
    if (typeof value !== 'string') invalid(label + ' must be text.');
    if (value.length > maximum) invalid(label + ' exceeds ' + maximum + ' characters.');
    var result = value.trim();
    if (required && !result) invalid(label + ' cannot be empty.');
    return result;
  }

  function status(value, label) {
    if (value === undefined) return '';
    if (typeof value !== 'string') invalid((label || 'Status') + ' must be text.');
    if (value.length > 16) invalid((label || 'Status') + ' is too long.');
    var normalized = value.trim();
    if (normalized === '??') normalized = '?';
    if (!codes.has(normalized)) invalid((label || 'Status') + ' contains an unsupported status code.');
    return normalized;
  }

  function appList(value, label) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) invalid(label + ' must be an array.');
    if (value.length > limits.apps) invalid(label + ' contains too many applications.');
    var result = [];
    var seen = new Set();
    value.forEach(function (item) {
      var name = text(item, label, limits.app, false);
      if (name && name !== '-' && !seen.has(name)) {
        result.push(name);
        seen.add(name);
      }
    });
    return result;
  }

  function date(value, label) {
    if (value === undefined || value === '') return '';
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(label + ' must be a date in YYYY-MM-DD format or empty.');
    var year = Number(value.slice(0, 4));
    var month = Number(value.slice(5, 7));
    var day = Number(value.slice(8, 10));
    var leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    var monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > monthDays[month - 1]) invalid(label + ' must be a real calendar date.');
    return value;
  }

  function rowDates(row, label) {
    var startDate = date(row.startDate, label + ' start date');
    var endDate = date(row.endDate, label + ' end date');
    if (startDate && endDate && endDate < startDate) invalid(label + ' end date cannot be before its start date.');
    return { startDate: startDate, endDate: endDate };
  }

  function normalizedRow(row, index) {
    var label = 'Row ' + (index + 1);
    record(row, label);
    Object.keys(row).forEach(function (key) {
      if (!rowKeys.has(key)) invalid(label + ' has an unsupported field: ' + key.slice(0, 80) + '.');
    });
    var result = {
      l1: text(row.l1, label + ' section', limits.section, true),
      l2: text(row.l2, label + ' capability', limits.capability, true),
      l3: text(row.l3, label + ' item', limits.item, true),
      apps: appList(row.apps, label + ' applications'),
      w1: status(row.w1, label + ' Wave 1'),
      w2: status(row.w2, label + ' Wave 2'),
      w3: status(row.w3, label + ' Wave 3+'),
      info: text(row.info, label + ' information', limits.info, false)
    };
    var dates = rowDates(row, label);
    dateFields.forEach(function (key) {
      // Absent schedule fields remain absent so legacy IDs and revisions stay
      // unchanged. An explicitly empty date remains a round-trippable value.
      if (row[key] !== undefined) result[key] = dates[key];
    });
    legacyFields.forEach(function (key) {
      // These fields are retained for round-tripping, but are never displayed.
      if (row[key] !== undefined) {
        if (typeof row[key] !== 'string' || row[key].length > limits.legacy) invalid(label + ' legacy field ' + key + ' is invalid.');
        result[key] = row[key];
      }
    });
    if (row.id !== undefined) {
      if (typeof row.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(row.id) || row.id.length > limits.id) invalid(label + ' has an invalid ID.');
      result.id = row.id;
    }
    return result;
  }

  function hash(value, seed) {
    var output = seed >>> 0;
    for (var index = 0; index < value.length; index += 1) {
      output ^= value.charCodeAt(index);
      output = Math.imul(output, 16777619) >>> 0;
    }
    return output.toString(16).padStart(8, '0');
  }

  function normalizeDocument(raw) {
    var rows;
    if (Array.isArray(raw)) rows = raw;
    else {
      record(raw, 'Heatmap');
      if (raw.schemaVersion !== 1) invalid('Unsupported heatmap schema version.');
      Object.keys(raw).forEach(function (key) {
        if (key !== 'schemaVersion' && key !== 'rows' && key !== '_comment') invalid('Unsupported heatmap document field: ' + key.slice(0, 80) + '.');
      });
      // JSON template guidance is import-only; it must not affect row IDs or saved data.
      if (raw._comment !== undefined) text(raw._comment, 'Heatmap comment', limits.info, false);
      rows = raw.rows;
    }
    if (!Array.isArray(rows)) invalid('Heatmap rows must be an array.');
    if (rows.length > limits.rows) invalid('Heatmap exceeds ' + limits.rows + ' rows.');
    var normalized = rows.map(normalizedRow);
    var used = new Set();
    normalized.forEach(function (row) {
      if (!row.id) return;
      if (used.has(row.id)) invalid('Heatmap contains duplicate row IDs.');
      used.add(row.id);
    });
    normalized.forEach(function (row) {
      if (row.id) return;
      var input = JSON.stringify(row);
      var base = 'l3-' + hash(input, 2166136261) + hash(input, 2246822507);
      var id = base;
      var suffix = 1;
      // Identical legacy rows remain separate, and explicit IDs always win.
      while (used.has(id)) { suffix += 1; id = base + '-' + suffix; }
      row.id = id;
      used.add(id);
    });
    return { schemaVersion: 1, rows: normalized };
  }

  function aggregate(values) {
    if (!Array.isArray(values)) invalid('Wave values must be an array.');
    if (values.length > limits.rows) invalid('Wave exceeds the row limit.');
    if (!values.length) return '';
    var normalized = values.map(function (value) { return status(value, 'Wave'); });
    if (normalized.every(function (value) { return value === 'LIVE'; })) return 'LIVE';
    if (normalized.indexOf('LIVE') !== -1) return 'MIXED';
    if (normalized.every(function (value) { return value === 'X'; })) return 'ALL';
    if (normalized.indexOf('X') !== -1 || normalized.indexOf('DEP') !== -1) return 'PARTIAL';
    if (normalized.indexOf('?') !== -1) return 'QUERY';
    if (normalized.indexOf('P2') !== -1) return 'QUERY2';
    return '';
  }

  function groups(rows) {
    if (!Array.isArray(rows) || rows.length > limits.rows) invalid('Heatmap rows must be a bounded array.');
    var output = [];
    var byKey = new Map();
    rows.forEach(function (row) {
      // Accept draft rows with temporarily empty item names. Save validation is
      // deliberately separate so typing does not interrupt the editor.
      record(row, 'Heatmap row');
      if (typeof row.l1 !== 'string' || typeof row.l2 !== 'string') invalid('Each row needs a section and capability.');
      var key = JSON.stringify([row.l1, row.l2]);
      var group = byKey.get(key);
      if (!group) {
        group = { key: key, l1: row.l1, l2: row.l2, rows: [], apps: [], l3Count: 0, waves: {} };
        byKey.set(key, group);
        output.push(group);
      }
      group.rows.push(row);
    });
    output.forEach(function (group) {
      var seen = new Set();
      group.rows.forEach(function (row) {
        appList(row.apps, 'Applications').forEach(function (app) {
          if (!seen.has(app)) { seen.add(app); group.apps.push(app); }
        });
      });
      group.l3Count = group.rows.length;
      waves.forEach(function (wave) {
        group.waves[wave.key] = aggregate(group.rows.map(function (row) { return row[wave.key]; }));
      });
    });
    return output;
  }

  function filterGroups(input, filters) {
    if (!Array.isArray(input)) invalid('Heatmap groups must be an array.');
    filters = filters || {};
    var section = text(filters.section, 'Section filter', limits.section, false).toLowerCase();
    var app = text(filters.app, 'Application filter', limits.app, false);
    var query = text(filters.query, 'Search filter', limits.capability, false).toLowerCase();
    return input.filter(function (group) {
      return (!section || group.l1.toLowerCase() === section) &&
        (!app || group.apps.indexOf(app) !== -1) &&
        (!query || group.l2.toLowerCase().indexOf(query) !== -1);
    });
  }

  function summarize(input) {
    if (!Array.isArray(input)) invalid('Heatmap groups must be an array.');
    var result = { confirmed: 0, live: 0, partial: 0, parked: 0, parked2: 0, total: input.length };
    input.forEach(function (group) {
      var values = waves.map(function (wave) { return group.waves[wave.key]; });
      // The reference's explicit precedence is Live → Confirmed → Partial →
      // Day 1 → Day 2, despite the order of its summary-card table.
      if (values.indexOf('LIVE') !== -1 || values.indexOf('MIXED') !== -1) result.live += 1;
      else if (values.indexOf('ALL') !== -1 && !values.some(function (value) { return ['PARTIAL', 'QUERY', 'QUERY2'].indexOf(value) !== -1; })) result.confirmed += 1;
      else if (values.indexOf('ALL') !== -1 || values.indexOf('PARTIAL') !== -1) result.partial += 1;
      else if (values.indexOf('QUERY') !== -1) result.parked += 1;
      else if (values.indexOf('QUERY2') !== -1) result.parked2 += 1;
    });
    return result;
  }

  function schedule(input) {
    if (!Array.isArray(input) || input.length > limits.rows) invalid('Schedule rows or groups must be a bounded array.');
    var result = { bars: [], partial: [], unscheduled: [], range: null, total: 0 };
    var rows = [];
    var groupedInput = input.length > 0 && input[0] && Object.prototype.hasOwnProperty.call(input[0], 'rows');
    input.forEach(function (entry) {
      record(entry, 'Schedule entry');
      if (groupedInput) {
        if (!Array.isArray(entry.rows) || Object.prototype.hasOwnProperty.call(entry, 'l3')) invalid('Schedule input must contain either rows or capability groups.');
        if (rows.length + entry.rows.length > limits.rows) invalid('Schedule exceeds ' + limits.rows + ' rows.');
        entry.rows.forEach(function (row) { rows.push(row); });
      } else {
        if (Object.prototype.hasOwnProperty.call(entry, 'rows')) invalid('Schedule input must contain either rows or capability groups.');
        rows.push(entry);
      }
    });
    rows.forEach(function (row, index) {
      var label = 'Schedule row ' + (index + 1);
      record(row, label);
      if (typeof row.l1 !== 'string' || typeof row.l2 !== 'string') invalid(label + ' needs a section and capability.');
      var dates = rowDates(row, label);
      var entry = {
        row: row, id: row.id, key: JSON.stringify([row.l1, row.l2]),
        l1: row.l1, l2: row.l2, startDate: dates.startDate, endDate: dates.endDate
      };
      if (dates.startDate && dates.endDate) {
        // ISO dates are interpreted at UTC midnight; DST changes cannot add or
        // remove hours, and parsing avoids Date.UTC's special case for 00–99.
        entry.startDay = Date.parse(dates.startDate + 'T00:00:00Z') / 86400000;
        entry.endDay = Date.parse(dates.endDate + 'T00:00:00Z') / 86400000;
        entry.durationDays = entry.endDay - entry.startDay + 1;
        result.bars.push(entry);
        if (!result.range) {
          result.range = { startDate: entry.startDate, endDate: entry.endDate, startDay: entry.startDay, endDay: entry.endDay, days: entry.durationDays };
        } else {
          if (entry.startDay < result.range.startDay) { result.range.startDay = entry.startDay; result.range.startDate = entry.startDate; }
          if (entry.endDay > result.range.endDay) { result.range.endDay = entry.endDay; result.range.endDate = entry.endDate; }
          result.range.days = result.range.endDay - result.range.startDay + 1;
        }
      } else if (dates.startDate || dates.endDate) result.partial.push(entry);
      else result.unscheduled.push(entry);
    });
    result.total = rows.length;
    return result;
  }

  function csvRows(source) {
    if (typeof source !== 'string' || source.length > 10 * 1024 * 1024) invalid('CSV must be text no larger than 10 MiB.');
    source = source.replace(/^\uFEFF/, '');
    var records = [];
    var cells = [];
    var value = '';
    var quoted = false;
    var closed = false;
    var fieldStarted = false;
    function cell() {
      cells.push(value);
      if (cells.length > rowKeys.size) invalid('CSV contains too many columns.');
      value = ''; closed = false; fieldStarted = false;
    }
    function line() {
      cell();
      if (cells.some(function (item) { return item.trim() !== ''; })) records.push(cells);
      if (records.length > limits.rows + 1) invalid('CSV contains too many rows.');
      cells = [];
    }
    for (var index = 0; index < source.length; index += 1) {
      var character = source.charAt(index);
      if (quoted) {
        if (character === '"') {
          if (source.charAt(index + 1) === '"') { value += '"'; index += 1; }
          else { quoted = false; closed = true; }
        } else value += character;
      } else if (character === ',' || character === '\n' || character === '\r') {
        if (character === ',') cell();
        else {
          line();
          if (character === '\r' && source.charAt(index + 1) === '\n') index += 1;
        }
      } else if (closed) invalid('CSV has unexpected text after a closing quote.');
      else if (character === '"') {
        if (fieldStarted) invalid('CSV has a quote inside an unquoted field.');
        quoted = true; fieldStarted = true;
      } else { value += character; fieldStarted = true; }
    }
    if (quoted) invalid('CSV has an unclosed quoted field.');
    if (fieldStarted || closed || value || cells.length) line();
    return records;
  }

  function importCsv(source) {
    var records = csvRows(source);
    if (!records.length) invalid('CSV must include column headings.');
    var aliases = {
      'l1 section': 'l1', 'l2 capability area': 'l2', 'l3 item': 'l3',
      'apps involved': 'apps', 'wave 1 fop (pi-22)': 'w1',
      'wave 2 vp (pi-23)': 'w2', 'wave 3+ (pi-24)': 'w3',
      'tooltip info': 'info', 'startdate': 'startDate', 'enddate': 'endDate',
      'start date': 'startDate', 'end date': 'endDate'
    };
    var seen = new Set();
    var headers = records.shift().map(function (header) {
      var lower = header.trim().toLowerCase();
      var key = Object.prototype.hasOwnProperty.call(aliases, lower) ? aliases[lower] : lower;
      if (!rowKeys.has(key)) invalid('CSV has an unsupported column: ' + header.slice(0, 80) + '.');
      if (seen.has(key)) invalid('CSV contains duplicate column headings.');
      seen.add(key);
      return key;
    });
    ['l1', 'l2', 'l3'].forEach(function (key) {
      if (!seen.has(key)) invalid('CSV is missing the ' + key + ' column.');
    });
    var rows = records.map(function (cells, index) {
      if (cells.length !== headers.length) invalid('CSV row ' + (index + 2) + ' does not match the column headings.');
      var row = {};
      headers.forEach(function (key, column) {
        // Applications are a comma-separated list inside one CSV cell.
        if (key === 'apps') row[key] = cells[column].split(',');
        else if (key !== 'id' || cells[column] !== '') row[key] = cells[column];
      });
      return row;
    });
    return normalizeDocument(rows);
  }

  return Object.freeze({ normalizeDocument: normalizeDocument, aggregate: aggregate, groups: groups, filterGroups: filterGroups, summarize: summarize, schedule: schedule, importCsv: importCsv, statuses: statuses, waves: waves, limits: limits });
}));

;
/* Mosaic heatmap persistence. The attachment is canonical; a native content
 * property serializes cooperating editors because binary updates have no CAS.
 * https://developer.atlassian.com/server/confluence/rest/v930/api-group-content-property/
 * https://developer.atlassian.com/server/confluence/rest/v930/api-group-attachments/
 * Never expire a dispatched commit: its HTTP request can still finish later. */
(function (root) {
  'use strict';
  var FILE = 'mosaic-heatmap.json', LOCK = 'mosaic-heatmap-write-v1';
  var MAX_BYTES = 2 * 1024 * 1024, REQUEST_MS = 15000, LEASE_MS = 60000;

  function fault(message, code, status) {
    var error = new Error(message);
    error.code = code;
    if (status) error.status = status;
    return error;
  }
  function cancelled(signal) {
    if (signal?.aborted) throw fault('The request was cancelled.', 'ABORTED');
  }
  function ordered(value) {
    if (Array.isArray(value)) return value.map(ordered);
    if (value && typeof value === 'object') {
      var result = {};
      Object.keys(value).sort().forEach(function (key) {
        Object.defineProperty(result, key, {value: ordered(value[key]), enumerable: true});
      });
      return result;
    }
    return value;
  }
  function serialize(value) { return JSON.stringify(ordered(value)); }
  function revision(value, code) {
    if (value === null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        typeof value.attachmentId !== 'string' || !/^[1-9]\d{0,19}$/.test(value.attachmentId) ||
        !Number.isSafeInteger(value.version) || value.version < 1 ||
        typeof value.hash !== 'string' || !/^[a-f0-9]{64}$/.test(value.hash)) {
      throw fault('The heatmap revision is invalid. Reload before saving.', code || 'INVALID_INPUT');
    }
    return {attachmentId: value.attachmentId, version: value.version, hash: value.hash};
  }
  function sameRevision(a, b) {
    return a === null || b === null ? a === b :
      a.attachmentId === b.attachmentId && a.version === b.version && a.hash === b.hash;
  }
  function uncertain() {
    return fault('Confluence has not confirmed the previous save. Keep this draft unchanged and retry Save to check it.', 'SAVE_UNCERTAIN');
  }
  function definitiveRefusal(error) {
    // Timeout/rate-limit responses may come from an intermediary after dispatch.
    // Only explicit request, permission, scope and conflict refusals clear a write.
    return [400, 401, 403, 404, 405, 409, 413, 415, 422].includes(error.status);
  }

  function create(config, dependencies) {
    config = config || {};
    var env = dependencies || {}, context = config.contextPath || '/confluence';
    var pageId = String(config.attachmentPageId || '3981001251'), space = config.spaceKey || 'mosaic';
    if (!/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(context) ||
        !/^[1-9]\d{0,19}$/.test(pageId) || space !== 'mosaic') {
      throw fault('Configure the Mosaic attachment page and context path.', 'CONFIGURATION');
    }
    var origin = (env.location || root.location)?.origin;
    if (!origin || !/^https?:\/\//.test(origin)) throw fault('Open the heatmap on its Confluence site.', 'CONFIGURATION');
    var fetcher = env.fetch || root.fetch?.bind(root), Crypto = env.crypto || root.crypto;
    var Form = env.FormData || root.FormData, BlobType = env.Blob || root.Blob;
    var Controller = env.AbortController || root.AbortController, Encoder = env.TextEncoder || root.TextEncoder;
    var setTimer = env.setTimeout || root.setTimeout.bind(root), clearTimer = env.clearTimeout || root.clearTimeout.bind(root);
    var now = env.now || Date.now, base = context + '/rest/api/content/' + pageId, property = base + '/property/' + LOCK, busy = false;
    if (!fetcher || !Controller || !Crypto?.subtle || !Encoder) throw fault('This browser cannot load the shared heatmap.', 'UNAVAILABLE');

    function normalize(value, code) {
      var model = env.model || root.MosaicHeatmapModel;
      if (!model && typeof module !== 'undefined' && module.exports) model = require('./heatmap-model.js');
      if (!model || typeof model.normalizeDocument !== 'function') throw fault('The heatmap model did not initialize. Refresh this page.', 'UNAVAILABLE');
      try { return model.normalizeDocument(value); }
      catch (error) { throw fault(error.message || 'The heatmap data is invalid.', code); }
    }
    async function fingerprint(serialized) {
      var bytes = new Encoder().encode(serialized);
      if (bytes.length > MAX_BYTES) throw fault('The heatmap exceeds the 2 MiB data limit.', 'INVALID_INPUT');
      var digest = await Crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    function token() {
      return Array.from(Crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }

    async function request(path, options) {
      options = options || {};
      cancelled(options.signal);
      var controller = new Controller(), dispatched = false, timer, abort;
      var timeout = new Promise(function (_, reject) {
        timer = setTimer(function () {
          controller.abort();
          reject(fault('Confluence did not respond in time. Try again.', 'TIMEOUT'));
        }, REQUEST_MS);
        abort = function () { controller.abort(); reject(fault('The request was cancelled.', 'ABORTED')); };
        options.signal?.addEventListener('abort', abort, {once: true});
      });
      try {
        return await Promise.race([timeout, (async function () {
          dispatched = true;
          options.onDispatch?.();
          var response = await fetcher(path, {
            method: options.method || 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal: controller.signal,
            headers: Object.assign({Accept: 'application/json'}, options.form ? {'X-Atlassian-Token': 'nocheck'} : options.body ? {'Content-Type': 'application/json'} : {}),
            body: options.form || (options.body && JSON.stringify(options.body))
          });
          if (response.url && new URL(response.url, origin).origin !== origin) throw fault('Confluence returned an unexpected location.', 'INVALID_RESPONSE');
          if (response.status === 404 && options.missing) return null;
          if (!response.ok) {
            var message = response.status === 401 || response.status === 403 ? 'Confluence did not allow this heatmap request. Your native page permissions apply.' :
              response.status === 409 ? 'The heatmap changed during this request. Reload before saving.' : 'Confluence could not complete the heatmap request.';
            throw fault(message, 'HTTP_ERROR', response.status);
          }
          var raw = await response.text();
          if (raw.length > MAX_BYTES || new Encoder().encode(raw).length > MAX_BYTES) throw fault('The heatmap response is too large.', 'INVALID_RESPONSE');
          try { return JSON.parse(raw); }
          catch (_) { throw fault('Confluence returned unreadable heatmap data.', 'INVALID_RESPONSE'); }
        })()]);
      } catch (error) {
        if (!error.code) error = fault(options.signal?.aborted ? 'The request was cancelled.' : 'Confluence could not be reached. Try again.', options.signal?.aborted ? 'ABORTED' : 'NETWORK_ERROR');
        error.dispatched = dispatched;
        throw error;
      } finally {
        clearTimer(timer);
        options.signal?.removeEventListener('abort', abort);
      }
    }
    async function verify(signal) {
      var page = await request(base + '?expand=space', {signal: signal});
      if (String(page?.id) !== pageId || page.type !== 'page' || page.status !== 'current' || page.space?.key !== space) {
        throw fault('The configured attachment page is outside Mosaic.', 'INVALID_SCOPE');
      }
    }
    async function access(options) {
      // Only the authenticated DC username identifies an editor. Display names,
      // email, user keys and host DOM metadata are not authorization evidence.
      // The reference integration also uses the SOEID@cedt.com username form.
      // This UI/save-path guard supplements native permissions; it cannot
      // restrict direct REST or attachment uploads outside this application.
      var user = await request(context + '/rest/api/user/current', {signal: options?.signal});
      if (!user || Array.isArray(user) || user.type !== 'known' || typeof user.username !== 'string' || !user.username) {
        return {canEdit: false, reason: 'unverified'};
      }
      var allowed = ['BR47149', 'JC85391', 'BR47149@CEDT.COM', 'JC85391@CEDT.COM'].includes(user.username.toUpperCase());
      return {canEdit: allowed, reason: allowed ? 'allowed' : 'restricted'};
    }
    async function requireEditor(signal) {
      var result;
      try { result = await access({signal: signal}); }
      catch (error) {
        if (error.code === 'ABORTED') throw error;
        throw fault('Your editing access could not be verified. Reload to check your signed-in account; your draft has not been saved.', 'EDITOR_ACCESS_UNAVAILABLE');
      }
      if (!result.canEdit) throw fault('Heatmap editing is available only to BR47149 and JC85391. Your draft has not been saved.', 'EDITOR_FORBIDDEN');
    }
    async function attachment(signal) {
      var response = await request(base + '/child/attachment?' + new URLSearchParams({filename: FILE, expand: 'container,version', limit: 2}), {signal: signal});
      if (!Array.isArray(response?.results) || response.results.length > 1 || response._links?.next) throw fault('The heatmap attachment could not be uniquely identified.', 'INVALID_RESPONSE');
      if (!response.results.length) return null;
      var item = response.results[0];
      if (!item || !/^[1-9]\d{0,19}$/.test(String(item.id)) || item.type !== 'attachment' || item.status !== 'current' ||
          item.title !== FILE || String(item.container?.id) !== pageId || !Number.isSafeInteger(item.version?.number) || item.version.number < 1) {
        throw fault('Confluence returned an unexpected heatmap attachment.', 'INVALID_RESPONSE');
      }
      return {id: String(item.id), version: item.version.number};
    }
    async function snapshot(signal) {
      var file = await attachment(signal);
      if (!file) return {document: {schemaVersion: 1, rows: []}, revision: null};
      var value = await request(context + '/download/attachments/' + pageId + '/' + FILE + '?' + new URLSearchParams({version: file.version, api: 'v2'}), {signal: signal});
      var document = normalize(value, 'INVALID_CATALOG'), hash = await fingerprint(serialize(document));
      cancelled(signal);
      return {document: document, revision: {attachmentId: file.id, version: file.version, hash: hash}};
    }
    async function load(options) {
      var signal = options?.signal;
      await verify(signal);
      return snapshot(signal);
    }

    function lockRecord(record) {
      var value = record?.value;
      if (record?.key !== LOCK || !Number.isSafeInteger(record.version?.number) || record.version.number < 1 ||
          value?.schema !== 1 || !['idle', 'preparing', 'committing'].includes(value.phase)) throw fault('The heatmap write coordinator has an unsupported format.', 'INVALID_LOCK');
      if (value.phase !== 'idle' && (typeof value.owner !== 'string' || !/^[a-f0-9]{32}$/.test(value.owner) ||
          typeof value.hash !== 'string' || !/^[a-f0-9]{64}$/.test(value.hash) || !Number.isSafeInteger(value.expiresAt) ||
          (value.phase === 'preparing' ? value.expiresAt < 1 : value.expiresAt !== 0))) throw fault('The heatmap write coordinator is invalid.', 'INVALID_LOCK');
      if (value.phase === 'committing') revision(value.baseRevision, 'INVALID_LOCK');
      return record;
    }
    async function readLock(signal) {
      var record = await request(property + '?expand=version', {signal: signal, missing: true});
      return record ? lockRecord(record) : null;
    }
    async function writeLock(previous, value, signal) {
      var version = previous ? previous.version.number + 1 : 1;
      if (!Number.isSafeInteger(version)) throw fault('The heatmap write coordinator reached its version limit.', 'INVALID_LOCK');
      var payload = {key: LOCK, value: value};
      if (previous) {
        payload.version = {number: version};
        if (previous.id != null) payload.id = previous.id;
      }
      var result = await request(previous ? property : base + '/property', {method: previous ? 'PUT' : 'POST', body: payload, signal: signal});
      lockRecord(result);
      if (result.version.number !== version || serialize(result.value) !== serialize(value)) throw fault('Confluence returned a different heatmap write revision.', 'INVALID_LOCK');
      return result;
    }
    async function release(lock) {
      try { await writeLock(lock, {schema: 1, phase: 'idle'}); }
      catch (_) { /* A later save reconciles a committed value or expired preparation. */ }
    }
    async function abandonUndispatched(owner) {
      // Fences a delayed property PUT only while this invocation can prove that
      // it never dispatched a binary upload. A binary already sent is not fenced.
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          var observed = await readLock();
          if (!observed || observed.value.phase === 'idle' || observed.value.owner !== owner) return true;
          await writeLock(observed, {schema: 1, phase: 'idle'});
          return true;
        } catch (error) { if (error.status !== 409) return false; }
      }
      return false;
    }
    function confirmed(snapshotValue, commit) {
      var actual = snapshotValue.revision, baseRevision = commit.baseRevision;
      return actual && actual.hash === commit.hash && (baseRevision ?
        actual.attachmentId === baseRevision.attachmentId && actual.version === baseRevision.version + 1 : actual.version === 1);
    }
    async function acquire(hash, signal) {
      for (var attempt = 0; attempt < 4; attempt++) {
        cancelled(signal);
        var previous = await readLock(signal);
        if (previous?.value.phase === 'committing') {
          var recovered = await snapshot(signal);
          if (!confirmed(recovered, previous.value)) throw uncertain();
          try { await writeLock(previous, {schema: 1, phase: 'idle'}, signal); }
          catch (error) { if (error.status === 409) continue; throw error; }
          if (hash === recovered.revision.hash) return {recovered: recovered};
          continue;
        }
        if (previous?.value.phase === 'preparing' && previous.value.expiresAt > now()) throw fault('Another editor is saving the heatmap. Try again in a moment.', 'WRITE_BUSY');
        var value = {schema: 1, phase: 'preparing', owner: token(), hash: hash, expiresAt: now() + LEASE_MS};
        try { return {lock: await writeLock(previous, value, signal)}; }
        catch (error) {
          if (error.status === 409) continue;
          if (!previous && error.status === 400 && await readLock(signal)) continue;
          throw error;
        }
      }
      throw fault('The heatmap is busy. Try again in a moment.', 'WRITE_BUSY');
    }
    async function upload(serialized, current, signal, onDispatch) {
      var form = new Form();
      form.append('file', new BlobType([serialized], {type: 'application/json'}), FILE);
      form.append('minorEdit', 'true');
      form.append('comment', 'Mosaic project heatmap');
      return request(base + '/child/attachment' + (current ? '/' + current.attachmentId + '/data' : '') + '?expand=container,version', {method: 'POST', form: form, signal: signal, onDispatch: onDispatch});
    }
    async function save(document, baseRevision, options) {
      if (busy) throw fault('A heatmap save is already in progress.', 'WRITE_BUSY');
      busy = true;
      var signal = options?.signal, lease = null, committing = false, binaryDispatched = false;
      try {
        cancelled(signal);
        if (!Form || !BlobType || !Crypto?.getRandomValues) throw fault('This browser cannot save the shared heatmap.', 'UNAVAILABLE');
        var expected = revision(baseRevision), normalized = normalize(document, 'INVALID_INPUT');
        var serialized = serialize(normalized), hash = await fingerprint(serialized);
        cancelled(signal);
        // Never reuse an earlier positive UI check, including on save retries.
        // Denied or unverifiable accounts must not even acquire the coordinator.
        await requireEditor(signal);
        await verify(signal);
        var acquired = await acquire(hash, signal);
        if (acquired.recovered) return acquired.recovered;
        lease = acquired.lock;
        var current = await snapshot(signal);
        if (!sameRevision(current.revision, expected)) throw fault('Another editor changed the heatmap. Your draft is still here; export it or reload the latest version before saving.', 'CONFLICT');
        if (current.revision?.hash === hash) { await release(lease); lease = null; return current; }
        if (current.revision?.version === Number.MAX_SAFE_INTEGER) throw fault('The heatmap reached its native version limit.', 'INVALID_RESPONSE');
        cancelled(signal);
        if (lease.value.expiresAt <= now()) throw fault('The heatmap save took too long. Retry Save.', 'WRITE_BUSY');
        var commit = {schema: 1, phase: 'committing', owner: lease.value.owner, hash: hash, expiresAt: 0, baseRevision: expected};
        committing = true;
        try { lease = await writeLock(lease, commit, signal); }
        catch (error) {
          if (definitiveRefusal(error)) { committing = false; throw error; }
          var observed;
          try { observed = await readLock(); } catch (_) { throw error; }
          if (observed?.value.phase !== 'committing' || serialize(observed.value) !== serialize(commit)) throw error;
          lease = observed;
          cancelled(signal);
        }
        try { await upload(serialized, current.revision, signal, function () { binaryDispatched = true; }); }
        catch (error) {
          if (!error.dispatched) throw error;
          if (definitiveRefusal(error)) { committing = false; throw error; }
          throw uncertain();
        }
        var result = await snapshot(signal);
        if (!confirmed(result, commit)) throw uncertain();
        await release(lease);
        lease = null;
        return result;
      } catch (error) {
        if (committing && !binaryDispatched && lease && await abandonUndispatched(lease.value.owner)) { committing = false; lease = null; }
        if (committing && error.code !== 'SAVE_UNCERTAIN') throw uncertain();
        throw error;
      } finally {
        if (lease && !committing) await release(lease);
        busy = false;
      }
    }
    return Object.freeze({load: load, save: save, access: access});
  }
  var api = Object.freeze({create: create});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MosaicHeatmapStore = api;
})(typeof window !== 'undefined' ? window : globalThis);

;
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./heatmap-model.js'));
  else root.MosaicHeatmapAutosave = factory(root.MosaicHeatmapModel);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (model) {
  'use strict';

  function fault(message, code) {
    var error = new Error(message);
    error.code = code;
    return error;
  }
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.keys(value).forEach(function (key) { freeze(value[key]); });
      Object.freeze(value);
    }
    return value;
  }
  function documentValue(value) {
    if (!model || typeof model.normalizeDocument !== 'function') throw fault('The heatmap model did not initialize. Refresh this page.', 'UNAVAILABLE');
    try { return freeze(model.normalizeDocument(value)); }
    catch (error) { throw fault(error.message || 'The heatmap data is invalid.', 'INVALID_INPUT'); }
  }
  function revisionValue(value) {
    if (value === null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        typeof value.attachmentId !== 'string' || !/^[1-9]\d{0,19}$/.test(value.attachmentId) ||
        !Number.isSafeInteger(value.version) || value.version < 1 ||
        typeof value.hash !== 'string' || !/^[a-f0-9]{64}$/.test(value.hash)) {
      throw fault('The heatmap revision is invalid. Reload before editing.', 'INVALID_INPUT');
    }
    return Object.freeze({attachmentId: value.attachmentId, version: value.version, hash: value.hash});
  }
  function stateValue(value) {
    if (!value || typeof value !== 'object') throw fault('Load the heatmap before editing.', 'INVALID_INPUT');
    return {document: documentValue(value.document), revision: revisionValue(value.revision)};
  }
  function errorValue(error) {
    var value = {
      code: typeof error?.code === 'string' ? error.code.slice(0, 100) : 'SAVE_ERROR',
      message: typeof error?.message === 'string' && error.message ? error.message.slice(0, 1000) : 'Confluence could not save this heatmap. Your changes are still here.'
    };
    if (Number.isInteger(error?.status)) value.status = error.status;
    return Object.freeze(value);
  }

  function create(options) {
    options = options || {};
    if (!options.store || typeof options.store.save !== 'function') throw fault('A heatmap store is required.', 'CONFIGURATION');
    if (options.onChange !== undefined && typeof options.onChange !== 'function') throw fault('The heatmap change listener must be a function.', 'CONFIGURATION');
    var initial = stateValue(options.initial), store = options.store, listener = options.onChange;
    var draft = initial.document, confirmed = initial.document, revision = initial.revision;
    var draftText = JSON.stringify(draft), confirmedText = draftText;
    var phase = 'idle', error = null, inFlight = null, uncertainAttempt = null;
    var alive = true, generation = 0, currentSnapshot;

    function snapshot() {
      return Object.freeze({
        document: draft, confirmedDocument: confirmed, revision: revision,
        phase: phase, error: error, dirty: draftText !== confirmedText,
        pending: Boolean(inFlight || uncertainAttempt || draftText !== confirmedText)
      });
    }
    function notify() {
      currentSnapshot = snapshot();
      if (listener && alive) {
        // An observer cannot turn a confirmed native save into a failed write.
        try { listener(currentSnapshot); } catch (_) { /* The owning UI handles its own rendering errors. */ }
      }
    }
    function active() {
      if (!alive) throw fault('This heatmap editor has closed.', 'DESTROYED');
    }
    function isCurrent(attempt) {
      return alive && generation === attempt.generation && inFlight === attempt;
    }
    function begin(document, text, baseRevision, recovery) {
      var attempt = {document: document, text: text, revision: baseRevision, recovery: recovery, generation: generation};
      inFlight = attempt;
      phase = recovery ? 'uncertain' : 'saving';
      error = null;
      // Start after the state notification. Re-entrant submits can queue a new
      // draft, and immediate route teardown can prevent an undispatched write.
      Promise.resolve().then(function () {
        if (!isCurrent(attempt)) return;
        return store.save(attempt.document, attempt.revision);
      }).then(function (saved) {
        if (!isCurrent(attempt)) return;
        var result;
        try {
          result = stateValue(saved);
          if (!result.revision || JSON.stringify(result.document) !== attempt.text) throw Error('Different saved document');
        } catch (_) {
          throw fault('Confluence did not confirm the expected heatmap data. Keep this draft unchanged and retry to check the save.', 'SAVE_UNCERTAIN');
        }
        confirmed = result.document;
        confirmedText = attempt.text;
        revision = result.revision;
        inFlight = null;
        uncertainAttempt = null;
        phase = 'idle';
        error = null;
        // Never replace draft with the older response. A later completed field
        // edit stays intact and is sent only against this confirmed revision.
        if (draftText !== confirmedText) begin(draft, draftText, revision, false);
        else notify();
      }).catch(function (failure) {
        if (!isCurrent(attempt)) return;
        inFlight = null;
        error = errorValue(failure);
        if (error.code === 'CONFLICT') {
          phase = 'conflict';
          uncertainAttempt = null;
        } else if (error.code === 'SAVE_UNCERTAIN' || attempt.recovery) {
          phase = 'uncertain';
          uncertainAttempt = attempt;
        } else {
          phase = 'error';
          uncertainAttempt = null;
        }
        notify();
      });
      notify();
    }
    function submit(document) {
      active();
      if (phase === 'uncertain' || inFlight?.recovery) throw fault('Check the previous save before making more changes.', 'SAVE_UNCERTAIN');
      var next = documentValue(document), nextText = JSON.stringify(next);
      if (nextText === draftText) return currentSnapshot;
      draft = next;
      draftText = nextText;
      if (phase === 'idle' && draftText !== confirmedText) begin(draft, draftText, revision, false);
      else notify();
      return currentSnapshot;
    }
    function retry() {
      active();
      if (inFlight) throw fault('A heatmap save is already in progress.', 'WRITE_BUSY');
      if (phase === 'conflict') throw fault('Export your draft or reload the latest heatmap before editing again.', 'CONFLICT');
      if (phase === 'uncertain') {
        begin(uncertainAttempt.document, uncertainAttempt.text, uncertainAttempt.revision, true);
      } else {
        phase = 'idle';
        error = null;
        if (draftText !== confirmedText) begin(draft, draftText, revision, false);
        else notify();
      }
      return currentSnapshot;
    }
    function reload(value) {
      active();
      if (inFlight || phase === 'uncertain') throw fault('Finish checking the current save before reloading.', phase === 'uncertain' || inFlight?.recovery ? 'SAVE_UNCERTAIN' : 'WRITE_BUSY');
      var loaded = stateValue(value);
      generation += 1;
      draft = confirmed = loaded.document;
      draftText = confirmedText = JSON.stringify(draft);
      revision = loaded.revision;
      uncertainAttempt = null;
      phase = 'idle';
      error = null;
      notify();
      return currentSnapshot;
    }
    function destroy() {
      alive = false;
      generation += 1;
      // A native request already sent may still commit. Do not start a later
      // queued write or claim its result after the owning page has gone away.
    }
    currentSnapshot = snapshot();
    return Object.freeze({submit: submit, retry: retry, reload: reload, destroy: destroy, get snapshot() { return currentSnapshot; }});
  }

  return Object.freeze({create: create});
}));

;
/* Mosaic heatmap alternate views. Dates remain authored data; no inferred schedule. */
(function (window) {
  'use strict';
  if (window.MosaicHeatmapViews) return;
  const instances = new WeakMap();
  let detailSequence = 0;
  const tones = {'': 'none', X: 'confirmed', LIVE: 'live', DEP: 'mixed', '?': 'parked', P2: 'parked2'};
  const DAY = 86400000;
  function mount(target, options) {
    options = options || {};
    if (!target || target.nodeType !== 1) throw Error('A heatmap view container is required.');
    const mode = options.mode, canEdit = options.canEdit === true;
    if (!['gantt', 'swimlanes'].includes(mode)) throw Error('Choose a supported heatmap view.');
    const model = options.model || window.MosaicHeatmapModel;
    if (!model?.waves || !model?.statuses || mode === 'gantt' && typeof model.schedule !== 'function') throw Error('The heatmap view model is unavailable.');
    if (canEdit && mode === 'swimlanes' && !window.MosaicPopover?.mount) throw Error('Heatmap status choices are unavailable.');
    instances.get(target)?.destroy();
    const document = target.ownerDocument, choices = [], events = [], actions = [], statusTriggers = new Map();
    let groups = options.groups || [], disabled = !!options.disabled, alive = true, epoch = 0, zoom = 1;
    let wrap, timeline, minus, plus, fit, zoomLabel, observer, detail, labelWidth = 250, basePlot = 700;
    const root = document.createElement('section'); root.className = 'mhv-root mhv-' + mode; root.setAttribute('aria-label', mode === 'gantt' ? 'Delivery timeline' : 'Delivery swimlanes'); target.append(root);
    const el = (parent, tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; parent.append(node); return node; };
    function listen(node, type, fn) { node.addEventListener(type, fn); events.push(() => node.removeEventListener(type, fn)); }
    function button(parent, label, title, action, callback) {
      const node = el(parent, 'button', 'mhv-button', label); node.type = 'button'; if (title) node.setAttribute('aria-label', title); if (action) node.dataset.action = action;
      const current = epoch; listen(node, 'click', () => { if (alive && epoch === current && !node.disabled) callback(); }); return node;
    }
    function edit(parent, row, label, className) {
      if (!canEdit) return null;
      const node = button(parent, label, label + ': ' + (row.l3 || 'Untitled item'), 'edit-dates', () => { if (!disabled) options.onEdit?.(row.id); });
      node.classList.add(className || 'mhv-edit'); node.dataset.rowId = row.id; node.disabled = disabled || typeof options.onEdit !== 'function'; actions.push(node); return node;
    }
    function closeDetail(restore = true) {
      if (!detail) return;
      const previous = detail; detail = null;
      previous.removeFocusGuard(); previous.layer.remove();
      previous.inert.forEach(([node, value]) => { if (value === null) node.removeAttribute('inert'); else node.setAttribute('inert', value); });
      document.body.style.overflow = previous.overflow;
      if (restore && previous.trigger?.isConnected) previous.trigger.focus({preventScroll: true});
    }
    function showDetail(row) {
      if (!alive || canEdit || detail || document.querySelector('.mh-dialog-layer')) return;
      const trigger = document.activeElement, layer = el(document.body, 'div', 'mh-dialog-layer mhv-detail-layer'); layer.dataset.mosaicOwned = '';
      const panel = el(layer, 'section', 'mh-dialog mhv-detail'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.tabIndex = -1;
      const title = el(panel, 'h2', '', 'Item details'); title.id = 'mhv-detail-' + (++detailSequence); panel.setAttribute('aria-labelledby', title.id);
      const list = el(panel, 'dl', 'mhv-detail-fields');
      const values = [['L3 item', row.l3 || 'Untitled item'], ['Section', row.l1], ['Capability', row.l2], ['Applications', row.apps?.join(', ') || 'None assigned'], ['Notes', row.info || 'No notes'], ['Delivery dates', dates(row) || 'Not scheduled']];
      model.waves.forEach(wave => values.push([wave.label + ' · ' + wave.subtitle, model.statuses.find(status => status.code === row[wave.key])?.label || 'Not in scope']));
      values.forEach(([label, value]) => { el(list, 'dt', '', label); el(list, 'dd', '', value || '—'); });
      const controls = el(panel, 'div', 'mh-dialog-actions'), close = el(controls, 'button', 'mh-button', 'Close'); close.type = 'button';
      const inert = [], overflow = document.body.style.overflow;
      Array.from(document.body.children).forEach(node => { if (node !== layer && !['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName)) { inert.push([node, node.getAttribute('inert')]); node.setAttribute('inert', ''); } });
      const focusGuard = event => { if (detail && !panel.contains(event.target)) close.focus({preventScroll: true}); };
      document.addEventListener('focusin', focusGuard);
      detail = {layer, trigger, inert, overflow, removeFocusGuard: () => document.removeEventListener('focusin', focusGuard)}; document.body.style.overflow = 'hidden';
      close.addEventListener('click', () => closeDetail());
      layer.addEventListener('click', event => { if (event.target === layer) closeDetail(); });
      layer.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeDetail(); } else if (event.key === 'Tab') { event.preventDefault(); close.focus(); } });
      close.focus({preventScroll: true});
    }
    function dates(row) {
      if (row.startDate && row.endDate) return row.startDate + ' → ' + row.endDate;
      if (row.startDate) return 'Starts ' + row.startDate + ' · end date needed';
      if (row.endDate) return 'Ends ' + row.endDate + ' · start date needed';
      return '';
    }
    function apps(parent, row) { if (!row.apps?.length) return; const tags = el(parent, 'div', 'mhv-apps'); tags.title = row.apps.join(', '); row.apps.forEach(app => el(tags, 'span', 'mhv-app', app)); }
    function dayLabel(day, long) { const date = new Date(day * DAY); return new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', ...(long ? {year: 'numeric'} : {}), timeZone: 'UTC'}).format(date); }
    function sections() {
      const result = new Map(); groups.forEach(group => { if (!result.has(group.l1)) result.set(group.l1, []); result.get(group.l1).push(group); }); return result;
    }
    function clear() {
      closeDetail(false); epoch++; choices.splice(0).forEach(choice => choice.destroy()); events.splice(0).forEach(remove => remove()); actions.length = 0; statusTriggers.clear(); root.replaceChildren(); wrap = timeline = minus = plus = fit = zoomLabel = null;
    }
    function empty(title, detail) { const message = el(root, 'div', 'mhv-empty'); el(message, 'strong', '', title); el(message, 'p', '', detail); }
    function geometry() {
      if (!alive || !wrap || !timeline) return;
      const available = wrap.clientWidth || target.clientWidth || 950;
      labelWidth = available < 620 ? 190 : 250; basePlot = Math.max(420, available - labelWidth);
      timeline.style.setProperty('--mhv-label-width', labelWidth + 'px'); timeline.style.width = Math.round(labelWidth + basePlot * zoom) + 'px';
      zoomLabel.textContent = Math.round(zoom * 100) + '%'; zoomLabel.value = zoomLabel.textContent;
      minus.disabled = zoom <= 1; plus.disabled = zoom >= 3; fit.setAttribute('aria-pressed', String(zoom === 1));
    }
    function setZoom(next) {
      if (!wrap) return;
      const previousPlot = basePlot * zoom, center = Math.max(0, wrap.scrollLeft + wrap.clientWidth / 2 - labelWidth) / previousPlot;
      zoom = Math.max(1, Math.min(3, next)); geometry(); wrap.scrollLeft = Math.max(0, labelWidth + center * basePlot * zoom - wrap.clientWidth / 2);
    }
    function pending(items, partial) {
      if (!items.length) return;
      const block = el(root, 'section', 'mhv-pending'); const heading = el(block, 'div', 'mhv-pending-heading');
      el(heading, 'h3', '', partial ? (canEdit ? 'Complete the date range' : 'Incomplete date ranges') : (canEdit ? 'Ready to schedule' : 'Unscheduled items'));
      el(heading, 'span', 'mhv-count', String(items.length));
      el(block, 'p', 'mhv-hint', canEdit ? (partial ? 'Add the missing date to include these items on the timeline.' : 'These items have no dates yet. Add a start and end date when the plan is known.') : (partial ? 'These items need a complete date range before they appear on the timeline.' : 'These items do not have delivery dates yet.'));
      const list = el(block, 'ul', 'mhv-pending-list');
      items.forEach(item => { const row = item.row; const li = el(list, 'li', 'mhv-pending-row'); li.dataset.rowId = row.id; const copy = el(li, 'div', 'mhv-pending-copy'); el(copy, 'strong', '', row.l3 || 'Untitled item'); el(copy, 'span', 'mhv-caption', item.l1 + ' · ' + item.l2); if (partial) el(copy, 'span', 'mhv-date', dates(row)); edit(li, row, partial ? 'Complete dates' : 'Add dates'); });
    }
    function gantt() {
      const schedule = model.schedule(groups), header = el(root, 'header', 'mhv-view-heading'), copy = el(header, 'div');
      el(copy, 'h2', '', 'Delivery timeline');
      el(copy, 'p', 'mhv-hint', schedule.bars.length + ' scheduled · ' + (schedule.partial.length + schedule.unscheduled.length) + ' awaiting dates');
      if (!schedule.total) { empty('No items in this view', 'Clear or adjust the filters to see your delivery timeline.'); return; }
      if (schedule.bars.length && schedule.range) {
        const controls = el(header, 'div', 'mhv-zoom-controls'); controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', 'Timeline zoom');
        minus = button(controls, '−', 'Zoom out timeline', 'zoom-out', () => setZoom(zoom - .25));
        zoomLabel = el(controls, 'output', 'mhv-zoom', '100%'); zoomLabel.setAttribute('aria-label', 'Timeline zoom level');
        plus = button(controls, '+', 'Zoom in timeline', 'zoom-in', () => setZoom(zoom + .25));
        fit = button(controls, 'Fit', 'Fit timeline', 'fit', () => { zoom = 1; geometry(); wrap.scrollLeft = 0; });
        const description = el(root, 'p', 'mhv-chart-caption', dayLabel(schedule.range.startDay, true) + ' – ' + dayLabel(schedule.range.endDay, true) + (canEdit ? ' · Select an item to edit its dates.' : ' · Authored delivery dates.'));
        description.dataset.scheduleRange = '';
        wrap = el(root, 'div', 'mhv-timeline-wrap'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'Scheduled delivery items. Scroll horizontally or use left and right arrow keys. Plus and minus zoom; zero fits.');
        timeline = el(wrap, 'div', 'mhv-timeline');
        const axis = el(timeline, 'div', 'mhv-axis-row'); el(axis, 'div', 'mhv-row-label mhv-axis-label', 'L3 item'); const scale = el(axis, 'div', 'mhv-axis');
        const range = schedule.range, totalDays = Math.max(1, range.days), intervals = Math.min(6, Math.max(1, totalDays - 1));
        const ticks = new Set();
        for (let i = 0; i <= intervals; i++) ticks.add(range.startDay + Math.round((totalDays - 1) * i / intervals));
        // The axis, grid and bars share inclusive-day boundaries: the final
        // date starts one day before the right edge, where that date ends.
        const tickPositions = [...ticks].map(day => ({day, percent: (day - range.startDay) / totalDays * 100}));
        timeline.style.setProperty('--mhv-grid-lines', tickPositions.map(tick => 'linear-gradient(90deg,transparent calc(' + tick.percent + '% - .5px),var(--mo-line) calc(' + tick.percent + '% - .5px),var(--mo-line) calc(' + tick.percent + '% + .5px),transparent calc(' + tick.percent + '% + .5px))').join(','));
        tickPositions.forEach((point, index, list) => { const tick = el(scale, 'span', 'mhv-tick', dayLabel(point.day, totalDays > 300)); tick.style.left = point.percent + '%'; tick.dataset.day = String(point.day); tick.dataset.edge = index === 0 ? 'first' : index === list.length - 1 ? 'last' : 'middle'; });
        const bars = new Map(schedule.bars.map(bar => [bar.id, bar]));
        sections().forEach((items, section) => {
          const dated = items.filter(group => group.rows.some(row => bars.has(row.id))); if (!dated.length) return;
          const sectionRow = el(timeline, 'div', 'mhv-gantt-section'); el(sectionRow, 'strong', '', section);
          dated.forEach(group => {
            const groupTitle = el(timeline, 'div', 'mhv-gantt-capability'); el(groupTitle, 'span', '', group.l2);
            group.rows.forEach(row => {
              const item = bars.get(row.id); if (!item) return;
              const line = el(timeline, 'div', 'mhv-gantt-row'); line.dataset.rowId = row.id;
              const label = el(line, 'div', 'mhv-row-label');
              if (canEdit) { const labelButton = edit(label, row, row.l3 || 'Untitled item', 'mhv-item-link'); labelButton.setAttribute('aria-label', 'Edit dates for ' + (row.l3 || 'Untitled item')); labelButton.dataset.action = 'edit-item'; }
              else el(label, 'span', 'mhv-item-label', row.l3 || 'Untitled item');
              el(label, 'span', 'mhv-row-dates', dayLabel(item.startDay, false) + ' – ' + dayLabel(item.endDay, false));
              const lane = el(line, 'div', 'mhv-gantt-lane');
              const bar = canEdit ? edit(lane, row, '', 'mhv-bar') : el(lane, 'div', 'mhv-bar mhv-bar-readonly'); bar.dataset.rowId = row.id; el(bar, 'span', 'mhv-bar-caption', String(item.durationDays) + (item.durationDays === 1 ? ' day' : ' days'));
              bar.dataset.startDate = item.startDate; bar.dataset.endDate = item.endDate; if (canEdit) bar.dataset.action = 'edit-schedule'; else bar.setAttribute('role', 'img');
              bar.style.left = ((item.startDay - range.startDay) / totalDays * 100) + '%'; bar.style.width = (item.durationDays / totalDays * 100) + '%';
              const accessible = (row.l3 || 'Untitled item') + ': ' + dayLabel(item.startDay, true) + ' to ' + dayLabel(item.endDay, true) + ', ' + item.durationDays + (item.durationDays === 1 ? ' day' : ' days') + (canEdit ? '. Edit dates' : ''); bar.setAttribute('aria-label', accessible); bar.title = accessible;
            });
          });
        });
        listen(wrap, 'keydown', event => { if (event.target !== wrap || event.altKey || event.ctrlKey || event.metaKey) return; if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(zoom + .25); } else if (event.key === '-') { event.preventDefault(); setZoom(zoom - .25); } else if (event.key === '0') { event.preventDefault(); fit.click(); } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); wrap.scrollLeft += event.key === 'ArrowLeft' ? -120 : 120; } });
        geometry();
      } else empty(canEdit ? 'Your timeline starts with dates' : 'No scheduled items yet', canEdit ? 'Add a start and end date to an L3 item. Only items with a complete date range appear as timeline bars.' : 'Only items with a complete date range appear as timeline bars.');
      pending(schedule.partial, true); pending(schedule.unscheduled, false);
    }
    function statusChoice(parent, row, wave) {
      const cell = el(parent, 'div', 'mhv-wave'), label = el(cell, 'span', 'mhv-wave-label', wave.label); label.title = wave.subtitle;
      const host = el(cell, 'div', 'mhv-status mh-tone-' + (tones[row[wave.key]] || 'none')), current = epoch, key = row.id + '\u0000' + wave.key;
      if (!canEdit) {
        const status = model.statuses.find(status => status.code === row[wave.key]);
        const badge = el(host, 'span', 'mhv-status-value', status?.label || 'Not in scope'); badge.title = (row.l3 || 'Untitled item') + ' · ' + wave.label + ': ' + badge.textContent; return;
      }
      const choice = window.MosaicPopover.mount(host, {label: (row.l3 || 'Untitled item') + ' · ' + wave.label, value: row[wave.key], options: model.statuses.map(status => ({value: status.code, label: status.label})), onChange(value) {
        if (!alive || current !== epoch || !canEdit || disabled) return;
        host.className = 'mhv-status mh-tone-' + (tones[value] || 'none'); options.onStatus?.(row.id, wave.key, value);
        if (alive && !disabled) statusTriggers.get(key)?.focus({preventScroll: true});
      }});
      choice.setDisabled(disabled || typeof options.onStatus !== 'function'); choice.trigger.dataset.rowId = row.id; choice.trigger.dataset.wave = wave.key; statusTriggers.set(key, choice.trigger); choices.push(choice);
    }
    function swimlanes() {
      const total = groups.reduce((sum, group) => sum + group.rows.length, 0), header = el(root, 'header', 'mhv-view-heading'), copy = el(header, 'div');
      el(copy, 'h2', '', 'Delivery by section'); el(copy, 'p', 'mhv-hint', canEdit ? 'Update wave statuses directly, or open an item to edit its detail.' : 'Delivery status and item details across each section.');
      el(header, 'span', 'mhv-count mhv-total', total + (total === 1 ? ' item' : ' items'));
      if (!total) { empty('No items in this view', 'Clear or adjust the filters to see your delivery swimlanes.'); return; }
      sections().forEach((items, section) => {
        const lane = el(root, 'section', 'mhv-swimlane'), heading = el(lane, 'header', 'mhv-swimlane-label');
        el(heading, 'h3', '', section); const count = items.reduce((sum, group) => sum + group.rows.length, 0); el(heading, 'p', '', items.length + (items.length === 1 ? ' capability' : ' capabilities') + ' · ' + count + (count === 1 ? ' item' : ' items'));
        const body = el(lane, 'div', 'mhv-swimlane-body');
        items.forEach(group => {
          const capability = el(body, 'section', 'mhv-capability'), title = el(capability, 'header', 'mhv-capability-heading'); el(title, 'h4', '', group.l2); el(title, 'span', 'mhv-count', String(group.rows.length));
          const cards = el(capability, 'div', 'mhv-cards');
          group.rows.forEach(row => {
            const card = el(cards, 'article', 'mhv-card'); card.dataset.rowId = row.id;
            const cardTop = el(card, 'header', 'mhv-card-top'); const name = el(cardTop, 'h5', '', row.l3 || 'Untitled item'); name.title = name.textContent;
            if (canEdit) { const editButton = edit(cardTop, row, 'Edit'); editButton.dataset.action = 'edit-item'; }
            else { const detailButton = button(cardTop, 'Details', 'View details: ' + name.textContent, 'view-details', () => showDetail(row)); detailButton.classList.add('mhv-details'); detailButton.dataset.rowId = row.id; }
            apps(card, row); if (row.info) el(card, 'p', 'mhv-note', row.info).title = row.info;
            const period = dates(row); if (period) el(card, 'p', 'mhv-card-dates', period).title = period;
            const waves = el(card, 'div', 'mhv-waves'); model.waves.forEach(wave => statusChoice(waves, row, wave));
          });
        });
      });
    }
    function applyDisabled() { actions.forEach(node => { node.disabled = disabled || typeof options.onEdit !== 'function'; }); choices.forEach(choice => choice.setDisabled(disabled || typeof options.onStatus !== 'function')); root.setAttribute('aria-disabled', String(canEdit && disabled)); }
    function render() {
      const oldScroll = wrap?.scrollLeft || 0, focus = document.activeElement, focusId = root.contains(focus) ? focus.dataset.rowId : '', focusWave = focusId ? focus.dataset.wave : '', focusAction = focusId ? focus.dataset.action : '';
      clear(); if (mode === 'gantt') gantt(); else swimlanes(); applyDisabled(); if (wrap) wrap.scrollLeft = oldScroll;
      if (focusId && !disabled) {
        if (focusWave) statusTriggers.get(focusId + '\u0000' + focusWave)?.focus({preventScroll: true});
        else actions.find(node => node.dataset.rowId === focusId && node.dataset.action === focusAction)?.focus({preventScroll: true});
      }
    }
    const handle = {update(next) { if (!alive) return; next = next || {}; if (Object.prototype.hasOwnProperty.call(next, 'disabled')) disabled = !!next.disabled; if (Object.prototype.hasOwnProperty.call(next, 'groups')) { groups = next.groups || []; render(); } else applyDisabled(); }, destroy() { if (!alive) return; alive = false; clear(); observer?.disconnect(); window.removeEventListener('resize', geometry); root.remove(); if (instances.get(target) === handle) instances.delete(target); }};
    instances.set(target, handle);
    try { render(); if (window.ResizeObserver) { observer = new window.ResizeObserver(geometry); observer.observe(target); } window.addEventListener('resize', geometry); }
    catch (error) { handle.destroy(); throw error; }
    return handle;
  }
  window.MosaicHeatmapViews = Object.freeze({mount: mount});
})(window);

;
/* Mosaic delivery workspace: inline edits, shared autosave and three views. */
(function (window) {
  'use strict';
  if (window.MosaicHeatmap) return;
  const instances = new WeakMap(); let sequence = 0;
  const tones = {'':'none',X:'confirmed',ALL:'confirmed',LIVE:'live',DEP:'mixed',MIXED:'mixed',PARTIAL:'partial','?':'parked',QUERY:'parked',P2:'parked2',QUERY2:'parked2'};
  const labels = {'':'Not in scope',ALL:'All confirmed',LIVE:'Live',MIXED:'Mixed',PARTIAL:'Partial',QUERY:'Parked · Day 1',QUERY2:'Parked · Day 2'};
  const metrics = [['confirmed','Confirmed in scope','confirmed'],['live','Live / delivered','live'],['partial','Partial / mixed','partial'],['parked','Parked · Day 1','parked'],['parked2','Parked · Day 2','parked2'],['total','L2 capability areas','none']];
  const metricIcons = {
    confirmed: 'M20 6 9 17l-5-5',
    live: 'M4 7l4-4h8l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 0h16M12 3v4M9 13l2 2 4-4',
    partial: 'M12 3v9h9M21 12a9 9 0 1 1-9-9',
    parked: 'M9 8v8M15 8v8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    parked2: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    total: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  function mount(target, options) {
    options = options || {}; instances.get(target)?.destroy();
    const document = target.ownerDocument, model = window.MosaicHeatmapModel;
    if (!model || !window.MosaicPopover || !window.MosaicHeatmapStore || !window.MosaicHeatmapAutosave || !window.MosaicHeatmapViews) throw Error('The delivery workspace did not initialize. Refresh this page to try again.');
    const store = options.store || window.MosaicHeatmapStore.create(options.config || {}), uid = 'mh-' + (++sequence);
    const removers = [], rowChoices = [], filterChoices = [], expanded = new Set(), groupViews = new Map(), rowViews = new Map();
    let alive = true, loaded = false, canEdit = false, accessReason = 'unverified', addArea, auto, state, controller, operation = 0, modal, activeEdit, chart, view = 'heatmap';
    let draft = {schemaVersion:1,rows:[]}, filters = {section:'',app:'',query:''}, readyResolve, accessChecking = false;
    const unfinished = [];
    const ready = new Promise(resolve => { readyResolve = resolve; });
    const settle = status => { if (readyResolve) { readyResolve({status}); readyResolve = null; } };
    const locked = () => !loaded || !canEdit || ['conflict','uncertain'].includes(state?.phase);
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const add = (parent, tag, cls, text) => { const n = el(tag,cls,text); parent.append(n); return n; };
    const listen = (node,type,fn,capture=false) => { node.addEventListener(type,fn,capture); removers.push(() => node.removeEventListener(type,fn,capture)); };
    const button = (parent,label,action,primary) => { const n=add(parent,'button','mh-button'+(primary?' mh-primary':''),label); n.type='button'; if(action)n.dataset.action=action; return n; };
    function capabilityChevron(){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      Object.entries({class:'mh-chevron',viewBox:'0 0 20 20',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}).forEach(([name,value])=>svg.setAttribute(name,value));
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M7 4l6 6-6 6');svg.append(path);return svg;
    }
    const root=add(target,'section','mh-root'); root.setAttribute('aria-label','Mosaic delivery heatmap');
    const heading=add(root,'header','mh-heading'); add(heading,'p','mo-eyebrow','Mosaic projects'); add(heading,'h1','','Delivery heatmap');
    add(heading,'p','mh-subtitle','Token Capable GC Booking Office');
    add(heading,'p','mh-intro','One shared plan. Explore capability scope, delivery dates and progress across every wave.');
    const statusLine=add(heading,'p','mh-save-status','Loading shared heatmap…'); statusLine.setAttribute('role','status');
    const feedback=add(root,'div','mh-feedback'); feedback.hidden=true; const feedbackText=add(feedback,'p'), feedbackActions=add(feedback,'div','mh-feedback-actions');
    const workspace=add(root,'div','mh-workspace'); workspace.hidden=true;
    const summary=add(workspace,'dl','mh-summary'); summary.setAttribute('aria-label','Filtered L2 summary');
    metrics.forEach(([key,label,tone])=>{
      const box=add(summary,'div','mh-metric mh-tone-'+tone);
      add(box,'dt','',label);
      const value=add(box,'dd');add(value,'span','mh-metric-value','0').dataset.metric=key;
      const icon=add(value,'span','mh-metric-icon');icon.setAttribute('aria-hidden','true');
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round',focusable:'false'}).forEach(([name,value])=>svg.setAttribute(name,value));
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',metricIcons[key]);svg.append(path);icon.append(svg);
    });
    const viewBar=add(workspace,'div','mh-view-bar'), tabs=add(viewBar,'div','mh-tabs'); tabs.setAttribute('role','tablist'); tabs.setAttribute('aria-label','Delivery views');
    const tabButtons = new Map();
    [['heatmap','Heatmap'],['gantt','Gantt'],['swimlanes','Swimlanes']].forEach(([key,label])=>{const b=button(tabs,label);b.className='mh-tab';b.id=uid+'-tab-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls',uid+'-view');b.addEventListener('click',()=>switchView(key));b.addEventListener('keydown',event=>{const keys=[...tabButtons.keys()],at=keys.indexOf(key);let next;if(event.key==='ArrowRight')next=keys[(at+1)%3];if(event.key==='ArrowLeft')next=keys[(at+2)%3];if(event.key==='Home')next=keys[0];if(event.key==='End')next=keys[2];if(next){event.preventDefault();switchView(next);tabButtons.get(view).focus();}});tabButtons.set(key,b);});
    const topActions=add(viewBar,'div','mh-actions');
    const toolbar=add(workspace,'div','mh-toolbar'), filterBar=add(toolbar,'div','mh-filters');
    const sectionHost=add(filterBar,'div','mh-filter'),appHost=add(filterBar,'div','mh-filter'),searchWrap=add(filterBar,'div','mh-search');
    const queryLabel=add(searchWrap,'label','mo-sr','Search L2 capabilities');queryLabel.htmlFor=uid+'-query';
    const query=add(searchWrap,'input');query.id=queryLabel.htmlFor;query.type='search';query.placeholder='Search capabilities';query.maxLength=200;
    button(filterBar,'Reset','reset'); const allButton=button(toolbar,'Expand all','expand');
    const secondary=add(workspace,'div','mh-secondary'),count=add(secondary,'p','mh-count');count.setAttribute('role','status');
    const secondaryActions=add(secondary,'div','mh-secondary-actions'),exportButton=button(secondaryActions,'Export JSON','export');
    const legend=add(workspace,'details','mh-legend');add(legend,'summary','','Status guide');const legendItems=add(legend,'div','mh-legend-items');
    [['ALL','All L3 items confirmed'],['LIVE','Live / delivered'],['PARTIAL','Some L3 items in scope'],['MIXED','PI22 scope / mixed'],['QUERY','Parked for Day 1'],['QUERY2','Parked for Day 2'],['','Not in scope']].forEach(([code,label])=>{const item=add(legendItems,'span','mh-legend-item');add(item,'i','mh-swatch mh-tone-'+tones[code]).setAttribute('aria-hidden','true');add(item,'span','',label);});
    add(legend,'p','mh-legend-note','Totals count each L2 area once: live, confirmed, partial, Day 1, then Day 2. A blank status means not in scope.');
    const viewPanel=add(workspace,'div','mh-view-panel');viewPanel.id=uid+'-view';viewPanel.setAttribute('role','tabpanel');
    const tableArea=add(viewPanel,'div','mh-table-area'),empty=add(tableArea,'div','mh-empty');
    const scroll=add(tableArea,'div','mh-table-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Capability heatmap. Scroll horizontally to compare delivery waves.');
    const table=add(scroll,'table','mh-table');add(table,'caption','mo-sr','Capability scope, L3 items and delivery-wave statuses.');
    function tableStructure(table){const cols=add(table,'colgroup');['section','capability','apps','count','wave','wave','wave'].forEach(name=>add(cols,'col','mh-col-'+name));const head=add(table,'thead'),row=add(head,'tr');['L1 section','L2 capability / L3 item','Apps involved','L3 items'].forEach((label,i)=>{const cell=add(row,'th','',label);cell.rowSpan=2;cell.scope='col';cell.id=uid+'-column-'+i;});const programme=add(row,'th','mh-programme','tGC programme');programme.colSpan=3;programme.scope='colgroup';const waves=add(head,'tr');model.waves.forEach(wave=>{const cell=add(waves,'th');cell.scope='col';add(cell,'span','',wave.label);add(cell,'small','',wave.subtitle);cell.id=uid+'-column-'+wave.key;});}
    tableStructure(table);const tbody=add(table,'tbody'),chartHost=add(viewPanel,'div','mh-chart-host');chartHost.hidden=true;
    const tableHint=add(workspace,'p','mh-table-hint');
    function setFeedback(message,error,actions){feedback.hidden=!message;feedbackText.textContent=message||'';feedback.setAttribute('role',error?'alert':'status');feedback.classList.toggle('mh-error',!!error);feedbackActions.replaceChildren();(actions||[]).forEach(([label,action])=>button(feedbackActions,label,action));}
    function inlineDirty(){return !!activeEdit&&activeEdit.input.value!==activeEdit.original;}
    function modalDirty(){return !!modal&&modal.values.some(([input,value])=>input.value!==value);}
    function keepUnfinished(){
      if(inlineDirty())unfinished.push({itemId:activeEdit.id,field:activeEdit.key,original:activeEdit.original,value:activeEdit.input.value});
      if(modalDirty())unfinished.push({dialog:modal.panel.querySelector('h2').textContent,fields:modal.values.map(([input,original])=>({label:input.labels?.[0]?.textContent||input.id,original,value:input.value}))});
    }
    function onSaveState(snapshot){if(!alive)return;state=snapshot;draft=snapshot.document;const revoked=['EDITOR_FORBIDDEN','EDITOR_ACCESS_UNAVAILABLE'].includes(snapshot.error?.code);
      if(revoked){keepUnfinished();canEdit=false;accessReason=snapshot.error.code==='EDITOR_FORBIDDEN'?'restricted':'unverified';activeEdit=null;closeModal();renderView();}
      updateControls();
      if(snapshot.error){
        const actions=revoked?[['Export my changes','export'],['Check editing access','recheck-access']]:snapshot.phase==='conflict'?[['Export my changes','export'],['Reload shared version','reload']]:[[snapshot.phase==='uncertain'?'Check save':'Retry saving','retry-save'],['Export my changes','export']];
        if(revoked&&snapshot.phase!=='uncertain')actions.push(['Reload shared version','reload']);
        if(unfinished.length)actions.push(['Export unfinished text','export-unfinished']);
        const message=(snapshot.error.message||'Your change could not be saved.')+(revoked?' This view is now read only. Your submitted changes are still available to export.':snapshot.phase==='error'?' You can correct these changes. Choose Retry saving when ready.':'')+(unfinished.length?' Your unfinished text is also kept locally; export it before reloading.':'');
        setFeedback(message,true,actions);
      }else if(unfinished.length)setFeedback('Unfinished text from the access interruption is kept locally. Export it before reloading.',false,[['Export unfinished text','export-unfinished']]);
      else setFeedback('');
    }
    async function recheckAccess(){
      if(!alive||canEdit||accessChecking||!auto||!['EDITOR_FORBIDDEN','EDITOR_ACCESS_UNAVAILABLE'].includes(state?.error?.code))return;
      accessChecking=true;const token=operation;const control=feedbackActions.querySelector('[data-action=recheck-access]');if(control){control.disabled=true;control.textContent='Checking access…';}
      try{
        const access=await store.access({signal:controller.signal});if(!alive||token!==operation)return;
        if(access?.canEdit!==true){onSaveState(state);return;}
        canEdit=true;accessReason='allowed';renderView();auto.retry();
      }catch(error){if(alive&&token===operation){canEdit=false;accessReason='unverified';onSaveState(state);}}
      finally{accessChecking=false;}
    }
    function updateControls(){const phase=state?.phase||'loading';root.setAttribute('aria-busy',String(!loaded));root.dataset.phase=phase;
      root.dataset.editable=String(canEdit);if(canEdit&&!addArea){addArea=button(topActions,'+ Add capability','add-area',true);addArea.classList.add('mh-mutation');}else if(!canEdit&&addArea){addArea.remove();addArea=null;}
      tableHint.textContent=canEdit?'Click a field to edit it. Status selections and completed edits save automatically.':'Use the views and filters to explore the shared plan.';
      statusLine.textContent=!loaded?'Loading shared heatmap…':!canEdit?'Read only'+(accessReason==='unverified'?' · editing access could not be verified':'')+(state?.dirty?' · unsaved changes available to export':state?.revision?' · version '+state.revision.version:''):phase==='saving'?'Saving changes…':phase==='uncertain'?'Save awaiting confirmation · changes protected':phase==='conflict'?'Saving paused · another editor made changes':phase==='error'?'Changes not saved · retry available':inlineDirty()?'Editing · saves when you finish':state?.revision?'All changes saved · version '+state.revision.version:'Ready · changes save automatically';
      statusLine.dataset.dirty=String(!!state?.dirty||inlineDirty());
      root.querySelectorAll('.mh-mutation').forEach(n=>{n.disabled=locked();});exportButton.disabled=!loaded;
      rowChoices.forEach(choice=>choice.setDisabled(locked()));if(activeEdit)activeEdit.input.readOnly=locked();
      const groups=currentGroups();allButton.hidden=view!=='heatmap'||!groups.length;allButton.textContent=groups.length&&groups.every(g=>expanded.has(g.key))?'Collapse all':'Expand all';
      if(chart)chart.update({disabled:locked()});
    }
    function currentGroups(){return model.filterGroups(model.groups(draft.rows),filters);}
    function updateSummary(groups){const totals=model.summarize(groups);metrics.forEach(([key])=>{summary.querySelector('[data-metric="'+key+'"]').textContent=String(totals[key]);});const total=groups.reduce((n,g)=>n+g.rows.length,0);count.textContent=groups.length+(groups.length===1?' capability':' capabilities')+' · '+total+(total===1?' L3 item':' L3 items')+(filters.section||filters.app||filters.query?' · filtered view':'');}
    function badge(parent,code,label){return add(parent,'span','mh-badge mh-tone-'+tones[code],label===undefined?labels[code]:label);}
    function renderApps(parent,apps){parent.replaceChildren();apps.forEach(app=>add(parent,'span','mh-app-tag',app));if(!apps.length)add(parent,'span','mh-muted','—');}
    function refreshFilters(preserve){const groups=model.groups(draft.rows),sections=[...new Set(groups.map(g=>g.l1))],apps=[...new Set(groups.flatMap(g=>g.apps))].sort();if(preserve&&filters.app&&!apps.includes(filters.app))apps.push(filters.app);if(!sections.includes(filters.section))filters.section='';if(!apps.includes(filters.app))filters.app='';sectionChoice.setOptions([{value:'',label:'All sections'},...sections.map(value=>({value,label:value}))]);appChoice.setOptions([{value:'',label:'All apps'},...apps.map(value=>({value,label:value}))]);sectionChoice.setValue(filters.section);appChoice.setValue(filters.app);}
    const sectionChoice=window.MosaicPopover.mount(sectionHost,{label:'L1 section',value:'',options:[{value:'',label:'All sections'}],onChange(value){if(!finishInline()){sectionChoice.setValue(filters.section);return;}filters.section=value;renderView();}});
    const appChoice=window.MosaicPopover.mount(appHost,{label:'Application',value:'',options:[{value:'',label:'All apps'}],onChange(value){if(!finishInline()){appChoice.setValue(filters.app);return;}filters.app=value;renderView();}});filterChoices.push(sectionChoice,appChoice);
    function findRow(id){return draft.rows.find(row=>row.id===id);}
    function submit(next){if(locked())throw Error('Resolve the pending save before making another change.');auto.submit(model.normalizeDocument(next));draft=auto.snapshot.document;}
    function updateGroup(key){const groups=model.groups(draft.rows),group=groups.find(g=>g.key===key),nodes=groupViews.get(key);if(group&&nodes){renderApps(nodes.apps,group.apps);model.waves.forEach(w=>{nodes.waves[w.key].replaceChildren();badge(nodes.waves[w.key],group.waves[w.key]);});}updateSummary(view==='heatmap'?groups.filter(g=>groupViews.has(g.key)):currentGroups());}
    function patchRow(id,changes){const next=clone(draft),row=next.rows.find(r=>r.id===id);if(!row)throw Error('This item is no longer available.');Object.assign(row,changes);submit(next);refreshFilters(true);updateRow(id);updateGroup(JSON.stringify([row.l1,row.l2]));if(chart)chart.update({groups:currentGroups(),disabled:locked()});}
    function fieldText(row,key){return key==='apps'?(row.apps.join(', ')||'Add apps'):key==='info'?(row.info||'Add a note'):row[key];}
    function fieldLabel(row,key){return (key==='l3'?'Edit name':key==='apps'?'Edit apps':'Edit notes')+' for '+row.l3;}
    function drawField(host,id,key){const row=findRow(id);if(!row)return;if(!canEdit){host.replaceChildren();add(host,'span','mh-read-value'+(key==='info'?' mh-inline-note':''),key==='apps'?(row.apps.join(', ')||'—'):(row[key]||'—'));return;}let b=host.querySelector('button[data-field-button]');if(!b){host.replaceChildren();b=button(host,fieldText(row,key));b.addEventListener('click',()=>beginInline(host,id,key));}if(b.textContent!==fieldText(row,key))b.textContent=fieldText(row,key);b.className='mh-inline-value mh-mutation'+(key==='info'?' mh-inline-note'+(!row.info?' mh-inline-note-empty':''):'');b.dataset.fieldButton=key;b.dataset.rowId=id;b.setAttribute('aria-label',fieldLabel(row,key));b.title=key==='apps'?row.apps.join(', '):row[key]||'';b.disabled=locked();}
    function updateRow(id){const row=findRow(id),nodes=rowViews.get(id);if(!row||!nodes)return;Object.entries(nodes.fields).forEach(([key,host])=>{if(activeEdit?.host!==host)drawField(host,id,key);});const period=row.startDate&&row.endDate?row.startDate+' → '+row.endDate:row.startDate?'Starts '+row.startDate:row.endDate?'Ends '+row.endDate:'';nodes.dates.textContent=period||(canEdit?'Add dates':'No dates scheduled');if(canEdit){nodes.dates.setAttribute('aria-label','Edit dates for '+row.l3);nodes.remove?.setAttribute('aria-label','Remove '+row.l3);}nodes.statuses.forEach(({wave,host,choice,options})=>{options.label=row.l3+' · '+wave.label;host.className='mh-status-choice mh-tone-'+tones[row[wave.key]];choice.setValue(row[wave.key]);});}
    function beginInline(host,id,key){if(locked()||!finishInline())return;const row=findRow(id);if(!row)return;host.replaceChildren();const input=add(host,key==='info'?'textarea':'input','mh-input');if(key!=='info')input.type='text';else input.rows=3;input.value=key==='apps'?row.apps.join(', '):row[key];input.maxLength=key==='apps'?model.limits.apps*(model.limits.app+2):key==='info'?model.limits.info:model.limits.item;input.setAttribute('aria-label',key==='l3'?'L3 item name':key==='apps'?'Applications, separated by commas':'Item notes');
      const cancel=button(host,'Cancel');cancel.className='mh-inline-cancel';cancel.addEventListener('mousedown',e=>e.preventDefault());cancel.addEventListener('click',()=>finishInline(false,true));const error=add(host,'p','mh-field-error');error.id=uid+'-field-error';error.hidden=true;error.setAttribute('role','alert');
      activeEdit={host,id,key,input,original:input.value,error};input.addEventListener('input',updateControls);input.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();finishInline(false,true);}else if(event.key==='Enter'&&(key!=='info'||event.ctrlKey||event.metaKey)){event.preventDefault();finishInline(true,true);}});input.addEventListener('blur',event=>{if(!modal&&activeEdit?.input===input&&!host.contains(event.relatedTarget)&&!event.relatedTarget?.closest('[data-action=export],[data-action=reload],[data-action=retry-save]'))finishInline();});input.focus();if(key!=='info')input.select();
    }
    function finishInline(commit=true,restore=false){const edit=activeEdit;if(!edit)return true;if(commit&&edit.input.value!==edit.original){try{if(locked())throw Error('Saving is paused. Retry the pending save, or cancel this field edit.');let value=edit.input.value;if(edit.key==='apps')value=value.split(',').map(s=>s.trim()).filter(s=>s&&s!=='—'&&s!=='-');patchRow(edit.id,{[edit.key]:value});}catch(error){edit.error.textContent=error.message;edit.error.hidden=false;edit.input.setAttribute('aria-invalid','true');edit.input.setAttribute('aria-describedby',edit.error.id);edit.input.focus({preventScroll:true});return false;}}
      activeEdit=null;drawField(edit.host,edit.id,edit.key);updateControls();if(restore)edit.host.querySelector('button')?.focus({preventScroll:true});return true;
    }
    function setStatus(id,key,value){if(locked()||!finishInline()){updateRow(id);return;}try{patchRow(id,{[key]:value});}catch(error){setFeedback(error.message,true);updateRow(id);}}
    function renderTable(){rowChoices.splice(0).forEach(c=>c.destroy());groupViews.clear();rowViews.clear();tbody.replaceChildren();const groups=currentGroups();updateSummary(groups);empty.hidden=!!groups.length;scroll.hidden=!groups.length;
      if(!groups.length){empty.replaceChildren();add(empty,'h2','',draft.rows.length?'No matching capabilities':canEdit?'Build your shared plan':'No capabilities yet');add(empty,'p','',draft.rows.length?'Try another section, app or capability name.':canEdit?'Add a capability to get started.':'The shared plan has no items to display.');if(draft.rows.length)button(empty,'Clear filters','reset');}
      [...new Set(groups.map(g=>g.l1))].forEach(section=>{const divider=add(tbody,'tr','mh-section-row'),label=add(divider,'th');label.colSpan=7;label.scope='rowgroup';add(label,'span','mh-section-label',section);
        groups.filter(g=>g.l1===section).forEach(group=>{const tr=add(tbody,'tr','mh-group-row');tr.dataset.group=group.key;add(tr,'td','mh-section-cell',group.l1);const name=add(tr,'th','mh-name-cell');name.scope='row';const open=expanded.has(group.key),toggle=button(name,group.l2);toggle.className='mh-group-toggle';toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-controls',uid+'-group-'+group.rows[0].id);toggle.prepend(capabilityChevron());toggle.addEventListener('click',()=>{if(!finishInline())return;if(expanded.has(group.key))expanded.delete(group.key);else expanded.add(group.key);renderTable();groupViews.get(group.key)?.toggle.focus({preventScroll:true});});const apps=add(tr,'td','mh-apps');renderApps(apps,group.apps);const amount=add(tr,'td','mh-count-cell');add(amount,'span','mh-item-count',String(group.rows.length));const waves={};model.waves.forEach(w=>{const cell=add(tr,'td','mh-wave-cell');cell.setAttribute('headers',uid+'-column-'+w.key);badge(cell,group.waves[w.key]);waves[w.key]=cell;});groupViews.set(group.key,{apps,waves,toggle});
          group.rows.forEach((row,index)=>{
            const line=add(tbody,'tr','mh-item-row');line.hidden=!open;line.dataset.rowId=row.id;if(!index)line.id=uid+'-group-'+row.id;
            const level=add(line,'td','mh-item-level');add(level,'span','','L3');let remove;
            if(canEdit){remove=button(level,'Remove');remove.className='mh-remove mh-mutation';remove.addEventListener('click',()=>removeItem(row.id));}
            const content=add(line,'td','mh-item-content'),fields={l3:add(content,'div','mh-inline-field'),info:add(content,'div','mh-inline-field')};
            const dates=canEdit?button(content,'Add dates'):add(content,'span','mh-read-dates');
            if(canEdit){dates.className='mh-dates mh-mutation';dates.addEventListener('click',()=>editItem(row.id));}
            const appCell=add(line,'td','mh-apps');fields.apps=add(appCell,'div','mh-inline-field');add(line,'td','mh-count-cell','—');const statuses=[];
            model.waves.forEach(w=>{
              const cell=add(line,'td','mh-wave-cell');cell.setAttribute('headers',uid+'-column-'+w.key);
              if(!canEdit){badge(cell,row[w.key],model.statuses.find(status=>status.code===row[w.key]).label);return;}
              const host=add(cell,'div','mh-status-choice mh-tone-'+tones[row[w.key]]),options={label:row.l3+' · '+w.label,value:row[w.key],options:model.statuses.map(s=>({value:s.code,label:s.label})),onChange(value){setStatus(row.id,w.key,value);}};
              const choice=window.MosaicPopover.mount(host,options);rowChoices.push(choice);statuses.push({wave:w,host,choice,options});
            });rowViews.set(row.id,{fields,dates,remove,statuses});updateRow(row.id);
          });
          if(canEdit){const addRow=add(tbody,'tr','mh-add-row');addRow.hidden=!open;add(addRow,'td').setAttribute('aria-hidden','true');const cell=add(addRow,'td');cell.colSpan=6;const b=button(cell,'+ Add L3 item');b.classList.add('mh-mutation');b.addEventListener('click',()=>addItem(group.l1,group.l2));}
        });
      });updateControls();
    }
    function renderView(){tableArea.hidden=view!=='heatmap';chartHost.hidden=view==='heatmap';legend.hidden=view==='gantt';tabButtons.forEach((b,key)=>{b.setAttribute('aria-selected',String(key===view));b.tabIndex=key===view?0:-1;});viewPanel.setAttribute('aria-labelledby',uid+'-tab-'+view);chart?.destroy();chart=null;if(view==='heatmap')renderTable();else{rowChoices.splice(0).forEach(c=>c.destroy());tbody.replaceChildren();rowViews.clear();groupViews.clear();chart=window.MosaicHeatmapViews.mount(chartHost,{mode:view,groups:currentGroups(),model,canEdit,onEdit:canEdit?editItem:undefined,onStatus:canEdit?setStatus:undefined,disabled:locked()});updateSummary(currentGroups());updateControls();}}
    function switchView(next){if(!finishInline())return;view=next;renderView();}
    listen(query,'input',()=>{if(!finishInline()){query.value=filters.query;return;}filters.query=query.value;renderView();});
    function resetFilters(){filters={section:'',app:'',query:''};query.value='';refreshFilters();renderView();}
    function closeModal(restore=true){if(!modal)return;const old=modal;modal=null;old.layer.remove();old.inert.forEach(([node,value])=>{if(value===null)node.removeAttribute('inert');else node.setAttribute('inert',value);});document.body.style.overflow=old.overflow;if(restore&&old.trigger?.isConnected)old.trigger.focus({preventScroll:true});}
    function dialog(title,intro,confirmLabel,onConfirm,build,recovery=false){const unavailable=()=>locked()&&!(recovery&&loaded&&['error','conflict'].includes(state?.phase));if(modal||unavailable()||(!recovery&&!finishInline()))return;const trigger=document.activeElement,layer=el('div','mh-dialog-layer');layer.dataset.mosaicOwned='';const panel=add(layer,'section','mh-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;const h=add(panel,'h2','',title);h.id=uid+'-dialog-title';panel.setAttribute('aria-labelledby',h.id);add(panel,'p','',intro);const form=add(panel,'form'),inputs=build?build(form):{},error=add(form,'p','mh-dialog-error');error.setAttribute('role','alert');error.hidden=true;const controls=add(form,'div','mh-dialog-actions'),cancel=button(controls,'Cancel'),confirm=button(controls,confirmLabel,null,true);confirm.type='submit';const inert=[],overflow=document.body.style.overflow;document.body.append(layer);Array.from(document.body.children).forEach(node=>{if(node!==layer&&!['SCRIPT','STYLE','LINK'].includes(node.tagName)){inert.push([node,node.getAttribute('inert')]);node.setAttribute('inert','');}});document.body.style.overflow='hidden';modal={layer,panel,trigger,inert,overflow,values:Object.values(inputs).map(n=>[n,n.value])};cancel.addEventListener('click',()=>closeModal());form.addEventListener('submit',event=>{event.preventDefault();try{if(unavailable())throw Error('Resolve the pending save first.');const commit=onConfirm(inputs);closeModal(false);commit?.();}catch(reason){if(modal){error.textContent=reason.message;error.hidden=false;}else setFeedback(reason.message,true);}});layer.addEventListener('click',event=>{if(event.target===layer)closeModal();});layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeModal();}else if(event.key==='Tab'){const all=[...panel.querySelectorAll('button,input,textarea')].filter(n=>!n.disabled),first=all[0],last=all.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});(form.querySelector('input')||cancel).focus();}
    function dialogField(form,key,label,value,type,max){const wrap=add(form,'div','mh-dialog-field'),caption=add(wrap,'label','',label),input=add(wrap,type==='textarea'?'textarea':'input');caption.htmlFor=uid+'-edit-'+key;input.id=caption.htmlFor;if(type!=='textarea')input.type=type||'text';else input.rows=3;input.value=value||'';if(max)input.maxLength=max;return input;}
    function freshId(){return 'l3-'+(window.crypto.randomUUID?window.crypto.randomUUID():Date.now().toString(36)+'-'+(++sequence));}
    function addItem(l1,l2){if(!canEdit)return;if(draft.rows.length>=model.limits.rows){setFeedback('The heatmap has reached its '+model.limits.rows+'-item limit.',true);return;}
      dialog(l1?'Add an L3 item':'Add a capability','Your new item will be saved to the shared plan.','Add item',inputs=>{const row={id:freshId(),l1:l1||inputs.l1.value,l2:l2||inputs.l2.value,l3:inputs.l3.value,apps:inputs.apps.value.split(',').map(v=>v.trim()).filter(Boolean),w1:'',w2:'',w3:'',info:''};const next=model.normalizeDocument({schemaVersion:1,rows:[...draft.rows,row]});return()=>{submit(next);expanded.add(JSON.stringify([row.l1.trim(),row.l2.trim()]));resetFilters();focusItem(row.id);};},form=>{const fields={};if(!l1){fields.l1=dialogField(form,'l1','L1 section',filters.section||'','text',model.limits.section);fields.l2=dialogField(form,'l2','L2 capability','','text',model.limits.capability);}fields.l3=dialogField(form,'l3','L3 item name','','text',model.limits.item);fields.apps=dialogField(form,'apps','Applications (comma separated)','','text',model.limits.apps*(model.limits.app+2));return fields;});
    }
    function focusItem(id){const node=view==='heatmap'?rowViews.get(id)?.dates:[...chartHost.querySelectorAll('button[data-row-id]')].find(button=>button.dataset.rowId===id);(node||tabButtons.get(view)).focus({preventScroll:true});}
    function editItem(id){const row=findRow(id);if(!row)return;dialog('Item details','Update this item and its delivery dates. Changes save when you finish.','Update item',inputs=>{const changes={l3:inputs.l3.value,apps:inputs.apps.value.split(',').map(v=>v.trim()).filter(Boolean),info:inputs.info.value,startDate:inputs.startDate.value,endDate:inputs.endDate.value};const next=clone(draft),item=next.rows.find(r=>r.id===id);if(!item)throw Error('This item is no longer available.');Object.assign(item,changes);model.normalizeDocument(next);return()=>{patchRow(id,changes);focusItem(id);};},form=>({l3:dialogField(form,'l3','L3 item name',row.l3,'text',model.limits.item),apps:dialogField(form,'apps','Applications (comma separated)',row.apps.join(', '),'text',model.limits.apps*(model.limits.app+2)),info:dialogField(form,'info','Notes',row.info,'textarea',model.limits.info),startDate:dialogField(form,'startDate','Start date',row.startDate,'date'),endDate:dialogField(form,'endDate','End date',row.endDate,'date')}));}
    function removeItem(id){const row=findRow(id);if(!row)return;dialog('Remove this L3 item?','“'+row.l3+'” will be removed from the shared plan.','Remove item',()=>()=>{const next=clone(draft);next.rows=next.rows.filter(r=>r.id!==id);submit(next);refreshFilters();renderView();(view==='heatmap'?(allButton.hidden?addArea:allButton):tabButtons.get(view)).focus({preventScroll:true});});}
    function download(){const edit=activeEdit;let exported;try{const next=clone(draft);if(edit){const row=next.rows.find(r=>r.id===edit.id);if(!row)throw Error('This item is no longer available.');row[edit.key]=edit.key==='apps'?edit.input.value.split(',').map(s=>s.trim()).filter(s=>s&&s!=='—'&&s!=='-'):edit.input.value;}exported=model.normalizeDocument(next);}catch(error){if(edit){edit.error.textContent=error.message;edit.error.hidden=false;edit.input.setAttribute('aria-invalid','true');edit.input.setAttribute('aria-describedby',edit.error.id);edit.input.focus({preventScroll:true});}else setFeedback(error.message||'The heatmap cannot be exported yet.',true);return;}if(edit){edit.error.textContent='';edit.error.hidden=true;edit.input.removeAttribute('aria-invalid');edit.input.removeAttribute('aria-describedby');}const blob=new window.Blob([JSON.stringify(exported,null,2)+'\n'],{type:'application/json'}),url=window.URL.createObjectURL(blob),a=el('a');a.href=url;a.download='mosaic-heatmap-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();window.setTimeout(()=>window.URL.revokeObjectURL(url),1000);}
    function downloadUnfinished(){if(!unfinished.length)return;const value={_comment:'Local recovery copy only. The heatmap is the submitted draft; unfinishedFields contains text that was not submitted. Restore it manually after editing access is available.',heatmap:draft,unfinishedFields:unfinished};const blob=new window.Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}),url=window.URL.createObjectURL(blob),a=el('a');a.href=url;a.download='mosaic-heatmap-unsaved-work-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();window.setTimeout(()=>window.URL.revokeObjectURL(url),1000);}
    async function load(){if(!alive)return;const token=++operation;controller?.abort();controller=new window.AbortController();loaded=false;canEdit=false;auto?.destroy();auto=null;workspace.hidden=true;updateControls();setFeedback('');try{
      const request={signal:controller.signal};
      const [result,access]=await Promise.all([store.load(request),Promise.resolve().then(()=>store.access?.(request)).catch(()=>({canEdit:false,reason:'unverified'}))]);
      if(!alive||token!==operation)return;
      draft=model.normalizeDocument(result.document);canEdit=access?.canEdit===true;accessReason=access?.reason==='restricted'?'restricted':canEdit?'allowed':'unverified';
      if(canEdit){auto=window.MosaicHeatmapAutosave.create({store,initial:{document:draft,revision:result.revision},onChange:onSaveState});state=auto.snapshot;}
      else state={document:draft,revision:result.revision,phase:'idle',dirty:false,pending:false};
      unfinished.length=0;loaded=true;workspace.hidden=false;expanded.clear();refreshFilters();renderView();updateControls();settle('ready');
    }catch(error){if(alive&&token===operation){statusLine.textContent='Shared heatmap unavailable';setFeedback(error.message||'The heatmap could not load.',true,[['Try again','retry-load']]);settle('error');}}finally{if(alive&&token===operation)root.setAttribute('aria-busy','false');}}
    function canLeave(){if(!finishInline())return false;if(state?.phase==='uncertain')return false;if(state?.phase==='saving'){setFeedback('Wait for the current change to finish saving before leaving.',true);return false;}return !(state?.dirty||modalDirty()||unfinished.length)||window.confirm('Leave without saving these changes? Export them first if you need a copy.');}
    listen(window,'beforeunload',event=>{if(state?.dirty||state?.pending||inlineDirty()||modalDirty()||unfinished.length){event.preventDefault();event.returnValue='';}});
    listen(document,'focusin',event=>{if(modal&&!modal.panel.contains(event.target))modal.panel.focus({preventScroll:true});});
    listen(root,'click',event=>{const b=event.target.closest('button[data-action]');if(!b||!root.contains(b)||b.disabled)return;const action=b.dataset.action;if(action==='recheck-access'){recheckAccess();return;}if(action==='export-unfinished'){downloadUnfinished();return;}if(action==='retry-save'){if(!canEdit||!state?.error)return;if(state.phase==='error'&&!finishInline())return;try{auto.retry();}catch(error){setFeedback(error.message,true);}return;}if(action==='export'){download();return;}if(action==='retry-load'){load();return;}if(action==='reload'){if(state?.phase==='saving'||state?.phase==='uncertain')return;dialog('Reload the shared heatmap?','Your unsaved changes will be replaced. Export them first if you want to keep a copy.','Reload shared version',()=>()=>{finishInline(false);load();},null,true);return;}if(!finishInline())return;if(action==='reset')resetFilters();else if(action==='expand'){const groups=currentGroups(),all=groups.every(g=>expanded.has(g.key));groups.forEach(g=>{if(all)expanded.delete(g.key);else expanded.add(g.key);});renderTable();allButton.focus({preventScroll:true});}else if(action==='add-area')addItem();});
    // Commit at click capture, after the pointer has landed. Shrinking a textarea
    // during mousedown/blur would move the next button before mouseup and lose its click.
    listen(root,'mousedown',event=>{const next=event.target.closest('button');if(event.button===0&&activeEdit&&next&&!activeEdit.host.contains(next))event.preventDefault();});
    listen(root,'click',event=>{if(!activeEdit||activeEdit.host.contains(event.target)||event.target.closest('[data-action=export],[data-action=reload],[data-action=retry-save]'))return;if(!finishInline()){event.preventDefault();event.stopPropagation();}},true);
    function destroy(){if(!alive)return;alive=false;++operation;controller?.abort();auto?.destroy();activeEdit=null;closeModal();chart?.destroy();removers.splice(0).forEach(fn=>fn());rowChoices.splice(0).forEach(c=>c.destroy());filterChoices.forEach(c=>c.destroy());root.remove();settle('cancelled');if(instances.get(target)===handle)instances.delete(target);}
    const handle=Object.freeze({ready,destroy,canLeave});instances.set(target,handle);if(options.signal){listen(options.signal,'abort',destroy);if(options.signal.aborted)destroy();}if(alive)load();return handle;
  }
  window.MosaicHeatmap=Object.freeze({mount});
})(window);
