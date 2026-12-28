// 运行：cd 本目录 && osascript -l JavaScript 测试.js "$PWD"
ObjC.import('Foundation');
function run(a) {
  var rd = function (p) { return $.NSString.stringWithContentsOfFileEncodingError(a[0] + '/' + p, 4, null).js; };
  var env = new Function(rd('规则.js') + '\n' + rd('样例/样例.js') + '\nreturn {R:Rules,S:SAMPLE_OLD};')(), R = env.R, S = env.S, out = [], bad = 0;
  var mk = function (o) { var c = JSON.parse(JSON.stringify(S)); for (var k in o) c[k] = o[k]; return c; };
  var ids = function (d) { return R.check(d).map(function (x) { return x.id; }); };
  var t = function (n, ok, info) { if (!ok) bad++; out.push((ok ? '通过 ' : '失败 ') + n + (ok ? '' : ' → ' + info)); };
  var has = function (n, d, id) { var i = ids(d); t(n, i.indexOf(id) >= 0, i.join()); }, no = function (n, d, id) { var i = ids(d); t(n, i.indexOf(id) < 0, i.join()); };
  ['banAdd', 'expiry', 'datePlace', 'allergen', 'nutrition7', 'hint', 'nrv', 'energy', 'claimNoData', 'quant'].forEach(function (id) { has('样例查出 ' + id, S, id); });
  var good = mk({ claims: ['传统手工'], ingredients: '小麦粉、白砂糖、花生（≥15%）、黄油、鸡蛋、芝麻、食用盐', allergenNotice: '含有小麦、花生、乳、鸡蛋', hint: R.HINT, mfgDate: '见封口处', expDate: '见封口处', nutrition: { energy: { v: 2087, nrv: 25 }, protein: { v: 8.5, nrv: 14 }, fat: { v: 24, nrv: 40 }, satfat: { v: 9.0, nrv: 45 }, carb: { v: 62, nrv: 21 }, sugar: { v: 22 }, sodium: { v: 210, nrv: 10 } } });
  t('改好的标签零问题', ids(good).length === 0, ids(good).join());
  t('芝麻不算八类致敏物质', R.allergenOf('芝麻').length === 0, ''); t('淀粉、糊精、磷脂豁免', !R.allergenOf('小麦淀粉').length && !R.allergenOf('麦芽糊精').length && !R.allergenOf('大豆磷脂').length, '');
  t('精炼大豆油豁免，普通大豆油不豁免', !R.allergenOf('精炼大豆油').length && R.allergenOf('大豆油').length === 1, '');
  t('乳化剂、乳酸不算乳', !R.allergenOf('乳化剂').length && !R.allergenOf('乳酸').length, ''); t('鱿鱼不算鱼类', !R.allergenOf('鱿鱼').length, '');
  t('括号里的原始配料也能识别', !!R.allergens({ name: 'x', ingredients: '白砂糖、榛子酱（榛仁、奶粉）' })['乳'], '');
  no('单一配料且品名写明，免提示', mk({ name: '炒花生', ingredients: '花生', claims: [] }), 'allergen');
  has('“不含防腐剂”拦下', mk({ claims: ['不含防腐剂'] }), 'banNone'); has('“未使用香精”拦下', mk({ claims: ['未使用香精'] }), 'banAdd');
  no('正常宣传语不误报', mk({ claims: ['传统手工', '香脆可口'] }), 'banAdd'); no('“休闲零食”不误报', mk({ claims: ['休闲零食'] }), 'banNone');
  var su = function (v, c, l) { var n = JSON.parse(JSON.stringify(good.nutrition)); n.sugar.v = v; return (function () { var x = JSON.parse(JSON.stringify(good)); x.nutrition = n; x.claims = [c]; x.liquid = !!l; return x; })(); };
  has('糖 22g 写低糖，不达标', su(22, '低糖'), 'claimFail'); no('糖 5g 写低糖，达标', su(5, '低糖'), 'claimFail'); has('糖 5.1g 写低糖，不达标', su(5.1, '低糖'), 'claimFail'); has('0糖但有 3g', su(3, '0糖'), 'claimFail');
  no('含糖10克不当成 0 糖', su(22, '每袋含10糖'), 'claimFail');
  has('减盐要 25% 依据', mk({ claims: ['减盐'] }), 'compare'); has('治病说法拦下', mk({ claims: ['降血糖'] }), 'disease'); has('保健说法拦下', mk({ claims: ['增强免疫力'] }), 'func');
  has('保质期 3 个月没生产日期', mk({ shelfLife: '3个月', mfgDate: '' }), 'mfg'); no('保质期 9 个月可省生产日期', mk({ mfgDate: '' }), 'mfg');
  no('“见封口处”够具体', mk({ mfgDate: '见封口处', expDate: '见封口处' }), 'datePlace'); has('许可证位数不对', mk({ license: 'SC123' }), 'licenseFormat');
  has('氢化油要标反式脂肪酸', mk({ ingredients: '小麦粉、部分氢化植物油' }), 'trans'); no('非氢化油不误报', mk({ ingredients: '小麦粉、非氢化植物油' }), 'trans');
  no('小包装 40cm² 免营养表', mk({ area: 40, nutrition: {} }), 'nutrition'); has('41cm² 不免', mk({ area: 41, nutrition: {} }), 'nutrition');
  var im = ids(mk({ imported: true, license: '', standard: '' })); t('进口食品免许可证和标准号，要原产国和进口商', im.indexOf('license') < 0 && im.indexOf('standard') < 0 && im.indexOf('origin') >= 0 && im.indexOf('importer') >= 0, im.join());
  has('保健食品拦下，不给改', mk({ name: '某某牌胶囊（保健食品）' }), 'specialFood'); no('普通食品不误拦', S, 'specialFood');
  var h = function (a) { var x = R.heights(a); return [x.text, x.date].join('/'); };
  t('字高分界', h(34.9) === '1.8/2' && h(35) === '1.8/3' && h(150) === '1.8/3' && h(151) === '2/3' && h(400) === '2/3' && h(401) === '2.5/3', [h(34.9), h(35), h(150), h(151), h(400), h(401)].join());
  var b = R.build(S); t('新标签不编数：缺的饱和脂肪和糖标为待检测', b.todo.join() === '饱和脂肪含量,糖含量', b.todo.join()); t('新标签重算 NRV%', b.rows.filter(function (r) { return r.name === '钠'; })[0].nrv === '11%', JSON.stringify(b.rows));
  t('糖不写 NRV%', R.build(good).rows.filter(function (r) { return r.name === '—糖'; })[0].nrv === '', ''); t('品名里的“零添加”被去掉', R.build(mk({ name: '零添加花生薄脆' })).name.t === '花生薄脆', '');
  return out.join('\n') + '\n合计 ' + out.length + ' 项，失败 ' + bad;
}
