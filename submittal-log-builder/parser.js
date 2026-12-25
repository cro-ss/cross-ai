/* Submittal extraction rules. Runs entirely in the browser: no network calls. */
(function () {
  'use strict';

  var TYPES = ['Mix design', 'Record documents', 'O&M data', 'Test report', 'Shop drawings', 'Product data', 'Sample',
    'Warranty', 'Certificate', 'Plan / procedure', 'Schedule', 'Calculations', 'Qualifications', 'Delivery tickets', 'Other (check)'];

  // Order matters: the more specific phrases are matched (and masked) first.
  var RULES = [
    ['Mix design', /mix(?:ture)? designs?|job[- ]mix formulas?|\bJMFs?\b/gi],
    ['Record documents', /record (?:drawings?|documents?)|as[- ]built(?:s| drawings?| records?| survey| information| plans?)?/gi],
    ['O&M data', /operations? (?:and|&) maintenance (?:manuals?|data|instructions)|\bO ?& ?M (?:manuals?|data)/gi],
    ['Test report', /(?:certified )?(?:mill |material |compaction |density |pressure |leakage |field )?test(?:ing)? (?:reports?|results?|data|certificates?)|results of (?:all |the )?(?:\w+ )?tests?|(?:laboratory|lab) (?:test )?results?|(?:compaction|density|leakage|laboratory|inspection|(?:field )?quality[- ]control) reports?|gradation (?:analysis|analyses|reports?|results?|tests?)|\bgradations?\b(?= of| for| data)/gi],
    ['Shop drawings', /(?:shop|working|erection|layout|fabrication|installation|placing|coordination) drawings?/gi],
    ['Product data', /product data|manufacturer['’]?s?['’]? (?:data(?: sheets?)?|literature|information|specifications|installation instructions|instructions|recommendations)|catalog(?:ue)? (?:data|cuts?)|(?:technical |safety )?data sheets?|technical data|material data/gi],
    ['Sample', /\bsamples?\b(?! and test)/gi],
    ['Warranty', /warrant(?:y|ies)|\bguarant(?:y|ee|ees|ies)\b/gi],
    ['Certificate', /certificat(?:es?|ions?)(?: of (?:compliance|conformance|analysis))?|certified (?:statements?|copy|copies)|affidavits?/gi],
    ['Plan / procedure', /(?:traffic[- ]control|dewatering|excavation|shoring|erosion(?: and sediment)?(?: control)?|sediment control|quality control|QC|safety|work|blasting|hauling?|bypass(?: pumping)?|pumping|paving|placement|compaction|phasing|protection|contingency|stockpile|waste management|spill(?: prevention)?) plans?|plan of operations?|\bSWPPP\b|method statements?|written procedures?/gi],
    ['Schedule', /(?:progress|construction|paving|work|delivery|placement) schedules?|schedule of (?:values|work|operations)/gi],
    ['Calculations', /(?:design )?calculations?/gi],
    ['Qualifications', /qualification (?:data|statements?)|(?:statement|proof|evidence) of (?:qualifications?|experience|certification)|qualifications of|resumes?\b/gi],
    ['Delivery tickets', /(?:delivery|load|weigh|scale|batch) (?:tickets?|slips?)/gi]
  ];
  var KEYWORD = /submi|furnish|certif|test/i;
  var SECONDARY = /\b(with|including|includes?|showing|indicating|supporting|based on|demonstrating|verifying|confirming|stating|that|from the)\b/i;
  var REFERENCE = /\b(per|according to|in accordance with|accordance with|as recommended (?:in|by)|following the|meeting the|comply with|conform(?:ing)? to|consistent with)\s+(?:the\s+|each\s+)?(?:\w+\s+){0,2}$/i;

  function detectTypes(text) {
    var found = [], mask = text;
    RULES.forEach(function (r) {
      var re = new RegExp(r[1].source, r[1].flags), m;
      while ((m = re.exec(mask))) {
        found.push({ type: r[0], at: m.index, end: m.index + m[0].length });
        mask = mask.slice(0, m.index) + new Array(m[0].length + 1).join('~') + mask.slice(m.index + m[0].length);
      }
    });
    found.sort(function (a, b) { return a.at - b.at; });
    var out = [], lastEnd = -1;
    found.forEach(function (f) {
      if (REFERENCE.test(text.slice(0, f.at))) return;
      if (lastEnd > -1 && SECONDARY.test(text.slice(lastEnd, f.at))) return;
      lastEnd = f.end;
      if (out.indexOf(f.type) < 0) out.push(f.type);
    });
    return out;
  }

  // Returns the list of submittal types a sentence asks for, or null if it asks for none.
  function trigger(s) {
    if (/\b(no|not|need not|without)\b[^.]{0,25}\bsubmi|\bsubmi\w*[^.]{0,30}\bnot (be )?(required|necessary)/i.test(s)) return null;
    if (/^(the )?(engineer|architect|owner|department|agency) (will|shall|may)\b/i.test(s)) return null;
    var t = detectTypes(s);
    if (/\bsubmits?\b|\bbe\s+(re)?submitted\b|\bsubmitted\s+(to|for)\b|\bsubmission of\b|\bsubmittals?\s+(shall|must|will|include|consist)/i.test(s)) return t.length ? t : ['Other (check)'];
    if (/\b(shall|must|will) certify\b|\bcertifying that\b|^certify\b/i.test(s)) return t.length ? t : ['Certificate'];
    if (/\b(shall|must) (warrant|guarantee)\b/i.test(s)) return ['Warranty'];
    if (t.length && /\b(furnish(es|ed)?|provid(e|es|ed)|deliver(s|ed)?|accompanied by|supply|supplied|supplies|obtain(ed)?|present(ed)?|is required|are required)\b/i.test(s)) return t;
    if (t.length && /\bfor (the )?((engineer|architect|owner)['’]?s? )?(review|approval|acceptance)\b|\b(subject to|prior) approval\b/i.test(s)) return t;
    return null;
  }

  var NUM = '(?:\\d+|one|two|three|four|five|six|seven|ten|fourteen|fifteen|twenty|twenty-one|thirty|sixty|ninety)';
  var TIMING = [
    new RegExp('(?:(?:at least|no later than|not less than|a minimum of|within)\\s+)?(?:' + NUM + '\\s*\\(\\d+\\)|' + NUM + ')\\s*(?:calendar |working |business )?(?:days?|weeks?)\\s+(?:before|prior to|after|in advance of|of|following)\\b[^.;,:]{0,60}', 'i'),
    /(?:before|prior to) (?:starting|beginning|commencing|placing|placement|delivery|delivering|ordering|fabrication|paving|construction|installation|installing|backfilling|the start|the work|use|incorporation|final (?:payment|acceptance))[^.;,:]{0,40}/i,
    /(?:with|at) (?:each|every) (?:load|delivery|shipment|lot)[^.;,:]{0,20}|at (?:project )?(?:closeout|completion|substantial completion|final acceptance)/i
  ];
  function timing(s) {
    for (var i = 0; i < TIMING.length; i++) { var m = s.match(TIMING[i]); if (m) return m[0].trim(); }
    return '';
  }

  // ---------------------------------------------------------------- text into paragraphs
  var MARK = /^(?:\(([A-Za-z]|\d{1,2})\)|([A-Z])[.)](?=\s)|(\d{1,2})[.)](?=\s)|([a-z])[.)](?=\s)|([•▪·*–—-])(?=\s))\s*/;
  var SECTION = /^SECTION\s+(\d{2}[ .]?\d{2}[ .]?\d{2}(?:\.\d+)?|\d{3,4}[A-Z]?)\b\s*[-–—:]?\s*(.*)$/i;
  var ARTICLE = /^([1-9]\.\d{1,2})\.?\s+(\S.*)$/;
  var DOT = /^(\d{3,4}(?:\.\d{1,3})+|\d{3}-\d{1,2}(?:\.\d+)*)\.?\s+([A-Z].*)$/;
  var PART = /^(PART\s+\d|END OF SECTION)/i;

  function caps(s) { return /[A-Z]/.test(s) && s === s.toUpperCase(); }
  function isHeading(l) {
    var m;
    if (SECTION.test(l) && l.length < 90) return true;
    if (PART.test(l)) return true;
    if ((m = l.match(ARTICLE)) && (caps(m[2]) || /^([\w&\/ ]{0,30})submittals?[.:]?$/i.test(m[2]))) return true;
    return caps(l) && l.length < 60 && !/[.:;]$/.test(l) && !MARK.test(l);
  }
  function starts(l) { return MARK.test(l) || DOT.test(l) || isHeading(l); }

  function paragraphs(text) {
    var raw = String(text || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\u00ad/g, '').split('\n'), lines = [], i;
    var alone = /^(\([A-Za-z0-9]{1,2}\)|[A-Za-z][.)]|\d{1,2}[.)]|[1-9]\.\d{1,2}|\d{3,4}(\.\d+)+|[•▪·])$/, pending = '';
    for (i = 0; i < raw.length; i++) {
      var l = raw[i].replace(/[ \t]+/g, ' ').trim();
      if (!l) { lines.push(''); continue; }
      if (alone.test(l)) { pending = l; continue; }
      if (pending) { l = pending + ' ' + l; pending = ''; }
      lines.push(l);
    }
    var out = [], prev = null, blank = false;
    lines.forEach(function (l) {
      if (!l) { blank = true; return; }
      var join = false;
      if (prev && !starts(l) && !prev.heading) {
        join = /^[a-z(]/.test(l) || (!blank && !/[.:!?]$/.test(prev.text));
      }
      if (join) {
        var h = prev.text.match(/([A-Za-z]+)-$/);
        if (h && /^[a-z]/.test(l)) prev.text = (/^(as|on|in|job|non|pre|cross|re|self)$/i.test(h[1]) ? prev.text : prev.text.slice(0, -1)) + l;
        else prev.text += ' ' + l;
      } else { prev = { text: l, heading: isHeading(l) }; out.push(prev); }
      blank = false;
    });
    out.forEach(function (p, k) { p.n = k + 1; });
    return out;
  }

  function sentences(t) {
    var safe = t.replace(/\b(No|Nos|approx|min|max|e\.g|i\.e|U\.S|St|Fig|Dr|Inc|Co|vs|etc|incl|dia|in|ft)\./g, '$1\u0001');
    return safe.split(/(?<=[.!?])\s+(?=[A-Z("“])/).map(function (s) { return s.replace(/\u0001/g, '.').trim(); }).filter(Boolean);
  }
  function short(s) {
    var t = s.replace(MARK, '').replace(/^(the )?(contractor|subcontractor|supplier) (shall|must|will) /i, '').replace(/[:;]$/, '');
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return t.length > 150 ? t.slice(0, 147).replace(/\s+\S*$/, '') + '...' : t;
  }

  // ---------------------------------------------------------------- extraction
  function extract(text) {
    var blocks = paragraphs(text), items = [], section = '', article = '', inSub = false, stack = [];

    function ref() { return [article].concat(stack.map(function (s) { return s.label; })).filter(function (x) { return x && !/[•▪·*–—-]/.test(x); }).join('.'); }
    function add(p, types, src) {
      var made = types.map(function (type) {
        var it = { section: section, ref: ref(), para: p.n, type: type, desc: short(src), timing: timing(src), source: src };
        items.push(it); return it;
      });
      return made;
    }

    blocks.forEach(function (p) {
      var t = p.text, m, body = t;
      p.parts = [];
      if ((m = t.match(SECTION)) && t.length < 90) {
        section = m[1].replace(/\./g, ' ').replace(/^(\d{2})(\d{2})(\d{2})/, '$1 $2 $3'); 
        article = ''; inSub = false; stack = []; p.heading = true; p.parts.push({ text: t, state: 'head' }); return;
      }
      if (PART.test(t)) { if (/^END OF/i.test(t)) { section = ''; } article = ''; inSub = false; stack = []; p.heading = true; p.parts.push({ text: t, state: 'head' }); return; }
      if ((m = t.match(ARTICLE)) && p.heading) {
        article = m[1]; inSub = /submittal/i.test(m[2]); stack = []; p.parts.push({ text: t, state: 'head' }); return;
      }
      if ((m = t.match(DOT))) {
        article = m[1]; stack = [];
        section = article.split(/[.\-]/)[0];
        var head = m[2].match(/^([^.:]{2,70})[.:](?:\s+|$)(.*)$/);
        if (head && !trigger(head[1] + '.')) { inSub = /submittal/i.test(head[1]); body = head[2]; p.parts.push({ text: t.slice(0, t.length - body.length).trim(), state: 'head' }); }
        else if (m[2].length < 70 && !/[.!?]$/.test(m[2])) { inSub = /submittal/i.test(m[2]); p.parts.push({ text: t, state: 'head' }); return; }
        else { inSub = false; body = m[2]; p.parts.push({ text: article, state: 'head' }); }
        if (!body) return;
      } else if (p.heading) { p.parts.push({ text: t, state: 'head' }); return; }

      // Paragraph marker and nesting level
      var level = null;
      if ((m = body.match(MARK))) {
        var paren = m[1], label = paren || m[2] || m[3] || m[4] || m[5];
        var kind = paren ? (/\d/.test(paren) ? 'p1' : /[a-z]/.test(paren) ? 'pa' : 'pA') : m[2] ? 'A' : m[3] ? '1' : m[4] ? 'a' : '*';
        var at = -1;
        stack.forEach(function (s, k) { if (s.kind === kind) at = k; });
        if (at > -1) stack.length = at;
        level = { kind: kind, label: label, lead: false, owner: null };
        stack.push(level);
        body = body.slice(m[0].length);
      }
      var parents = level ? stack.slice(0, -1) : [];
      var parent = parents.length ? parents[parents.length - 1] : null;
      var owner = null;
      parents.forEach(function (s) { if (s.owner) owner = s.owner; });
      var sents = sentences(body);
      if (!sents.length) return;

      // 1) Detail line under an item already logged: attach it to that item.
      if (level && owner) {
        owner.forEach(function (it) { it.source += ' | ' + body; if (!it.timing) it.timing = timing(body); });
        sents.forEach(function (s) {
          var tr = /\bsubmits?\b/i.test(s) && trigger(s), fresh = tr && tr.filter(function (x) { return x !== 'Other (check)' && !owner.some(function (o) { return o.type === x; }); });
          if (fresh && fresh.length) add(p, fresh, s);
          p.parts.push({ text: s, state: 'covered' });
        });
        return;
      }

      var boiler = /(in accordance with|according to|per|under|see|comply with|refer to|conform(ing)? to)[^.]{0,40}\b(section|division)\s*0?1\b/i.test(body) && !detectTypes(body).length;
      var label2 = body.match(/^([^:.]{3,60}):/);
      var labelTypes = label2 ? detectTypes(label2[1]) : [];
      var leadIn = !labelTypes.length && /(following|as follows|includ(e|es|ing))\b[^.]{0,40}:$|:$/i.test(body) && !detectTypes(body).length &&
        (inSub || /submi|certif/i.test(body) || (parent && parent.lead));
      if (leadIn) {
        if (level) level.lead = true; else stack = [{ kind: 'intro', label: '', lead: true, owner: null }];
        sents.forEach(function (s) { p.parts.push({ text: s, state: 'covered' }); });
        return;
      }

      // 2) A listed item inside a submittals article, or under "submit the following:".
      if (level && !boiler && (inSub || (parent && parent.lead))) {
        var types = labelTypes.length ? labelTypes : detectTypes(sents[0]);
        if (!types.length) types = trigger(body) || ['Other (check)'];
        var made = add(p, types, body);
        level.owner = made;
        sents.forEach(function (s, k) {
          var extra = k && /\bsubmits?\b/i.test(s) && trigger(s);
          if (extra) { extra = extra.filter(function (x) { return x !== 'Other (check)' && types.indexOf(x) < 0; }); if (extra.length) add(p, extra, s); }
          p.parts.push({ text: s, state: 'captured' });
        });
        return;
      }

      // 3) Running text: sentence by sentence.
      if (!level) stack = [];
      var mine = [];
      sents.forEach(function (s) {
        var tr = boiler ? null : trigger(s);
        if (!tr && inSub && !boiler) { var d = detectTypes(s); if (d.length && !/^(the )?(engineer|architect|owner)\b/i.test(s)) tr = d; }
        if (tr) mine = mine.concat(add(p, tr, s));
        p.parts.push({ text: s, state: tr ? 'captured' : KEYWORD.test(s) ? 'flag' : 'plain' });
      });
      if (level && mine.length) level.owner = mine;
    });

    return { items: items, blocks: blocks };
  }

  window.Submittals = { TYPES: TYPES, extract: extract, detectTypes: detectTypes, timing: timing, paragraphs: paragraphs };
})();
