// 换标签：规则引擎。只做确定性判断，不调用模型。
// 条款出处：GB 7718-2025、GB 28050-2025、《食品标识监督管理办法》（总局令第100号），均 2027-03-16 起实施。
var Rules = (function () {
  var NRV = { energy: 8400, protein: 60, fat: 60, satfat: 20, carb: 300, fiber: 25, sodium: 2000 };
  // 顺序、名称、单位、小数位、"0"界限值：GB 28050 表1
  var NUTS = [
    ['energy', '能量', 'kJ', 0, 17], ['protein', '蛋白质', 'g', 1, 0.5], ['fat', '脂肪', 'g', 1, 0.5],
    ['satfat', '—饱和脂肪', 'g', 1, 0.1], ['transfat', '—反式脂肪酸', 'g', 1, 0.3], ['carb', '碳水化合物', 'g', 1, 0.5],
    ['sugar', '—糖', 'g', 1, 0.5], ['fiber', '膳食纤维', 'g', 1, 0.5], ['sodium', '钠', 'mg', 0, 5]
  ];
  var MUST = ['energy', 'protein', 'fat', 'satfat', 'carb', 'sugar', 'sodium'];
  var VERSION = '2026-12-28';
  var HINT = '儿童青少年应避免过量摄入盐油糖';

  // 八类致敏物质：GB 7718 4.12.1；豁免：附录 D.4。芝麻不在八类里。
  var ALLERGENS = [
    ['麸质谷物', /小麦|面粉|黑麦|大麦|燕麦|面筋|谷朊|麸皮|面包糠|麦芽/, /淀粉|糊精|糖浆|麦芽糖/],
    ['甲壳类', /虾|蟹/, /甲壳素|壳寡糖/],
    ['鱼类', /鱼/, /鱼明胶|精炼鱼油|鱼腥草|鱿鱼|章鱼|墨鱼|鲍鱼/],
    ['蛋类', /鸡蛋|鸭蛋|鹌鹑蛋|蛋黄|蛋清|全蛋|蛋液|皮蛋|咸蛋|蛋粉/, null],
    ['花生', /花生/, /精炼花生油/],
    ['大豆', /大豆|黄豆|黑豆|毛豆|豆腐|豆浆|豆干|腐竹|豆豉|豆粕|豆奶|豆乳|腐乳/, /精炼大豆油|磷脂|肽|维生素E|甾醇/],
    ['乳', /牛奶|羊奶|牛乳|羊乳|奶粉|乳粉|奶油|黄油|奶酪|干酪|乳清|乳糖|炼乳|酪蛋白|乳脂|乳蛋白|淡奶/, /乳糖醇|植物奶油|植脂奶油/],
    ['坚果', /杏仁|核桃|腰果|榛|开心果|巴旦木|扁桃仁|夏威夷果|碧根果|松子|坚果/, null]
  ];
  var COMPOUND = /酱油|生抽|老抽|豆瓣酱|甜面酱|黄豆酱|蚝油|沙茶/;
  // 4.4.2.2 和 A.5.3："不添加""不使用"及同义语
  var BAN_ADD = /不添加|不使用|未添加|零添加|0添加|无添加|未使用|没使用|没加|没用|未用/;
  // 4.4.2.1：食品添加剂不得用"无""不含"
  var BAN_NONE = /(?:不含|无|零|0|没有)(?:任何)?(?:人工|化学|合成)?(?:防腐剂|色素|着色剂|甜味剂|添加剂|增稠剂|抗氧化剂|香精|膨松剂|漂白剂)/;
  var DISEASE = /治疗|预防[^\s，。]{0,6}(?:病|癌|症)|抗癌|降血糖|降血压|降血脂|降三高|消炎|止咳|根治/;
  var FUNC = /增强免疫|提高免疫|延缓衰老|抗衰老|减肥|瘦身|壮阳|补肾|养胃|护肝|助眠|排毒|润肠通便|美容养颜|明目/;

  // [名称, 匹配, 营养项, 固体上/下限, 液体上/下限, 'max'|'min', 每420kJ下限]：GB 28050 表 C.1
  var CLAIMS = [
    ['无糖', /(?:不含|无|零|(?:^|[^\d.])0)\s*糖(?!醇)/, 'sugar', 0.5, 0.5, 'max'],
    ['低糖', /[低少]糖/, 'sugar', 5, 5, 'max'],
    ['无脂肪', /(?:不含|无|零|(?:^|[^\d.])0)\s*脂(?!肪酸)/, 'fat', 0.5, 0.5, 'max'],
    ['低脂肪', /[低少]脂/, 'fat', 3, 1.5, 'max'],
    ['低钠（低盐）', /[低少][钠盐]/, 'sodium', 120, 120, 'max'],
    ['无钠（无盐）', /(?:不含|无|零|(?:^|[^\d.])0)\s*[钠盐]/, 'sodium', 5, 5, 'max'],
    ['低能量', /[低少](?:卡|能量|热量)/, 'energy', 170, 80, 'max'],
    ['无能量', /(?:无|零|(?:^|[^\d.])0)\s*(?:卡|能量|热量)/, 'energy', 17, 17, 'max'],
    ['高蛋白', /(?:高|富含|丰富的?)\s*(?:优质)?蛋白/, 'protein', 12, 6, 'min', 6],
    ['高膳食纤维', /(?:高|富含|丰富的?)\s*(?:膳食)?纤维/, 'fiber', 6, 3, 'min', 3]
  ];
  var COMPARE = /(?:减少?|降低?|减低)\s*\d*\s*%?\s*(?:糖|盐|钠|脂|油|能量|热量)/;

  function s(x) { return (x === null || x === undefined) ? '' : String(x).trim(); }
  function num(x) { if (x === null || x === undefined || x === '') return null; var n = parseFloat(String(x).replace(/[^\d.\-]/g, '')); return isNaN(n) ? null : n; }
  function fmt(k, v) { for (var i = 0; i < NUTS.length; i++) if (NUTS[i][0] === k) return v <= NUTS[i][4] ? '0' : v.toFixed(NUTS[i][3]); return String(v); }
  function val(d, k) { var n = d.nutrition || {}; return n[k] ? num(n[k].v) : null; }
  function nrvOf(d, k) { var n = d.nutrition || {}; return n[k] ? num(n[k].nrv) : null; }

  // 拆配料：括号内的原始配料也算
  function tokens(text) {
    var t = s(text).replace(/^\s*(?:配料表?|原料与辅料|原料)\s*[:：]\s*/, ''), out = [], cur = '';
    for (var i = 0; i < t.length; i++) {
      if ('、，,；;（）()[]【】。'.indexOf(t[i]) >= 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += t[i];
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function allergenOf(tok) {
    var hit = [];
    ALLERGENS.forEach(function (a) { if (a[1].test(tok) && !(a[2] && a[2].test(tok))) hit.push(a[0]); });
    return hit;
  }
  function allergens(d) {
    var toks = tokens(d.ingredients), map = {};
    toks.forEach(function (t) { allergenOf(t).forEach(function (c) { (map[c] = map[c] || []).push(t); }); });
    // D.5 a)：单一配料且品名已写明，可不重复
    if (toks.length === 1) Object.keys(map).forEach(function (c) { if (s(d.name).indexOf(toks[0]) >= 0) delete map[c]; });
    return map;
  }
  function months(t) {
    t = s(t); var m;
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*年/))) return m[1] * 12;
    if ((m = t.match(/(\d+)\s*个?月/))) return +m[1];
    if ((m = t.match(/(\d+)\s*(?:天|日)/))) return m[1] / 30.5;
    return null;
  }
  function claimText(d) { return [].concat(s(d.name), d.claims || []).map(s).filter(Boolean); }
  function heights(area) {
    area = num(area);
    return { text: area > 400 ? 2.5 : area > 150 ? 2.0 : 1.8, date: (area !== null && area < 35) ? 2.0 : 3.0, table: 1.8 };
  }
  function calcEnergy(d) {
    var p = val(d, 'protein'), f = val(d, 'fat'), c = val(d, 'carb'), b = val(d, 'fiber') || 0;
    return (p === null || f === null || c === null) ? null : 17 * p + 37 * f + 17 * c + 8 * b;
  }

  function check(d) {
    var R = [];
    function add(id, level, title, now, fix, clause) { R.push({ id: id, level: level, title: title, now: now, fix: fix, clause: clause }); }
    var area = num(d.area), small = area !== null && area <= 20, imp = !!d.imported;

    // 特殊食品的标签要和注册或备案的一致，不能由本工具改
    if (/保健食品|婴幼儿配方|婴儿配方|较大婴儿|幼儿配方|特殊医学用途|国食健[字注]|食健备/.test(claimText(d).concat(s(d.standard)).join(' '))) add('specialFood', 'must', '这类食品不能用这个工具改', claimText(d).join('；'), '保健食品、婴幼儿配方食品和特医食品，标签必须和注册或备案的一致', '100号令 第二十五条');
    if (!s(d.name)) add('name', 'must', '没有食品名称', '没找到', '在醒目位置写反映真实属性的名称', 'GB 7718 4.2.1');
    if (!s(d.ingredients)) { if (!small) add('ingredients', 'must', '没有配料表', '没找到', '写“配料：”，按加入量从多到少排', 'GB 7718 4.3.1、4.3.2'); }
    if (!s(d.netContent)) add('net', 'must', '没有净含量', '没找到', '和食品名称放在同一面', 'GB 7718 4.1、4.5');
    if (!s(d.producerName) || !s(d.producerAddress) || !s(d.producerContact)) {
      var miss = []; if (!s(d.producerName)) miss.push('名称'); if (!s(d.producerAddress)) miss.push('地址'); if (!s(d.producerContact)) miss.push('联系方式');
      add('producer', 'must', '生产者信息不全', '缺' + miss.join('、'), '名称和地址照食品生产许可证抄，联系方式要能打通', '100号令 第十七条');
    }
    if (!s(d.storage)) add('storage', 'must', '没有贮存条件', '没找到', '例如“请置于阴凉干燥处”', 'GB 7718 4.8');
    if (!imp && !s(d.license)) add('license', 'must', '没有食品生产许可证编号', '没找到', '照许可证抄。小作坊按本省规定写登记证编号', 'GB 7718 4.1、100号令 第二十二条');
    else if (!imp && !/^SC\d{14}$/.test(s(d.license).replace(/\s/g, ''))) add('licenseFormat', 'check', '许可证编号看着不对', s(d.license), '应为 SC 加 14 位数字，请对照许可证', '100号令 第二十二条');
    if (!imp && !s(d.standard)) add('standard', 'must', '没有产品标准代号', '没找到', '写所执行的标准代号和顺序号', 'GB 7718 4.10');

    // 日期
    var mo = months(d.shelfLife);
    if (!s(d.shelfLife)) add('shelf', 'check', '没找到保质期', '没找到', '补上保质期。食醋、食盐、味精、固态食糖和 10 度以上的酒可以不写', 'GB 7718 4.7、10.1');
    if (!s(d.expDate) && !d.dateExempt) add('expiry', 'must', '没有保质期到期日', s(d.shelfLife) ? '只写了保质期 ' + s(d.shelfLife) : '没找到', '直接写到哪一天，不能让顾客自己算', 'GB 7718 4.7.1');
    if (!s(d.mfgDate) && !small && !(mo !== null && mo >= 6)) add('mfg', 'must', '没有生产日期', '没找到', '写上生产日期。保质期满 6 个月的才可以省', 'GB 7718 4.7.1、4.7.2');
    if (/见(?:外?包装(?:袋|盒|物|标识)?|瓶身|喷码|标识|袋身|盒身)\s*$/.test(s(d.mfgDate)) || /见(?:外?包装(?:袋|盒|物|标识)?|瓶身|喷码|标识|袋身|盒身)\s*$/.test(s(d.expDate)))
      add('datePlace', 'must', '日期位置写得不具体', [s(d.mfgDate), s(d.expDate)].filter(Boolean).join('；'), '写清部位，例如“见封口处”“见瓶盖”', 'GB 7718 4.7.1、100号令 第十四条');

    // 致敏物质
    var al = allergens(d), cats = Object.keys(al);
    if (cats.length && !d.allergenEmphasis) {
      var lack = cats.filter(function (c) {
        var a = ALLERGENS.filter(function (x) { return x[0] === c; })[0];
        return !(a[1].test(s(d.allergenNotice)) || s(d.allergenNotice).indexOf(c) >= 0 || (c === '乳' && /乳|奶/.test(s(d.allergenNotice))) || (c === '蛋类' && /蛋/.test(s(d.allergenNotice))));
      });
      if (lack.length) add('allergen', 'must', '缺致敏物质提示', '配料里有' + lack.map(function (c) { return al[c].join('、'); }).join('、'), '在配料表里加粗，或在旁边写“含有……”', 'GB 7718 4.12.1、附录 D.2');
    }
    var comp = tokens(d.ingredients).filter(function (t) { return COMPOUND.test(t); });
    if (comp.length) add('allergenCompound', 'check', '复合调料可能带致敏物质', comp.join('、'), '看进货标签，酱油类通常有大豆和小麦，有就要提示', 'GB 7718 4.12.1');

    // 宣传语
    claimText(d).forEach(function (t) {
      if (BAN_ADD.test(t)) add('banAdd', 'must', '“不添加”类说法不能用了', t, '删掉', 'GB 7718 4.4.2.2、附录 A.5.3');
      else if (BAN_NONE.test(t)) add('banNone', 'must', '不能说“无”或“不含”某种添加剂', t, '删掉', 'GB 7718 4.4.2.1');
      if (DISEASE.test(t)) add('disease', 'must', '涉及治病防病', t, '删掉', 'GB 7718 3.5、100号令 第七条');
      else if (FUNC.test(t)) add('func', 'must', '普通食品不能说保健功能', t, '删掉。有保健食品批文的除外', 'GB 7718 3.5、100号令 第七条');
      if (/特供|专供|内供/.test(t)) add('special', 'check', '有“特供”类字样', t, '指向党政机关或军队的必须删', '100号令 第七条');
      if (/儿童|宝宝|未成年|小朋友/.test(t)) add('child', 'check', '写了适合儿童', t, '没有法规或标准依据就删掉', '100号令 第八条');
      if (COMPARE.test(t)) add('compare', 'check', '“减少”类说法有门槛', t, '要比参考食品少 25% 以上，并留好对比数据', 'GB 28050 表 C.2');
      if (BAN_ADD.test(t)) return;
      CLAIMS.forEach(function (c) {
        if (!c[1].test(t)) return;
        var v = val(d, c[2]), lim = d.liquid ? c[4] : c[3], en = val(d, 'energy');
        var unit = c[2] === 'energy' ? 'kJ' : c[2] === 'sodium' ? 'mg' : 'g', base = d.liquid ? '100mL' : '100g';
        var need = (c[5] === 'max' ? '不超过 ' : '不低于 ') + lim + unit + '/' + base;
        if (v === null) { add('claimNoData', 'check', '“' + c[0] + '”缺数据支持', t, '先测出含量，要' + need + '才能写', 'GB 28050 5.2、表 C.1'); return; }
        if (d.nutritionBasis && /份/.test(d.nutritionBasis)) { add('claimServing', 'check', '“' + c[0] + '”要按每 ' + base + ' 核对', t, '换算后要' + need, 'GB 28050 表 C.1'); return; }
        var ok = c[5] === 'max' ? v <= lim : (v >= lim || (c[6] && en && v / en * 420 >= c[6]));
        if (!ok) add('claimFail', 'must', '“' + c[0] + '”不达标', t + '（实际 ' + v + unit + '）', '删掉，标准要求' + need, 'GB 28050 表 C.1');
      });
    });

    // 名称里提到的配料要写含量
    var inName = tokens(d.ingredients).map(function (t) { return t.replace(/[\d.％%≥≤]+/g, ''); }).filter(function (t) { return t.length >= 2 && s(d.name).indexOf(t) >= 0; });
    if (inName.length && tokens(d.ingredients).length > 1 && !new RegExp(inName[0] + '[^、，,]{0,6}\\d').test(s(d.ingredients)))
      add('quant', 'check', '名称里提到的配料要写含量', '名称里有“' + inName[0] + '”', '在配料表里写添加量，例如“' + inName[0] + '（≥__%）”。标准已规定的名称除外', 'GB 7718 4.4.1.1、附录 A.5.4');

    // 营养标签
    if (!d.nutritionExempt && !(area !== null && area <= 40)) {
      var has = NUTS.some(function (n) { return val(d, n[0]) !== null; });
      if (!has) add('nutrition', 'must', '没有营养成分表', '没找到', '标 7 项：能量、蛋白质、脂肪、饱和脂肪、碳水化合物、糖、钠', 'GB 28050 4.1');
      else {
        var lackN = MUST.filter(function (k) { return val(d, k) === null; });
        if (lackN.length) add('nutrition7', 'must', '营养成分表少了 ' + lackN.length + ' 项', '缺' + lackN.map(function (k) { return NUTS.filter(function (n) { return n[0] === k; })[0][1].replace('—', ''); }).join('、'), '新国标从 5 项变成 7 项。数值要检测或按配方计算，不能估', 'GB 28050 4.1、6.4');
        if (s(d.hint).replace(/[。.\s]/g, '') !== HINT) add('hint', 'must', '营养表下面少一句提示', s(d.hint) || '没找到', '加上“' + HINT + '”', 'GB 28050 4.5');
        NUTS.forEach(function (n) {
          var k = n[0], v = val(d, k), p = nrvOf(d, k); if (v === null) return;
          if (v > 0 && v <= n[4] && !/份/.test(s(d.nutritionBasis))) add('zero', 'must', n[1].replace('—', '') + '应该标 0', v + n[2], '低于界限值要标“0”', 'GB 28050 6.5、表 1');
          if (p !== null && NRV[k]) {
            var x = v / NRV[k] * 100, half = Math.abs(x - Math.floor(x) - 0.5) < 1e-9;
            if (!(p === Math.round(x) || (half && p === Math.floor(x)))) add('nrv', 'must', n[1].replace('—', '') + '的 NRV% 算错了', p + '%', '应为 ' + Math.round(x) + '%', 'GB 28050 附录 A.3');
          }
        });
        var e = val(d, 'energy'), ce = calcEnergy(d);
        // 2% 是本工具设的提醒线，标准没有给这个数
        if (e !== null && ce !== null && Math.abs(e - ce) > Math.max(10, ce * 0.02)) add('energy', 'check', '能量和三大营养素对不上', e + ' kJ', '按标示值算约 ' + Math.round(ce) + ' kJ。用了糖醇、酒精或有机酸的除外', 'GB 28050 2.3');
        if (val(d, 'sugar') !== null && val(d, 'carb') !== null && val(d, 'sugar') > val(d, 'carb')) add('sugarGt', 'check', '糖比碳水化合物还多', val(d, 'sugar') + 'g / ' + val(d, 'carb') + 'g', '其中一个数写错了', 'GB 28050 2.5.3');
        if (val(d, 'satfat') !== null && val(d, 'fat') !== null && val(d, 'satfat') > val(d, 'fat')) add('satGt', 'check', '饱和脂肪比脂肪还多', val(d, 'satfat') + 'g / ' + val(d, 'fat') + 'g', '其中一个数写错了', 'GB 28050 2.5.2');
      }
      if (/(?<!非)氢化/.test(s(d.ingredients)) && val(d, 'transfat') === null) add('trans', 'must', '用了氢化油，没标反式脂肪酸', '缺反式脂肪酸', '在营养成分表里加上', 'GB 28050 4.4');
    }
    if (imp) {
      if (!s(d.origin)) add('origin', 'must', '没有原产国（地区）', '没找到', '写上原产国或地区', 'GB 7718 8.4');
      if (!s(d.importer)) add('importer', 'must', '没有进口商信息', '没找到', '写进口商或代理商的名称、地址、联系方式', 'GB 7718 8.3');
      if (!s(d.overseasReg)) add('overseasReg', 'must', '没有境外生产企业注册编号', '没找到', '写在华注册编号，或所在国主管当局批准的编号', 'GB 7718 8.3');
    }
    if (area === null) add('area', 'check', '还不知道包装有多大', '没填最大表面面积', '方盒量最大一面的长×宽，圆罐是高×周长×40%', 'GB 7718 附录 C');
    var order = { must: 0, check: 1 };
    return R.sort(function (a, b) { return order[a.level] - order[b.level]; });
  }

  // 生成新标签：只搬原有信息和能算出来的内容，缺的一律留空标出来，不编
  function build(d) {
    var todo = [], h = heights(d.area);
    function need(v, label) { if (s(v)) return { t: s(v) }; todo.push(label); return { todo: label }; }
    var name = s(d.name).replace(new RegExp(BAN_ADD.source, 'g'), '').replace(new RegExp(BAN_NONE.source, 'g'), '').trim();
    var map = allergens(d), words = [];
    var short = { '麸质谷物': '小麦（麸质谷物）', '甲壳类': '甲壳类', '鱼类': '鱼', '蛋类': '蛋', '花生': '花生', '大豆': '大豆', '乳': '乳', '坚果': '坚果' };
    Object.keys(map).forEach(function (c) { words.push(c === '麸质谷物' && !/小麦|面粉/.test(map[c].join()) ? '麸质谷物' : short[c]); });
    var rows = [], ex = !!d.nutritionExempt || (num(d.area) !== null && num(d.area) <= 40);
    if (!ex) NUTS.forEach(function (n) {
      var k = n[0], v = val(d, k), must = MUST.indexOf(k) >= 0;
      if (v === null && !must) return;
      if (v === null) { todo.push(n[1].replace('—', '') + '含量'); rows.push({ name: n[1], todo: '待检测', must: true }); return; }
      var shown = fmt(k, v);
      rows.push({ name: n[1], v: shown + ' ' + n[2], nrv: NRV[k] ? Math.round(parseFloat(shown) / NRV[k] * 100) + '%' : '', must: must });
    });
    var lv = months(d.shelfLife), vague = /见(?:外?包装(?:袋|盒|物|标识)?|瓶身|喷码|标识|袋身|盒身)?\s*$/;
    return {
      name: need(name, '食品名称'), net: need(d.netContent, '净含量'),
      ingredients: s(d.ingredients) ? { t: s(d.ingredients).replace(/^\s*(?:配料表?|原料与辅料|原料)\s*[:：]\s*/, ''), bold: Object.keys(map).reduce(function (a, c) { return a.concat(map[c]); }, []) } : need('', '配料表'),
      allergen: words.length ? '含有' + words.join('、') : '',
      rows: rows, hint: rows.length ? HINT + '。' : '', basis: s(d.nutritionBasis) || '每100克（g）',
      shelf: need(d.shelfLife, '保质期'), storage: need(d.storage, '贮存条件'),
      license: d.imported ? null : need(d.license, '食品生产许可证编号'), standard: d.imported ? null : need(d.standard, '产品标准代号'),
      producerName: need(d.producerName, '生产者名称'), producerAddress: need(d.producerAddress, '生产地址'), producerContact: need(d.producerContact, '联系方式'),
      origin: d.imported ? need(d.origin, '原产国') : null, importer: d.imported ? need(d.importer, '进口商') : null, overseasReg: d.imported ? need(d.overseasReg, '境外注册编号') : null,
      showMfg: true, mfgOptional: lv !== null && lv >= 6, h: h, todo: todo
    };
  }
  return { check: check, build: build, tokens: tokens, allergenOf: allergenOf, allergens: allergens, heights: heights, calcEnergy: calcEnergy, NUTS: NUTS, HINT: HINT, VERSION: VERSION };
})();
